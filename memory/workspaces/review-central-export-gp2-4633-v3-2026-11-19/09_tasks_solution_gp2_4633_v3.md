# 09. Tasks Solution (Propose-Only) — `gp2_4633_v3`

- **Workspace:** `review-central-export-gp2-4633-v3-2026-11-19`
- **Target Range:** `origin/develop` (`10dfef8`) .. `origin/feat/GP2-4633` (`8dfc47c`)
- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service`
- **Chế độ:** **Propose-Only** (TUYỆT ĐỐI không sửa source code dự án cho tới khi anh `APPROVE`).

---

## 1. Ràng buộc Thực thi từ Lessons (`Technical Constraints`)

1. **`L107` & `L110` (One-Way Cutover `TRANS_HIS_EXPORT_SOURCE=postgres` & Không sửa lan Legacy Mongo Handler):**
   - Cờ `TRANS_HIS_EXPORT_SOURCE` cắt một chiều sang `postgres`, không bật ngược về `mongo`. Giữ nguyên `...transHisModelNames()` trong `PartnerUserReserveExport`, nhưng **bắt buộc revert** thay đổi ngoài phạm vi `.allowDiskUse(true)` trên `domain/handlers/trans-his/GetAllTransHisExportHandler.ts` (và unit test đi kèm trong `trans-his-pg.handlers.test.ts`).
2. **`L108` & `L109` (Bảo toàn kiến trúc streaming `chunkSize: 500` + `subQueryClass` + `mergeData`):**
   - Giữ nguyên `chunkSize: 500`, `subQueryClass: GetMerchantByCodesExportAuxiliaryQuery`, `buildSubQueryParams`, `mergeData` để stream từng lô 500 dòng ra Excel với bộ nhớ cố định.
3. **`L081` & `L085` (Không chạy DDL runtime, bảo toàn ngữ nghĩa BSON/Extended JSON & kiểm tra index trước rollout):**
   - Mọi phép giải mã và cộng/trừ tiền tệ trên `TransHisPgModel` (`Long`, `Decimal128`, EJSON `$numberInt`/`$numberLong`/`$numberDouble`/`$numberDecimal`) phải tính bằng số học thập phân cố định (`BigInt` scaled decimal), không dùng phép cộng/trừ `Number` IEEE-754 float64 trực tiếp, không mở bọc mù `Object.values(value)[0]`.

---

## 2. Phương án Tối ưu Duy nhất (Ánh xạ 1–1 với Findings `F1`–`F8`)

| Mã | Rule & Mức độ | Vấn đề gốc (`REF`) | Giải pháp duy nhất (1–1) |
| :--- | :--- | :--- | :--- |
| **F1** | `[S0] F-LOG-01` | `partner-user-reserve-export.pure.ts:103-125, 184` dùng `Object.values(value)[0]` mù, cho `Date` lọt thành epoch ms, và tính `before +/- amount` bằng float64 `Number` làm trôi số thập phân (`10.299999999999999`) và mất độ chính xác `Long > 2^53-1` (`9007199254740993 + 1 -> 9007199254740992`). | Thay `toNumber` + phép tính float64 trong `reserveBalance` bằng bộ giải mã EJSON/BSON tường minh (`$numberInt`, `$numberLong`, `$numberDouble`, `$numberDecimal`, `Int32`, `Long`, `Double`, `Decimal128`) kết hợp số học thập phân cố định trên `BigInt` (`addScaledDecimal`), chỉ hạ về `number` ở bước hiển thị cuối nếu nằm trong vùng chính xác tuyệt đối, giữ chuỗi thập phân nguyên vẹn khi vượt `MAX_SAFE_INTEGER`. |
| **F2** | `[S1] B-LOG-02` (`L110`) | `domain/handlers/trans-his/GetAllTransHisExportHandler.ts:27-36` tự ý gắn `.allowDiskUse(true)` vào shared legacy Mongo handler trong vòng lặp `.skip(cursor)`, làm hỏng mock chain cũ và gây nguy cơ tới 4.000 lần disk-sort lặp lại. | Revert hoàn toàn thay đổi tại `GetAllTransHisExportHandler.ts` về bản `origin/develop` (`10dfef8`) và gỡ block unit test `allowDiskUse(true)` tương ứng trong `test/unit/trans-his-pg/trans-his-pg.handlers.test.ts:50-75`. |
| **F3** | `[S1] B-LOG-05` | `models/trans-his-pg/trans-his-pg.query.ts:305-314` gọi `candidates(..., bind)` trước khi kiểm tra `texts.length === 0` ở nhánh `$in`, làm thừa tham số `$1` không có mặt trong SQL khi `$in: []` (`SQLSTATE 08P01`/`42P18`). | Trong `jsonStringSql`, kiểm tra và chuẩn hóa mảng `texts` ở nhánh `$in` trước; nếu `texts.length === 0` trả `"FALSE"` ngay **trước khi** gọi `candidates(..., bind)`, đồng thời cập nhật unit test `trans-his-pg.query.test.ts:51-53` assert `compiled.values` rỗng. |
| **F4** | `[S1] B-CON-04` | `models/trans-his-pg/trans-his-pg.query.ts:143` đưa `info.extData.merchantCode` vào `JSON_STRING_PATHS` (`jsonb_typeof(cand.v) = 'string'`), bỏ sót bản ghi có `extData.merchantCode` lưu dạng số (`77` -> EJSON `{"$numberInt":"77"}`) mà chính `merchantCodeOf` (`pure.ts:49-50`) đã ghi nhận. | Chuyển `info.extData.merchantCode` sang bộ biên dịch scalar text/integer EJSON (`jsonTextOrIntEqSql`: khớp `jsonb_typeof(cand.v) = 'string'` hoặc EJSON `$numberInt`/`$numberLong`) để khớp đồng nhất cả `"77"` lẫn `77`. |
| **F5** | `[S1] B-SEC-07` | `partner-user-reserve-export.pure.ts:86-94` tra cứu `SORTABLE[params.sortBy]` không kiểm `hasOwnProperty` (`sortBy="toString"` làm nổ `TransHisPgUnsupportedError` ở worker); `partner-user-reserve-export.params.ts:54` thiếu validator kiểu cho `sortType`. | Dùng `Object.prototype.hasOwnProperty.call(SORTABLE, params.sortBy)` trong `buildSort` và bổ sung `@Validate(IsSortTypeConstraint)` (chỉ chấp nhận `string \| number` thuộc tập `"asc" \| "desc" \| "ascend" \| "descend" \| "1" \| "-1" \| 1 \| -1`) trên `PartnerUserReserveExportParams.sortType`. |
| **F6** | `[S2] B-LOG-04` | `GetMerchantByCodesExportAuxiliaryHandler.ts:17` thiếu `isDelete: false`; `pure.ts:140` không `.trim()` khóa `merchant.merchantCode`; `pure.ts:197` thiếu fallback `extData.merchant?.merchantEmail`. | Thêm `isDelete: false` vào query `MerchantModel.find(...)`; chuẩn hóa key `String(merchant.merchantCode ?? "").trim()` trong `mergeData`; bổ sung fallback `item.merchantEmail \|\| extData.merchant?.merchantEmail \|\| extData.merchant?.email`. |
| **F7** | `[S2] B-DES-17` | Truy vấn mặc định của `PartnerUserReserveExport` phụ thuộc partial index `idx_th_reserve_movement_created_at_id` tại migration `011` (`core-trans-proxy-history-service-v2`), hiện chưa merge vào `origin/develop`. | Khóa cứng checklist rollout liên dịch vụ: bắt buộc apply migration `011_transaction_history_classification.sql` (`idx_th_reserve_movement_created_at_id`) trên PostgreSQL đích trước khi bật tính năng export UC04 (`GP2-4633`). |
| **F8** | `[S2] B-LOG-20` | Thiếu test wiring `TRANS_HIS_EXPORT_SOURCE=postgres` cho `PartnerUserReserveExport` trong `trans-his-pg.handlers.test.ts` và integration test qua `TransHisPgModel`. | Bổ sung case `PartnerUserReserveExport` vào `trans-his-pg.handlers.test.ts` (xác nhận `getRequiredModelName()` chọn `TransHisPgModel` khi `TRANS_HIS_EXPORT_SOURCE=postgres`) và thêm test end-to-end qua `TransHisPgModel` trong `partner-user-reserve-export.integration.test.ts`. |

---

## 3. Code Demo (Propose-Only — Chờ `APPROVE`)

### 3.1. `logics/export/trans-his/partner-user-reserve-export.pure.ts` (Sửa F1, F5, F6)

```typescript
const EJSON_NUMERIC_KEYS = new Set(["$numberInt", "$numberLong", "$numberDouble", "$numberDecimal"]);
const BSON_NUMERIC_TYPES = new Set(["Int32", "Long", "Double", "Decimal128"]);

interface ScaledDecimal {
    readonly unscaled: bigint;
    readonly scale: number;
}

const extractNumericText = (value: unknown): string | null => {
    if (value === null || value === undefined || typeof value === "boolean" || Array.isArray(value) || value instanceof Date) {
        return null;
    }
    if (typeof value === "number") {
        return Number.isFinite(value) ? String(value) : null;
    }
    if (typeof value === "string") {
        const trimmed = value.trim();
        return trimmed === "" ? null : trimmed;
    }
    if (typeof value === "object") {
        const bsonType = (value as { _bsontype?: string })._bsontype;
        if (bsonType && BSON_NUMERIC_TYPES.has(bsonType)) {
            return String((value as { toString(): string }).toString()).trim();
        }
        if (_.isPlainObject(value)) {
            const keys = Object.keys(value as Record<string, unknown>);
            if (keys.length === 1 && EJSON_NUMERIC_KEYS.has(keys[0])) {
                return extractNumericText((value as Record<string, unknown>)[keys[0]]);
            }
        }
    }
    return null;
};

const parseScaledDecimal = (text: string): ScaledDecimal | null => {
    const match = /^([+-]?)(\d+(?:\.\d+)?|\.\d+)(?:[eE]([+-]?\d+))?$/.exec(text);
    if (!match) { return null; }
    const sign = match[1] === "-" ? -1n : 1n;
    const [intPart = "0", fracPart = ""] = match[2].split(".");
    const exp = match[3] ? Number(match[3]) : 0;
    if (!Number.isSafeInteger(exp) || Math.abs(exp) > 100) { return null; }
    const digits = `${intPart}${fracPart}`;
    const rawScale = fracPart.length - exp;
    if (rawScale >= 0) {
        return { unscaled: sign * BigInt(digits), scale: rawScale };
    }
    return { unscaled: sign * BigInt(digits) * (10n ** BigInt(-rawScale)), scale: 0 };
};

const formatScaledDecimal = ({ unscaled, scale }: ScaledDecimal): number | string => {
    if (scale === 0) {
        const asNum = Number(unscaled);
        return Number.isSafeInteger(asNum) ? asNum : unscaled.toString();
    }
    const neg = unscaled < 0n;
    const absStr = (neg ? -unscaled : unscaled).toString().padStart(scale + 1, "0");
    const head = absStr.slice(0, absStr.length - scale);
    const tail = absStr.slice(absStr.length - scale).replace(/0+$/, "");
    const exactText = `${neg ? "-" : ""}${tail ? `${head}.${tail}` : head}`;
    const parsed = Number(exactText);
    return Number.isFinite(parsed) && String(parsed) === exactText ? parsed : exactText;
};

export const toExactMoney = (value: unknown): number | string | null => {
    const text = extractNumericText(value);
    if (text === null) { return null; }
    const dec = parseScaledDecimal(text);
    return dec ? formatScaledDecimal(dec) : null;
};

export const reserveBalance = (item: any): { before: number | string | null; after: number | string | null } => {
    const release = item.transType === TRANS_TYPE_RELEASE;
    const beforeText = extractNumericText(release ? item.info?.senderBalance : item.info?.receiverBalance);
    const beforeDec = beforeText !== null ? parseScaledDecimal(beforeText) : null;
    const before = beforeDec ? formatScaledDecimal(beforeDec) : null;
    const amountText = extractNumericText(item.value);
    const amountDec = amountText !== null ? parseScaledDecimal(amountText) : null;
    if (!beforeDec || !amountDec || item.status !== STATUS_SUCCESS) {
        return { before, after: null };
    }
    const commonScale = Math.max(beforeDec.scale, amountDec.scale);
    const lhs = beforeDec.unscaled * (10n ** BigInt(commonScale - beforeDec.scale));
    const rhs = amountDec.unscaled * (10n ** BigInt(commonScale - amountDec.scale));
    const afterUnscaled = release ? lhs - rhs : lhs + rhs;
    return { before, after: formatScaledDecimal({ unscaled: afterUnscaled, scale: commonScale }) };
};

export const buildSort = (params: any): object => {
    const sortBy = typeof params?.sortBy === "string" ? params.sortBy : "";
    const field = Object.prototype.hasOwnProperty.call(SORTABLE, sortBy) ? SORTABLE[sortBy] : undefined;
    if (field && !isEmptyValue(params?.sortType)) {
        const type = String(params.sortType).trim().toLowerCase();
        const asc = type === "asc" || type === "ascend" || type === "1";
        return { [field]: asc ? 1 : -1 };
    }
    return { createdAt: -1 };
};

// Trong getConfig().mergeData & transformRow():
// const merchantMap = new Map<string, any>((merchants || []).map(m => [String(m.merchantCode ?? "").trim(), m]));
// safeText(item.merchantEmail || extData.merchant?.merchantEmail || extData.merchant?.email),
// const reserveLimit = succeeded ? toExactMoney(extData.reserveLimit) : null;
```

### 3.2. `data-transfers/params/trans-his/partner-user-reserve-export.params.ts` (Sửa F5)

```typescript
@ValidatorConstraint({ name: "IsSortTypePartnerUserReserve", async: false })
class IsSortTypeValidator implements ValidatorConstraintInterface {
    private static readonly ALLOWED = new Set(["asc", "desc", "ascend", "descend", "1", "-1"]);
    public validate(value: unknown): boolean {
        if (value === undefined || value === null || value === "") { return true; }
        if (typeof value !== "string" && typeof value !== "number") { return false; }
        return IsSortTypeValidator.ALLOWED.has(String(value).trim().toLowerCase());
    }
    public defaultMessage(): string {
        return "ERR_INVALID_SORT_TYPE";
    }
}

// Trên PartnerUserReserveExportParams:
@IsOptional()
@Validate(IsSortTypeValidator)
public sortType?: string | number;
```

### 3.3. `models/trans-his-pg/trans-his-pg.query.ts` (Sửa F3, F4)

```typescript
const JSON_TEXT_OR_INT_EQ_PATHS: Readonly<Record<string, { column: "info" | "sender"; segments: readonly string[] }>> = {
	// info.extData.merchantCode may be stored as a JSON string ("77") or canonical EJSON integer ({"$numberInt":"77"})
	"info.extData.merchantCode": { column: "info", segments: ["extData", "merchantCode"] }
};

function jsonTextOrIntEqSql(key: string, spec: unknown, bind: Bind): string {
	const { column, segments } = JSON_TEXT_OR_INT_EQ_PATHS[key];
	const operators = operatorsOf(key, spec, ["eq"]);
	if (operators.length !== 1) { return refuse("unsupported_operator", `"${shown(key)}" (one operator)`); }
	const [, operand] = operators[0];
	if (typeof operand !== "string") { return refuse("unsupported_value", `value of "${shown(key)}" (a string is expected)`); }
	const from = candidates(`payload.${column}`, segments, bind);
	const expected = bind(textOf(key, operand));
	return `EXISTS (SELECT 1 FROM ${from} AS cand(v) WHERE (
		(jsonb_typeof(cand.v) = 'string' AND (cand.v #>> '{}') = ${expected})
		OR (jsonb_typeof(cand.v) = 'object' AND COALESCE(cand.v ->> '$numberInt', cand.v ->> '$numberLong') = ${expected})
	))`;
}

function jsonStringSql(key: string, spec: unknown, bind: Bind): string {
	const { column, segments, operators: allowed } = JSON_STRING_PATHS[key];
	const operators = operatorsOf(key, spec, allowed);
	if (operators.length !== 1) { return refuse("unsupported_operator", `"${shown(key)}" (one operator)`); }
	const [name, operand] = operators[0];
	if (name === "eq" && typeof operand !== "string") { return refuse("unsupported_value", `value of "${shown(key)}" (a string is expected)`); }
	if (name === "$in") {
		const texts = listOf(key, operand).map(item => (typeof item === "string"
			? textOf(key, item)
			: refuse("unsupported_value", `value of "${shown(key)}" (strings are expected)`)));
		if (texts.length === 0) { return "FALSE"; }
		const from = candidates(`payload.${column}`, segments, bind);
		return `EXISTS (SELECT 1 FROM ${from} AS cand(v) WHERE jsonb_typeof(cand.v) = 'string' AND (cand.v #>> '{}') = ANY(${bind(texts)}::text[]))`;
	}
	const from = candidates(`payload.${column}`, segments, bind);
	const comparison = name === "eq" ? "=" : 'COLLATE "C" ~*';
	const text = name === "eq" ? textOf(key, operand) : approvedRegex(textOf(key, operand));
	return `EXISTS (SELECT 1 FROM ${from} AS cand(v) WHERE jsonb_typeof(cand.v) = 'string' AND (cand.v #>> '{}') ${comparison} ${bind(text)})`;
}
```

### 3.4. `domain/handlers/trans-his/GetAllTransHisExportHandler.ts` & `GetMerchantByCodesExportAuxiliaryHandler.ts` (Sửa F2, F6)

```typescript
// 1. Revert domain/handlers/trans-his/GetAllTransHisExportHandler.ts về đúng bản origin/develop (10dfef8):
let findQuery = Model.find(filter)
  .sort(sortWithTieBreaker)
  .select(select)
  .limit(limit);

// 2. Trong domain/handlers/merchant/GetMerchantByCodesExportAuxiliaryHandler.ts:
const merchants = await this.mainProcess.models.MerchantModel
    .find({ merchantCode: { $in: query.merchantCodes }, isDelete: false })
    .select({ merchantCode: 1, merchantEmail: 1, name: 1 })
    .lean()
    .exec();
```
