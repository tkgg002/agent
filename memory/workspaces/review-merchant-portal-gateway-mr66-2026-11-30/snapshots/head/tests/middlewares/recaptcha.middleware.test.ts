/** Run: npx ts-node tests/middlewares/recaptcha.middleware.test.ts */
import assert from "assert";
import axios from "axios";
import { Errors } from "moleculer";
import { recaptchaMiddleware, clearRecaptchaConfigCache } from "../../middlewares/recaptcha.middleware";
import RoutingInterceptor = require("../../interceptors/routing.interceptor");
import { SVC_ENV } from "../../svc-env";
import { RECAPTCHA, RESPONSE_CODES } from "../../defined/app-setting";
import { ActionForgotPassword, ActionSignin } from "../../integrate-services/v1/auth";
import {
	ActionActiveMerchantRegistration,
	ActionCreateMerchantRegistration,
	ActionCreateMerchantRegistrationWithEKYCs,
	ActionUpdateMerchantRegistration,
	ActionVerifyMerchantRegistrationActiveToken,
} from "../../integrate-services/v1/merchant-registration";

const ENV = {
	CONFIG_SERVICE: "config-service",
	RECAPTCHA_PROJECT_ID: "test-project",
	RECAPTCHA_API_KEY: "test-api-key",
	RECAPTCHA_SITE_KEY: "test-site-key",
};

type PostImpl = (...args: any[]) => Promise<any>;
const postCalls: any[][] = [];
let postImpl: PostImpl;
(axios as any).post = (...args: any[]) => {
	postCalls.push(args);
	return postImpl(...args);
};

const googleOk = (tokenProperties: any = {}, score = 0.9) => async () => ({
	status: 200,
	data: {
		tokenProperties: { valid: true, invalidReason: "", action: RECAPTCHA.ACTION.LOGIN, hostname: "merchant.goopay.vn", ...tokenProperties },
		riskAnalysis: { score },
	},
});

interface ICtxOpts {
	action?: string;
	token?: string;
	platform?: string | null;
	config?: Record<string, any>;
	configThrows?: boolean;
	lang?: string;
}

function buildCtx(opts: ICtxOpts) {
	const config = opts.config || {};
	const calls: any[] = [];
	const logs: { info: string[]; warn: string[] } = { info: [], warn: [] };
	const headers: any = { "accept-language": opts.lang || "vi" };
	if (opts.token !== undefined) {
		headers[RECAPTCHA.TOKEN_HEADER] = opts.token;
	}
	const platform = opts.platform === undefined ? "web" : opts.platform;
	if (platform !== null) {
		headers[RECAPTCHA.PLATFORM_HEADER] = platform;
	}
	const ctx: any = {
		action: opts.action ? { recaptcha: { action: opts.action } } : {},
		meta: { headers },
		call: async (name: string, params: any) => {
			calls.push([name, params]);
			if (opts.configThrows) {
				throw new Error("config down");
			}
			return { code: 1, data: { value: config[params.key] } };
		},
		broker: { logger: { info: (m: string) => logs.info.push(m), warn: (m: string) => logs.warn.push(m) } },
	};
	return { ctx, calls, logs };
}

const ENFORCE = { MERCHANT_MODE: "ENFORCE" };
const MONITOR = { MERCHANT_MODE: "MONITOR" };

async function expectReject(opts: ICtxOpts, reason: string) {
	const { ctx, logs } = buildCtx({ ...opts, config: opts.config || ENFORCE });
	let err: any;
	try {
		await recaptchaMiddleware(ctx);
	} catch (e) {
		err = e;
	}
	assert.ok(err instanceof Errors.MoleculerError, `${reason}: expected MoleculerError`);
	assert.strictEqual(err.code, 403);
	assert.strictEqual(err.type, RECAPTCHA.ERROR_TYPE);
	assert.strictEqual(err.data.code, RESPONSE_CODES.ERROR.RECAPTCHA_FAILED.CODE);
	assert.ok(logs.warn.some(l => l.includes("outcome=REJECTED") && l.includes(`reason=${reason}`)), `${reason}: log line`);
	return err;
}

async function expectPass(opts: ICtxOpts, outcome: string, reason?: string) {
	const { ctx, logs } = buildCtx(opts);
	assert.strictEqual(await recaptchaMiddleware(ctx), ctx);
	const lines = [...logs.info, ...logs.warn];
	assert.ok(lines.some(l => l.includes(`outcome=${outcome}`) && (!reason || l.includes(`reason=${reason}`))), `${outcome}/${reason}: log line`);
	return lines;
}

const cases: [string, () => Promise<void>][] = [
	["skips actions without the recaptcha setting, without reading config", async () => {
		const { ctx, calls } = buildCtx({ config: ENFORCE });
		assert.strictEqual(await recaptchaMiddleware(ctx), ctx);
		assert.strictEqual(calls.length, 0);
		assert.strictEqual(postCalls.length, 0);
	}],
	["MODE not set → OFF, no Google call", async () => {
		const { ctx, calls } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t" });
		assert.strictEqual(await recaptchaMiddleware(ctx), ctx);
		assert.deepStrictEqual(calls[0], [`${ENV.CONFIG_SERVICE}.getKeyByKeyType`, { key: RECAPTCHA.CONFIG_KEY_MODE, keyType: RECAPTCHA.CONFIG_KEY_TYPE }]);
		assert.strictEqual(postCalls.length, 0);
	}],
	["config-service error → OFF", async () => {
		const { ctx } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", configThrows: true });
		assert.strictEqual(await recaptchaMiddleware(ctx), ctx);
		assert.strictEqual(postCalls.length, 0);
	}],
	["unknown MODE value → OFF", async () => {
		const { ctx } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { MERCHANT_MODE: "on" } });
		assert.strictEqual(await recaptchaMiddleware(ctx), ctx);
		assert.strictEqual(postCalls.length, 0);
	}],
	["mode is case-insensitive", async () => {
		await expectReject({ action: RECAPTCHA.ACTION.LOGIN, config: { MERCHANT_MODE: " enforce " } }, "MISSING_TOKEN");
	}],
	["ENFORCE + missing token → 403 1120, no Google call", async () => {
		await expectReject({ action: RECAPTCHA.ACTION.LOGIN }, "MISSING_TOKEN");
		assert.strictEqual(postCalls.length, 0);
	}],
	["MONITOR + missing token → pass, logged REJECTED", async () => {
		await expectPass({ action: RECAPTCHA.ACTION.LOGIN, config: MONITOR }, "REJECTED", "MISSING_TOKEN");
	}],
	["missing platform header → INVALID_PLATFORM", async () => {
		await expectReject({ action: RECAPTCHA.ACTION.LOGIN, token: "t", platform: null }, "INVALID_PLATFORM");
	}],
	["android platform → INVALID_PLATFORM (web only)", async () => {
		await expectReject({ action: RECAPTCHA.ACTION.LOGIN, token: "t", platform: "android" }, "INVALID_PLATFORM");
	}],
	["env not configured → UNAVAILABLE pass", async () => {
		SVC_ENV.setEnvForTesting({ ...ENV, RECAPTCHA_API_KEY: "" });
		await expectPass({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: ENFORCE }, "UNAVAILABLE", "NOT_CONFIGURED");
		assert.strictEqual(postCalls.length, 0);
	}],
	["site key missing → PLATFORM_NOT_SUPPORTED", async () => {
		SVC_ENV.setEnvForTesting({ ...ENV, RECAPTCHA_SITE_KEY: "" });
		await expectReject({ action: RECAPTCHA.ACTION.LOGIN, token: "t" }, "PLATFORM_NOT_SUPPORTED");
	}],
	["valid token → PASSED, request shape and no token/API key in log", async () => {
		const lines = await expectPass({ action: RECAPTCHA.ACTION.LOGIN, token: "secret-token", platform: "WEB", config: ENFORCE }, "PASSED");
		const [url, body, options] = postCalls[0];
		assert.strictEqual(url, "https://recaptchaenterprise.googleapis.com/v1/projects/test-project/assessments");
		assert.deepStrictEqual(body, { event: { token: "secret-token", siteKey: ENV.RECAPTCHA_SITE_KEY, expectedAction: RECAPTCHA.ACTION.LOGIN } });
		assert.strictEqual(options.headers["X-goog-api-key"], ENV.RECAPTCHA_API_KEY);
		assert.strictEqual(options.timeout, RECAPTCHA.TIMEOUT_MS);
		assert.ok(lines.every(l => !l.includes("secret-token") && !l.includes(ENV.RECAPTCHA_API_KEY)));
	}],
	["invalid token → INVALID_TOKEN", async () => {
		postImpl = googleOk({ valid: false, invalidReason: "MALFORMED" });
		await expectReject({ action: RECAPTCHA.ACTION.LOGIN, token: "t" }, "INVALID_TOKEN:MALFORMED");
	}],
	["action mismatch → ACTION_MISMATCH", async () => {
		postImpl = googleOk({ action: RECAPTCHA.ACTION.REGISTER });
		await expectReject({ action: RECAPTCHA.ACTION.LOGIN, token: "t" }, "ACTION_MISMATCH");
	}],
	["score below MIN_SCORE → LOW_SCORE", async () => {
		postImpl = googleOk({}, 0.3);
		await expectReject({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { ...ENFORCE, MERCHANT_MIN_SCORE: "0.7" } }, "LOW_SCORE");
	}],
	["score equal to MIN_SCORE passes", async () => {
		postImpl = googleOk({}, 0.7);
		await expectPass({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { ...ENFORCE, MERCHANT_MIN_SCORE: 0.7 } }, "PASSED");
	}],
	["invalid MIN_SCORE → default 0.5", async () => {
		postImpl = googleOk({}, 0.4);
		await expectReject({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { ...ENFORCE, MERCHANT_MIN_SCORE: "abc" } }, "LOW_SCORE");
		clearRecaptchaConfigCache();
		postImpl = googleOk({}, 0.5);
		await expectPass({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { ...ENFORCE, MERCHANT_MIN_SCORE: "2" } }, "PASSED");
	}],
	["Google timeout → UNAVAILABLE pass", async () => {
		postImpl = async () => { throw Object.assign(new Error("timeout of 3000ms exceeded"), { code: "ECONNABORTED" }); };
		await expectPass({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: ENFORCE }, "UNAVAILABLE", "TIMEOUT");
	}],
	["Google 500 → UNAVAILABLE pass", async () => {
		postImpl = async () => ({ status: 500, data: {} });
		await expectPass({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: ENFORCE }, "UNAVAILABLE", "RECAPTCHA_HTTP_500");
	}],
	["malformed Google body → UNAVAILABLE pass", async () => {
		postImpl = async () => ({ status: 200, data: {} });
		await expectPass({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: ENFORCE }, "UNAVAILABLE", "RECAPTCHA_INVALID_RESPONSE");
	}],
	["message follows Accept-Language (vi-VN / en-US)", async () => {
		const vi = await expectReject({ action: RECAPTCHA.ACTION.LOGIN, lang: "vi-VN,vi;q=0.9" }, "MISSING_TOKEN");
		assert.strictEqual(vi.message, RESPONSE_CODES.ERROR.RECAPTCHA_FAILED.MESSAGE.VI);
		const en = await expectReject({ action: RECAPTCHA.ACTION.LOGIN, lang: "en-US" }, "MISSING_TOKEN");
		assert.strictEqual(en.message, RESPONSE_CODES.ERROR.RECAPTCHA_FAILED.MESSAGE.EN);
	}],
	["config cached: second request does not call config-service", async () => {
		const first = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: MONITOR });
		await recaptchaMiddleware(first.ctx);
		const second = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: MONITOR });
		await recaptchaMiddleware(second.ctx);
		assert.ok(first.calls.length > 0);
		assert.strictEqual(second.calls.length, 0);
	}],
	["protected routes carry the expected action", async () => {
		assert.strictEqual((ActionSignin as any).recaptcha.action, RECAPTCHA.ACTION.LOGIN);
		assert.strictEqual((ActionForgotPassword as any).recaptcha.action, RECAPTCHA.ACTION.FORGOT_PASSWORD);
		assert.strictEqual((ActionCreateMerchantRegistration as any).recaptcha.action, RECAPTCHA.ACTION.REGISTER);
		assert.strictEqual((ActionCreateMerchantRegistrationWithEKYCs as any).recaptcha.action, RECAPTCHA.ACTION.REGISTER_KYC);
		assert.strictEqual((ActionUpdateMerchantRegistration as any).recaptcha.action, RECAPTCHA.ACTION.UPDATE_REGISTRATION);
		assert.strictEqual((ActionVerifyMerchantRegistrationActiveToken as any).recaptcha.action, RECAPTCHA.ACTION.VERIFY_ACTIVE_TOKEN);
		assert.strictEqual((ActionActiveMerchantRegistration as any).recaptcha.action, RECAPTCHA.ACTION.ACTIVATE_REGISTRATION);
	}],
	["routing interceptor maps ERR_RECAPTCHA to 403 {code: 1120}", async () => {
		const { ctx } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, config: ENFORCE });
		let err: any;
		try {
			await recaptchaMiddleware(ctx);
		} catch (e) {
			err = e;
		}
		const interceptor: any = Object.create(RoutingInterceptor.prototype);
		interceptor.logger = { warn: () => undefined, error: () => undefined };
		const res: any = { headers: {}, setHeader(k: string, v: string) { this.headers[k] = v; }, end(b: string) { this.body = b; } };
		interceptor.onErrorBase({ originalUrl: "/api/v1/auth/signin" }, res, err);
		assert.strictEqual(res.statusCode, 403);
		const body = JSON.parse(res.body);
		assert.strictEqual(body.code, RESPONSE_CODES.ERROR.RECAPTCHA_FAILED.CODE);
		assert.strictEqual(body.type, RECAPTCHA.ERROR_TYPE);
		assert.strictEqual(body.message, RESPONSE_CODES.ERROR.RECAPTCHA_FAILED.MESSAGE.VI);
	}],
];

(async () => {
	let failed = 0;
	for (const [name, run] of cases) {
		clearRecaptchaConfigCache();
		SVC_ENV.setEnvForTesting({ ...ENV });
		postCalls.length = 0;
		postImpl = googleOk();
		try {
			await run();
			console.log(`  ok - ${name}`);
		} catch (e) {
			failed++;
			console.error(`  FAIL - ${name}\n    ${e?.message}`);
		}
	}
	if (failed) {
		console.error(`recaptcha middleware tests: ${failed} failed`);
		process.exit(1);
	}
	console.log(`recaptcha middleware tests passed (${cases.length})`);
})();
