import * as RESPONSE_CODES from "./response.code.json";
import MIME_TYPE from "./mime-type";

const LANGUAGE_DEFAULT: string = "vi";
const DEFAULT_EXPIRE_TIME = 60 * 15; // 15 minutes in second;
const MIN_EXPIRE_TIME = 60 * 5; // 5 minutes in second;
const MAX_EXPIRE_TIME = 60 * 60 * 24; // 1 day in second;
/** Khoá rule OTP trong collection `otp-rules` của mobile-service.
 * Landing page dùng chung khoá với app nên thừa hưởng nguyên rule OTP của UMS. */
const OTP_ACTION = {
	SIGNIN: "mobile-signin",
};

const MINIAPP = {
	TOKEN_STASH_PATH: "/api/v1/miniapp/init/token-stash",
	CHANNEL: "landing",
	PLATFORM: "web",
	REQUEST_TIMEOUT_MS: 10000,
};

/** Consent cho Landing Page. CONFIG_KEY/CONFIG_KEY_TYPE phải khớp bản ghi
 * `system-settings` do Admin tạo trên config-service, nếu không `/consent/config`
 * trả data rỗng. POLICY_NOT_FOUND_CODE là mã riêng của config-service cho policy
 * không tồn tại - gateway coi là null chứ không phải lỗi. */
const CONSENT = {
	CONFIG_KEY: "LP_CONSENT_CONFIG",
	CONFIG_KEY_TYPE: "LP_CONSENT",
	POLICY_NOT_FOUND_CODE: 1900,
	MAX_POLICY_IDS: 20,
	MAX_FILTER_ITEMS: 20,
	MAX_STRING_LENGTH: 100,
	MAX_PAGE_SIZE: 100,
};

/** reCAPTCHA Enterprise cho các route auth công khai (GP2-5609), cùng cơ chế mobile-auth-gateway (GP2-5572).
 * Dùng chung keyType RECAPTCHA_CONFIG với mobile trên config-service; key riêng của Landing Page
 * (LP_MODE: OFF|MONITOR|ENFORCE, LP_MIN_SCORE) để bật độc lập với app. Chưa có bản ghi thì OFF. */
const RECAPTCHA = {
	CONFIG_KEY_TYPE: "RECAPTCHA_CONFIG",
	CONFIG_KEY_MODE: "LP_MODE",
	CONFIG_KEY_MIN_SCORE: "LP_MIN_SCORE",
	CONFIG_TIMEOUT_MS: 2000,
	CONFIG_CACHE_TTL_MS: 30000,
	DEFAULT_MIN_SCORE: 0.5,
	/** timeout gọi Google createAssessment */
	TIMEOUT_MS: 3000,
	/** Action reCAPTCHA của từng route (`setting.recaptcha.action`) — phải trùng action FE truyền vào
	 * `grecaptcha.enterprise.execute` (goopay-landing-page `RecaptchaAction`), lệch là ACTION_MISMATCH. */
	ACTION: {
		CHECK_PHONE: "check_phone",
		SEND_OTP: "send_otp",
		REGISTER: "register",
		LOGIN: "login",
	},
};

const TOKEN_AUTHENTICATE_TYPE = 1;
const API_KEY_AUTHENTICATE_TYPE = 2;

/** Services this gateway depends on, reported via the moleculer_required_service_up metric */
const REQUIRED_SERVICES = [
	{
		name: "auth-service",
	},
	{
		name: "config-service",
	},
	{
		name: "app-permission-service",
	},
	{
		name: "mobile-service",
	},
	{
		name: "customer-service",
	},
	{
		name: "loyalty-goopay-service",
	},
	{
		name: "core-trans-proxy-service",
	},
];

const TRACKING_IGNORE_FIELDS = [
	"token", "qrCode", "data.qrCode", "password", "confirmPassword",
	"newPassword", "verifyPassword", "linkedId", "otp", "confirmOtp", "confirmOTP", "linkedId",
	"data.password", "data.confirmPassword", "data.otp", "data.confirmOTP", "data.confirmOtp",
	"data.token", "data.linkedId", "data.newPassword", "data.verifyPassword"
];

export {
	LANGUAGE_DEFAULT,
	RESPONSE_CODES,
	MIME_TYPE,
	DEFAULT_EXPIRE_TIME,
	MAX_EXPIRE_TIME,
	MIN_EXPIRE_TIME,
	TOKEN_AUTHENTICATE_TYPE,
	API_KEY_AUTHENTICATE_TYPE,
	REQUIRED_SERVICES,
	TRACKING_IGNORE_FIELDS,
	OTP_ACTION,
	MINIAPP,
	CONSENT,
	RECAPTCHA,
};

