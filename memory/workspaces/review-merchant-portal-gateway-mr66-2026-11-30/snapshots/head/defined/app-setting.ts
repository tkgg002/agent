import * as RESPONSE_CODES from "./response.code.json";
import MIME_TYPE from "./mime-type";

const LANGUAGE_DEFAULT: string = "vi";

const ROOM = {
	CLIENT_CONNECTING: "clients-connecting"
};

/** reCAPTCHA Enterprise cho các route công khai của Merchant Portal (GP2-5733), cùng cơ chế
 * mobile-auth-gateway (GP2-5572) và landing-page-gateway (GP2-5609).
 * Dùng chung keyType RECAPTCHA_CONFIG trên config-service; key riêng của Merchant Portal
 * (MERCHANT_MODE: OFF|MONITOR|ENFORCE, MERCHANT_MIN_SCORE) để bật độc lập. Chưa có bản ghi thì OFF. */
const RECAPTCHA = {
	CONFIG_KEY_TYPE: "RECAPTCHA_CONFIG",
	CONFIG_KEY_MODE: "MERCHANT_MODE",
	CONFIG_KEY_MIN_SCORE: "MERCHANT_MIN_SCORE",
	CONFIG_TIMEOUT_MS: 2000,
	CONFIG_CACHE_TTL_MS: 30000,
	DEFAULT_MIN_SCORE: 0.5,
	/** timeout gọi Google createAssessment */
	TIMEOUT_MS: 3000,
	TOKEN_HEADER: "x-recaptcha-token",
	PLATFORM_HEADER: "x-recaptcha-platform",
	ERROR_TYPE: "ERR_RECAPTCHA",
	/** Action reCAPTCHA của từng route (`setting.recaptcha.action`) — phải trùng action FE truyền vào
	 * `grecaptcha.enterprise.execute` (1-merchant-portal `RECAPTCHA_ACTION`), lệch là ACTION_MISMATCH.
	 * REGISTER (POST /merchantRegistration) hiện không có FE gọi; vẫn bảo vệ vì là route công khai. */
	ACTION: {
		LOGIN: "login",
		FORGOT_PASSWORD: "forgot_password",
		REGISTER: "register",
		REGISTER_KYC: "register_kyc",
		/** PUT /merchantRegistration/:_id — bổ sung hồ sơ đăng ký (link recheck) */
		UPDATE_REGISTRATION: "update_registration",
		/** POST /merchantRegistration/verifyActiveToken — mở link kích hoạt tài khoản */
		VERIFY_ACTIVE_TOKEN: "verify_active_token",
		/** POST /merchantRegistration/active — đặt mật khẩu kích hoạt tài khoản */
		ACTIVATE_REGISTRATION: "activate_registration",
	},
};

export { LANGUAGE_DEFAULT, RESPONSE_CODES, ROOM, MIME_TYPE, RECAPTCHA };
