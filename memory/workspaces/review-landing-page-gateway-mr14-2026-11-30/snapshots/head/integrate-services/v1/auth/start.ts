import { Service, ServiceBroker } from "moleculer";

import {
	processMappingMiddleware,
	processRequestLanguageMiddleware,
	processResponseLanguageMiddleware,
	authenticateLandingPageMiddleware,
	recaptchaMiddleware
} from "../../../middlewares";

import { RestRoute } from "../../../mixins/rest-route.mixin";

import {
	ActionAuthCheckPhone,
	ActionAuthSendOtp,
	ActionAuthVerifyOtp,
	ActionAuthRegister,
	ActionAuthCreatePin,
	ActionAuthSignin,
	ActionAuthRefreshToken,
	ActionAuthMe,
	ActionAuthLogout,
} from "./index";

/** KHÔNG đặt tên là "auth": pg-openapi-gateway đã có service `v1.auth` trên cùng
 * namespace GOOPAY-CORE. Moleculer coi hai service trùng name+version là bản sao của
 * nhau, nên định nghĩa của service lên trước sẽ chiếm chỗ và action của service kia
 * không bao giờ xuất hiện. */
const ServiceName = "landing-page-auth";

class AuthServiceV1 extends Service {

	public constructor(broker: ServiceBroker) {
		super(broker);

		this.broker = broker;

		this.parseServiceSchema({
			name: `${ServiceName}`,
			version: 1,

			/** Tên service đổi nhưng đường dẫn công khai giữ nguyên /api/v1/auth/... */
			settings: {
				rest: "/v1/auth",
			},
			hooks: {
				before: {
					"*": [authenticateLandingPageMiddleware, recaptchaMiddleware, processRequestLanguageMiddleware]
				},
				after: {
					"*": [processMappingMiddleware, processResponseLanguageMiddleware]
				}
			},

			mixins: [
				RestRoute("POST", "/check", "checkPhone", ActionAuthCheckPhone),
				RestRoute("POST", "/otp/send", "sendOtp", ActionAuthSendOtp),
				RestRoute("POST", "/otp/verify", "verifyOtp", ActionAuthVerifyOtp),
				RestRoute("POST", "/register", "register", ActionAuthRegister),
				RestRoute("POST", "/pin/create", "createPin", ActionAuthCreatePin),
				RestRoute("POST", "/signin", "signin", ActionAuthSignin),
				RestRoute("POST", "/refresh", "refreshToken", ActionAuthRefreshToken),
				RestRoute("GET", "/me", "me", ActionAuthMe),
				RestRoute("POST", "/logout", "logout", ActionAuthLogout),
			],

			meta: {
				scalable: true,
			},

			dependencies: [],

			actions: {},

			methods: {},

			events: {},

			created: this.serviceCreated,

			started: this.serviceStarted,

			stopped: this.serviceStopped,
		});
	}

	private serviceCreated() {
		this.logger.info(`${ServiceName} created`);
	}

	private serviceStarted(): Promise<void> {
		this.logger.info(`${ServiceName} started`);

		return;
	}

	private serviceStopped(): Promise<void> {
		this.logger.info(`${ServiceName} stopped`);

		return;
	}
}

export = AuthServiceV1;
