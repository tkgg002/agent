// Pure functions cho InternalTransferExport logic
import moment from "moment";
import * as _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllTransHisExportQuery } from "../../../domain/queries";
import { TransHisExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import {
    TRANS_TYPE,
    TRANSACTION_STATUS_LIST,
    TRANSACTION_TYPE_LIST
} from "../../../utils/constants";

const buildFilter = (params: any) => {
    let filter: any = {
        transType: {
            $in: [
                TRANS_TYPE.INTERNAL_BANK_TRANSFER,
                TRANS_TYPE.REFUND_CASHIN
            ]
        }
    };

    if (params.transType) {
        const arrayTransType = params.transType.split(",");
        filter.transType = { $in: arrayTransType };
    }
    if (params.transId) {
        filter.transId = params.transId;
    }
    if (params.status) {
        const arrayStatus = params.status.split(",");
        filter.status = { $in: arrayStatus };
    }

    if (params.partnerCode) {
        const keyword = params.partnerCode.trim();
        filter.$or = [
            { "info.partnerCode": { $regex: keyword, $options: "i" } },
            { "info.bankTransferResponse.partnerCode": { $regex: keyword, $options: "i" } }
        ];
    }

    if (params.senderAccount) {
        const keyword = params.senderAccount.trim();
        filter.$expr = {
            $regexMatch: {
                input: {
                    $ifNull: [
                        "$info.bankAccountNumber",
                        "$sender.bankAccount"
                    ]
                },
                regex: keyword,
                options: "i"
            }
        };
    }
    if (params.receiverAccount) {
        filter["receiver.credit"] = {
            $regex: params.receiverAccount.trim(),
            $options: "i"
        };
    }
    if (params.connector) {
        const connector = params.connector;
        filter.$expr = {
            $eq: [
                {
                    $ifNull: [
                        "$info.bankConnector",
                        "$info.connector"
                    ]
                },
                connector
            ]
        };
    }
    if (params.originalTransHisId) {
        filter.originalTransHisId = {
            $regex: params.originalTransHisId.trim(),
            $options: "i"
        };
    }

    if ("dateFr" in params || "dateTo" in params) {
        filter.createdAt = {};
    }
    if ("dateFr" in params) {
        filter.createdAt.$gte = new Date(params.dateFr);
    }
    if ("dateTo" in params) {
        filter.createdAt.$lte = new Date(params.dateTo);
    }
    if ("sysTrans" in params) {
        filter.sysTrans = params.sysTrans;
    }

    const arrTransTypes = params.transType?.split(",") || [];
    const hasRefundCashin = arrTransTypes.includes(TRANS_TYPE.REFUND_CASHIN);
    const otherTransTypes = arrTransTypes.filter((t: string) => t !== TRANS_TYPE.REFUND_CASHIN);
    const { sysTrans, ...restFilter } = filter;

    if (
        "transType" in params &&
        hasRefundCashin &&
        "sysTrans" in filter &&
        sysTrans === "true"
    ) {
        filter.transType = { $in: otherTransTypes };
        const newFilter = {
            $or: [
                { ...restFilter, transType: TRANS_TYPE.REFUND_CASHIN },
                { ...filter }
            ]
        };
        filter = _.cloneDeep(newFilter);
    }

    return filter;
};

const buildSort = (params: any): object => {
    let sort: any = {};
    const sortBy = params.sortBy;
    const sortType = params.sortType;

    if (sortBy && sortType) {
        const order = sortType === "asc" || sortType === 1 ? 1 : -1;
        sort[sortBy] = order;
    } else {
        sort = { createdAt: -1 };
    }
    return sort;
};

const SELECT_FIELDS = {
    transId: 1,
    transIdRef: 1,
    originalTransHisId: 1,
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

export const validate = (params: any, langCode: string = "vi"): TransHisExportParams => {
    return validateParams<TransHisExportParams>(
        TransHisExportParams,
        params || {},
        langCode
    );
};

export const getConfig = (params: any, langCode: string = "vi"): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildFilter(validatedParams);
    const sort = buildSort(validatedParams);

    return {
        query: new GetAllTransHisExportQuery(filter, sort, SELECT_FIELDS),
        columns: [
            { vi: "STT", en: "NO." },
            { vi: "Mã giao dịch", en: "Transaction ID" },
            { vi: "Mã giao dịch tham chiếu", en: "Reference Transaction ID" },
            { vi: "Mã đối tác NH", en: "Bank Partner Code" },
            { vi: "Connector", en: "Connector" },
            { vi: "Số tiền giao dịch", en: "Amount" },
            { vi: "Loại giao dịch", en: "Transaction Type" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Lý do thất bại", en: "Failure Reason" },
            { vi: "Ghi chú", en: "Note" },
            { vi: "Ngày tạo", en: "Created At" },
            { vi: "Ngày cập nhật", en: "Updated At" },
            { vi: "Mã giao dịch chuyển khoản gốc", en: "Original Transfer Transaction ID" },
            { vi: "Ngân hàng gửi", en: "Sending Bank" },
            { vi: "Số tài khoản gửi", en: "Sender Account Number" },
            { vi: "Tên tài khoản gửi", en: "Sender Account Name" },
            { vi: "Ngân hàng nhận", en: "Receiving Bank" },
            { vi: "Số tài khoản nhận", en: "Receiver Account Number" },
            { vi: "Tên tài khoản nhận", en: "Receiver Account Name" }
        ],
        fileName: {
            vi: moment().format("DD-MM-YYYY") + "_Giao_dich_chuyen_khoan_noi_bo",
            en: moment().format("DD-MM-YYYY") + "_Internal_transfer"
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

    const TRANSACTION_TYPE_MAP = new Map(
        TRANSACTION_TYPE_LIST.map((type: any) => [type.value, type])
    );
    const transTypeObj = TRANSACTION_TYPE_MAP.get(history.transType);
    const INTERNAL_TRANSFER_LABEL: any = { vi: "Chuyển khoản nội bộ", en: "Internal Bank Transfer" };
    const transTypeStr = transTypeObj?.label?.[langCode]
        || (history.transType === TRANS_TYPE.INTERNAL_BANK_TRANSFER ? INTERNAL_TRANSFER_LABEL[langCode] : "")
        || history.transType || "";

    const formatDateTime = (date: any) => {
        if (!date) { return ""; }
        const inputTime = new Date(date).toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh" });
        return moment(inputTime, "M/D/YYYY, h:mm:ss A").format("DD/MM/YYYY HH:mm:ss");
    };

    const formatAmount = (value: number | undefined | null): string => {
        return (value || 0).toString().replace(/(\d)(?=(\d{3})+(?!\d))/g, "$1,");
    };

    const originalTransHisId = history.originalTransHisId || history.info?.refundFor || "";

    const connector = history.info?.connector || history.info?.bankTransferData?.bankConnector || history.info?.bankConnector || "";

    const failureReason = history.info?.bankTransferResponse?.failedReason || history.error?.message?.[langCode] || history.failedReason || "";

    const originalInternalBankTransId = history.info?.transHis?.originalInternalBankTransId || "";

    const senderBankName = history.info?.dstBankAccount?.bankCode || history.sender?.bankCode || "";

    const senderBankAccount = history.info?.dstBankAccount?.bankAccount || history.sender?.bankAccount || "";

    const senderBankAccountName = history.info?.dstBankAccount?.bankAccountName || history.sender?.bankAccountName || "";

    const item = {
        stt: rowIndex,
        transId: history.transId || "",
        originalTransHisId: originalTransHisId,
        partnerCode: history.info?.partnerCode || history.info?.bankTransferResponse?.partnerCode || "",
        connector: connector,
        value: formatAmount(history.value),
        transType: transTypeStr,
        status: statusType?.label?.[langCode] || history.status || "",
        failureReason: failureReason,
        noted: history.noted || "",
        createdAt: formatDateTime(history.createdAt),
        updatedAt: formatDateTime(history.updatedAt),
        originalInternalBankTransId: originalInternalBankTransId,
        senderBankName: senderBankName,
        senderBankAccount: senderBankAccount,
        senderBankAccountName: senderBankAccountName,
        receiverBankName: history.receiver?.bankCode || "",
        receiverBankAccount: history.receiver?.credit || "",
        receiverBankAccountName: history.receiver?.creditName || ""
    };

    return [
        item.stt,
        item.transId,
        item.originalTransHisId,
        item.partnerCode,
        item.connector,
        item.value,
        item.transType,
        item.status,
        item.failureReason,
        item.noted,
        item.createdAt,
        item.updatedAt,
        item.originalInternalBankTransId,
        item.senderBankName,
        item.senderBankAccount,
        item.senderBankAccountName,
        item.receiverBankName,
        item.receiverBankAccount,
        item.receiverBankAccountName
    ].map(i => i?.toString() || "");
};
