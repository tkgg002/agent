# 09. Tasks Solution — `gp2_4633_v2` (Single Optimal Solution & Code Demo — Propose-Only)

## 1. Kết luận Kiến trúc & Phán quyết (`Verdict: REQUEST_CHANGES`, `S0 = 0, S1 = 1, S2 = 2`)
- Phần triển khai riêng của `PartnerUserReserveExport` trên `origin/feat/GP2-4633` (`8dfc47c`) đã khớp chuẩn khuôn `PartnerDisbursementTransExport` (`e83a6c1`): `transHisModelNames()`, `GetAllTransHisExportQuery`, `GetMerchantByCodesExportAuxiliaryQuery` với `chunkSize: 500`, đủ 16 cột template, đã sửa validate khoảng ngày âm, `splitCsv`, `isEmptyValue`, `toNumber`, `safeText`.
- **Điểm `S1` duy nhất cần sửa trước khi merge (`B-LOG-01`, áp dụng `L107` & `L110`):** Nhánh `feat/GP2-4633` đang tự ý sửa vào shared legacy Mongo handler `domain/handlers/trans-his/GetAllTransHisExportHandler.ts:32` để thêm `.allowDiskUse(true)` (cùng mock tương ứng ở `test/unit/trans-his-pg/trans-his-pg.handlers.test.ts:52-74`). Đây vừa là thay đổi tràn phạm vi vào shared handler của nhánh `mongo` đã ngừng dùng sau cutover một chiều sang `postgres`, vừa là phản mẫu hiệu năng nguy hiểm khi kết hợp với vòng lặp phân trang `.skip(cursor)` (gây external disk sort lặp lại ở từng chunk).

## 2. Phương án Tối ưu Duy nhất & Code Demo (`B-LOG-01` bắt buộc + `B-LOG-02` tuỳ chọn tiện tay)

### 2.1. `[B-LOG-01]` (`S1` — Bắt buộc): Hoàn nguyên `.allowDiskUse(true)` khỏi `GetAllTransHisExportHandler.ts` & `trans-his-pg.handlers.test.ts`
```typescript
// File: domain/handlers/trans-his/GetAllTransHisExportHandler.ts (giữ nguyên như origin/develop 10dfef8)
    let findQuery = Model.find(filter)
      .sort(sortWithTieBreaker)
      .select(select)
      .limit(limit);
```

```typescript
// File: test/unit/trans-his-pg/trans-his-pg.handlers.test.ts
// Bỏ mock/assertion allowDiskUse, trả file về đúng trạng thái origin/develop (hoặc chỉ giữ test _id tie-breaker không có allowDiskUse).
```

### 2.2. `[B-LOG-02]` (`S2` — Tiện tay dọn cùng lần push): Dời `candidates(...)` xuống sau kiểm tra `texts.length === 0` trong `jsonStringSql`
Tại `models/trans-his-pg/trans-his-pg.query.ts:305-314`, dời `const from = candidates(...)` xuống sau `if (texts.length === 0) { return "FALSE"; }` để không đẩy thừa jsonpath vào mảng `values` khi truyền `$in: []`:

```typescript
// File: models/trans-his-pg/trans-his-pg.query.ts (lines 299-318)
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
	const comparison = name === "eq" ? "=" : 'COLLATE "C" ~*';
	const text = name === "eq" ? textOf(key, operand) : approvedRegex(textOf(key, operand));
	const from = candidates(`payload.${column}`, segments, bind);
	return `EXISTS (SELECT 1 FROM ${from} AS cand(v) WHERE jsonb_typeof(cand.v) = 'string' AND (cand.v #>> '{}') ${comparison} ${bind(text)})`;
}
```
