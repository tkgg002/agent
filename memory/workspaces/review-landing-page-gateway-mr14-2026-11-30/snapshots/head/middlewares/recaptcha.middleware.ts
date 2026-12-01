import { Context, Errors } from "moleculer";
import { RequestHelper } from "goopay-library/helpers";
import { RECAPTCHA, RESPONSE_CODES } from "../defined/app-setting";
import { createRecaptchaAssessment, getRecaptchaSiteKey, isRecaptchaConfigured } from "../helpers/recaptcha";
import { SVC_ENV } from "../svc-env";

/** Cùng cơ chế middlewares/recaptcha.middleware.ts của mobile-auth-gateway (GP2-5572):
 * - bật theo từng action bằng `recaptcha: { action }` trong setting
 * - mode (OFF|MONITOR|ENFORCE) + min score từ config-service, cache 30s, mặc định OFF
 * - ENFORCE từ chối -> 403 / 1120; Google lỗi hoặc timeout -> cho qua
 * Khác mobile: cùng keyType RECAPTCHA_CONFIG nhưng key LP_MODE / LP_MIN_SCORE để bật LP độc lập với app. */
export const RECAPTCHA_ERROR_TYPE = "ERR_RECAPTCHA";
export const RECAPTCHA_TOKEN_HEADER = "x-recaptcha-token";
export const RECAPTCHA_PLATFORM_HEADER = "x-recaptcha-platform";

/** Landing Page chỉ chạy trên trình duyệt; android/ios chỉ có ở mobile-auth-gateway */
const PLATFORMS = ["web"];

enum RecaptchaMode {
	OFF = "OFF",
	MONITOR = "MONITOR",
	ENFORCE = "ENFORCE",
}

enum RecaptchaOutcome {
	PASSED = "PASSED",
	REJECTED = "REJECTED",
	UNAVAILABLE = "UNAVAILABLE",
}

interface IRecaptchaResult {
	outcome: RecaptchaOutcome;
	reason: string;
	platform: string;
	score?: number;
	client?: string;
}

const configCache = new Map<string, { expiresAt: number; value: Promise<any> }>();

export function clearRecaptchaConfigCache(): void {
	configCache.clear();
}

async function fetchConfigValue(ctx: Context<any, any>, key: string): Promise<any> {
	try {
		const response: any = await ctx.call(
			`${SVC_ENV.get().CONFIG_SERVICE}.getKeyByKeyType`,
			{ key, keyType: RECAPTCHA.CONFIG_KEY_TYPE },
			{ meta: ctx.meta, timeout: RECAPTCHA.CONFIG_TIMEOUT_MS },
		);
		return response?.data?.value ?? null;
	} catch (e) {
		ctx.broker.logger.warn(`recaptcha|config error|key=${key}|error=${e?.message}`);
		return null;
	}
}

function readConfigValue(ctx: Context<any, any>, key: string): Promise<any> {
	const now = Date.now();
	const cached = configCache.get(key);
	if (cached && cached.expiresAt > now) {
		return cached.value;
	}
	const value = fetchConfigValue(ctx, key);
	configCache.set(key, { expiresAt: now + RECAPTCHA.CONFIG_CACHE_TTL_MS, value });
	return value;
}

async function getMode(ctx: Context<any, any>): Promise<RecaptchaMode> {
	const value = await readConfigValue(ctx, RECAPTCHA.CONFIG_KEY_MODE);
	const mode = typeof value === "string" ? value.trim().toUpperCase() : "";
	if (mode === RecaptchaMode.MONITOR || mode === RecaptchaMode.ENFORCE) {
		return mode;
	}
	return RecaptchaMode.OFF;
}

async function getMinScore(ctx: Context<any, any>): Promise<number> {
	const value = await readConfigValue(ctx, RECAPTCHA.CONFIG_KEY_MIN_SCORE);
	if (value === null || value === "") {
		return RECAPTCHA.DEFAULT_MIN_SCORE;
	}
	const minScore = Number(value);
	if (!Number.isFinite(minScore) || minScore < 0 || minScore > 1) {
		return RECAPTCHA.DEFAULT_MIN_SCORE;
	}
	return minScore;
}

function getHeader(ctx: Context<any, any>, name: string): string {
	const value = ctx.meta?.headers?.[name];
	return typeof value === "string" ? value.trim() : "";
}

async function evaluate(ctx: Context<any, any>, expectedAction: string): Promise<IRecaptchaResult> {
	const platform = getHeader(ctx, RECAPTCHA_PLATFORM_HEADER).toLowerCase();
	const token = getHeader(ctx, RECAPTCHA_TOKEN_HEADER);
	if (!token) {
		return { outcome: RecaptchaOutcome.REJECTED, reason: "MISSING_TOKEN", platform };
	}
	if (!PLATFORMS.includes(platform)) {
		return { outcome: RecaptchaOutcome.REJECTED, reason: "INVALID_PLATFORM", platform: "" };
	}
	if (!isRecaptchaConfigured()) {
		return { outcome: RecaptchaOutcome.UNAVAILABLE, reason: "NOT_CONFIGURED", platform };
	}
	const siteKey = getRecaptchaSiteKey(platform);
	if (!siteKey) {
		return { outcome: RecaptchaOutcome.REJECTED, reason: "PLATFORM_NOT_SUPPORTED", platform };
	}
	const minScore = await getMinScore(ctx);
	let assessment;
	try {
		assessment = await createRecaptchaAssessment({ token, siteKey, expectedAction });
	} catch (e) {
		const timedOut = e?.code === "ECONNABORTED" || e?.code === "ETIMEDOUT";
		return { outcome: RecaptchaOutcome.UNAVAILABLE, reason: timedOut ? "TIMEOUT" : `${e?.message}`, platform };
	}
	const client = assessment.hostname;
	if (!assessment.valid) {
		return { outcome: RecaptchaOutcome.REJECTED, reason: `INVALID_TOKEN:${assessment.invalidReason}`, platform, client };
	}
	if (assessment.action !== expectedAction) {
		return { outcome: RecaptchaOutcome.REJECTED, reason: "ACTION_MISMATCH", platform, score: assessment.score, client };
	}
	if (assessment.score < minScore) {
		return { outcome: RecaptchaOutcome.REJECTED, reason: "LOW_SCORE", platform, score: assessment.score, client };
	}
	return { outcome: RecaptchaOutcome.PASSED, reason: "", platform, score: assessment.score, client };
}

export async function recaptchaMiddleware(ctx: Context<any, any>) {
	const expectedAction = (ctx.action as any)?.recaptcha?.action;
	if (!expectedAction) {
		return ctx;
	}
	const mode = await getMode(ctx);
	if (mode === RecaptchaMode.OFF) {
		return ctx;
	}
	const result = await evaluate(ctx, expectedAction);
	const logLine = `recaptcha|mode=${mode}|action=${expectedAction}|platform=${result.platform}|outcome=${result.outcome}` +
		`|reason=${result.reason}|score=${result.score ?? ""}|client=${result.client ?? ""}`;
	if (result.outcome === RecaptchaOutcome.PASSED) {
		ctx.broker.logger.info(logLine);
		return ctx;
	}
	ctx.broker.logger.warn(logLine);
	if (mode === RecaptchaMode.ENFORCE && result.outcome === RecaptchaOutcome.REJECTED) {
		const definedCode = RESPONSE_CODES.ERROR.RECAPTCHA_FAILED;
		/** Trình duyệt gửi Accept-Language dạng "vi-VN,vi;q=0.9" -> chỉ lấy 2 ký tự đầu */
		const langCode = `${RequestHelper.getLangCode(ctx)}`.trim().slice(0, 2).toUpperCase();
		throw new Errors.MoleculerError(
			definedCode.MESSAGE[langCode] || definedCode.MESSAGE.EN,
			definedCode.STATUS_CODE,
			RECAPTCHA_ERROR_TYPE,
			{ code: definedCode.CODE },
		);
	}
	return ctx;
}
