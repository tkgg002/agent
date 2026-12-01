export const PAYMENT_STATUS_LIST = [
	{
		value: "NOT_PAID",
		label: {
			vi: "Chưa thanh toán",
			en: "Unpaid"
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
		value: "PAID",
		label: {
			vi: "Thành công",
			en: "Success"
		}
	},
	{
		value: "CANCELED",
		label: {
			vi: "Hủy bỏ",
			en: "Canceled"
		}
	},
	{
		value: "EXPIRED",
		label: {
			vi: "Đã hết hạn",
			en: "Expired"
		}
	}
];

export const CHANNELID_LIST = [
	{
		value: "WALLET",
		label: {
			vi: "Ví Goopay",
			en: "Goopay wallet"
		}
	},
	{
		value: "GOOPAY_WALLET",
		label: {
			vi: "Ví Goopay",
			en: "Goopay wallet"
		}
	},
	{
		value: "NAPAS_CARD",
		label: {
			vi: "ATM nội địa",
			en: "Domestic card"
		}
	},
	{
		value: "CREDIT_CARD",
		label: {
			vi: "Thẻ quốc tế",
			en: "International card"
		}
	},
	{
		value: "VIET_QR",
		label: {
			vi: "Chuyển khoản ngân hàng",
			en: "Bank transfer"
		}
	},
	{
		value: "BANK_TRANSFER",
		label: {
			vi: "Chuyển khoản ngân hàng",
			en: "Bank transfer"
		}
	},
	{
		value: "ATM",
		label: {
			vi: "Thẻ ATM nội địa",
			en: "ATM Card"
		}
	}
];

export const DEFAULT_EXPIRE_TIME = 1440; // 1440p = 24h = 1ngay

export const DEFAULT_PAYMENT_METHOD = ["NAPAS_CARD", "WALLET", "VIET_QR", "CREDIT_CARD", "INSTALLMENT"];

export const PAYMENT_CHANNELS = [
	{
		value: null,
		label: {
			vi: "--",
			en: "--"
		}
	},
	{
		value: "WALLET",
		label: {
			vi: "Ví Goopay",
			en: "Goopay wallet"
		}
	},
	{
		value: "NAPAS_CARD",
		label: {
			vi: "Thẻ ATM nội địa",
			en: "ATM card"
		}
	},
	{
		value: "CREDIT_CARD",
		label: {
			vi: "Thẻ quốc tế",
			en: "Visa/Master card"
		}
	},
	{
		value: "VIET_QR",
		label: {
			vi: "Chuyển khoản ngân hàng",
			en: "Bank transfer"
		}
	}
];

export const PAYMENT_CONNECTORS = [
	{
		value: null,
		label: {
			vi: "--",
			en: "--"
		}
	},
	{
		value: "napas",
		label: {
			vi: "Napas",
			en: "Napas"
		}
	},
	{
		value: "sacombank",
		label: {
			vi: "Sacombank",
			en: "Sacombank"
		}
	},
	{
		value: "mbbank",
		label: {
			vi: "MBBank",
			en: "MBBank"
		}
	},
	{
		value: "mpgs",
		label: {
			vi: "MPGS (VPBank)",
			en: "MPGS (VPBank)"
		}
	},
	{
		value: "cybersource",
		label: {
			vi: "CYBS (VPBank)",
			en: "CYBS (VPBank)"
		}
	},
	{
		value: "vietcombank",
		label: {
			vi: "CYBS (Vietcombank)",
			en: "CYBS (Vietcombank)"
		}
	},
	{
		value: "wooribank",
		label: {
			vi: "Wooribank",
			en: "Wooribank"
		}
	},
	{
		value: "vietinbank",
		label: {
			vi: "Vietinbank",
			en: "Vietinbank"
		}
	},
	{
		value: "banvietbank",
		label: {
			vi: "Banvietbank",
			en: "Banvietbank"
		}
	}
];

export const MAX_DAYS_EXPORT = 31;
export const MAX_DAYS_EXPORT_60 = 60;
export const MAX_YEAR_DAYS_EXPORT = 365;

export const MERCHANT_TYPE = {
	PUBLIC_SERVICE: { vi: "Dịch vụ công", en: "Public service" },
	REGULAR_SERVICE: { vi: "Dịch vụ thường", en: "Regular service" },
	SPECIAL_SERVICE: { vi: "Dịch vụ đặc thù", en: "Special service" }
};

export const PAYMENT_BILL_STATE = {
	NOT_PAID: "NOT_PAID",
	PAID: "PAID",
	EXPIRED: "EXPIRED",
	CLOSED: "CLOSED",
	CANCELED: "CANCELED",
	REFUNDED: "REFUNDED",
	PROCESSING: "PROCESSING",
	HOLDING: "HOLDING"
};

export const PAYMENT_STATE = {
	PROCESSING: "PROCESSING",
	SUCCESS: "SUCCESS",
	FAILED: "FAILED"
};

export const PAYMENT_BILL_EVENT_ACTIONS: any = {
	SEND_PAYMENT_REQUEST: "SEND_PAYMENT_REQUEST",
	RESPONSE_PAYMENT_REQUEST: "RESPONSE_PAYMENT_REQUEST",
	CANCEL_PAYMENT_BILL: "CANCEL_PAYMENT_BILL",
	RESPONSE_CANCEL_PAYMENT_BILL: "RESPONSE_CANCEL_PAYMENT_BILL",
	EXPIRE_PAYMENT_BILL: "EXPIRE_PAYMENT_BILL",
	RESPONSE_EXPIRE_PAYMENT_BILL: "RESPONSE_EXPIRE_PAYMENT_BILL",
	SUBMIT_PAYMENT_INFO: "SUBMIT_PAYMENT_INFO",
	RESPONSE_PAYMENT_INFO: "RESPONSE_PAYMENT_INFO",
	SUBMIT_CONFIRM_OTP: "SUBMIT_CONFIRM_OTP",
	RESPONSE_CONFIRM_OTP: "RESPONSE_CONFIRM_OTP",
	EMIT_PAYMENT_CONFIRMED_EVENT: "EMIT_PAYMENT_CONFIRMED_EVENT"
};

export const PAYMENT_BILL_EVENT_PARTICIPANTS: any = {
	MERCHANT_WEBSITE: "MERCHANT_WEBSITE",
	PAYMENT_GATEWAY_WEBSITE: "PAYMENT_GATEWAY_WEBSITE",
	PAYMENT_SERVICE: "PAYMENT_SERVICE",
	PAYMENT_BILL_SERVICE: "PAYMENT_BILL_SERVICE",
	BANK: "BANK",
	ALL: "ALL"
};

export const CREATE_PAYMENT_BILL_REQUIRED_FIELDS = [
	"mid",
	"currency",
	"locale",
	"version",
	"requestType",
	"amount",
	"requestId",
	"orderId",
	"orderInfo"
];

export const CHECK_PAYMENT_BILL_STATUS_FIELDS: any = [
	"mid",
	"version",
	"requestType",
	"requestId"
];

export const CANCEL_PAYMENT_BILL_FIELDS: any = [
	"mid",
	"version",
	"requestType",
	"requestId",
	"orderId",
	"amount"
];


export const CHANNEL_ID = {
	WALLET: "WALLET",
	NAPAS_CARD: "NAPAS_CARD",
	CREDIT_CARD: "CREDIT_CARD",
	VIET_QR: "VIET_QR",
	INSTALLMENT: "INSTALLMENT"
};

export const REFUND_REQUEST_STATE = {
	PENDING: "PENDING",
	PROCESSING: "PROCESSING",
	APPROVED: "APPROVED",
	REJECTED: "REJECTED"
};

export const REFUND_REQUEST_PROCESS_STATE = {
	PROCESSING: "PROCESSING",
	SUCCESS: "SUCCESS",
	FAILED: "FAILED"
};

export const REFUND_REQUEST_STATE_MEANING = {
	PENDING: {
		vi: "Chờ duyệt",
		en: "Pending"
	}, // đang xử lý.
	REJECTED: {
		vi: "Từ chối",
		en: "Rejected"
	}, // Từ chối duyệt.
	APPROVED: {
		vi: "Đã duyệt",
		en: "Approved"
	} // Duyệt.
};

export const FRAUD_TRANS_TYPE = {
	PAYMENT_GW: "PAYMENT_GW",
	REFUND: "REFUND"
};

export const VELOCITY_STATE = {
	PRE_PROCESSING: "PRE_PROCESSING",
	POST_PROCESSING: "POST_PROCESSING"
};

export const BILL_HOLDING = {
	COMMAND: {
		AUTHORIZE: "AUTHORIZE",
		CAPTURE: "CAPTURE",
		REVERT: "REVERT",
		INCRE_AUTHORIZE: "INCRE_AUTHORIZE",
		PAY: "PAY"
	},
	STEP: {
		WATING: "WATING", // default khi tạo bill
		AUTHORIZED: "AUTHORIZED", // khi nhận được event thanh toán thành công(reqCommand: AUTHORIZE)
		CAPTURED: "CAPTURED", // khi nhận được event thanh toán thành công(reqCommand: CAPTURE)
		REVERTED: "REVERTED", // khi nhận được event revert thanh toán thành công(reqCommand: REVERT)
		INCRE_AUTHORIZED: "INCRE_AUTHORIZED" // khi nhận được event increase authorize thành công (reqCommand: INCRE_AUTHORIZE)
	},
	STATUS: {
		SUCCESS: "SUCCESS",
		FAILED: "FAILED"
	},
	POSPAYSTEP: {
		AUTHORIZED: "AUTHORIZED",
		CAPTURED: "CAPTURED",
		CANCELED: "CANCELED"
	},
	POSPAYSTATUS: {
		SUCCESS: "SUCCESS",
		PENDING: "PENDING",
		CANCELED: "CANCELED"
	}

};

export const LOCALE_MAPPING = {
	vi: "vi-VN",
	en: "en-US"
};

export const ALLOWED_REFUND_REQUEST_PROCESS_STATES = [
	REFUND_REQUEST_PROCESS_STATE.SUCCESS,
	REFUND_REQUEST_PROCESS_STATE.FAILED
];

// eslint-disable-next-line no-shadow
export enum FraudAction {
	REJECTED = "REJECTED",
	PENDING = "PENDING",
}

// eslint-disable-next-line no-shadow
export enum NotiChannel {
	FRAUD = "fraudChannel",
}

// eslint-disable-next-line no-shadow
export enum PaymentMethods {
	VIET_QR = "VIET_QR",
	WALLET = "WALLET",
	NAPAS_CARD = "NAPAS_CARD",
	CREDIT_CARD = "CREDIT_CARD",
}

export const REFUND_REQUEST_MANUAL_UPDATE_NOTE = {
	// Scenario 1: Vận hành chuyển trạng thái fail của giao dịch refund
	OPS_UPDATE_FAILED: "Phát sinh do hoàn tiền người dùng thất bại",
	// Scenario 2: Vận hành từ chối yêu cầu hoàn tiền của merchant
	OPS_REJECT: "Từ chối hoàn tiền",
	// Scenario 3: Vận hành duyệt yêu cầu hoàn tiền của merchant và kết quả hoàn tiền bị fail
	OPS_APPROVE_AND_REFUND_FAILED: "Phát sinh do hoàn tiền người dùng thất bại"
};


export const TRANS_STATUS = {
	PROCESSING: "PROCESSING",
	SUCCESS: "SUCCESS",
	FAILED: "FAILED"
};

export const REPORT_REVENUE_TIME: any = {
	TODAY: "TODAY",
	THIS_WEEK: "THIS_WEEK",
	THIS_MONTH: "THIS_MONTH",
	THIS_QUARTER: "THIS_QUARTER",
	THIS_YEAR: "THIS_YEAR"
};

// eslint-disable-next-line no-shadow
export enum ReportTime {
	DAY = "DAY",
	WEEK = "WEEK",
	MONTH = "MONTH",
	YEAR = "YEAR",
}

export const TRANS_TYPE = {
	PAY: "PAY",
	CASHIN: "CASHIN",
	CASHOUT: "CASHOUT",
	MERCHANT_WITHDRAW: "MERCHANT_WITHDRAW",
	TRANSFER: "TRANSFER",
	REFUND: "REFUND",
	REFUND_CASHIN: "REFUND_CASHIN",
	TRANSFER_SENDER: "TRANSFER_SENDER",
	TRANSFER_RECEIVER: "TRANSFER_RECEIVER",
	MERCHANT_REVENUE: "MERCHANT_REVENUE",
	ADJUST: "ADJUST",
	PAYOUT_WALLET: "PAYOUT_WALLET",
	PAYOUT_WALLET_SETTLE: "PAYOUT_WALLET_SETTLE",
	BILLING: "BILLING",
	TOPUP: "TOPUP",
	SOFTPIN: "SOFTPIN",
	DISBURSEMENT: "DISBURSEMENT",
	BANK_TRANSFER: "BANK_TRANSFER",
	INTERNAL_BANK_TRANSFER: "INTERNAL_BANK_TRANSFER"
};

export const TRANSACTION_STATUS_LIST = [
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

export const TRANSACTION_TYPE_LIST = [
	{
		value: "PAY",
		label: {
			vi: "Thanh toán",
			en: "Payment"
		}
	},
	{
		value: "TRANSFER",
		label: {
			vi: "Chuyển tiền",
			en: "Transfer"
		}
	},
	{
		value: "CASHIN",
		label: {
			vi: "Nạp tiền",
			en: "Cash in"
		}
	},
	{
		value: "CASHOUT",
		label: {
			vi: "Rút tiền",
			en: "Cash out"
		}
	},
	{
		value: "MERCHANT_REVENUE",
		label: {
			vi: "Quyết toán doanh thu",
			en: "Revenue settlement"
		}
	},
	{
		value: "MERCHANT_WITHDRAW",
		label: {
			vi: "Yêu cầu rút tiền",
			en: "Withdrawal request"
		}
	},
	{
		value: "MERCHANT_WITHDRAW_REFUND",
		label: {
			vi: "Từ chối rút tiền",
			en: "Withdrawal rejection"
		}
	},
	{
		value: "REFUND",
		label: {
			vi: "Hoàn tiền",
			en: "Refund"
		}
	},
	{
		value: "REFUND_CASHIN",
		label: {
			vi: "Hoàn tiền nạp tiền",
			en: "Cash in refund"
		}
	},
	{
		value: "BUY",
		label: {
			vi: "Mua sản phẩm",
			en: "Buy product"
		}
	},
	{
		value: "SELL",
		label: {
			vi: "Bán sản phẩm",
			en: "Sell product"
		}
	},
	{
		value: "MERCHANT_REFUND",
		label: {
			vi: "Merchant hoàn tiền",
			en: "Merchant refund"
		}
	},
	{
		value: "ADJUST",
		label: {
			vi: "Điều chỉnh",
			en: "Adjust"
		}
	},
	{
		value: "BILLING",
		label: {
			vi: "Thanh toán hóa đơn",
			en: "Billing"
		}
	},
	{
		value: "TOPUP",
		label: {
			vi: "Nạp tiền điện thoại",
			en: "Topup"
		}
	},
	{
		value: "SOFTPIN",
		label: {
			vi: "Mua thẻ cào",
			en: "Softpin"
		}
	}
];

export const TRANSACTION_STATE = {
	SUCCESS: {
		vi: "Thành công",
		en: "Success"
	},
	FAILED: {
		vi: "Thất bại",
		en: "Failed"
	}, // thất bại.
	PROCESSING: {
		vi: "Đang xử lý",
		en: "Processing"
	},
	INIT: {
		vi: "Khởi tạo",
		en: "Initial"
	}
};

export const TRANS_TYPE_MERCHANT = {
	MERCHANT_WITHDRAW: {
		vi: "Rút tiền ví Merchant",
		en: "Merchant wallet withdrawal"
	},
	MERCHANT_REVENUE: {
		vi: "Quyết toán doanh thu",
		en: "Revenue merchant"
	},
	ADJUST: {
		vi: "Điều chỉnh",
		en: "Adjust"
	}
};

export const GOOPAY_WALLET_NAME = {
	vi: "Ví Goopay",
	en: "Goopay wallet"
};

export const GOOPAY_WALLET = "GOOPAY_WALLET";

export const REVENUE_WALLET_NAME = {
	vi: "Doanh thu",
	en: "Revenue"
};

export const TELEPHONE_PROVIDER = [
	{
		key: "VIETTEL",
		name: "Viettel",
		code: 1
	},
	{
		key: "MOBIFONE",
		name: "Mobifone",
		code: 2
	},
	{
		key: "VINAPHONE",
		name: "Vinaphone",
		code: 3
	},
	{
		key: "VIETNAMOBILE",
		name: "Vietnamobile",
		code: 4
	},
	{
		key: "GMOBILE",
		name: "Gmobile",
		code: 5
	}
];
export const NOTIFY_STATE_OBJECT = [
	{
		key: "SUCCESS",
		label: {
			vi: "Thành công",
			en: "Success"
		}
	},
	{
		key: "FAILED",
		label: {
			vi: "Thất bại",
			en: "Failed"
		}
	},
	{
		value: "PROCESSING",
		label: {
			vi: "Đang xử lý",
			en: "Processing"
		}
	}
];


export const PROMOTION_STATUS = [
	{
		value: 0,
		label: {
			vi: "Chưa kích hoạt",
			en: "Not activated"
		}
	},
	{
		value: 1,
		label: {
			vi: "Đã kích hoạt",
			en: "Activated"
		}
	}
];

export const SERVICE_APPLICABLE_PAYMENT = [
	{
		_id: "0",
		label: "Mua vé xe Futa Bus Lines"
	},
	{
		_id: "1",
		label: "Thanh toán hoá đơn điện"
	},
	{
		_id: "2",
		label: "Thanh toán hoá đơn nước"
	},
	{
		_id: "3",
		label: "Nạp điện thoại"
	},
	{
		_id: "4",
		label: "Mua thẻ điện thoại"
	}
];

export const ORDER_STATUS = [
	{
		value: 0,
		label: {
			vi: "Đang giữ chỗ",
			en: "Holding"
		}
	},
	{
		value: 1,
		label: {
			vi: "Đã hủy giữ chỗ",
			en: "Reservation canceled"
		}
	},
	{
		value: 2,
		label: {
			vi: "Đã thanh toán",
			en: "Paid"
		}
	},
	{
		value: 3,
		label: {
			vi: "Lỗi",
			en: "Error"
		}
	},
	{
		value: 4,
		label: {
			vi: "Thành công",
			en: "Ticket booking successful"
		}
	},
	{
		value: 5,
		label: {
			vi: "Đã hủy vé",
			en: "Ticket canceled"
		}
	}
];


export const HANDLER_ERROR_STATUS = [
	{
		value: 0,
		label: {
			vi: "Chưa Xử lý",
			en: "not yet processed"
		},
		color: "gold"
	},
	{
		value: 1,
		label: {
			vi: "Chưa Xử lý",
			en: "not yet processed"
		},
		color: "gold"
	},
	{
		value: 2,
		label: {
			vi: "Đã xử lý",
			en: "Prossessed"
		},
		color: "success"
	}
];

export const STATUS_ACTIVE = [
	{
		value: true,
		label: {
			vi: "Hoạt động",
			en: "Activated"
		}
	},
	{
		value: false,
		label: {
			vi: "Tạm khóa",
			en: "Inactivated"
		}
	}
];

export const WITHDRAWAL_STATUS_LIST = [
	{
		value: "WAITING",
		label: {
			vi: "Chờ duyệt",
			en: "Waiting"
		}
	},
	{
		value: "APPROVED",
		label: {
			vi: "Đã duyệt",
			en: "Approved"
		},
		color: "success"
	},
	{
		value: "REJECTED",
		label: {
			vi: "Từ chối",
			en: "Rejected"
		}
	}
];

export const RECONCILE_REPORT_STATUS = [
	{
		value: "PENDING",
		label: {
			vi: "Chờ đối soát",
			en: "Waiting reconcile"
		}
	},
	{
		value: "DONE",
		label: {
			vi: "Đã đối soát",
			en: "Finished"
		}
	},
	{
		value: "UNPAID",
		label: {
			vi: "Chưa thanh toán",
			en: "Unpaid"
		}
	},
	{
		value: "PAID",
		label: {
			vi: "Đã thanh toán",
			en: "Paid"
		}
	},
	{
		value: "PROCESSING",
		label: {
			vi: "Chưa hoàn tất",
			en: "Processing"
		}
	}
];

export const REGISTRATION_STATUS_LIST = [
	{
		value: "PENDING",
		label: {
			vi: "Chờ duyệt",
			en: "Pending"
		},
		color: "processing"
	},
	{
		value: "REJECTED",
		label: {
			vi: "Bị từ chối",
			en: "Rejected"
		},
		color: "error"
	},
	{
		value: "REJECTED_WITH_REASONS",
		label: {
			vi: "Cần chỉnh sửa",
			en: "Need editing"
		},
		color: "warning"
	},
	{
		value: "ACTIVATION_PENDING",
		label: {
			vi: "Chờ kích hoạt",
			en: "Need activation"
		},
		color: "gold"
	},
	{
		value: "ACTIVATION_TIMEOUT",
		label: {
			vi: "Quá hạn kích hoạt",
			en: "Activation expired"
		},
		color: "default"
	},
	{
		value: "ACTIVATED",
		label: {
			vi: "Đã kích hoạt",
			en: "Activated"
		},
		color: "success"
	}
];

export const BUSINESS_TYPE = [
	{
		value: "INDIVIDUAL",
		label: {
			vi: "Cá nhân",
			en: "Individual"
		}
	},
	{
		value: "CORPORATION",
		label: {
			vi: "Doanh nghiệp",
			en: "Business"
		}
	}
];

export const REGISTRATION_CHANNELS_LIST = [
	{
		value: "WEB",
		label: "Merchant Portal"
	},
	{
		value: "APP",
		label: "Goopay App"
	}
];

export const MERCHANT_REGISTRATION_STATE = {
	PENDING: "PENDING", // Chờ duyệt.
	REJECTED: "REJECTED", // Từ chối duyệt.
	REJECTED_WITH_REASON: "REJECTED_WITH_REASONS", // Từ chối duyệt cho phép chỉnh sửa
	ACTIVATION_PENDING: "ACTIVATION_PENDING", // Đã duyệt --> Chờ active.
	ACTIVATED: "ACTIVATED",
	ACTIVATION_TIMEOUT: "ACTIVATION_TIMEOUT" // Link kích hoạt hết hạn
};

export const TICKET_STATUS = [{
	value: "OPENED",
	label: {
		vi: "Chưa phản hồi",
		en: "Opened"
	}
}, {
	value: "CLOSED",
	label: {
		vi: "Đã phản hồi",
		en: "Closed"
	}
}];

export const TICKET_STATUS_ENUM = {
	OPENED: "OPENED",
	CLOSED: "CLOSED"
};

export const TICKET_APPLICATION_ENUM = {
	WEB_GOOPAY: "WEB_GOOPAY",
	APP: "APP",
	WEB_MERCHANT: "WEB_MERCHANT"
};

export const STEP = [
	{
		step: 0,
		value: "New"
	},
	{
		step: 1,
		value: "Inputted"
	},
	{
		step: 2,
		value: "KYC"
	},
	{
		step: 3,
		value: "Submitted"
	}
];

export const BUSSINESS_TYPES = [
	{
		type: "INDIVIDUAL",
		value: "Cá nhân"
	},
	{
		type: "CORPORATION",
		value: "Doanh nghiệp"
	}
];

export const GENDERS = [
	{
		value: "MALE",
		label: {
			vi: "Nam",
			en: "Male"
		}
	},
	{
		value: "FEMALE",
		label: {
			vi: "Nữ",
			en: "Female"
		}
	},
	{
		value: "UNKNOWN",
		label: {
			vi: "Khác",
			en: "Other"
		}
	}
];
export const ADJUSTMENT_REQUEST_STATUS = [
	{
		value: "WAITING",
		label: {
			vi: "Chờ duyệt",
			en: "Pending"
		}
	},
	{
		value: "APPROVED",
		label: {
			vi: "Đã duyệt",
			en: "Approved"
		}
	},
	{
		value: "REJECTED",
		label: {
			vi: "Từ chối",
			en: "Rejected"
		}
	}
];

export const ADJUSTMENT_TRANSACTION_STATUS = [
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

// Mirrors config-service constants/consent-policy.ts
export const CONSENT_POLICY_KEYWORD_MIN_LEN = 3;

export const CONSENT_CONFIG_KEY_TYPE = {
	OWNER: "CONSENT_OWNER",
	TYPE: "CONSENT_TYPE"
};

export const CONSENT_POLICY_STATUS_LIST = [
	{ value: "INITIAL", label: { vi: "Khởi tạo", en: "Initial" } },
	{ value: "PENDING", label: { vi: "Chờ duyệt", en: "Pending" } },
	{ value: "REJECTED", label: { vi: "Từ chối", en: "Rejected" } },
	{ value: "APPROVED", label: { vi: "Đã duyệt", en: "Approved" } }
];

export const CONSENT_POLICY_STAGE_LIST = [
	{ value: "CREATED", label: { vi: "Chưa ban hành", en: "Unpublished" } },
	{ value: "PUBLISHED", label: { vi: "Đã ban hành", en: "Published" } },
	{ value: "ARCHIVED", label: { vi: "Đã lưu trữ", en: "Archived" } }
];

export const CONSENT_POLICY_SOURCE_LIST = [
	{ value: "INTERNAL", label: { vi: "Nội bộ", en: "Internal" } },
	{ value: "PARTNER", label: { vi: "Đối tác", en: "Partner" } }
];
