// Pure functions of PartnerDisbursementTransExport (Giao dịch chi hộ)
import moment from "moment";
import * as _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllTransHisExportQuery, GetMerchantQuery, GetPaymentBillExportAuxiliaryQuery } from "../../../domain/queries";
import { PartnerDisbursementTransExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import { TRANSACTION_STATUS_LIST } from "../../../utils/constants";

/** Same limit as the order lookup of the list API (10 pages of 1000) */
export const BILL_LOOKUP_LIMIT = 10_000;

export const SELECT_FIELDS = {
    transId: 1,
    value: 1,
    status: 1,
    info: 1,
    receiver: 1,
    serviceCode: 1,
    channelId: 1,
    createdAt: 1
};
/** The screen "Giao dịch chi hộ": cdFlow DISBURSEMENT (OPS_SCREENS of the admin portal gateway) */
export const DISBURSEMENT_FLOW = "DISBURSEMENT";
export const BANK_TRANSFER_CHANNEL = "BANK_TRANSFER";
export const PAYER_TYPE = { MERCHANT: "MERCHANT", USER: "USER" } as const;
export const PAYER_PARTY_TYPE_BY_TYPE: Record<string, string> = { [PAYER_TYPE.MERCHANT]: "MERCHANT", [PAYER_TYPE.USER]: "WALLET_USER" };

export const PAYER_TYPE_LABELS: Record<string, { vi: string; en: string }> = {
    MERCHANT: { vi: "Merchant", en: "Merchant" },
    USER: { vi: "Người dùng Ví GooPay", en: "GooPay Wallet user" }
};

export const SERVICE_LABELS: Record<string, { vi: string; en: string }> = {
    COLLECTION_DISBURSEMENT: { vi: "Dịch vụ Thu chi hộ", en: "Collection - disbursement service" }
};

export const CHANNEL_LABELS: Record<string, { vi: string; en: string }> = {
    WALLET: { vi: "Ví", en: "Wallet" },
    GOOPAY_WALLET: { vi: "Ví Goopay", en: "Goopay wallet" },
    VIET_QR: { vi: "VietQR", en: "VietQR" },
    ATM: { vi: "Thẻ ATM nội địa", en: "Domestic ATM card" },
    CC: { vi: "Thẻ quốc tế", en: "International card" },
    BANK_TRANSFER: { vi: "Chuyển khoản ngân hàng", en: "Bank transfer" },
    INSTALLMENT: { vi: "Trả góp qua thẻ tín dụng", en: "Installment" }
};

export const isEmptyValue = (v: any): boolean => v === undefined || v === null || (typeof v === "string" && v.trim() === "");
const like = (value: string) => ({ $regex: _.escapeRegExp(String(value).trim()), $options: "i" });
/** A merchant lookup that found nothing gives an empty $in: the export is empty instead of dropping the condition */
const matchIds = (merchantId: string | null) => ({ $in: merchantId ? [merchantId] : [] });

/** info.billId may be stored as a number or a string */
export const billIdVariants = (billId: string | number): (string | number)[] => {
    const text = String(billId).trim();
    const asNumber = Number(text);
    return text !== "" && Number.isSafeInteger(asNumber) ? [asNumber, String(asNumber)] : [text];
};

/** The id to look the order up by: a numeric id within the safe integers as a number (payment-bills._id), anything else as it is */
export const toBillKey = (billId: string | number): string | number => {
    const asNumber = Number(billId);
    return Number.isSafeInteger(asNumber) ? asNumber : billId;
};

/** Base condition of the screen: the conditions of GET /ops/collection-disbursement/disbursements */
export const baseFilter = (): Record<string, any> => ({
    cdFlow: DISBURSEMENT_FLOW,
    isDelete: { $ne: true }
});

/**
 * Filters mirroring buildFilter of opsSearchDisbursementTrans (core-trans-proxy-history-service-v2). The merchant ids of payerCode and
 * merchantEmail are looked up by getConfig.
 */
export const buildFilter = (params: any, merchantIds: { payer?: string | null; master?: string | null } = {}): Record<string, any> => {
    const filter: Record<string, any> = baseFilter();
    const and: Record<string, any>[] = [];

    if (!isEmptyValue(params.transId)) { filter.transId = String(params.transId).trim(); }
    if (!isEmptyValue(params.status)) {
        const statuses = String(params.status).split(",").map(item => item.trim()).filter(Boolean);
        if (statuses.length > 0) { filter.status = { $in: statuses }; }
    }
    if (!isEmptyValue(params.serviceCode)) { filter.serviceCode = String(params.serviceCode).trim(); }
    if (!isEmptyValue(params.merchantTransId)) { filter.merchantTransId = like(params.merchantTransId); }
    if (!isEmptyValue(params.billId)) {
        and.push({ "info.billId": { $in: billIdVariants(params.billId) } });
    }
    if (params.dateFr || params.dateTo) {
        filter.createdAt = {};
        if (params.dateFr) { filter.createdAt.$gte = new Date(params.dateFr); }
        if (params.dateTo) { filter.createdAt.$lte = new Date(params.dateTo); }
    }
    if (!isEmptyValue(params.channelId)) { filter.channelId = String(params.channelId).trim(); }
    if (!isEmptyValue(params.connector)) { filter.connectorCode = String(params.connector).trim().toLowerCase(); }
    if (!isEmptyValue(params.payerType)) { filter["sender.partyType"] = PAYER_PARTY_TYPE_BY_TYPE[params.payerType]; }
    if (!isEmptyValue(params.payerCode)) {
        const payerIds = matchIds(merchantIds.payer ?? null);
        and.push({ $or: [{ "info.merchantInfo.id": payerIds }, { "sender.merchantId": payerIds }] });
    }
    if (!isEmptyValue(params.merchantEmail)) { filter["info.merchantInfo.id"] = matchIds(merchantIds.master ?? null); }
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

/** Same masking as the admin portal gateway: first letter of each word, then at least 2 stars */
export const maskName = (value: any): string => {
    if (!value) { return ""; }
    return String(value)
        .split(" ")
        .map(part => (part.length <= 1 ? part : `${part.slice(0, 1)}${"*".repeat(Math.max(2, part.length - 1))}`))
        .join(" ");
};

const firstPresent = (...values: unknown[]): string | null => {
    const found = values.find(value => value !== undefined && value !== null && value !== "");
    return found === undefined ? null : String(found);
};

/** Same as toPayer of the list API */
export const toPayer = (payer: any): { type: string | null; code: string | null; name: string | null } => {
    if (payer?.merchantCode) {
        return { type: PAYER_TYPE.MERCHANT, code: payer.merchantCode, name: payer.merchantName ?? payer.name ?? null };
    }
    if (payer?.userId) {
        return { type: PAYER_TYPE.USER, code: payer.userId, name: payer.userName ?? payer.name ?? null };
    }
    return { type: null, code: null, name: null };
};

/** Same as the connector of toBankTransfer of the list API: only for a transfer to a bank account */
export const toConnector = (row: any, payee: any): string | null => {
    const isBankTransfer = row?.channelId === BANK_TRANSFER_CHANNEL
        || Boolean(firstPresent(payee?.bankAccountNumber, row?.receiver?.bankCode, row?.receiver?.bankAccountNo, row?.info?.target?.credit));
    return isBankTransfer ? firstPresent(row?.info?.connector, row?.info?.bankConnector) : null;
};

const findMerchantId = async (queryExecutor: (query: any) => Promise<any>, filter: Record<string, any>): Promise<string | null> => {
    const merchant = await queryExecutor(new GetMerchantQuery(filter));
    return merchant?.data?._id ? String(merchant.data._id) : null;
};

export const validate = (params: any, langCode: string = "vi"): PartnerDisbursementTransExportParams =>
    validateParams<PartnerDisbursementTransExportParams>(PartnerDisbursementTransExportParams, params || {}, langCode);

/**
 * Pre-filter hook (queryExecutor, ONCE before the chunk loop): the merchant ids of payerCode / merchantEmail and the orders of
 * transactionType. Per-chunk hook (subQueryClass / buildSubQueryParams / mergeData): the order fields of the chunk.
 */
export const getConfig = async (
    params: any,
    langCode: string = "vi",
    queryExecutor?: (query: any) => Promise<any>
): Promise<ExportConfig> => {
    const validated = validate(params, langCode);
    const merchantIds: { payer?: string | null; master?: string | null } = {};
    if (queryExecutor && !isEmptyValue(validated.payerCode)) {
        merchantIds.payer = await findMerchantId(queryExecutor, { merchantCode: String(validated.payerCode).trim(), isDelete: false });
    }
    if (queryExecutor && !isEmptyValue(validated.merchantEmail)) {
        merchantIds.master = await findMerchantId(queryExecutor, { merchantEmail: String(validated.merchantEmail).trim() });
    }
    const filter = buildFilter(validated, merchantIds);
    const sort = buildSort(validated);

    if (!isEmptyValue(validated.transactionType) && queryExecutor) {
        // transactionType is not on the history row: find the orders of that type, then filter by info.billId (same as the list API)
        const bills = await queryExecutor(new GetPaymentBillExportAuxiliaryQuery({
            transactionType: String(validated.transactionType).trim(),
            createdTo: validated.dateTo ? new Date(validated.dateTo) : undefined,
            limit: BILL_LOOKUP_LIMIT
        }));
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
                    .map(toBillKey)
            )
        }),
        mergeData: (primaryData: any[], bills: any[]) => {
            const billMap = new Map<string, any>((bills || []).map(bill => [String(bill._id), bill]));
            return (primaryData || []).map(row => {
                const bill = billMap.get(String(row?.info?.billId));
                return {
                    ...row,
                    merchantTransId: bill?.merchantTransId ?? row?.info?.merchantTransId ?? "",
                    merchantEmail: bill?.merchantInfo?.email ?? "",
                    payer: toPayer(bill?.transactionParties?.payer),
                    connector: toConnector(row, bill?.transactionParties?.payee),
                    transactionType: bill?.embedData?.transactionType ?? ""
                };
            });
        },
        // Same columns and order as the screen Giao dịch chi hộ
        columns: [
            { vi: "STT", en: "No." },
            { vi: "Ngày tạo", en: "Created at" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Mã chi hộ", en: "Disbursement code" },
            { vi: "Số tiền", en: "Amount" },
            { vi: "Mã GD merchant", en: "Merchant transaction ID" },
            { vi: "Tài khoản merchant", en: "Merchant account" },
            { vi: "Loại bên trả tiền", en: "Payer type" },
            { vi: "Mã bên trả tiền", en: "Payer code" },
            { vi: "Tên bên trả tiền", en: "Payer name" },
            { vi: "Loại dịch vụ", en: "Service type" },
            { vi: "Kênh thanh toán", en: "Payment channel" },
            { vi: "Connector", en: "Connector" },
            { vi: "Loại giao dịch đối tác", en: "Partner transaction type" }
        ],
        fileName: {
            // The file name is also the sheet name, and Excel allows at most 31 characters in a sheet name
            vi: moment().format("DD-MM-YYYY") + "_Giao_dich_chi_ho",
            en: moment().format("DD-MM-YYYY") + "_Disbursements"
        },
        // <= 500 ids per $in of the per-chunk order lookup
        chunkSize: 500,
        maxRecords: 2_000_000
    };
};

const formatTime = (value: any): string => (value ? moment(value).utcOffset(7).format("DD/MM/YYYY HH:mm:ss") : "");
const labelOf = (labels: Record<string, { vi: string; en: string }>, value: any, lang: "vi" | "en"): string =>
    isEmptyValue(value) ? "" : labels[value]?.[lang] || String(value);

/** Same order as the columns */
export const transformRow = (item: any, rowIndex: number, langCode: string = "vi"): any[] => {
    const lang: "vi" | "en" = langCode === "en" ? "en" : "vi";
    // A status without a label in TRANSACTION_STATUS_LIST is written as its raw name
    const statusType = TRANSACTION_STATUS_LIST.find((s: any) => s.value === item.status);
    const payer = item.payer || {};

    return [
        rowIndex,
        formatTime(item.createdAt),
        safeText(statusType?.label?.[lang] || item.status),
        safeText(item.transId),
        item.value ?? 0,
        safeText(item.merchantTransId),
        safeText(item.merchantEmail),
        labelOf(PAYER_TYPE_LABELS, payer.type, lang),
        safeText(payer.code),
        safeText(maskName(payer.name)),
        labelOf(SERVICE_LABELS, item.serviceCode, lang),
        labelOf(CHANNEL_LABELS, item.channelId, lang),
        safeText(item.connector),
        safeText(item.transactionType)
    ];
};
