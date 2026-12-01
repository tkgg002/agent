# 09. Tasks Solution — `gp2_4633` (Single Optimal Solution & Code Demo — Propose-Only)

## 1. Kiến trúc Giải pháp Duy nhất (Ánh xạ 1–1 từ `F-01` $\rightarrow$ `F-04`, tuân thủ `L107`, `L108`, `L109`)

1. **Giải quyết `F-02` (Git Hygiene):** Tạo nhánh sạch trực tiếp từ `origin/develop` (`10dfef8`), không merge `testing-1.10.0`.
2. **Giải quyết `F-01` (Canonical Postgres + Streaming `chunkSize: 500` Pattern):**
   - **Xoá bỏ hoàn toàn** 2 file handler/query riêng lẻ: `domain/queries/trans-his/GetAllPartnerUserReserveExportQuery.ts` và `domain/handlers/trans-his/GetAllPartnerUserReserveExportHandler.ts` (cùng test riêng của handler đó).
   - **Mở rộng `models/trans-his-pg/trans-his-pg.query.ts`:** Thêm 4 đường dẫn `info.extData.{reserveId,merchantCode,partnerUserId,statusAfter}` vào `JSON_STRING_PATHS` và bổ sung nhánh toán tử `"$in"` trong `jsonStringSql` (100% parameterized SQL `$n`, khớp ngữ nghĩa `core-trans-proxy-history-service-v2`).
   - **Thêm Query phụ đơn trách nhiệm cho Merchant (`domain/queries/merchant/GetListMerchantByCodesQuery.ts` + `domain/handlers/merchant/GetListMerchantByCodesHandler.ts`):** Đối xứng 1:1 với `GetListMerchantByIdsQuery` / `GetListMerchantByIdsHandler` có sẵn, chỉ đọc `MerchantModel` theo `{ merchantCode: { $in: merchantCodes }, isDelete: false }` với projection `{ merchantCode: 1, merchantEmail: 1, name: 1 }`.
   - **Chuẩn hoá `PartnerUserReserveExport` & `partner-user-reserve-export.pure.ts`:**
     - `getRequiredModelName()` trả về `[...transHisModelNames(), "MerchantModel"]` (`L107`).
     - Dùng `GetAllTransHisExportQuery(buildFilter(validated), buildSort(validated), SELECT_FIELDS)` + `subQueryClass: GetListMerchantByCodesQuery` + `buildSubQueryParams` + `mergeData` + `chunkSize: 500` (`L109`).
3. **Giải quyết `F-03` & `F-04` (Validation, Filter Trimming, `toNumber`, `safeText`):**
   - Sửa `ExceedDateRangeValidator` thành `return dateDiff >= 0 && dateDiff <= MAX_DAYS_EXPORT;`.
   - Sửa `isEmptyValue` kiểm tra `typeof v === "string" && v.trim() === ""`; `.map(s => s.trim()).filter(Boolean)` cho cả `status` lẫn `statusAfter`; thêm `isDelete: { $ne: true }` vào `baseFilter()`.
   - Sửa `toNumber` xử lý chuẩn chuỗi trắng, BSON `Decimal128`/`Long`, và chỉ bóc wrapper EJSON số hợp lệ; thêm `\n` vào regex `safeText` (`/^[=+\-@\t\r\n]/`).

---

## 2. Code Demo Đề xuất (Propose-Only)

### 2.1. `models/trans-his-pg/trans-his-pg.query.ts` (Hỗ trợ `info.extData.*` và `$in` trên `JSON_STRING_PATHS`)
```typescript
const JSON_STRING_PATHS: Readonly<Record<string, { column: "info" | "sender"; segments: readonly string[]; operators: readonly string[] }>> = {
	// UC02 (partner collection export): the filters on the collection row
	"info.masterMerchantInfo.email": { column: "info", segments: ["masterMerchantInfo", "email"], operators: ["$regex"] },
	"info.merchantInfo.code": { column: "info", segments: ["merchantInfo", "code"], operators: ["$regex"] },
	"info.masterMerchantInfo.merchantEmail": { column: "info", segments: ["masterMerchantInfo", "merchantEmail"], operators: ["eq"] },
	"info.bankConnector": { column: "info", segments: ["bankConnector"], operators: ["eq"] },
	"info.bankTransferResponse.partnerCode": { column: "info", segments: ["bankTransferResponse", "partnerCode"], operators: ["$regex"] },
	// UC04 (partner user reserve export): the filters on info.extData
	"info.extData.reserveId": { column: "info", segments: ["extData", "reserveId"], operators: ["eq"] },
	"info.extData.merchantCode": { column: "info", segments: ["extData", "merchantCode"], operators: ["eq"] },
	"info.extData.partnerUserId": { column: "info", segments: ["extData", "partnerUserId"], operators: ["eq"] },
	"info.extData.statusAfter": { column: "info", segments: ["extData", "statusAfter"], operators: ["$in"] }
};

function jsonStringSql(key: string, spec: unknown, bind: Bind): string {
	const { column, segments, operators: allowed } = JSON_STRING_PATHS[key];
	const operators = operatorsOf(key, spec, allowed);
	if (operators.length !== 1) { return refuse("unsupported_operator", `"${shown(key)}" (one operator)`); }
	const [name, operand] = operators[0];
	if (name === "$in") {
		const items = listOf(key, operand);
		if (items.some(item => typeof item !== "string")) {
			return refuse("unsupported_value", `value of "${shown(key)}" (strings are expected)`);
		}
		const texts = items.map(item => textOf(key, item));
		if (texts.length === 0) { return "FALSE"; }
		const from = candidates(`payload.${column}`, segments, bind);
		return `EXISTS (SELECT 1 FROM ${from} AS cand(v) WHERE jsonb_typeof(cand.v) = 'string' AND (cand.v #>> '{}') = ANY(${bind(texts)}::text[]))`;
	}
	if (name === "eq" && typeof operand !== "string") { return refuse("unsupported_value", `value of "${shown(key)}" (a string is expected)`); }
	const comparison = name === "eq" ? "=" : 'COLLATE "C" ~*';
	const text = name === "eq" ? textOf(key, operand) : approvedRegex(textOf(key, operand));
	const from = candidates(`payload.${column}`, segments, bind);
	return `EXISTS (SELECT 1 FROM ${from} AS cand(v) WHERE jsonb_typeof(cand.v) = 'string' AND (cand.v #>> '{}') ${comparison} ${bind(text)})`;
}
```

### 2.2. `domain/queries/merchant/GetListMerchantByCodesQuery.ts` & `GetListMerchantByCodesHandler.ts`
```typescript
// domain/queries/merchant/GetListMerchantByCodesQuery.ts
import { IQuery } from "../../IQuery";

export class GetListMerchantByCodesQuery implements IQuery {
    public readonly merchantCodes: string[];

    public constructor(params: { merchantCodes?: string[] }) {
        this.merchantCodes = params.merchantCodes || [];
    }
}

// domain/handlers/merchant/GetListMerchantByCodesHandler.ts
import { IQueryHandler } from "../../IQueryHandler";
import { GetListMerchantByCodesQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetListMerchantByCodesHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetListMerchantByCodesQuery): Promise<{ data: any[] }> {
        if (!query.merchantCodes.length) {
            return { data: [] };
        }
        const Merchant = this.mainProcess.models.MerchantModel;
        const merchants = await Merchant.find({ merchantCode: { $in: query.merchantCodes }, isDelete: false })
            .select({ merchantCode: 1, merchantEmail: 1, name: 1 })
            .lean()
            .exec();
        return { data: merchants || [] };
    }
}
```

### 2.3. `logics/export/trans-his/partner-user-reserve.export.ts` & `partner-user-reserve-export.pure.ts` & `.params.ts`
```typescript
// data-transfers/params/trans-his/partner-user-reserve-export.params.ts (ExceedDateRangeValidator)
        const dateDiff = moment.duration(moment(new Date(params.dateTo)).diff(moment(new Date(params.dateFr)))).asDays();
        return dateDiff >= 0 && dateDiff <= MAX_DAYS_EXPORT;

// logics/export/trans-his/partner-user-reserve.export.ts
import { transHisModelNames } from "../../../utils/trans-his-export-source";
// ...
    protected getRequiredModelName(): string[] {
        return [...transHisModelNames(), "MerchantModel"];
    }

// logics/export/trans-his/partner-user-reserve-export.pure.ts
export const SELECT_FIELDS = {
    transId: 1, transType: 1, status: 1, value: 1, noted: 1, sender: 1, info: 1, createdAt: 1
};

export const isEmptyValue = (v: any): boolean =>
    v === undefined || v === null || (typeof v === "string" && v.trim() === "");

export const baseFilter = (): Record<string, any> => ({
    transType: { $in: [TRANS_TYPE_RESERVE, TRANS_TYPE_RELEASE] },
    isDelete: { $ne: true }
});

export const buildFilter = (params: any): Record<string, any> => {
    const filter: Record<string, any> = baseFilter();
    if (!isEmptyValue(params.reserveId)) { filter["info.extData.reserveId"] = String(params.reserveId).trim(); }
    if (!isEmptyValue(params.merchantCode)) { filter["info.extData.merchantCode"] = String(params.merchantCode).trim(); }
    if (!isEmptyValue(params.partnerUserId)) { filter["info.extData.partnerUserId"] = String(params.partnerUserId).trim(); }

    let statuses: string[] | null = isEmptyValue(params.status)
        ? null
        : String(params.status).split(",").map(s => s.trim()).filter(Boolean);

    if (!isEmptyValue(params.statusAfter)) {
        const afterList = String(params.statusAfter).split(",").map(s => s.trim()).filter(Boolean);
        if (afterList.length > 0) {
            filter["info.extData.statusAfter"] = { $in: afterList };
            statuses = (statuses && statuses.length > 0 ? statuses : [STATUS_SUCCESS]).filter(s => s === STATUS_SUCCESS);
        }
    }
    if (statuses !== null) { filter.status = { $in: statuses }; }
    if (params.dateFr || params.dateTo) {
        filter.createdAt = {};
        if (params.dateFr) { filter.createdAt.$gte = new Date(params.dateFr); }
        if (params.dateTo) { filter.createdAt.$lte = new Date(params.dateTo); }
    }
    return filter;
};

export const safeText = (value: any): string => {
    const text = value === undefined || value === null ? "" : String(value);
    return /^[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
};

const EJSON_NUM_KEYS = ["$numberInt", "$numberLong", "$numberDouble", "$numberDecimal"];
export const toNumber = (value: unknown): number | null => {
    if (value === null || value === undefined || typeof value === "boolean" || Array.isArray(value)) { return null; }
    let raw: unknown = value;
    if (_.isPlainObject(value)) {
        const key = EJSON_NUM_KEYS.find(k => Object.prototype.hasOwnProperty.call(value, k));
        if (!key) { return null; }
        raw = (value as Record<string, unknown>)[key];
    } else if (typeof value === "object") {
        raw = String(value);
    }
    if (typeof raw === "string") {
        raw = raw.trim();
        if (raw === "") { return null; }
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
};

export const getConfig = (params: any, langCode: string = "vi"): ExportConfig => {
    const validated = validate(params, langCode);
    return {
        query: new GetAllTransHisExportQuery(buildFilter(validated), buildSort(validated), SELECT_FIELDS),
        subQueryClass: GetListMerchantByCodesQuery,
        buildSubQueryParams: (primaryData: any[]) => ({
            merchantCodes: _.uniq(
                (primaryData || [])
                    .map(row => row?.info?.extData?.merchantCode)
                    .filter(code => !isEmptyValue(code))
                    .map(code => String(code).trim())
            )
        }),
        mergeData: (primaryData: any[], merchants: any[]) => {
            const merchantMap = new Map<string, any>((merchants || []).map(m => [String(m.merchantCode), m]));
            return (primaryData || []).map(doc => {
                const code = doc?.info?.extData?.merchantCode;
                const merchant = isEmptyValue(code) ? undefined : merchantMap.get(String(code).trim());
                return {
                    ...doc,
                    merchantEmail: merchant?.merchantEmail || doc?.info?.extData?.merchant?.email || "",
                    merchantName: merchant?.name || doc?.info?.extData?.merchant?.name || ""
                };
            });
        },
        columns: [ /* giữ nguyên 14 cột */ ],
        fileName: {
            vi: moment().format("DD-MM-YYYY") + "_Bien_dong_dam_bao",
            en: moment().format("DD-MM-YYYY") + "_Reserve_movements"
        },
        chunkSize: 500,
        maxRecords: 2_000_000
    };
};
```
