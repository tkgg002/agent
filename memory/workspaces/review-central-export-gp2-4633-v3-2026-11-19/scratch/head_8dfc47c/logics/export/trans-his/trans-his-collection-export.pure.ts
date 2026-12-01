// Pure functions cho TransHisExport logic
import moment from "moment";
import * as _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllTransHisExportQuery } from "../../../domain/queries";
import { TransHisExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import {
    TRANS_TYPE,
    TRANSACTION_STATUS_LIST,
    TRANSACTION_TYPE_LIST,
    GOOPAY_WALLET,
    GOOPAY_WALLET_NAME,
    REVENUE_WALLET_NAME
} from "../../../utils/constants";

const buildTransHisFilter = (params: any) => {
    const filter: any = {
        sysTrans: { $ne: true },
        transType: {
            $in: [
                TRANS_TYPE.PAY,
                TRANS_TYPE.CASHIN,
                TRANS_TYPE.CASHOUT,
                TRANS_TYPE.TRANSFER,
                TRANS_TYPE.REFUND,
                TRANS_TYPE.MERCHANT_WITHDRAW,
                TRANS_TYPE.ADJUST,
                TRANS_TYPE.PAYOUT_WALLET,
                TRANS_TYPE.PAYOUT_WALLET_SETTLE,
                TRANS_TYPE.BILLING,
                TRANS_TYPE.TOPUP,
                TRANS_TYPE.SOFTPIN,
                TRANS_TYPE.DISBURSEMENT,
                TRANS_TYPE.BANK_TRANSFER
            ]
        }
    };

    if (params.transId) {
        filter.transId = params.transId;
    }
    if (params.transType) {
        const arrayTransType = params.transType.split(",");
        filter.transType = {
            $in: arrayTransType
        };
    }
    if (params.status) {
        const arrayStatus = params.status.split(",");
        filter.status = {
            $in: arrayStatus
        };
    }
    if (params.partnerCode) {
        filter["info.partnerCode"] = params.partnerCode;
    }
    if (params.customerId) {
        filter.$or = [{ "sender.customerId": params.customerId }, { "receiver.customerId": params.customerId }];
    }
    if (params.phone) {
        filter.$or = [{ "sender.phone": params.phone }, { "receiver.phone": params.phone }];
    }
    if (filter.transType.$in.includes(TRANS_TYPE.ADJUST)) {
        filter["info.adjustWalletType"] = { $in: [1, null] };
    }
    if (params.masterMerchantEmail) {
        filter["info.masterMerchantInfo.merchantEmail"] = params.masterMerchantEmail;
    }
    if (params.connector) {
        filter["info.bankConnector"] = params.connector;
    }
    filter.createdAt = {};

    if ("dateFr" in params) {
        const { dateFr } = params;
        filter.createdAt.$gte = new Date(dateFr);
    }
    if ("dateTo" in params) {
        const { dateTo } = params;
        filter.createdAt.$lte = new Date(dateTo);
    }

    if ("sysTrans" in params) {
        filter.sysTrans = params.sysTrans;
    }
    if ("transIdRef" in params && params.transIdRef) {
        filter.transIdRef = params.transIdRef;
    }
    if (
        "transIdRefs" in params &&
        params.transIdRefs &&
        params.transIdRefs.length > 0
    ) {
        filter.transIdRef = { $in: params.transIdRefs };
    }

    if ("info" in params && params.info && _.keys(params.info).length > 0) {
        const keys = _.keys(params.info);
        keys.forEach(key => {
            filter[key] = params.info[key];
        });
    }

    return filter;
};

const buildTransHisSort = (params: any): object => {
    let sort: any = {};
    const sortBy = params.sortBy;
    const sortType = params.sortType;

    if (sortBy && sortType) {
        const order = sortType === "asc" || sortType === 1 ? 1 : -1;

        if (sortBy === "sender") {
            sort["sender.fullName"] = order;
        } else if (sortBy === "receiver") {
            sort["receiver.fullName"] = order;
        } else if (sortBy === "productType") {
            sort["info.productInvestTypeName"] = order;
        } else if (sortBy === "phone") {
            sort["sender.phone"] = order;
        } else if (sortBy === "value") {
            sort.value = order;
        } else if (sortBy === "transFee") {
            sort["info.fee"] = order;
        } else {
            sort[sortBy] = order;
        }
    } else {
        sort = { createdAt: -1 };
    }
    return sort;
};

const formatFee = (fee: number | undefined | null): string => (fee || 0).toString().replace(/(\d)(?=(\d{3})+(?!\d))/g, "$1,");

const formatAmount = (transAmount: number | undefined | null, value: number, fee: number | undefined | null): string => {
    const amountToFormat = transAmount || (value - (fee || 0));
    return (amountToFormat).toString().replace(/(\d)(?=(\d{3})+(?!\d))/g, "$1,");
};

const SELECT_FIELDS = {
    transId: 1,
    transIdRef: 1,
    sender: 1,
    receiver: 1,
    value: 1,
    transType: 1,
    status: 1,
    noted: 1,
    info: 1,
    createdAt: 1,
    updatedAt: 1,
    error: 1,
    sysTrans: 1
};

export const checkSourceOfFund = (
    transType: string,
    langCode: string,
    defaultValue: string = ""
): string => {
    if (transType === TRANS_TYPE.REFUND) {
        return REVENUE_WALLET_NAME?.[langCode.toUpperCase()] || defaultValue;
    }
    if (transType === TRANS_TYPE.CASHOUT) {
        return GOOPAY_WALLET_NAME?.[langCode.toUpperCase()] || defaultValue;
    }
    return defaultValue;
};

export const validate = (params: any, langCode: string = "vi"): TransHisExportParams => {
    const validatedParams = validateParams<TransHisExportParams>(
        TransHisExportParams,
        params || {},
        langCode
    );
    return validatedParams;
};

export const getConfig = (params: any, langCode: string = "vi"): ExportConfig => {
    const validatedParams = validate(params, langCode);

    const filter = buildTransHisFilter(validatedParams);
    const sort = buildTransHisSort(validatedParams);

    return {
        query: new GetAllTransHisExportQuery(filter, sort, SELECT_FIELDS),
        columns: [
            { vi: "STT", en: "NO." },
            { vi: "Mã giao dịch", en: "Transaction ID" },
            { vi: "Mã đối tác NH", en: "Bank Partner Code" },
            { vi: "Connector", en: "Connector" },
            { vi: "Số tiền giao dịch", en: "Amount" },
            { vi: "Phí", en: "Fee" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Lý do thất bại", en: "Failure Reason" },
            { vi: "Ghi chú", en: "Note" },
            { vi: "Ngày tạo", en: "Created At" },
            { vi: "Ngày cập nhật", en: "Updated At" },
            { vi: "Merchant cha", en: "Master Merchant" },
            { vi: "Tài khoản Merchant", en: "Merchant Account" },
            { vi: "Tên merchant", en: "Merchant Name" },
            { vi: "Số điện thoại ví", en: "Wallet Phone" },
            { vi: "Tên ngân hàng thanh toán", en: "Payment Bank Name" },
            { vi: "Số tài khoản thanh toán", en: "Payment Bank Account" }
        ],

        fileName: {
            vi: moment().format("DD-MM-YYYY") + "_Danh_sach_thu_ho",
            en: moment().format("DD-MM-YYYY") + "_Collection_list"
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (
    history: any,
    rowIndex: number,
    langCode: string = "vi"
): string[] => {
    const TRANSACTION_STATUS_MAP = new Map(
        TRANSACTION_STATUS_LIST.map((status: any) => [status.value, status])
    );
    const statusType = TRANSACTION_STATUS_MAP.get(history.status);

    const formatDateTime = (date: any) => {
        if (!date) {return "";}
        const inputTime = new Date(date).toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh" });
        return moment(inputTime, "M/D/YYYY, h:mm:ss A").format("DD/MM/YYYY HH:mm:ss");
    };

    const createdAt = formatDateTime(history.createdAt);
    const updatedAt = formatDateTime(history.updatedAt);

    let bankName = "";
    if (history?.info?.sourceOfFund?.code !== GOOPAY_WALLET) {
        bankName = history?.info?.sourceOfFund?.name?.[langCode] || history?.info?.bankName || "";
    } else {
        bankName = history?.info?.bankName || "";
    }

    const item = {
        stt: rowIndex,
        transId: history.transId || "",
        partnerCode: history.info?.partnerCode || "",
        connector: history?.info?.bankConnector || "",
        value: formatAmount(
            history.transAmount,
            history.value,
            history.transType === TRANS_TYPE.CASHIN ? 0 : history.info?.fee
        ),
        fee: formatFee(history.info?.fee),
        status: statusType?.label?.[langCode] || history.status || "",
        failureReason: history.error?.message?.[langCode] || "",
        noted: history.noted || "",
        createdAt,
        updatedAt,
        masterMerchant: history.info?.masterMerchantInfo?.merchantEmail || "",
        merchantAccount: history.receiver?.email || "",
        merchantName: history.receiver?.fullName || "",
        walletPhone: history.receiver?.phone || "",
        paymentBankName: bankName,
        paymentBankAccount: history.info?.bankAccountNumber || ""
    };

    return [
        item.stt,
        item.transId,
        item.partnerCode,
        item.connector,
        item.value,
        item.fee,
        item.status,
        item.failureReason,
        item.noted,
        item.createdAt,
        item.updatedAt,
        item.masterMerchant,
        item.merchantAccount,
        item.merchantName,
        item.walletPhone,
        item.paymentBankName,
        item.paymentBankAccount
    ].map(i => i?.toString() || "");
};
