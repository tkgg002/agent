const TOKEN_AUTHENTICATE_TYPE = 1;
const API_KEY_AUTHENTICATE_TYPE = 2;
const ErrAcquireLock = Error("Failed to acqiure lock");

export const DB_LIST = [
	{ alias: "default", type: "mongo", uriEnvKey: "MONGO_URI", poolSizeEnvKey: "MONGO_POOLSIZE" },
	{ alias: "payment-bill", type: "mongo", uriEnvKey: "PAYMENT_BILL_MONGO_URI", poolSizeEnvKey: "PAYMENT_BILL_MONGO_POOLSIZE" },
	{ alias: "payment", type: "mongo", uriEnvKey: "PAYMENT_MONGO_URI", poolSizeEnvKey: "PAYMENT_MONGO_POOLSIZE" },
	{
		alias: "trans-his",
		type: "mongo",
		uriEnvKey: "TRANS_HIS_MONGO_URI",
		poolSizeEnvKey: "TRANS_HIS_MONGO_POOLSIZE"
	},
	{ alias: "notification", type: "mongo", uriEnvKey: "NOTIFICATION_MONGO_URI", poolSizeEnvKey: "NOTIFICATION_MONGO_POOLSIZE" },
	{ alias: "profile", type: "mongo", uriEnvKey: "PROFILE_MONGO_URI", poolSizeEnvKey: "PROFILE_MONGO_POOLSIZE" },
	{ alias: "customer", type: "mongo", uriEnvKey: "CUSTOMER_MONGO_URI", poolSizeEnvKey: "CUSTOMER_MONGO_POOLSIZE" },
	{ alias: "promotion", type: "mongo", uriEnvKey: "PROMOTION_MONGO_URI", poolSizeEnvKey: "PROMOTION_MONGO_POOLSIZE" },
	{ alias: "booking-ticket", type: "mongo", uriEnvKey: "BOOKING_TICKET_MONGO_URI", poolSizeEnvKey: "BOOKING_TICKET_MONGO_POOLSIZE" },
	{ alias: "disbursement", type: "mongo", uriEnvKey: "DISBURSEMENT_MONGO_URI", poolSizeEnvKey: "DISBURSEMENT_MONGO_POOLSIZE" },
	{ alias: "config", type: "mongo", uriEnvKey: "CONFIG_MONGO_URI", poolSizeEnvKey: "CONFIG_MONGO_POOLSIZE" },
	{ alias: "merchant", type: "mongo", uriEnvKey: "MERCHANT_MONGO_URI", poolSizeEnvKey: "MERCHANT_MONGO_POOLSIZE" },
	{ alias: "ticket", type: "mongo", uriEnvKey: "TICKET_MONGO_URI", poolSizeEnvKey: "TICKET_MONGO_POOLSIZE" },
	{ alias: "core-trans-proxy", type: "mongo", uriEnvKey: "CORE_TRANS_PROXY_MONGO_URI", poolSizeEnvKey: "CORE_TRANS_PROXY_MONGO_POOLSIZE" },
	{
		alias: "reconcile",
		type: "mariadb",
		hostEnvKey: "RECONCILE_MARIADB_HOST",
		portEnvKey: "RECONCILE_MARIADB_PORT",
		dbEnvKey: "RECONCILE_MARIADB_DB",
		userEnvKey: "RECONCILE_MARIADB_USER",
		passEnvKey: "RECONCILE_MARIADB_PASS",
		poolSizeEnvKey: "RECONCILE_MARIADB_POOLSIZE"
	},
	{
		alias: "trans-his-pg",
		type: "postgres",
		hostEnvKey: "TRANS_HIS_PG_HOST",
		portEnvKey: "TRANS_HIS_PG_PORT",
		dbEnvKey: "TRANS_HIS_PG_DB",
		userEnvKey: "TRANS_HIS_PG_USER",
		passEnvKey: "TRANS_HIS_PG_PASS",
		poolSizeEnvKey: "TRANS_HIS_PG_POOLSIZE"
	}
];

const DB_COLLECTION = {
	BOOKING_TICKET__ORDER: "orders",
	CONFIG__BUSINESS_LINE: "business-lines",
	CONFIG__CONSENT_POLICY: "consent-policies",
	CONFIG__SYSTEM_SETTING: "system-settings",
	CORE_TRANS_PROXY__WALLET_ADJUSTMENT: "wallet-adjustments",
	CUSTOMER__CUSTOMER: "customers",
	DEFAULT__EXPORT_JOB: "export-jobs",
	DISBURSEMENT__TICKET: "tickets",
	DISBURSEMENT__TRANS_HIS: "trans_his",
	DISBURSEMENT__UNIT: "units",
	MERCHANT__MERCHANT: "merchants",
	MERCHANT__MERCHANT_ONBOARDING: "merchant-onboardings",
	MERCHANT__MERCHANT_RECONCILE: "merchant-reconciles",
	MERCHANT__MERCHANT_REGISTRATION: "merchant-registrations",
	MERCHANT__MERCHANT_HISTORY: "merchants-histories",
	MERCHANT__MERCHANT_BANK_ACCOUNT: "merchant-bankaccount",
	MERCHANT__PAYOUT_REQUEST: "payout-requests",
	NOTIFICATION__NOTIFICATION: "notifications",
	NOTIFICATION__ID_EXPIRED_NOTI_LOG: "id-expired-notification-log",
	PAYMENT_BILL__PAYMENT_BILL: "payment-bills",
	PAYMENT_BILL__PAYMENT_BILL_DOCUMENT: "payment-bill-documents",
	PAYMENT_BILL__REFUND_REQUEST: "refund-requests",
	PAYMENT__PAYMENT: "payments",
	PROFILE__PROFILE: "profiles",
	PROFILE__ID_EXPIRED: "id-expired",
	PROMOTION__CAMPAIGN: "campaigns",
	PROMOTION__PROMOTION_LAUNCHING_SERIES: "promotion-launching-series",
	RECONCILE__CENTRALIZED_RECONCILIATION: "centralized_reconciliation",
	TICKET__TICKET_CATEGORIES: "ticket-categories",
	TICKET__TICKET_HISTORY: "ticket-history",
	TRANS_HIS__TRANS_HIS: "trans-his",
	TRANS_HIS_PG__TRANSACTION_HISTORY: "public.transaction_history",
	TRANS_HIS_PG__TRANSACTION_HISTORY_PAYLOAD: "public.transaction_history_payload"
};

export const STATUS_LIST = [
	{
		value: "INITIAL",
		label: {
			vi: "Khởi tạo",
			en: "Initial"
		}
	},
	{
		value: "PROCESSING",
		label: {
			vi: "Đang xử lý",
			en: "Processing"
		}
	},
	{
		value: "SUCCESS",
		label: {
			vi: "Thành công",
			en: "Success"
		}
	},
	{
		value: "FAILED",
		label: {
			vi: "Thất bại",
			en: "Failed"
		}
	}
];

const API_TYPE = {
	TOKEN: "TOKEN",
	REDIRECT: "REDIRECT"
};


const LANGUAGE_DEFAULT: string = "vi";

const TIME_TYPE: any = {
	HOURS: "%Y-%m-%d %H",
	DATE: "%Y-%m-%d",
	MONTH: "%Y-%m",
	YEAR: "%Y"
};

const TRACKING_IGNORE_FIELDS = [
	"password", "data.qrCode", "data.qrData", "token", "payToken", "tmsToken"
];

export {
	API_TYPE,
	DB_COLLECTION,
	LANGUAGE_DEFAULT,
	TIME_TYPE,
	TRACKING_IGNORE_FIELDS,
	TOKEN_AUTHENTICATE_TYPE,
	API_KEY_AUTHENTICATE_TYPE,
	ErrAcquireLock
};
