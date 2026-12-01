import axios from "axios";
import { RECAPTCHA } from "../defined/app-setting";
import { SVC_ENV } from "../svc-env";

/** Cùng cấu trúc helpers/recaptcha.ts của mobile-auth-gateway (GP2-5572).
 * Khác: gọi bằng axios vì @types/node của repo này chưa có fetch/AbortSignal.timeout. */
const ASSESSMENT_HOST = "https://recaptchaenterprise.googleapis.com";

export interface IRecaptchaAssessmentInput {
	token: string;
	siteKey: string;
	expectedAction: string;
}

export interface IRecaptchaAssessment {
	valid: boolean;
	invalidReason: string;
	action: string;
	score: number;
	hostname: string;
}

export function isRecaptchaConfigured(): boolean {
	const env = SVC_ENV.get();
	return !!env.RECAPTCHA_PROJECT_ID && !!env.RECAPTCHA_API_KEY;
}

/** Landing Page chỉ chạy trên trình duyệt nên chỉ có site key web. */
export function getRecaptchaSiteKey(platform: string): string {
	const env = SVC_ENV.get();
	const siteKeys = {
		web: env.RECAPTCHA_SITE_KEY,
	};
	return siteKeys[platform] || "";
}

/** Lỗi mạng / timeout / HTTP != 200 / body lạ đều throw; middleware coi là UNAVAILABLE (cho qua). */
export async function createRecaptchaAssessment(input: IRecaptchaAssessmentInput): Promise<IRecaptchaAssessment> {
	const env = SVC_ENV.get();
	const url = `${ASSESSMENT_HOST}/v1/projects/${encodeURIComponent(env.RECAPTCHA_PROJECT_ID)}/assessments`;
	const response = await axios.post(
		url,
		{
			event: {
				token: input.token,
				siteKey: input.siteKey,
				expectedAction: input.expectedAction,
			},
		},
		{
			headers: { "Content-Type": "application/json", "X-goog-api-key": env.RECAPTCHA_API_KEY },
			timeout: RECAPTCHA.TIMEOUT_MS,
			validateStatus: () => true,
		},
	);
	if (response.status !== 200) {
		throw new Error(`RECAPTCHA_HTTP_${response.status}`);
	}
	const body: any = response.data;
	const tokenProperties = body?.tokenProperties;
	if (!tokenProperties || typeof tokenProperties.valid !== "boolean") {
		throw new Error("RECAPTCHA_INVALID_RESPONSE");
	}
	const score = Number(body?.riskAnalysis?.score);
	return {
		valid: tokenProperties.valid,
		invalidReason: tokenProperties.invalidReason || "",
		action: tokenProperties.action || "",
		score: Number.isFinite(score) ? score : 0,
		hostname: tokenProperties.hostname || "",
	};
}
