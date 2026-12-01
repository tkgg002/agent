// Pure functions of PartnerUserReserveExport (UC04 - Biến động khoản đảm bảo user)
import moment from "moment";
import * as _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllTransHisExportQuery, GetMerchantByCodesExportAuxiliaryQuery } from "../../../domain/queries";
import { PartnerUserReserveExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import { TRANSACTION_STATUS_LIST } from "../../../utils/constants";

export const TRANS_TYPE_RESERVE = "PARTNER_RESERVE";
export const TRANS_TYPE_RELEASE = "PARTNER_RESERVE_RELEASE";
const STATUS_SUCCESS = "SUCCESS";

/** Trạng thái sau biến động (UC04.R02) */
export const RESERVE_STATUS_LABELS: Record<string, { vi: string; en: string }> = {
    PENDING: { vi: "Chờ kích hoạt", en: "Pending" },
    AUTHORIZED: { vi: "Đang hiệu lực", en: "Authorized" },
    TERMINATED: { vi: "Đã chấm dứt", en: "Terminated" }
};

/**
 * Fields the export reads from trans-his (same select for the Mongo and the Postgres source): the row builder and the merchant hook.
 * Not the whole info / sender documents.
 */
export const SELECT_FIELDS = {
    "transId": 1,
    "transType": 1,
    "status": 1,
    "value": 1,
    "noted": 1,
    "createdAt": 1,
    "sender.customerId": 1,
    "sender.phone": 1,
    "sender.fullName": 1,
    "info.extData": 1,
    "info.senderBalance": 1,
    "info.receiverBalance": 1
};

export const isEmptyValue = (v: any): boolean => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

/** "A, B,,C" -> ["A", "B", "C"] */
export const splitCsv = (v: unknown): string[] =>
    String(v)
        .split(",")
        .map(item => item.trim())
        .filter(Boolean);

/** The merchant code of a row, as text: info.extData.merchantCode may be stored as a number */
const merchantCodeOf = (row: any): string => String(row?.info?.extData?.merchantCode ?? "").trim();

/** Conditions of the screen (same as the list API: the gateway adds trans_type IN (PARTNER_RESERVE, PARTNER_RESERVE_RELEASE)) */
export const baseFilter = (): Record<string, any> => ({
    transType: { $in: [TRANS_TYPE_RESERVE, TRANS_TYPE_RELEASE] },
    // a deleted row (isDelete true) is not a movement; a missing or null flag is kept (same as the collection export)
    isDelete: { $ne: true }
});

/** UC04.R03 filters, mirroring buildFilter of GET /ops/collection-disbursement/reserve-movements (exact match, trimmed) */
export const buildFilter = (params: any): Record<string, any> => {
    const filter: Record<string, any> = baseFilter();
    if (!isEmptyValue(params.reserveId)) { filter["info.extData.reserveId"] = String(params.reserveId).trim(); }
    if (!isEmptyValue(params.merchantCode)) { filter["info.extData.merchantCode"] = String(params.merchantCode).trim(); }
    if (!isEmptyValue(params.partnerUserId)) { filter["info.extData.partnerUserId"] = String(params.partnerUserId).trim(); }
    const rawStatuses = isEmptyValue(params.status) ? [] : splitCsv(params.status);
    let statuses: string[] | null = rawStatuses.length > 0 ? rawStatuses : null;
    if (!isEmptyValue(params.statusAfter)) {
        const afterList = splitCsv(params.statusAfter);
        if (afterList.length > 0) {
            filter["info.extData.statusAfter"] = { $in: afterList };
            // statusAfter is only known for a successful transfer and is shown for those rows only, so the filter must not return the others
            statuses = (statuses ?? [STATUS_SUCCESS]).filter(status => status === STATUS_SUCCESS);
        }
    }
    if (statuses) { filter.status = { $in: statuses }; }
    if (params.dateFr || params.dateTo) {
        filter.createdAt = {};
        if (params.dateFr) { filter.createdAt.$gte = new Date(params.dateFr); }
        if (params.dateTo) { filter.createdAt.$lte = new Date(params.dateTo); }
    }
    return filter;
};

const SORTABLE: Record<string, string> = { createdAt: "createdAt", value: "value", status: "status", transId: "transId" };

export const buildSort = (params: any): object => {
    const field = params?.sortBy ? SORTABLE[params.sortBy] : undefined;
    if (field && !isEmptyValue(params?.sortType)) {
        const type = String(params.sortType).trim().toLowerCase();
        const asc = type === "asc" || type === "ascend" || type === "1";
        return { [field]: asc ? 1 : -1 };
    }
    return { createdAt: -1 };
};

/** Neutralize a text cell that a spreadsheet would run as a formula (starts with = + - @, tab, CR or LF) */
export const safeText = (value: any): string => {
    const text = value === undefined || value === null ? "" : String(value);
    return /^[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
};

/** Balances come as numbers, numeric strings or Extended JSON wrappers such as {"$numberInt": "10"} */
export const toNumber = (value: unknown): number | null => {
    const raw = _.isPlainObject(value) ? Object.values(value as object)[0] : value;
    if (raw === null || raw === undefined || typeof raw === "boolean" || Array.isArray(raw)) { return null; }
    const normalized = typeof raw === "string" ? raw.trim() : raw;
    if (normalized === "") { return null; }
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Reserve wallet balance before / after the transfer, as the list API computes it: info.senderBalance and info.receiverBalance are the
 * balances of the two wallets before the transfer, so the reserve wallet balance before is the receiver balance for a reserve and the
 * sender balance for a release. The balance after is only known for a successful transfer.
 */
export const reserveBalance = (item: any): { before: number | null; after: number | null } => {
    const release = item.transType === TRANS_TYPE_RELEASE;
    const before = toNumber(release ? item.info?.senderBalance : item.info?.receiverBalance);
    const amount = toNumber(item.value);
    if (before === null || amount === null || item.status !== STATUS_SUCCESS) {
        return { before, after: null };
    }
    return { before, after: release ? before - amount : before + amount };
};

export const validate = (params: any, langCode: string = "vi"): PartnerUserReserveExportParams =>
    validateParams<PartnerUserReserveExportParams>(PartnerUserReserveExportParams, params || {}, langCode);

export const getConfig = (params: any, langCode: string = "vi"): ExportConfig => {
    const validated = validate(params, langCode);
    return {
        query: new GetAllTransHisExportQuery(buildFilter(validated), buildSort(validated), SELECT_FIELDS),
        // Per-chunk hook of BaseExportProcessor: the email and name of the merchants of the chunk (one $in, <= chunkSize codes)
        subQueryClass: GetMerchantByCodesExportAuxiliaryQuery,
        buildSubQueryParams: (primaryData: any[]) => ({
            merchantCodes: _.uniq((primaryData || []).map(merchantCodeOf).filter(Boolean))
        }),
        mergeData: (primaryData: any[], merchants: any[]) => {
            const merchantMap = new Map<string, any>((merchants || []).map(merchant => [String(merchant.merchantCode), merchant]));
            return (primaryData || []).map(row => {
                const merchant = merchantMap.get(merchantCodeOf(row));
                return { ...row, merchantEmail: merchant?.merchantEmail || "", merchantName: merchant?.name || "" };
            });
        },
        // Columns in the order of Template-bien-dong-khoan-dam-bao-user.xlsx
        columns: [
            { vi: "STT", en: "NO." },
            { vi: "Mã bản ghi", en: "Record ID" },
            { vi: "Ngày tạo", en: "Created At" },
            { vi: "Mã người dùng GooPay", en: "GooPay User ID" },
            { vi: "Mã user liên kết", en: "Linked User ID" },
            { vi: "Số điện thoại", en: "Phone" },
            { vi: "Tên người dùng", en: "User Name" },
            { vi: "Mã merchant", en: "Merchant Code" },
            { vi: "Tài khoản merchant", en: "Merchant Account" },
            { vi: "Tên merchant", en: "Merchant Name" },
            { vi: "Trạng thái sau biến động", en: "Status After Change" },
            { vi: "Hạn mức khoản đảm bảo", en: "Reserve Limit" },
            { vi: "Số dư trước biến động", en: "Balance Before" },
            { vi: "Số dư sau biến động", en: "Balance After" },
            { vi: "Trạng thái giao dịch", en: "Transaction Status" },
            { vi: "Ghi chú", en: "Note" }
        ],
        fileName: {
            // The file name is also the sheet name, and Excel allows at most 31 characters in a sheet name
            vi: moment().utcOffset(7).format("DD-MM-YYYY") + "_Bien_dong_dam_bao",
            en: moment().utcOffset(7).format("DD-MM-YYYY") + "_Reserve_movements"
        },
        // <= 500 codes per $in of the per-chunk merchant lookup
        chunkSize: 500,
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: string = "vi"): any[] => {
    const lang: "vi" | "en" = langCode === "en" ? "en" : "vi";
    const extData = item.info?.extData ?? {};
    const createdAt = item.createdAt ? moment(item.createdAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss") : "";
    const { before, after } = reserveBalance(item);
    // partner-service writes the profile outcome of a successful transfer into extData (GP2-4632); it holds only for a successful transfer
    const succeeded = item.status === STATUS_SUCCESS;
    const statusAfter = succeeded ? extData.statusAfter : undefined;
    const reserveLimit = succeeded ? toNumber(extData.reserveLimit) : null;
    const txStatus = TRANSACTION_STATUS_LIST.find((s: any) => s.value === item.status);

    return [
        rowIndex,
        // the record id the list API shows as reserveId (info.extData.reserveId, the partner reserve id)
        safeText(extData.reserveId),
        createdAt,
        safeText(item.sender?.customerId),
        safeText(extData.partnerUserId),
        safeText(item.sender?.phone),
        safeText(item.sender?.fullName),
        safeText(extData.merchantCode),
        safeText(item.merchantEmail || extData.merchant?.email),
        safeText(item.merchantName || extData.merchant?.name),
        // Filled only when the record carries it (rows made before GP2-4632 do not)
        safeText(RESERVE_STATUS_LABELS[statusAfter]?.[lang] || statusAfter),
        reserveLimit ?? "",
        before ?? "",
        after ?? "",
        safeText(txStatus?.label?.[lang] || item.status),
        safeText(item.noted || extData.remark)
    ];
};
