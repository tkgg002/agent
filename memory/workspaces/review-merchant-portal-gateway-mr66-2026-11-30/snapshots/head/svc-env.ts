import _ from "lodash";
import { ServiceBroker } from "moleculer";

export const REQUIRED_KEYS = [
	"SERVICE_NAME",
	"PORT",
	"GATEWAY_PATH",
	"PATH_PORTAL",
	"ADAPTER_SOCKET_REDIS_HOST",
	"ADAPTER_SOCKET_REDIS_PORT",
	"ADAPTER_SOCKET_REDIS_AUTH_PASS",
	"ORIGIN",
	"REDIS_HOST",
	"REDIS_PORT",
	"REDIS_PASS",
	"REDIS_DB",
	"INTEGRATE_SERVICE_V1",
	"MAIL_TEMPLATE_PATH",
	"WEB_PORTAL_PUBLIC_DIR",
	"MERCHANT_WITHDRAW_CONFIG_MIN_MAX_KEY",
	"MERCHANT_WITHDRAW_LIMIT_MIN_AMOUNT",
	"MERCHANT_WITHDRAW_LIMIT_MAX_AMOUNT",
	"SUPERSET_USERNAME",
	"SUPERSET_PASSWORD",
	"SUPERSET_DOMAIN",
	"SUPERSET_PROVIDER",

	"INTEGRATE_SERVICE_V1",
	"MERCHANT_SERVICE",
	"AUTH_SERVICE",
	"OAUTH_SERVICE",
	"USER_SERVICE",
	"CUSTOMER_SERVICE",
	"PROFILE_SERVICE",
	"PAYMENT_BILL_SERVICE",
	"PAYMENT_SERVICE",
	"NOTIFICATION_SERVICE",
	"CONFIG_SERVICE",
	"CORE_TRANS_PROXY_SERVICE",
	"CORE_TRANS_PROXY_HISTORY_SERVICE",
	"MOBILE_SERVICE",
	"TICKET_SERVICE",
	"OPEN_BS_SERVICE",
	"COMMON_CONNECTOR_SERVICE",
	"BOOKING_TICKET_SERVICE",
	"SECURED_API_PRIVATE_KEY_PATH",
	"BANK_SERVICE",
	"CENTRALIZED_EXPORT_SERVICE",
	"PARTNER_SERVICE_URL",

	"VAULT_ENDPOINT",
	"VAULT_VERSION",
	"VAULT_ROLE_ID",
	"VAULT_SECRET_ID",
	"VAULT_KV_PATH"
];

interface IEnvironmentField {
	SERVICE_NAME?: string;
	PORT?: string;
	GATEWAY_PATH?: string;
	METRICS_PORT?: string;
	TRACING_HOST?: string;
	TRACING_PORT?: string;
	PATH_PORTAL?: string;
	LOG_PATH?: string;
	ADAPTER_SOCKET_REDIS_HOST?: string;
	ADAPTER_SOCKET_REDIS_PORT?: string;
	ADAPTER_SOCKET_REDIS_AUTH_PASS?: string;
	ORIGIN?: string;
	REDIS_HOST?: string;
	REDIS_PORT?: string;
	REDIS_PASS?: string;
	REDIS_DB?: string;
	MAIL_TEMPLATE_PATH?: string;
	WEB_PORTAL_PUBLIC_DIR?: string;
	MERCHANT_WITHDRAW_CONFIG_MIN_MAX_KEY?: string;
	MERCHANT_WITHDRAW_LIMIT_MIN_AMOUNT?: string;
	MERCHANT_WITHDRAW_LIMIT_MAX_AMOUNT?: string;
	SUPERSET_USERNAME?: string;
	SUPERSET_PASSWORD?: string;
	SUPERSET_DOMAIN?: string;
	SUPERSET_PROVIDER?: string;

	INTEGRATE_SERVICE_V1?: string;
	MERCHANT_SERVICE?: string;
	AUTH_SERVICE?: string;
	OAUTH_SERVICE?: string;
	USER_SERVICE?: string;
	CUSTOMER_SERVICE?: string;
	PROFILE_SERVICE?: string;
	PAYMENT_BILL_SERVICE?: string;
	PAYMENT_SERVICE?: string;
	NOTIFICATION_SERVICE?: string;
	CONFIG_SERVICE?: string;
	CORE_TRANS_PROXY_SERVICE?: string;
	CORE_TRANS_PROXY_HISTORY_SERVICE?: string;
	MOBILE_SERVICE?: string;
	TICKET_SERVICE?: string;
	OPEN_BS_SERVICE?: string;
	DATA_VIEW_SERVICE?: string;
	COMMON_CONNECTOR_SERVICE?: string;
	BOOKING_TICKET_SERVICE?: string;
	SECURED_API_PRIVATE_KEY_PATH?: string;
	BANK_SERVICE?: string;
	CENTRALIZED_EXPORT_SERVICE?: string;
	PARTNER_SERVICE_URL?: string;

	RULE_SERVICE?: string;
	TRANS_HIS_V2_HTTP_URL?: string;
	TRANS_HIS_V2_HTTP_TIMEOUT_MS?: string;

	AUTO_RECONCILE_SERVICE?: string;

	/** reCAPTCHA Enterprise (GP2-5733); RECAPTCHA_API_KEY là secret (Vault / Kubernetes secret). Thiếu PROJECT_ID/API_KEY thì middleware cho qua (NOT_CONFIGURED). */
	RECAPTCHA_PROJECT_ID?: string;
	RECAPTCHA_API_KEY?: string;
	RECAPTCHA_SITE_KEY?: string;

	VAULT_ENDPOINT?: string;
	VAULT_VERSION?: string;
	VAULT_ROLE_ID?: string;
	VAULT_SECRET_ID?: string;
	VAULT_KV_PATH?: string;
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
		if (_.isEmpty(envServices)) {
			console.log("Load Env Service From Broker.EnvServices");
			envServices = broker.envServices ? broker.envServices[serviceName] : null;
		}
		if (_.isEmpty(envServices)) {
			console.log("Load Env Service From Process.Env");
			envServices = JSON.parse(JSON.stringify(process.env));
		}
		Object.keys(envServices).forEach(item => {
			SVC_ENV.set(item, envServices[item] || "");
		});
	}
};
