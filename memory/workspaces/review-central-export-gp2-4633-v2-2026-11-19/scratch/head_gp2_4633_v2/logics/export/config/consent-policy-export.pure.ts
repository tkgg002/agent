import moment from "moment";
import { Errors } from "moleculer";
import { validateParams } from "../../../utils/validator";
import { ConsentPolicyExportParams } from "../../../data-transfers/params";
import { GetAllConsentPolicyExportQuery, GetListSystemConfigByKeyTypeQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { VALIDATION_MESSAGES, DEFAULT_VALIDATION_PREFIX } from "../../../defined/validation-message";
import {
    CONSENT_CONFIG_KEY_TYPE,
    CONSENT_POLICY_STAGE_LIST,
    CONSENT_POLICY_STATUS_LIST
} from "../../../utils/constants";

type Lang = "vi" | "en";

const containsRegex = (raw: any) => ({
    $regex: String(raw).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    $options: "i"
});

// undefined = not provided, null = invalid (same contract as config-service parseDateParam)
const parseDateParam = (raw: any): Date | undefined | null => {
    if (raw === undefined || raw === null || raw === "") {
        return undefined;
    }
    const d = new Date(raw);
    return isNaN(d.getTime()) ? null : d;
};

// Mirrors config-service consentPolicyLogic.getList so the file matches the list on screen
export const buildConsentPolicyExportFilter = (params: ConsentPolicyExportParams) => {
    const filter: any = { isDelete: false };

    if (params.owner) {
        filter.owner = containsRegex(params.owner);
    }
    if (params.type) {
        filter.type = params.type;
    }
    if (params.status) {
        filter.status = params.status;
    }
    if (params.stage) {
        filter.stage = params.stage;
    }
    if (params.version) {
        filter.version = containsRegex(params.version);
    }
    if (params.keyword) {
        filter.title = containsRegex(params.keyword);
    }
    if (params.rootOnly === true || params.rootOnly === "true") {
        filter.parentPolicyId = null;
    }

    const dateFr = parseDateParam(params.dateFr);
    const dateTo = parseDateParam(params.dateTo);
    if (dateFr || dateTo) {
        filter.createdAt = {};
    }
    if (dateFr) {
        filter.createdAt.$gte = dateFr;
    }
    if (dateTo) {
        filter.createdAt.$lte = dateTo;
    }

    const effectiveDateFr = parseDateParam(params.effectiveDateFr);
    const effectiveDateTo = parseDateParam(params.effectiveDateTo);
    if (effectiveDateFr || effectiveDateTo) {
        filter.effectiveDate = {};
    }
    if (effectiveDateFr) {
        filter.effectiveDate.$gte = effectiveDateFr;
    }
    if (effectiveDateTo) {
        filter.effectiveDate.$lte = effectiveDateTo;
    }

    return filter;
};

// config-service falls back to the model default ({ createdAt: -1, _id: -1 }) when no sort is given
const buildSort = (params: ConsentPolicyExportParams) => {
    if (params.sortBy && params.sortType) {
        return { [params.sortBy]: parseInt(String(params.sortType), 10) };
    }
    return { createdAt: -1, _id: -1 };
};

const getLabel = (list: { value: string; label: { vi: string; en: string } }[], value: string, langCode: Lang) => {
    const found = list.find(x => x.value === value);
    return found ? found.label[langCode] : value || "";
};

// Same resolution as config-service resolveConfigLabel: string value, or { vi, en } object
const resolveConfigLabel = (value: any, langCode: Lang): string | undefined => {
    if (typeof value === "string" && value.trim()) {
        return value;
    }
    if (value && typeof value === "object") {
        const label = value[langCode] || value.vi || value.en;
        if (typeof label === "string" && label.trim()) {
            return label;
        }
    }
    return undefined;
};

// Excel rejects cells longer than 32,767 characters
const EXCEL_CELL_MAX_LEN = 32_000;

const HTML_ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };

export const htmlToText = (html: string): string => String(html || "")
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (entity, code: string) => {
        if (code[0] === "#") {
            const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
            return isNaN(n) ? entity : String.fromCodePoint(n);
        }
        return HTML_ENTITIES[code.toLowerCase()] ?? entity;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

// LINK policies have no content, only links; TEXT (and legacy docs without displayType) use HTML content
const getPolicyContent = (item: any): string => {
    const links = Array.isArray(item.links) ? item.links.filter((l: any) => l && l.url) : [];
    const text = item.displayType === "LINK" || (!item.content && links.length > 0)
        ? links.map((l: any) => (l.label ? `${l.label}: ${l.url}` : l.url)).join("\n")
        : htmlToText(item.content);
    return text.length > EXCEL_CELL_MAX_LEN ? `${text.slice(0, EXCEL_CELL_MAX_LEN)}...` : text;
};

const formatDate = (date: any) => date ? moment(date).utcOffset(7).format("DD/MM/YYYY HH:mm:ss") : "";

export const validate = (params: any, langCode: string): ConsentPolicyExportParams => {
    const validated = validateParams<ConsentPolicyExportParams>(ConsentPolicyExportParams, params || {}, langCode);
    const dateKeys = ["dateFr", "dateTo", "effectiveDateFr", "effectiveDateTo"];
    if (dateKeys.some(key => parseDateParam((validated as any)[key]) === null)) {
        const lang: Lang = langCode === "en" ? "en" : "vi";
        throw new Errors.ValidationError(`${DEFAULT_VALIDATION_PREFIX[lang]}: ${VALIDATION_MESSAGES.ERR_INVALID_DATE[lang]}`);
    }
    return validated;
};

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildConsentPolicyExportFilter(validatedParams);
    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();
    const lang: Lang = langCode === "en" ? "en" : "vi";

    return {
        query: new GetAllConsentPolicyExportQuery(filter, buildSort(validatedParams)),
        subQueryClass: GetListSystemConfigByKeyTypeQuery,
        buildSubQueryParams: () => ({
            keyType: [CONSENT_CONFIG_KEY_TYPE.OWNER, CONSENT_CONFIG_KEY_TYPE.TYPE]
        }),
        mergeData: (primaryData: any[], configs: any[]) => {
            const ownerMap = new Map<string, any>();
            const typeMap = new Map<string, any>();
            (configs || []).forEach(c => {
                if (c.keyType === CONSENT_CONFIG_KEY_TYPE.OWNER) { ownerMap.set(c.key, c.value); }
                if (c.keyType === CONSENT_CONFIG_KEY_TYPE.TYPE) { typeMap.set(c.key, c.value); }
            });
            return primaryData.map(item => ({
                ...item,
                ownerName: resolveConfigLabel(ownerMap.get(item.owner), lang) || item.owner,
                typeName: resolveConfigLabel(typeMap.get(item.type), lang) || item.type
            }));
        },
        columns: [
            { vi: "STT", en: "No." },
            { vi: "Tên chính sách", en: "Policy name" },
            { vi: "Đơn vị sở hữu chính sách", en: "Policy owner" },
            { vi: "Loại chính sách", en: "Policy type" },
            { vi: "Phiên bản", en: "Version" },
            { vi: "Trạng thái duyệt", en: "Approval status" },
            { vi: "Trạng thái ban hành", en: "Publication status" },
            { vi: "Tạo bởi", en: "Created by" },
            { vi: "Ngày tạo", en: "Created at" },
            { vi: "Cập nhật bởi", en: "Updated by" },
            { vi: "Ngày cập nhật", en: "Updated at" },
            { vi: "Duyệt bởi", en: "Approved by" },
            { vi: "Ngày hiệu lực", en: "Effective date" },
            { vi: "Nội dung chính sách", en: "Policy content" }
        ],
        fileName: {
            vi: `${dateStr}_Danh_sach_chinh_sach_dong_y`,
            en: `${dateStr}_Consent_policy_list`
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: Lang): any[] => [
    rowIndex,
    item.title || "",
    item.ownerName || item.owner || "",
    item.typeName || item.type || "",
    item.version || "",
    getLabel(CONSENT_POLICY_STATUS_LIST, item.status, langCode),
    getLabel(CONSENT_POLICY_STAGE_LIST, item.stage, langCode),
    item.createdBy || "",
    formatDate(item.createdAt),
    item.lastUpdatedBy || "",
    formatDate(item.lastUpdatedAt),
    item.approvedBy || "",
    formatDate(item.effectiveDate),
    getPolicyContent(item)
];
