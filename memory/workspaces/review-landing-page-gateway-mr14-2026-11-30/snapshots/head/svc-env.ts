import isEmpty from "lodash/isEmpty";
import { ServiceBroker } from "moleculer";

export const REQUIRED_KEYS = [
	"SERVICE_NAME",
	"PORT",

	"AUTH_SERVICE",
	"MOBILE_SERVICE",
	"CUSTOMER_SERVICE",
	"CONFIG_SERVICE",
	"CORE_TRANS_PROXY_SERVICE",
	"MINIAPP_CORE_URL",
	"MINIAPP_CLIENT_ID",
	"METRICS_PORT",
	"TRACING_ENDPOINT",
];

interface IEnvironmentField {
	SERVICE_NAME?: string;
	PORT?: string;

	REDIS_HOST?: string;
	REDIS_PORT?: string;
	REDIS_PASS?: string;
	REDIS_DB?: string;

	AUTH_SERVICE?: string;
	APP_PERMISSION_SERVICE?: string;
	MOBILE_SERVICE?: string;
	CUSTOMER_SERVICE?: string;
	CONFIG_SERVICE?: string;
	CORE_TRANS_PROXY_SERVICE?: string;
	NOTIFICATION_SERVICE?: string;

	MINIAPP_CORE_URL?: string;
	MINIAPP_CLIENT_ID?: string;

	LOYALTY_GOOPAY_SERVICE?: string;

	/** reCAPTCHA Enterprise; RECAPTCHA_API_KEY là secret, inject qua Kubernetes secret của pod (như MINIAPP_CLIENT_ID). Thiếu PROJECT_ID/API_KEY thì middleware cho qua (NOT_CONFIGURED). */
	RECAPTCHA_PROJECT_ID?: string;
	RECAPTCHA_API_KEY?: string;
	RECAPTCHA_SITE_KEY?: string;

	METRICS_PORT?: string;
	TRACING_ENDPOINT?: string;
}

export class SVC_ENV {
	public static _env: any = {};

	public static setEnvForTesting(env: any): void {
		this._env = env;
	}

	public static set(key: string, val: any): void {
		this._env[key] = val;
	}

	public static get(): IEnvironmentField {
		return this._env;
	}

	public static setEnvironmentsFromEnv(broker: ServiceBroker, serviceName: string) {
		let envServices = broker.services.find(x => x.name === serviceName)?.settings?.envServices;
		if (isEmpty(envServices)) {
			envServices = broker.envServices ? broker.envServices[serviceName] : {};
		}
		const mergedEnv = { ...JSON.parse(JSON.stringify(process.env)), ...envServices };
		Object.keys(mergedEnv).forEach(item => {
			SVC_ENV.set(item, mergedEnv[item] || "");
		});
	}

	public static checkMissingEnvVariable(): boolean {
		const missingKeys = REQUIRED_KEYS.filter(key => !this._env[key]);
		missingKeys.forEach(key => console.log("MIS_ENV_KEY: " + key));
		return missingKeys.length > 0;
	}
};
