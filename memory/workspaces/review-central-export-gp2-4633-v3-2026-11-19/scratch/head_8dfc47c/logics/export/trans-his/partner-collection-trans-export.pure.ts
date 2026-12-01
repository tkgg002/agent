// Pure functions of PartnerCollectionTransExport (UC02 - Giao dịch thu hộ thanh toán)
import moment from "moment";
import * as _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllTransHisExportQuery, GetPaymentBillExportAuxiliaryQuery } from "../../../domain/queries";
import { PartnerCollectionTransExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import { TRANSACTION_STATUS_LIST } from "../../../utils/constants";

export const COLLECTION_DISBURSEMENT = "COLLECTION_DISBURSEMENT";
/** Same limit as the order lookup of the list API */
export const BILL_LOOKUP_LIMIT = 1000;

export const SELECT_FIELDS = {
    transId: 1,
    value: 1,
    status: 1,
    noted: 1,
    info: 1,
    receiver: 1,
    error: 1,
    serviceCode: 1,
    channelId: 1,
    createdAt: 1,
    updatedAt: 1
};
/** The screen "Giao dịch thu hộ thanh toán": cdFlow COLLECTION, without the deposits (OPS_SCREENS of the admin portal gateway) */
export const COLLECTION_FLOW = "COLLECTION";
export const EXCLUDED_BIZ_TYPES = ["COLLATERAL_DEPOSIT", "DEPOSIT_EWALLET"];
export const PAYEE_TYPE = { MERCHANT: "MERCHANT", USER: "USER" } as const;

export const PAYEE_TYPE_LABELS: Record<string, { vi: string; en: string }> = {
    MERCHANT: { vi: "Merchant", en: "Merchant" },
    USER: { vi: "Người dùng Ví GooPay", en: "GooPay Wallet user" }
};

export const isEmptyValue = (v: any): boolean => v === undefined || v === null || (typeof v === "string" && v.trim() === "");
const like = (value: string) => ({ $regex: _.escapeRegExp(String(value).trim()), $options: "i" });

/** info.billId may be stored as a number or a string */
export const billIdVariants = (billId: string | number): (string | number)[] => {
    const text = String(billId).trim();
    const asNumber = Number(text);
    return text !== "" && Number.isSafeInteger(asNumber) ? [asNumber, String(asNumber)] : [text];
};

/**
 * Base conditions of UC02.R01: the screen conditions of GET /ops/collection-disbursement/collections. Not the serviceCode, the transType
 * or info.desc: the transactions of Rada have no serviceCode (nor info.desc) and are on the screen.
 */
export const baseFilter = (): Record<string, any> => ({
    cdFlow: COLLECTION_FLOW,
    bizType: { $nin: [...EXCLUDED_BIZ_TYPES] },
    isDelete: { $ne: true }
});

/** UC02.R03 filters, mirroring buildFilter of GET /ops/collection-disbursement/collections */
export const buildFilter = (params: any): Record<string, any> => {
    const filter: Record<string, any> = baseFilter();
    const and: Record<string, any>[] = [];

    if (!isEmptyValue(params.transId)) { filter.transId = String(params.transId).trim(); }
    if (!isEmptyValue(params.status)) {
        const statuses = String(params.status).split(",").map(item => item.trim()).filter(Boolean);
        if (statuses.length > 0) { filter.status = { $in: statuses }; }
    }
    if (!isEmptyValue(params.serviceCode)) { filter.serviceCode = String(params.serviceCode).trim(); }
    if (!isEmptyValue(params.merchantEmail)) { filter["info.masterMerchantInfo.email"] = like(params.merchantEmail); }
    if (!isEmptyValue(params.payeeCode)) { filter["info.merchantInfo.code"] = like(params.payeeCode); }
    if (params.payeeType === PAYEE_TYPE.USER) {
        // Collection is only for merchants for now, a wallet user beneficiary never matches
        filter["info.merchantInfo.code"] = { $exists: false };
    }
    if (params.dateFr || params.dateTo) {
        filter.createdAt = {};
        if (params.dateFr) { filter.createdAt.$gte = new Date(params.dateFr); }
        if (params.dateTo) { filter.createdAt.$lte = new Date(params.dateTo); }
    }
    if (!isEmptyValue(params.billId)) {
        and.push({ "info.billId": { $in: billIdVariants(params.billId) } });
    }
    if (and.length > 0) { filter.$and = and; }
    return filter;
};

const SORTABLE: Record<string, string> = { createdAt: "createdAt", value: "value", status: "status", transId: "transId" };

/** One sort key: the handler adds the _id tie-breaker (the Postgres source takes a single key and breaks the ties by id itself) */
export const buildSort = (params: any): object => {
    const field = params?.sortBy ? SORTABLE[params.sortBy] : undefined;
    if (field && !isEmptyValue(params?.sortType)) {
        const asc = params.sortType === "asc" || params.sortType === "1" || params.sortType === 1;
        return { [field]: asc ? 1 : -1 };
    }
    return { createdAt: -1 };
};

/** Neutralize a text cell that a spreadsheet would run as a formula (starts with = + - @, tab, CR or LF) */
export const safeText = (value: any): string => {
    const text = value === undefined || value === null ? "" : String(value);
    return /^[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
};

export const validate = (params: any, langCode: string = "vi"): PartnerCollectionTransExportParams =>
    validateParams<PartnerCollectionTransExportParams>(PartnerCollectionTransExportParams, params || {}, langCode);

/**
 * Pre-filter hook: the orders of merchantTransId are looked up ONCE here (queryExecutor), before the chunk loop.
 * Per-chunk hook (subQueryClass / buildSubQueryParams / mergeData): merchantTransId and transactionType of the orders of the chunk.
 * No serviceCode on the orders: the orders of Rada have none (same as the list API).
 */
export const getConfig = async (
    params: any,
    langCode: string = "vi",
    queryExecutor?: (query: any) => Promise<any>
): Promise<ExportConfig> => {
    const validated = validate(params, langCode);
    const filter = buildFilter(validated);
    const sort = buildSort(validated);

    if (!isEmptyValue(validated.merchantTransId) && queryExecutor) {
        const bills = await queryExecutor(
            new GetPaymentBillExportAuxiliaryQuery({ merchantTransId: String(validated.merchantTransId).trim(), limit: BILL_LOOKUP_LIMIT })
        );
        const matched = (bills?.data || []).flatMap((bill: any) => billIdVariants(bill._id));
        // No order matched: an empty $in matches nothing, so the export is empty instead of dropping the condition
        filter.$and = [...(filter.$and || []), { "info.billId": { $in: matched } }];
    }

    return {
        query: new GetAllTransHisExportQuery(filter, sort, SELECT_FIELDS),
        subQueryClass: GetPaymentBillExportAuxiliaryQuery,
        buildSubQueryParams: (primaryData: any[]) => ({
            // numeric ids first, then unique: "101" and 101 are the same order
            billIds: _.uniq(
                (primaryData || [])
                    .map(row => row?.info?.billId)
                    .filter(id => id !== undefined && id !== null && id !== "")
                    .map(id => (Number.isNaN(Number(id)) ? id : Number(id)))
            )
        }),
        mergeData: (primaryData: any[], bills: any[]) => {
            const billMap = new Map<string, any>((bills || []).map(bill => [String(bill._id), bill]));
            return (primaryData || []).map(row => {
                const bill = billMap.get(String(row?.info?.billId));
                return {
                    ...row,
                    merchantTransId: bill?.merchantTransId || "",
                    transactionType: bill?.embedData?.transactionType || ""
                };
            });
        },
        // Same columns and order as the export template of UC02
        columns: [
            { vi: "Loại giao dịch đối tác", en: "Partner Transaction Type" },
            { vi: "Số tiền", en: "Amount" },
            { vi: "Phí", en: "Fee" },
            { vi: "Mã GD Merchant", en: "Merchant Transaction ID" },
            { vi: "Tài khoản merchant", en: "Merchant Account" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Ngày tạo", en: "Created At" },
            { vi: "Ngày cập nhật", en: "Updated At" },
            { vi: "Loại bên thụ hưởng", en: "Payee Type" },
            { vi: "Mã bên thụ hưởng", en: "Payee Code" },
            { vi: "Tên bên thụ hưởng", en: "Payee Name" },
            { vi: "Loại dịch vụ", en: "Service Type" },
            { vi: "Kênh thanh toán", en: "Payment Channel" },
            { vi: "Ghi chú", en: "Note" },
            { vi: "Lý do thất bại", en: "Failure Reason" }
        ],
        fileName: {
            // The file name is also the sheet name, and Excel allows at most 31 characters in a sheet name
            vi: moment().format("DD-MM-YYYY") + "_Giao_dich_thu_ho",
            en: moment().format("DD-MM-YYYY") + "_Collection_payments"
        },
        // <= 500 ids per $in of the per-chunk order lookup
        chunkSize: 500,
        maxRecords: 2_000_000
    };
};

const formatTime = (value: any): string => (value ? moment(value).utcOffset(7).format("DD/MM/YYYY HH:mm:ss") : "");

/**
 * Same order as the columns. The failure reason follows the detail of the list API: info.failedReason, else the error message,
 * else the error code.
 */
export const transformRow = (item: any, _rowIndex: number, langCode: string = "vi"): any[] => {
    const lang: "vi" | "en" = langCode === "en" ? "en" : "vi";
    // A status without a label in TRANSACTION_STATUS_LIST (AUTHORIZED, ...) is written as its raw name
    const statusType = TRANSACTION_STATUS_LIST.find((s: any) => s.value === item.status);
    const payee = item.info?.merchantInfo;
    const error = item.error;
    const failedReason = error ? item.info?.failedReason || error.message?.[lang] || `err: ${error.code}` : item.info?.failedReason;

    return [
        safeText(item.transactionType),
        item.value ?? 0,
        item.info?.fee ?? 0,
        safeText(item.merchantTransId),
        safeText(item.info?.masterMerchantInfo?.email),
        safeText(statusType?.label?.[lang] || item.status),
        formatTime(item.createdAt),
        formatTime(item.updatedAt),
        PAYEE_TYPE_LABELS[PAYEE_TYPE.MERCHANT][lang],
        safeText(payee?.code ?? item.receiver?.merchantCode),
        safeText(payee?.name ?? item.receiver?.fullName),
        safeText(item.serviceCode),
        safeText(item.channelId),
        safeText(item.noted),
        safeText(failedReason)
    ];
};
