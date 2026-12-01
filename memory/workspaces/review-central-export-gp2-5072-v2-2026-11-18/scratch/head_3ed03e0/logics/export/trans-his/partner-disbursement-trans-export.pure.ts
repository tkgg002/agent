import moment from "moment";
import * as _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import {
    GetAllPartnerDisbursementTransExportQuery,
    GetMerchantQuery,
    IDisbursementCriteria
} from "../../../domain/queries";
import { IDisbursementExportItem } from "../../../domain/queries/trans-his/disbursement.contracts";
import { SENDER_PARTY_TYPE_BY_PAYER_TYPE } from "../../../domain/queries/trans-his/partner-disbursement-trans.defined";
import { PartnerDisbursementTransExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import {
    CHANNEL_LABELS,
    DISPLAY_DATETIME_FORMAT,
    DISPLAY_UTC_OFFSET_HOURS,
    EMPTY_AMOUNT,
    EXPORT_COLUMNS,
    ExportLang,
    FILE_DATE_FORMAT,
    FILE_NAME_SUFFIX,
    LabelTable,
    MASK_CHAR,
    MIN_MASK_LENGTH,
    NAME_SEPARATOR,
    PAYER_TYPE_LABELS,
    SERVICE_LABELS,
    STATUS_LABELS,
    STATUS_SEPARATOR,
    XLSX_MAX_DATA_ROWS
} from "./partner-disbursement-trans-export.defined";

export interface IPayerMerchantLookup {
    payerMerchantId: string | null;
    merchantInfoId: string | null;
}

export type ExportCell = string | number;

export type QueryExecutor = (query: object) => Promise<any>;

interface IMerchantFilter {
    merchantCode?: string;
    merchantEmail?: string;
    isDelete?: boolean;
}

const toPayerMerchantFilter = (payerCode?: string): IMerchantFilter | null => {
    const merchantCode = payerCode?.trim();
    return merchantCode ? { merchantCode, isDelete: false } : null;
};

const toOwnerMerchantFilter = (email?: string): IMerchantFilter | null => {
    const merchantEmail = email?.trim();
    return merchantEmail ? { merchantEmail } : null;
};

const findMerchantId = async (filter: IMerchantFilter | null, queryExecutor: QueryExecutor): Promise<string | null> => {
    if (!filter) {
        return null;
    }
    const response = await queryExecutor(new GetMerchantQuery(filter));
    const merchantId = response?.data?._id;
    return merchantId ? String(merchantId) : null;
};

const findMerchantIds = async (
    params: PartnerDisbursementTransExportParams,
    queryExecutor: QueryExecutor
): Promise<IPayerMerchantLookup> => {
    const payerFilter = toPayerMerchantFilter(params.payerCode);
    const ownerFilter = toOwnerMerchantFilter(params.merchantEmail);
    const [payerMerchantId, merchantInfoId] = await Promise.all([
        findMerchantId(payerFilter, queryExecutor),
        findMerchantId(ownerFilter, queryExecutor)
    ]);
    return { payerMerchantId, merchantInfoId };
};

const isBlankValue = (value: unknown): boolean => value === undefined || value === null || value === "";

const toExportLang = (langCode: string): ExportLang => (langCode === ExportLang.En ? ExportLang.En : ExportLang.Vi);

const toLabel = (labels: LabelTable, value: unknown, lang: ExportLang): string => {
    if (isBlankValue(value)) {
        return "";
    }
    const code = String(value);
    return labels[code]?.[lang] ?? code;
};

const trimToUndefined = (value?: string): string | undefined => {
    const text = value?.trim();
    return text ? text : undefined;
};

const toMatchIds = (merchantId: string | null): string[] => (merchantId ? [merchantId] : []);

const maskWord = (word: string): string => {
    if (word.length <= 1) {
        return word;
    }
    const maskLength = Math.max(MIN_MASK_LENGTH, word.length - 1);
    return `${word.slice(0, 1)}${MASK_CHAR.repeat(maskLength)}`;
};

const maskName = (value: string | null): string => {
    if (!value) {
        return "";
    }
    const words = String(value).split(NAME_SEPARATOR);
    return words.map(maskWord).join(NAME_SEPARATOR);
};

const formatCreatedAt = (createdAt?: Date | string): string => {
    if (!createdAt) {
        return "";
    }
    const displayTime = moment(createdAt).utcOffset(DISPLAY_UTC_OFFSET_HOURS);
    return displayTime.format(DISPLAY_DATETIME_FORMAT);
};

const toAmount = (value: unknown): number => {
    if (value === undefined || value === null) {
        return EMPTY_AMOUNT;
    }
    return Number(String(value));
};

const addTextFilters = (criteria: IDisbursementCriteria, params: PartnerDisbursementTransExportParams): void => {
    const transId = trimToUndefined(params.transId);
    if (transId) {
        criteria.transId = transId;
    }
    const merchantTransId = trimToUndefined(params.merchantTransId);
    if (merchantTransId) {
        criteria.merchantTransIdPattern = _.escapeRegExp(merchantTransId);
    }
    if (!isBlankValue(params.billId)) {
        criteria.billId = String(params.billId);
    }
    const connector = trimToUndefined(params.connector);
    if (connector) {
        criteria.connectorCode = connector.toLowerCase();
    }
};

const addCodeFilters = (criteria: IDisbursementCriteria, params: PartnerDisbursementTransExportParams): void => {
    if (params.status) {
        criteria.statuses = params.status.split(STATUS_SEPARATOR);
    }
    if (params.serviceCode) {
        criteria.serviceCode = params.serviceCode;
    }
    if (params.channelId) {
        criteria.channelId = params.channelId;
    }
    if (params.payerType) {
        criteria.senderPartyType = SENDER_PARTY_TYPE_BY_PAYER_TYPE[params.payerType];
    }
};

const addMerchantFilters = (
    criteria: IDisbursementCriteria,
    params: PartnerDisbursementTransExportParams,
    lookup: IPayerMerchantLookup
): void => {
    if (params.payerCode) {
        criteria.payerMerchantIds = toMatchIds(lookup.payerMerchantId);
    }
    if (params.merchantEmail) {
        criteria.merchantInfoIds = toMatchIds(lookup.merchantInfoId);
    }
};

const buildCriteria = (
    params: PartnerDisbursementTransExportParams,
    lookup: IPayerMerchantLookup
): IDisbursementCriteria => {
    const criteria: IDisbursementCriteria = {
        dateFr: new Date(params.dateFr),
        dateTo: new Date(params.dateTo)
    };
    addTextFilters(criteria, params);
    addCodeFilters(criteria, params);
    addMerchantFilters(criteria, params, lookup);
    return criteria;
};

export const validate = (params: unknown, langCode: string = ExportLang.Vi): PartnerDisbursementTransExportParams => {
    const input = params ?? {};
    return validateParams<PartnerDisbursementTransExportParams>(PartnerDisbursementTransExportParams, input, langCode);
};

export const getConfig = async (
    rawParams: unknown,
    langCode: string,
    queryExecutor: QueryExecutor
): Promise<ExportConfig> => {
    const params = validate(rawParams, langCode);
    const lookup = await findMerchantIds(params, queryExecutor);
    const criteria = buildCriteria(params, lookup);
    const transactionType = trimToUndefined(params.transactionType);
    const fileDate = moment().format(FILE_DATE_FORMAT);
    return {
        query: new GetAllPartnerDisbursementTransExportQuery(criteria, transactionType),
        columns: [...EXPORT_COLUMNS],
        fileName: {
            vi: `${fileDate}${FILE_NAME_SUFFIX.vi}`,
            en: `${fileDate}${FILE_NAME_SUFFIX.en}`
        },
        maxRecords: XLSX_MAX_DATA_ROWS
    };
};

export const transformRow = (item: IDisbursementExportItem, rowIndex: number, langCode: string): ExportCell[] => {
    const lang = toExportLang(langCode);
    return [
        rowIndex,
        formatCreatedAt(item.createdAt),
        toLabel(STATUS_LABELS, item.status, lang),
        item.transId ?? "",
        toAmount(item.value),
        item.merchantTransId ?? "",
        item.merchantEmail ?? "",
        toLabel(PAYER_TYPE_LABELS, item.payer.type, lang),
        item.payer.code ?? "",
        maskName(item.payer.name),
        toLabel(SERVICE_LABELS, item.serviceCode, lang),
        toLabel(CHANNEL_LABELS, item.channelId, lang),
        item.connector ?? "",
        item.transactionType ?? ""
    ];
};
