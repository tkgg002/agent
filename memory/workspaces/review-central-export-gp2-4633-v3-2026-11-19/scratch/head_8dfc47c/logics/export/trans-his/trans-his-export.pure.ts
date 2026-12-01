// Pure functions cho TransHisExport logic
import moment from "moment";
import * as _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllTransHisExportQuery } from "../../../domain/queries";
import { GetListSystemConfigByKeyTypeQuery } from "../../../domain/queries";
import { TransHisExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import {
    TRANS_TYPE,
    TRANSACTION_STATUS_LIST,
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

    if (params.walletPayOnly === true || params.walletPayOnly === "true") {
        filter.$and = [
            ...(filter.$and || []),
            { serviceCode: { $ne: "COLLECTION_DISBURSEMENT" } },
            {
                $or: [
                    { transType: { $ne: TRANS_TYPE.PAY } },
                    {
                        transType: TRANS_TYPE.PAY,
                        channelId: "WALLET",
                        serviceCode: { $ne: null }
                    }
                ]
            }
        ];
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

// Định nghĩa các trường SELECT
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
    error: 1,
    sysTrans: 1
};

/**
 * Helper: Check source of fund based on transaction type
 */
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

/**
 * Validate transaction history export params
 */
export const validate = (params: any, langCode: string = "vi"): TransHisExportParams => {
    const validatedParams = validateParams<TransHisExportParams>(
        TransHisExportParams,
        params || {},
        langCode
    );
    return validatedParams;
};

/**
 * Build export config (query, columns, fileName)
 */
export const getConfig = (params: any, langCode: string = "vi"): ExportConfig => {
    const validatedParams = validate(params, langCode);

    // Xây dựng Filter và Sort
    const filter = buildTransHisFilter(validatedParams);
    const sort = buildTransHisSort(validatedParams);

    return {
        query: new GetAllTransHisExportQuery(filter, sort, SELECT_FIELDS),
        subQueryClass: GetListSystemConfigByKeyTypeQuery,
        buildSubQueryParams: () => ({
            keyType: "TRANSTYPE"
        }),
        mergeData: (primaryData: any[], configs: any[]) => {
            if (!configs || configs.length === 0) { return primaryData; }
            const configMap = new Map();
            for (const c of configs) {
                const key = c.key?.toString();
                if (key && !configMap.has(key)) {
                    configMap.set(key, c.value);
                }
            }
            return primaryData.map(item => {
                const transTypeName = item.transType ? configMap.get(item.transType?.toString()) : null;
                return {
                    ...item,
                    transTypeConfig: transTypeName
                };
            });
        },
        columns: [
            { vi: "STT", en: "NO." },
            { vi: "Người gửi", en: "Sender" },
            { vi: "Người nhận", en: "Receiver" },
            { vi: "Mã giao dịch", en: "Transaction ID" },
            { vi: "Loại giao dịch", en: "Transaction type" },
            { vi: "Số tiền", en: "Amount" },
            { vi: "Phí giao dịch", en: "Fee" },
            { vi: "Nguồn tiền", en: "Funds" },
            { vi: "Connector", en: "Connector" },
            { vi: "Tên ngân hàng/đối tác", en: "Bank name" },
            { vi: "Tên người gửi", en: "Sender name" },
            { vi: "Tên người nhận", en: "Receiver name" },
            { vi: "Ghi chú", en: "Note" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Ngày tạo", en: "Created at" },
            { vi: "Mã đối tác", en: "Partner Code" },
            { vi: "Nội dung", en: "Content" }
        ],
        fileName: {
            vi: moment().format("DD-MM-YYYY") + "_Lich_Su_Giao_Dich",
            en: moment().format("DD-MM-YYYY") + "_Transaction_History"
        },
        maxRecords: 2_000_000,
        chunkSize: 500
    };
};

/**
 * Transform DB row to Excel row
 */
export const transformRow = (
    history: any,
    rowIndex: number,
    langCode: string = "vi"
): string[] => {
    // Map status và transaction type
    const TRANSACTION_STATUS_MAP = new Map(
        TRANSACTION_STATUS_LIST.map((status: any) => [status.value, status])
    );
    const statusType = TRANSACTION_STATUS_MAP.get(history.status);

    // Format time
    const inputTime = new Date(history.createdAt).toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh" });
    const createdAt = moment(inputTime, "M/D/YYYY, h:mm:ss A").format("DD/MM/YYYY HH:mm:ss");

    const sourceOfFundName = checkSourceOfFund(
        history.transType,
        langCode,
        history?.info?.sourceOfFund?.name?.[langCode]
    );

    const item = {
        stt: rowIndex,
        sender: history?.sender?.phone || "",
        receiver: history?.receiver?.phone || "",
        transId: history.transId,
        transType: history.transTypeConfig?.[langCode] || history?.transType || null,
        value: formatAmount(
            history.transAmount,
            history.value,
            history.transType === TRANS_TYPE.CASHIN ? 0 : history.info?.fee
        ),
        fee: formatFee(history.info?.fee),
        sourceOfFundName,
        connector: history?.info?.bankConnector || "",
        bankName: history?.info?.sourceOfFund?.code !== GOOPAY_WALLET
            ? history?.info?.sourceOfFund?.name?.[langCode]
            : "",
        phoneSender: history?.sender?.fullName || "",
        phoneReceiver: history?.receiver?.fullName || "",
        noted: history.noted || "",
        status: statusType?.label?.[langCode] || "",
        createdAt,
        partnerCode: history.info?.partnerCode ? history?.info?.partnerCode : "",
        info: ""
    };

    return [
        item.stt,
        item.sender,
        item.receiver,
        item.transId,
        item.transType,
        item.value,
        item.fee,
        item.sourceOfFundName,
        item.connector,
        item.bankName,
        item.phoneSender,
        item.phoneReceiver,
        item.noted,
        item.status,
        item.createdAt,
        item.partnerCode,
        item.info
    ].map(i => i?.toString() || "");
};
