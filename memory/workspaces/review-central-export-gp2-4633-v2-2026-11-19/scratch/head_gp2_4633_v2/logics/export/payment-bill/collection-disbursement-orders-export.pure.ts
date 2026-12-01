// Pure functions cho CollectionDisbursementOrdersExport logic
import moment from "moment";
import _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllCollectionDisbursementOrdersExportQuery } from "../../../domain/queries";
import { CollectionDisbursementOrdersExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import { PAYMENT_STATUS_LIST } from "../../../utils/constants";

export const BIZ_DOMAIN_TRANSFER = "TRANSFER_BIZ";

export const PARTY_TYPE = {
    WALLET_USER: "WALLET_USER",
    MERCHANT: "MERCHANT",
    USER: "USER"
} as const;

export const BILL_PARTY_TYPE_LABELS: Record<string, { vi: string; en: string }> = {
    WALLET_USER: { vi: "Người dùng Ví GooPay", en: "GooPay Wallet user" },
    MERCHANT: { vi: "Merchant", en: "Merchant" }
};

const isEmptyValue = (value: any): boolean => value === undefined || value === null || value === "";
const escapeRegex = (text: string): string => text ? text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&") : "";

const buildRegexSearch = (val: string) => {
    if (typeof val === "string" && val.trim().length >= 3) {
        return { $regex: escapeRegex(val.trim()), $options: "i" };
    }
    return val;
};

export const buildPartyTypeCondition = (party: "payer" | "payee", type: string): object | null => {
    const path = `transactionParties.${party}`;
    const empty = [null, ""];
    let partyType: string;
    let inferred: object;
    if (type === PARTY_TYPE.MERCHANT) {
        partyType = PARTY_TYPE.MERCHANT;
        inferred = { [`${path}.merchantCode`]: { $nin: empty } };
    } else if (type === PARTY_TYPE.WALLET_USER || type === PARTY_TYPE.USER) {
        partyType = PARTY_TYPE.WALLET_USER;
        inferred = {
            [`${path}.merchantCode`]: { $in: empty },
            $or: [
                { [`${path}.userId`]: { $nin: empty } },
                { [`${path}.driverId`]: { $nin: empty } }
            ]
        };
    } else {
        return null;
    }
    return {
        $or: [
            { [`${path}.partyType`]: partyType },
            { [`${path}.partyType`]: null, ...inferred }
        ]
    };
};

export const getPartyType = (party: any): string | null => {
    if (!party || typeof party !== "object") { return null; }
    if (!isEmptyValue(party.partyType)) {
        return [PARTY_TYPE.MERCHANT, PARTY_TYPE.WALLET_USER].includes(party.partyType) ? party.partyType : null;
    }
    if (!isEmptyValue(party.merchantCode)) { return PARTY_TYPE.MERCHANT; }
    if (!isEmptyValue(party.userId) || !isEmptyValue(party.driverId)) { return PARTY_TYPE.WALLET_USER; }
    return null;
};

export const getPartyCode = (party: any): string => party?.merchantCode || party?.userId || "";
export const getPartyName = (party: any): string => party?.name || party?.userName || "";

export const buildCollectionDisbursementOrdersFilter = (params: any) => {
    const filter: { [k: string]: any } = {};
    const andConditions: object[] = [{ bizDomain: BIZ_DOMAIN_TRANSFER }];

    if ("merchantId" in params && !isEmptyValue(params.merchantId)) {
        filter["merchantInfo.id"] = params.merchantId;
    }
    if ("channelID" in params && !isEmptyValue(params.channelID)) {
        filter.$or = [{ channelID: params.channelID }, { "payments.channelID": params.channelID }];
    }
    if ("merchantEmail" in params && params.merchantEmail) {
        filter["merchantInfo.email"] = buildRegexSearch(params.merchantEmail);
    }
    if ("merchantCode" in params && params.merchantCode) {
        filter["merchantInfo.merchantCode"] = buildRegexSearch(params.merchantCode);
    }

    ["apiType", "state", "partnerCode", "serviceCode", "trackingId"].forEach(field => {
        if (field in params && !isEmptyValue(params[field])) {
            filter[field] = params[field];
        }
    });

    ["orderId", "merchantTransId"].forEach(field => {
        if (field in params && params[field]) {
            filter[field] = buildRegexSearch(params[field]);
        }
    });

    if (params.isCapturedPayment === "true") {
        filter.holdingStep = { $nin: [undefined, null, ""] };
    }
    if ("holdingStep" in params && !isEmptyValue(params.holdingStep)) {
        filter.holdingStep = params.holdingStep;
    }
    if ("payerMerchantCode" in params && params.payerMerchantCode) {
        const regex = buildRegexSearch(params.payerMerchantCode);
        andConditions.push({
            $or: [{ "transactionParties.payer.merchantCode": regex }, { "transactionParties.payer.userId": regex }]
        });
    }
    if ("payeeMerchantCode" in params && params.payeeMerchantCode) {
        const regex = buildRegexSearch(params.payeeMerchantCode);
        andConditions.push({
            $or: [{ "transactionParties.payee.merchantCode": regex }, { "transactionParties.payee.userId": regex }]
        });
    }

    for (const [paramKey, party] of [["payerType", "payer"], ["payeeType", "payee"]] as const) {
        if (!params[paramKey]) { continue; }
        const condition = buildPartyTypeCondition(party, params[paramKey]);
        if (condition) { andConditions.push(condition); }
    }

    if ("dateFr" in params || "dateTo" in params) {
        filter.createdAt = {};
        if ("dateFr" in params && params.dateFr) { filter.createdAt.$gte = new Date(params.dateFr); }
        if ("dateTo" in params && params.dateTo) { filter.createdAt.$lte = new Date(params.dateTo); }
    }
    if ("updatedFr" in params || "updatedTo" in params) {
        filter.lastUpdatedAt = {};
        if ("updatedFr" in params && params.updatedFr) { filter.lastUpdatedAt.$gte = new Date(params.updatedFr); }
        if ("updatedTo" in params && params.updatedTo) { filter.lastUpdatedAt.$lte = new Date(params.updatedTo); }
    }

    filter.isDelete = false;
    filter.$and = [...(filter.$and || []), ...andConditions];
    return filter;
};

export const buildCollectionDisbursementOrdersSort = (params: any): object => {
    if (params?.sortBy && !isEmptyValue(params?.sortType)) {
        const sortOrder = params.sortType === "asc" || params.sortType === "1" || params.sortType === 1 ? 1 : -1;
        return { [params.sortBy]: sortOrder };
    }
    return { createdAt: -1 };
};

export const validate = (params: any, langCode: string = "vi"): CollectionDisbursementOrdersExportParams =>
    validateParams<CollectionDisbursementOrdersExportParams>(CollectionDisbursementOrdersExportParams, params || {}, langCode);

export const getConfig = (params: any, langCode: string = "vi"): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildCollectionDisbursementOrdersFilter(validatedParams);
    const sort = buildCollectionDisbursementOrdersSort(validatedParams);

    return {
        query: new GetAllCollectionDisbursementOrdersExportQuery(filter, sort),
        columns: [
            { vi: "STT", en: "Order" },
            { vi: "Ngày tạo", en: "Created at" },
            { vi: "Mã giao dịch merchant", en: "Merchant transaction ID" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Tài khoản merchant", en: "Merchant account" },
            { vi: "Loại bên trả tiền", en: "Payer type" },
            { vi: "Mã bên trả tiền", en: "Payer code" },
            { vi: "Tên bên trả tiền", en: "Payer name" },
            { vi: "Loại bên thụ hưởng", en: "Payee type" },
            { vi: "Mã bên thụ hưởng", en: "Payee code" },
            { vi: "Tên bên thụ hưởng", en: "Payee name" },
            { vi: "Mã dịch vụ", en: "Service code" },
            { vi: "Số tiền", en: "Amount" },
            { vi: "Số tiền thực nhận", en: "Paid amount" },
            { vi: "Loại tiền tệ", en: "Currency" },
            { vi: "Chứng từ đính kèm", en: "Attached document" },
            { vi: "Tên nền tảng", en: "Platform name" },
            { vi: "Ngày cập nhật", en: "Updated at" }
        ],
        fileName: {
            vi: moment().format("DD-MM-YYYY") + "_Don_Hang_Thu_Chi_Ho",
            en: moment().format("DD-MM-YYYY") + "_Transfer_Orders_List"
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en" = "vi"): any[] => {
    const lang: "vi" | "en" = langCode === "en" ? "en" : "vi";
    const statusType = PAYMENT_STATUS_LIST?.find(x => x.value === item.state);
    const payer = item.transactionParties?.payer;
    const payee = item.transactionParties?.payee;
    const payerTypeKey = getPartyType(payer);
    const payeeTypeKey = getPartyType(payee);

    const payerTypeLabel = payerTypeKey ? (BILL_PARTY_TYPE_LABELS[payerTypeKey]?.[lang] || payerTypeKey) : "";
    const payeeTypeLabel = payeeTypeKey ? (BILL_PARTY_TYPE_LABELS[payeeTypeKey]?.[lang] || payeeTypeKey) : "";

    const createdAt = item.createdAt ? moment(item.createdAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss") : "";
    const lastUpdatedAt = item.lastUpdatedAt ? moment(item.lastUpdatedAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss") : "";
    const currency = Array.isArray(item.currency) ? item.currency.join(", ") : (item.currency || "VND");
    const hasDocument = Boolean(item.hasDocument || item.invoiceDocument?.hasDocument);
    const platformName = _.get(item, "extraInfo.srcPlatformData.platformName") || "GOOPAY";

    return [
        rowIndex,
        createdAt,
        item.merchantTransId || "",
        statusType?.label?.[lang] || item.state || "",
        item.merchantInfoEmail || _.get(item, "merchantInfo.email") || "",
        payerTypeLabel,
        getPartyCode(payer),
        getPartyName(payer),
        payeeTypeLabel,
        getPartyCode(payee),
        getPartyName(payee),
        item.serviceCode || "",
        item.amount || 0,
        item.paidAmount || 0,
        currency,
        hasDocument ? "Yes" : "-",
        platformName,
        lastUpdatedAt
    ];
};
