const mockPost = jest.fn();
jest.mock("axios", () => ({
	__esModule: true,
	default: { post: (...args: any[]) => mockPost(...args) },
}));

import { ServiceBroker } from "moleculer";
import { recaptchaMiddleware, clearRecaptchaConfigCache } from "../../middlewares/recaptcha.middleware";
import AuthServiceV1 = require("../../integrate-services/v1/auth/start");
import RoutingInterceptor = require("../../interceptors/routing.interceptor");
import { SVC_ENV } from "../../svc-env";
import { RECAPTCHA } from "../../defined/app-setting";

const ENV = {
	CONFIG_SERVICE: "config-service",
	AUTH_SERVICE: "auth-service",
	CUSTOMER_SERVICE: "customer-service",
	RECAPTCHA_PROJECT_ID: "test-project",
	RECAPTCHA_API_KEY: "test-api-key",
	RECAPTCHA_SITE_KEY: "test-site-key",
};

const googleOk = (tokenProperties: any = {}, score = 0.9) => ({
	status: 200,
	data: {
		tokenProperties: { valid: true, invalidReason: "", action: RECAPTCHA.ACTION.LOGIN, hostname: "goopay.vn", ...tokenProperties },
		riskAnalysis: { score },
	},
});

function buildCtx(opts: { action?: string; token?: string; platform?: string | null; config?: Record<string, any>; configThrows?: boolean; lang?: string }) {
	const config = opts.config || {};
	const call = jest.fn(async (_name: string, params: any) => {
		if (opts.configThrows) {
			throw new Error("config down");
		}
		return { code: 1, data: { value: config[params.key] } };
	});
	const logger = { info: jest.fn(), warn: jest.fn() };
	const headers: any = { "accept-language": opts.lang || "vi" };
	if (opts.token !== undefined) {
		headers["x-recaptcha-token"] = opts.token;
	}
	/** FE Landing Page gửi x-recaptcha-platform: web như app; null = không gửi header */
	const platform = opts.platform === undefined ? "web" : opts.platform;
	if (platform !== null) {
		headers["x-recaptcha-platform"] = platform;
	}
	const ctx: any = {
		action: opts.action ? { recaptcha: { action: opts.action } } : {},
		meta: { headers },
		call,
		broker: { logger },
	};
	return { ctx, call, logger };
}

describe("recaptchaMiddleware", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		clearRecaptchaConfigCache();
		SVC_ENV.setEnvForTesting({ ...ENV });
		mockPost.mockResolvedValue(googleOk());
	});

	it("skips actions without the recaptcha setting, without reading config", async () => {
		const { ctx, call } = buildCtx({ config: { LP_MODE: "ENFORCE" } });
		await expect(recaptchaMiddleware(ctx)).resolves.toBe(ctx);
		expect(call).not.toHaveBeenCalled();
		expect(mockPost).not.toHaveBeenCalled();
	});

	it("does nothing when MODE is not set (default OFF)", async () => {
		const { ctx } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, config: {} });
		await expect(recaptchaMiddleware(ctx)).resolves.toBe(ctx);
		expect(mockPost).not.toHaveBeenCalled();
	});

	it("treats a config-service error as OFF", async () => {
		const { ctx } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, configThrows: true });
		await expect(recaptchaMiddleware(ctx)).resolves.toBe(ctx);
		expect(mockPost).not.toHaveBeenCalled();
	});

	it("reads LANDING_PAGE_* keys under the shared RECAPTCHA_CONFIG keyType", async () => {
		const { ctx, call } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { LP_MODE: "ENFORCE" } });
		await recaptchaMiddleware(ctx);
		expect(call).toHaveBeenCalledWith(
			"config-service.getKeyByKeyType",
			{ key: "LP_MODE", keyType: "RECAPTCHA_CONFIG" },
			expect.anything(),
		);
		expect(call).toHaveBeenCalledWith(
			"config-service.getKeyByKeyType",
			{ key: "LP_MIN_SCORE", keyType: "RECAPTCHA_CONFIG" },
			expect.anything(),
		);
	});

	it("ignores the mobile MODE key", async () => {
		const { ctx } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, config: { MODE: "ENFORCE" } as any });
		await expect(recaptchaMiddleware(ctx)).resolves.toBe(ctx);
		expect(mockPost).not.toHaveBeenCalled();
	});

	it("passes a valid token and sends the web site key and expected action to Google", async () => {
		const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "tok", config: { LP_MODE: "ENFORCE" } });
		await expect(recaptchaMiddleware(ctx)).resolves.toBe(ctx);
		const [url, body, options] = mockPost.mock.calls[0];
		expect(url).toBe("https://recaptchaenterprise.googleapis.com/v1/projects/test-project/assessments");
		expect(body).toEqual({ event: { token: "tok", siteKey: "test-site-key", expectedAction: RECAPTCHA.ACTION.LOGIN } });
		expect(options.headers["X-goog-api-key"]).toBe("test-api-key");
		expect(options.timeout).toBe(3000);
		expect(logger.info.mock.calls[0][0]).toContain("platform=web|outcome=PASSED");
		expect(logger.info.mock.calls[0][0]).toContain("client=goopay.vn");
	});

	it("accepts the platform header case-insensitively", async () => {
		const { ctx } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "tok", platform: "WEB", config: { LP_MODE: "ENFORCE" } });
		await expect(recaptchaMiddleware(ctx)).resolves.toBe(ctx);
		expect(mockPost.mock.calls[0][1].event.siteKey).toBe("test-site-key");
	});

	it("never writes the token to the log", async () => {
		const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "secret-token-value", config: { LP_MODE: "MONITOR" } });
		mockPost.mockResolvedValue(googleOk({ valid: false, invalidReason: "MALFORMED" }));
		await recaptchaMiddleware(ctx);
		const logged = JSON.stringify([...logger.info.mock.calls, ...logger.warn.mock.calls]);
		expect(logged).not.toContain("secret-token-value");
	});

	describe("ENFORCE rejects with 403 / 1120", () => {
		const expectRejected = async (ctx: any, reason: string, logger: any) => {
			await expect(recaptchaMiddleware(ctx)).rejects.toMatchObject({
				code: 403,
				type: "ERR_RECAPTCHA",
				data: { code: 1120 },
				message: "Không xác minh được yêu cầu. Vui lòng thử lại",
			});
			expect(logger.warn.mock.calls[0][0]).toContain(`reason=${reason}`);
		};

		it("missing token", async () => {
			const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, config: { LP_MODE: "ENFORCE" } });
			await expectRejected(ctx, "MISSING_TOKEN", logger);
			expect(mockPost).not.toHaveBeenCalled();
		});

		it("invalid token", async () => {
			mockPost.mockResolvedValue(googleOk({ valid: false, invalidReason: "DUPLICATE" }));
			const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { LP_MODE: "ENFORCE" } });
			await expectRejected(ctx, "INVALID_TOKEN:DUPLICATE", logger);
		});

		it("missing x-recaptcha-platform, same as mobile", async () => {
			const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", platform: null, config: { LP_MODE: "ENFORCE" } });
			await expectRejected(ctx, "INVALID_PLATFORM", logger);
			expect(mockPost).not.toHaveBeenCalled();
		});

		it("unknown platform", async () => {
			const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", platform: "desktop", config: { LP_MODE: "ENFORCE" } });
			await expectRejected(ctx, "INVALID_PLATFORM", logger);
			expect(mockPost).not.toHaveBeenCalled();
		});

		it("android/ios are not accepted on landing page", async () => {
			for (const platform of ["android", "ios"]) {
				jest.clearAllMocks();
				const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", platform, config: { LP_MODE: "ENFORCE" } });
				await expectRejected(ctx, "INVALID_PLATFORM", logger);
			}
			expect(mockPost).not.toHaveBeenCalled();
		});

		it("web site key not configured", async () => {
			SVC_ENV.setEnvForTesting({ ...ENV, RECAPTCHA_SITE_KEY: "" });
			const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { LP_MODE: "ENFORCE" } });
			await expectRejected(ctx, "PLATFORM_NOT_SUPPORTED", logger);
			expect(mockPost).not.toHaveBeenCalled();
		});

		it("token issued for another action", async () => {
			mockPost.mockResolvedValue(googleOk({ action: RECAPTCHA.ACTION.REGISTER }));
			const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { LP_MODE: "ENFORCE" } });
			await expectRejected(ctx, "ACTION_MISMATCH", logger);
		});

		it("score below MIN_SCORE", async () => {
			mockPost.mockResolvedValue(googleOk({}, 0.6));
			const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { LP_MODE: "ENFORCE", LP_MIN_SCORE: "0.7" } });
			await expectRejected(ctx, "LOW_SCORE", logger);
		});

		it("answers in Vietnamese for a browser Accept-Language header", async () => {
			const { ctx } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, config: { LP_MODE: "ENFORCE" }, lang: "vi-VN,vi;q=0.9,en-US;q=0.8" });
			await expect(recaptchaMiddleware(ctx)).rejects.toMatchObject({
				message: "Không xác minh được yêu cầu. Vui lòng thử lại",
			});
		});

		it("answers in English when the request asks for it", async () => {
			const { ctx } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, config: { LP_MODE: "ENFORCE" }, lang: "en" });
			await expect(recaptchaMiddleware(ctx)).rejects.toMatchObject({
				message: "Unable to verify the request. Please try again",
			});
		});
	});

	it("falls back to MIN_SCORE 0.5 when the configured value is out of range", async () => {
		mockPost.mockResolvedValue(googleOk({}, 0.55));
		const { ctx } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { LP_MODE: "ENFORCE", LP_MIN_SCORE: "7" } });
		await expect(recaptchaMiddleware(ctx)).resolves.toBe(ctx);
	});

	it("MONITOR logs a rejection but lets the request through", async () => {
		const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, config: { LP_MODE: "monitor" } });
		await expect(recaptchaMiddleware(ctx)).resolves.toBe(ctx);
		expect(logger.warn.mock.calls[0][0]).toContain("mode=MONITOR");
		expect(logger.warn.mock.calls[0][0]).toContain("outcome=REJECTED");
	});

	describe("fail-open in ENFORCE", () => {
		it("Google timeout", async () => {
			mockPost.mockRejectedValue(Object.assign(new Error("timeout of 3000ms exceeded"), { code: "ECONNABORTED" }));
			const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { LP_MODE: "ENFORCE" } });
			await expect(recaptchaMiddleware(ctx)).resolves.toBe(ctx);
			expect(logger.warn.mock.calls[0][0]).toContain("outcome=UNAVAILABLE|reason=TIMEOUT");
		});

		it("Google HTTP error", async () => {
			mockPost.mockResolvedValue({ status: 503, data: {} });
			const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { LP_MODE: "ENFORCE" } });
			await expect(recaptchaMiddleware(ctx)).resolves.toBe(ctx);
			expect(logger.warn.mock.calls[0][0]).toContain("reason=RECAPTCHA_HTTP_503");
		});

		it("env not configured", async () => {
			SVC_ENV.setEnvForTesting({ ...ENV, RECAPTCHA_API_KEY: "" });
			const { ctx, logger } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { LP_MODE: "ENFORCE" } });
			await expect(recaptchaMiddleware(ctx)).resolves.toBe(ctx);
			expect(logger.warn.mock.calls[0][0]).toContain("reason=NOT_CONFIGURED");
			expect(mockPost).not.toHaveBeenCalled();
		});
	});

	it("caches MODE for 30s instead of calling config-service on every request", async () => {
		const first = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { LP_MODE: "ENFORCE" } });
		await recaptchaMiddleware(first.ctx);
		const second = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { LP_MODE: "ENFORCE" } });
		await recaptchaMiddleware(second.ctx);
		expect(second.call).not.toHaveBeenCalled();
	});
});

describe("landing-page-auth wiring", () => {
	let broker: ServiceBroker;
	const config: Record<string, any> = {};
	const getCustomerAuthByPhone = jest.fn();

	beforeAll(async () => {
		broker = new ServiceBroker({ logger: false });
		broker.createService(AuthServiceV1);
		broker.createService({
			name: "config-service",
			actions: { getKeyByKeyType: (ctx: any) => ({ code: 1, data: { value: config[ctx.params.key] } }) },
		});
		broker.createService({ name: "auth-service", actions: { getCustomerAuthByPhone } });
		await broker.start();
	});

	afterAll(() => broker.stop());

	beforeEach(() => {
		jest.clearAllMocks();
		clearRecaptchaConfigCache();
		SVC_ENV.setEnvForTesting({ ...ENV });
		config.LP_MODE = "ENFORCE";
	});

	it.each([
		["checkPhone", "check_phone"],
		["sendOtp", "send_otp"],
		["register", "register"],
		["signin", "login"],
	])("%s is protected with action %s", (actionName, expected) => {
		const action: any = broker.registry.getActionList({}).find((a: any) => a.name === `v1.landing-page-auth.${actionName}`);
		expect(action.action.recaptcha).toEqual({ action: expected });
	});

	it.each(["verifyOtp", "createPin", "refreshToken", "me", "logout"])("%s is not protected", (actionName) => {
		const action: any = broker.registry.getActionList({}).find((a: any) => a.name === `v1.landing-page-auth.${actionName}`);
		expect(action.action.recaptcha).toBeUndefined();
	});

	it("blocks /check before the handler runs when the token is missing", async () => {
		await expect(
			broker.call("v1.landing-page-auth.checkPhone", { phone: "0900000000" }, { meta: { headers: {} } }),
		).rejects.toMatchObject({ code: 403, type: "ERR_RECAPTCHA" });
		expect(getCustomerAuthByPhone).not.toHaveBeenCalled();
	});
});

describe("onErrorBase - ERR_RECAPTCHA", () => {
	it("returns HTTP 403 with business code 1120 and the localized message", () => {
		const interceptor = new RoutingInterceptor({ logger: { warn: jest.fn(), error: jest.fn() } } as any);
		const res: any = { setHeader: jest.fn(), end: jest.fn(), statusCode: 200 };
		interceptor.onErrorBase({ originalUrl: "/api/v1/auth/signin" }, res, {
			code: 403,
			type: "ERR_RECAPTCHA",
			message: "Không xác minh được yêu cầu. Vui lòng thử lại",
			data: { code: 1120 },
		});
		expect(res.statusCode).toBe(403);
		expect(JSON.parse(res.end.mock.calls[0][0])).toEqual({
			code: 1120,
			message: "Không xác minh được yêu cầu. Vui lòng thử lại",
			type: "ERR_RECAPTCHA",
		});
	});
});
