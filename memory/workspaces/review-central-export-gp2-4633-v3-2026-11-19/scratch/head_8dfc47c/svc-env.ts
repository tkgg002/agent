// eslint-disable-next-line no-underscore-dangle
import { ServiceBroker } from "moleculer";
import _ from "lodash";

interface IEnvironmentField {
	SERVICE_NAME?: string;
	PORT?: string;

	NAMESPACE?: string;
	NATS?: string;

	REDIS_HOST?: string;
	REDIS_PORT?: string;
	REDIS_PASS?: string;
	REDIS_DB?: string;

	REDIS_SENTINEL_HOSTS?: string;
	REDIS_SENTINEL_MASTER_NAME?: string;
	REDIS_SENTINEL_PASSWORD?: string;

	METRICS?: string;
	METRICS_PROMETHEUS_ENABLED?: string;
	METRICS_PROMETHEUS_PATH?: string;

	VAULT_ENDPOINT?: string;
	VAULT_VERSION?: string;
	VAULT_ROLE_ID?: string;
	VAULT_SECRET_ID?: string;
	VAULT_KV_PATH?: string;

	PAYMENT_BILL_MONGO_URI?: string;
	PAYMENT_BILL_MONGO_POOLSIZE?: number;

	PAYMENT_MONGO_URI?: string;
	PAYMENT_MONGO_POOLSIZE?: number;

	MONGO_URI?: string;
	MONGO_POOLSIZE?: number;

	TRANS_HIS_MONGO_URI?: string;
	TRANS_HIS_MONGO_POOLSIZE?: number;

	NOTIFICATION_MONGO_URI?: string;
	NOTIFICATION_MONGO_POOLSIZE?: number;

	CUSTOMER_MONGO_URI?: string;
	CUSTOMER_MONGO_POOLSIZE?: number;

	PROFILE_MONGO_URI?: string;
	PROFILE_MONGO_POOLSIZE?: number;

	PROMOTION_MONGO_URI?: string;
	PROMOTION_MONGO_POOLSIZE?: number;

	BOOKING_TICKET_MONGO_URI?: string;
	BOOKING_TICKET_MONGO_POOLSIZE?: number;

	DISBURSEMENT_MONGO_URI?: string;
	DISBURSEMENT_MONGO_POOLSIZE?: number;

	CONFIG_MONGO_URI?: string;
	CONFIG_MONGO_POOLSIZE?: number;

	TICKET_MONGO_URI?: string;
	TICKET_MONGO_POOLSIZE?: number;

	MERCHANT_MONGO_URI?: string;
	MERCHANT_MONGO_POOLSIZE?: number;

	CORE_TRANS_PROXY_MONGO_URI?: string;
	CORE_TRANS_PROXY_MONGO_POOLSIZE?: number;

	RECONCILE_MARIADB_HOST?: string;
	RECONCILE_MARIADB_PORT?: number;
	RECONCILE_MARIADB_DB?: string;
	RECONCILE_MARIADB_USER?: string;
	RECONCILE_MARIADB_PASS?: string;
	RECONCILE_MARIADB_POOLSIZE?: number;

	TRANS_HIS_EXPORT_SOURCE?: string;
	TRANS_HIS_PG_HOST?: string;
	TRANS_HIS_PG_PORT?: number;
	TRANS_HIS_PG_DB?: string;
	TRANS_HIS_PG_USER?: string;
	TRANS_HIS_PG_PASS?: string;
	TRANS_HIS_PG_POOLSIZE?: number;

	TEMP_PATH?: string;
	EXPORT_STORAGE_PATH?: string;
	SYSTEM_WALLET_ADJUSTMENT_TYPE_CONFIG_KEY_TYPE?: string;
	CHUNK_SIZE?: number;
	EXPORT_WORKER_CONCURRENCY?: number;
	STORAGE_GATEWAY?: string;
}
interface Environment {
	setEnvironments(broker: ServiceBroker, serviceName: string): Promise<void>;
	set(key: string, val: any): void;
	get(): IEnvironmentField;
}

export const REQUIRED_KEYS = [
	"SERVICE_NAME",
	"PORT",

	"NAMESPACE",
	"NATS",

	"METRICS",
	"METRICS_PROMETHEUS_ENABLED",
	"METRICS_PROMETHEUS_PATH",

	"REDIS_HOST",
	"REDIS_PORT",
	"REDIS_DB",

	"REDIS_SENTINEL_HOSTS",
	"REDIS_SENTINEL_MASTER_NAME",
	"REDIS_SENTINEL_PASSWORD",

	"MONGO_URI",
	"MONGO_POOLSIZE",

	"PAYMENT_MONGO_URI",
	"PAYMENT_MONGO_POOLSIZE",

	"PAYMENT_BILL_MONGO_URI",
	"PAYMENT_BILL_MONGO_POOLSIZE",

	"TRANS_HIS_MONGO_URI",
	"TRANS_HIS_MONGO_POOLSIZE",

	"NOTIFICATION_MONGO_URI",
	"NOTIFICATION_MONGO_POOLSIZE",

	"CUSTOMER_MONGO_URI",
	"CUSTOMER_MONGO_POOLSIZE",

	"PROFILE_MONGO_URI",
	"PROFILE_MONGO_POOLSIZE",

	"PROMOTION_MONGO_URI",
	"PROMOTION_MONGO_POOLSIZE",

	"BOOKING_TICKET_MONGO_URI",
	"BOOKING_TICKET_MONGO_POOLSIZE",

	"DISBURSEMENT_MONGO_URI",
	"DISBURSEMENT_MONGO_POOLSIZE",

	"CONFIG_MONGO_URI",
	"CONFIG_MONGO_POOLSIZE",

	"TICKET_MONGO_URI",
	"TICKET_MONGO_POOLSIZE",

	"MERCHANT_MONGO_URI",
	"MERCHANT_MONGO_POOLSIZE",

	"CORE_TRANS_PROXY_MONGO_URI",
	"CORE_TRANS_PROXY_MONGO_POOLSIZE",

	"RECONCILE_MARIADB_HOST",
	"RECONCILE_MARIADB_PORT",
	"RECONCILE_MARIADB_DB",
	"RECONCILE_MARIADB_USER",
	"RECONCILE_MARIADB_PASS",
	"RECONCILE_MARIADB_POOLSIZE",

	"EXPORT_STORAGE_PATH"
];

export const _env: IEnvironmentField = {};

export const SVC_ENV: Environment = {
	set(key: string, val: any): object {
		_env[key] = val;
		return _env[key];
	},
	get(): IEnvironmentField {
		return _env;
	},
	setEnvironments(broker: ServiceBroker, serviceName: string) {
		let envServices = JSON.parse(JSON.stringify(process.env));

		const brokerEnv = broker.envServices ? broker.envServices[serviceName] : null;
		if (brokerEnv && !_.isEmpty(brokerEnv)) {
			envServices = { ...envServices, ...brokerEnv };
		}

		const serviceEnv = broker.services.find(x => x.name === serviceName)?.settings?.envServices;
		if (serviceEnv && !_.isEmpty(serviceEnv)) {
			envServices = { ...envServices, ...serviceEnv };
		}

		Object.keys(envServices).forEach(key => {
			SVC_ENV.set(key, envServices[key] || "");
		});
		return Promise.resolve();
	}
};
