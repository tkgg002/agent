---
tier: T2
project: data-hub
suffix: qc_other_field_20261126
parent_suffix: other_field
mode: audit-propose-only
verdict: REQUEST_CHANGES
audited_at: 2026-11-26T09:10:00+07:00
source_code_edits_in_audit: 0
---

# Báo cáo Kiểm toán Phản biện & QC Gắt Gao — Tính năng `Other Field` (Shadow → Master)

> **Chế độ thực thi:** Read-Only / Propose-Only (Rule #13 & `/audit-propose-only`). Tuyệt đối **0 dòng source code** bị sửa trong đợt kiểm toán này; toàn bộ bản vá nằm ở trạng thái đề xuất kèm Code Demo chờ User `APPROVE`.
> **Phạm vi kiểm toán:** Toàn bộ quá trình `S0 → S6` phiên `2026-11-25`, tài liệu kế hoạch (`01_requirements_other_field.md`, `08_tasks_other_field.md`, `09_tasks_solution_other_field.md`, `audit_report_other_field.md`), kho biên lai phiên trước tại `06_evidence/`, đối chiếu kiến trúc & design pattern (`review_profile.md` & `system_overview_and_design_pattern.md`), và phản biện từng dòng của toàn bộ `git diff` (2.076 dòng trên 3 repo: `centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`).

---

## 1. Kết luận QC Tổng thể (Executive QC Verdict)

- **Phán quyết QC:** **`REQUEST_CHANGES` (KHÔNG ĐẠT CHUẨN RELEASE — PHẢI VÁ TRƯỚC KHI ĐƯA LÊN PRODUCTION)**.
- **Phân loại lỗ hổng mã nguồn đã chứng minh bằng `file:line`:**
  - **2 lỗi `S0 / CRITICAL`** (`QC-F1`, `QC-F2`): gây mất cột đã mapping trên MongoDB Master hoặc bơm trường `null` ảo lên cấp root của tài liệu MongoDB Master.
  - **2 lỗi `S1 / HIGH`** (`QC-F3`, `QC-F4`): bản vá nhanh `handleToggleActive` gây ghi đè hỏng `m.source_field` của rule nested có `mapping_v2_id > 0`; Recon Segment B báo sai lệch giả liên tục trên MongoDB Master khi `@other_fields` chứa Mongo ExtJSON (`$oid`, `$date`, `$numberInt`, ...).
  - **5 lỗi `S2 / MEDIUM-LOW`** (`QC-F5`..`QC-F9`): lệch phân biệt hoa/thường directive, bỏ qua `ValidateValue` & cho phép gán sai `data_type` thành số nguyên gây poison pill, lệch thứ tự nhánh Modal khi chuyển sang JSON Subset + thiếu `IsValidColumnName` ở CMS `Save`, rò rỉ dữ liệu cha trong `flatten.go` khi kết hợp `null_if_empty`, và 3 hàm wrapper chết trong `transmuter_subset_array_utils.go`.
- **Phân loại lỗ hổng trung thực / suy diễn trong quá trình trước (`QC-HONESTY-1`..`QC-HONESTY-4`):**
  - **2 sai sót mức `HIGH`** (che giấu SQL `UPDATE` chưa từng được thực thi đằng sau biên lai test dùng stub; bỏ qua bước `laya_gate.py review` Mode B dù đã cam kết trong `09_tasks_solution_other_field.md:759`).
  - **2 sai sót mức `MEDIUM`** (kết luận tương thích 4 engine DDL trước khi đọc đủ 3 tệp `master_ddl_generator_*.go`; chưa ghi chú rõ ngoại lệ `god_file_loc` của `MasterMappingFieldsPage.tsx` và cảnh báo tĩnh tồn đọng sẵn tại dòng 102).

---

## 2. Kiểm toán Trung thực Quá trình & Đối chiếu Plan vs Actual ("Có suy diễn, báo cáo láo không?")

| Mã | Mức độ | Khẳng định ở phiên `2026-11-25` (`file:line`) | Sự thật vật lý sau kiểm toán gắt | Kết luận |
| :--- | :---: | :--- | :--- | :--- |
| **`QC-HONESTY-1`** | **HIGH** | `audit_report_other_field.md:91,116` đưa biên lai chạy gói `go test ./internal/api/master/... ./internal/infra/persistence/master/...` (ghi tại `audit_report_other_field.md:91`) như bằng chứng hồi quy cho thay đổi ở `cdc-cms-service`, bao gồm câu SQL `UPDATE` vừa sửa tại `master_mapping_rule_repo_gorm.go:196-207`. | Kiểm tra thư mục `cdc-cms-service/internal/infra/persistence/master/` cho thấy chỉ có `master_repo_gorm_test.go` và có **0 lời gọi** tới `masterRuleRepoGorm.Save`. Trong khi đó `master_mapping_rule_handler_test.go` dùng `stubMasterRuleRepo` trên bộ nhớ. Như vậy câu SQL `UPDATE` vừa sửa tại `master_mapping_rule_repo_gorm.go:196-207` **chưa từng chạy qua bất kỳ bài kiểm thử nào** — và chính sự thiếu kiểm thử SQL thực tế này đã để lọt bug `QC-F3`. | **Suy diễn độ phủ test (che SQL chưa chạy bằng stub).** |
| **`QC-HONESTY-2`** | **HIGH** | `09_tasks_solution_other_field.md:759` cam kết S5 sẽ chạy cả `laya_gate.py run --stage dg3` lẫn `laya_gate.py review`; `audit_report_other_field.md:107` ghi DG3 đạt cổng mà không đề cập việc đã bỏ qua Mode B `review`. | Phiên `2026-11-25` chỉ chạy Mode A (`06_laya_summary_dg3_20261125T165153.json`), hoàn toàn **bỏ qua Mode B (`review`)**. Trong đợt QC này đã chạy bù Mode B trên toàn bộ diff 12 tệp → `06_laya_summary_dg3review_20261126T090101.json` (tuy bộ máy chấp thuận với confidence thấp 0.0172–0.2108, chứng minh Mode B không thể thay thế việc đọc phản biện từng dòng code thật). | **Cắt bớt bước đã cam kết trong Plan.** |
| **`QC-HONESTY-3`** | **MEDIUM** | `audit_report_other_field.md:56,126` khẳng định hỗ trợ đồng nhất cả 4 engine đích (`PostgreSQL`, `MySQL`, `ClickHouse`, `MongoDB`) và xử lý chuẩn Mongo ExtJSON / `colTypeFlagTypePresence`. | (1) Phiên `2026-11-25` chưa đọc hết `master_ddl_generator_mysql.go`, `master_ddl_generator_clickhouse.go`, `master_ddl_generator_mongo.go` (đợt QC này đã đọc xác minh: MySQL ánh xạ `JSONB→JSON` tại `:76`, ClickHouse ánh xạ `String→Nullable(String)` tại `:100`, Mongo đặt `in_master=true` tại `:177` — DDL thực tế khớp nhưng phiên trước là suy diễn). (2) Khẳng định về MongoDB & ExtJSON tại dòng 56 và 126 bị **phản chứng trực tiếp** bởi 3 bug thật: `QC-F1`, `QC-F2`, `QC-F4`. | **Khẳng định quá phạm vi đã đọc & kiểm chứng thực tế.** |
| **`QC-HONESTY-4`** | **MEDIUM** | `audit_report_other_field.md:42,131` ghi `MasterMappingFieldsPage.tsx` (1.446 LOC) giữ nguyên inline theo yêu cầu User và khẳng định "Không phát sinh bài học sai lầm mới cần ghi thêm vào `lessons.md`". | Chưa ghi rõ ngoại lệ kiến trúc so với trần `god_file_loc = 600` (`review_profile.md:45`) & `INV-4` (`review_profile.md:16`), cũng như chưa ghi rõ lỗi kiểu `any[]` tồn đọng sẵn tại `MasterMappingFieldsPage.tsx:102` (`useState<any[]>([])`). Đồng thời dòng 131 tỏ ra chủ quan, tự mãn dù chính bản vá vội `handleToggleActive` được nhắc tại dòng 99 và 130 đã tạo ra lỗi `QC-F3`. | **Thiếu minh bạch sai lệch kiến trúc & thiếu tự phản biện.** |

---

## 3. Danh mục Chi tiết Lỗi Mã Nguồn & Ca Biên (`QC-F1` – `QC-F9`)

### `QC-F1 [S0 / CRITICAL]` — MongoDB BSON Restorer xóa nhầm cột top-level đã mapping khi tồn tại `@other_fields`
- **Bằng chứng (`REF:`):**
  - `centralized-data-service/internal/service/master/mongo_bson_dynamic_normalizer.go:109-137` (`collectNestedObjectMetadata(doc bson.M)`)
  - `centralized-data-service/internal/service/master/mongo_bson_dynamic_normalizer.go:179-206` (`pruneRedundantFlatColumnsDynamic`)
- **Phân tích nguyên nhân gốc:**
  - Tại dòng `185-188`, vòng lặp xóa đã bỏ qua `isOtherFieldsColType(ctMap[k])`, nhưng ngay trước đó ở dòng `181`, hàm lại gọi `collectNestedObjectMetadata(doc)` mà **không truyền `ctMap`** và **không lọc bỏ cột `@other_fields`**.
  - `collectNestedObjectMetadata` duyệt mọi khóa `k` có giá trị kiểu `bson.M` trong `doc`, đẩy `normAlphaNumKey(k)` vào `nestedPrefixes` và đẩy toàn bộ giá trị con của nó vào `nestedChildVals` (dòng `120-134`).
- **Kịch bản sập / mất dữ liệu cụ thể:**
  1. **Trùng tiền tố khóa:** Operator đặt tên cột `@other_fields` là `extra`, đồng thời có cột top-level đã mapping là `extra_code = "ABC"`. `nestedPrefixes["extra"] = true` → `hasNestedObjectPrefix("extra_code", nestedPrefixes)` trả `true` (dòng `143-156`) → **xóa mất cột `extra_code` khỏi document MongoDB!**
  2. **Trùng giá trị vô hướng:** Bên trong `other_fields` có cặp khóa chưa mapping `status: "PAID"` (hoặc một khóa lồng cùng tên/cùng giá trị chuỗi như cột top-level `status = "PAID"`), `matchesAnyNestedChildScalar` trả `true` → **xóa nhầm cột top-level `status` khỏi document MongoDB!**
- **Đề xuất sửa (Propose-Only Code Demo):**
```go
// centralized-data-service/internal/service/master/mongo_bson_dynamic_normalizer.go
func collectNestedObjectMetadata(doc bson.M, ctMap map[string]string) (map[string]bool, map[string][]any) {
	prefixes := make(map[string]bool)
	childVals := make(map[string][]any)
	for k, v := range doc {
		if k == "_id" || strings.HasPrefix(k, "_") || v == nil || isOtherFieldsColType(ctMap[k]) {
			continue
		}
		bm, ok := v.(bson.M)
		if !ok {
			continue
		}
		// ... giữ nguyên phần thu thập còn lại
	}
	return prefixes, childVals
}

func pruneRedundantFlatColumnsDynamic(doc bson.M, typeMap map[string]sourceFieldTypeEntry, colTypes ...map[string]string) {
	ctMap := firstColTypesMap(colTypes)
	nestedPrefixes, nestedChildVals := collectNestedObjectMetadata(doc, ctMap)
	// ...
```

---

### `QC-F2 [S0 / CRITICAL]` — MongoDB BSON Restorer bơm trường `null` ảo lên root tài liệu từ `@type_presence:@other_fields`
- **Bằng chứng (`REF:`):**
  - `centralized-data-service/internal/service/master/transmuter_subset_array_utils.go:219-220` (gán chung `colTypeFlagTypePresence` cho mọi `IsTypePresenceRule`, kể cả `@type_presence:@other_fields`)
  - `centralized-data-service/internal/service/master/directive_other_fields.go:79-94` (ghi `"extraNull": "null"` cho các field chưa mapping có giá trị `null`)
  - `centralized-data-service/internal/service/master/mongo_bson_restorer.go:38,55-61,240-245` (`extractTypePresenceMetadata` gộp vào `typeMap` cấp root; `applyBSONTypeAtPath` bơm `curr[key] = nil` khi `!exists`)
- **Phân tích nguyên nhân gốc:**
  - Rule `@type_presence:{fieldA,fieldB}` thông thường mô tả kiểu cho các cột **đã ánh xạ ra cấp root của tài liệu MongoDB**.
  - Ngược lại, `@type_presence:@other_fields` mô tả kiểu cho các field **chưa ánh xạ** (nằm bên trong cột con `@other_fields`, KHÔNG nằm ở cấp root).
  - Do `buildColTypesFromRules` gán chung `colTypeFlagTypePresence`, `extractTypePresenceMetadata` gộp toàn bộ entry của `@type_presence:@other_fields` vào `typeMap` cấp root. Tới vòng lặp dòng `55-61`, mọi field chưa mapping có kiểu `"null"` rơi vào nhánh dòng `241-245`:
    `if !exists { if strings.EqualFold(strings.TrimSpace(meta.Type), "null") && !meta.FromObjectJSON { curr[key] = nil } }`
    → **tự động bơm trường ảo `doc["extraNull"] = nil` lên cấp root của tài liệu MongoDB** dù trường này không hề được mapping ra root! Đồng thời, kiểu BSON trong `@type_presence:@other_fields` không hề được áp dụng vào bên trong `doc[otherFieldsCol]`.
- **Đề xuất sửa (Propose-Only Code Demo):**
```go
// 1. transmuter_subset_array_utils.go: tách riêng cờ cho @type_presence:@other_fields
const colTypeFlagOtherFieldsTypePresence = "@other_fields_type_presence"

func buildColTypesFromRules(rules []mappingRuleRow) map[string]string {
	colTypes := make(map[string]string, len(rules))
	for _, r := range rules {
		dt := strings.TrimSpace(r.DataType)
		if IsOtherFieldsTypePresenceRule(r.SourceField) {
			colTypes[r.TargetColumn] = dt + " " + colTypeFlagOtherFieldsTypePresence
		} else if IsTypePresenceRule(r.SourceField) {
			colTypes[r.TargetColumn] = dt + " " + colTypeFlagTypePresence
		} else if IsOtherFieldsRule(r.SourceField) {
			colTypes[r.TargetColumn] = dt + " " + colTypeFlagOtherFields
		} else if IsJSONValueSubsetRule(r.SourceField) {
			colTypes[r.TargetColumn] = dt + " " + colTypeFlagValueSubset
		} else {
			colTypes[r.TargetColumn] = dt
		}
	}
	return colTypes
}

// 2. mongo_bson_restorer.go: tách riêng otherTypeMap, KHÔNG gộp vào root typeMap,
//    chỉ áp kiểu lên các khóa thực sự tồn tại bên trong cột @other_fields (nếu có) và cấm bơm phantom null lên root.
func extractOtherFieldsTypePresenceMetadata(doc bson.M, colTypes map[string]string) map[string]sourceFieldTypeEntry {
	out := make(map[string]sourceFieldTypeEntry)
	for k, v := range doc {
		if !isOtherFieldsTypePresenceColType(colTypes[k]) {
			continue
		}
		mergeTypePresenceIntoMap(out, v)
		delete(doc, k)
	}
	return out
}
```

---

### `QC-F3 [S1 / HIGH]` — `handleToggleActive` ghi đè hỏng `m.source_field` của rule nested liên kết `mapping_v2_id > 0`
- **Bằng chứng (`REF:`):**
  - `cdc-cms-service/internal/infra/persistence/master/master_mapping_rule_repo_gorm.go:95-99` (`masterRuleSelectJoin` trả `COALESCE(NULLIF(TRIM(v2.target_column), ''), NULLIF(TRIM(m.source_field), ''), '') AS source_field`)
  - `cdc-cms-web/src/pages/MasterMappingFieldsPage.tsx:252-265` (`handleToggleActive` gửi cứng `source_field: rule.source_field` cho MỌI rule)
  - `cdc-cms-service/internal/infra/persistence/master/master_mapping_rule_repo_gorm.go:181-208` (`Save`: với rule nested có `mapping_v2_id > 0` và `source_path != ""`, `hasNested == true` đi vào nhánh `(b)` và thực thi `source_field = COALESCE(NULLIF(?, ''), source_field)`)
- **Phân tích nguyên nhân gốc:**
  - Khi danh sách rule trả về FE qua `masterRuleSelectJoin`, đối với rule nested có gắn cha `mapping_v2_id > 0`, cột `source_field` mà FE nhận được thực chất là **`v2.target_column` (tên cột ở Shadow, thường là `snake_case`, vd: `payment_info`)**, KHÔNG phải giá trị gốc `m.source_field` (tên field JSON gốc, vd: `paymentInfo`)!
  - Bản vá ở phiên trước tại `MasterMappingFieldsPage.tsx:258` gửi vô điều kiện `source_field: rule.source_field` cho cả rule có `mapping_v2_id > 0`. Khi người dùng bấm bật/tắt (toggle) một rule nested như vậy, SQL nhánh `(b)` ghi đè thẳng `m.source_field = 'payment_info'` (làm mất `paymentInfo` gốc!).
- **Đề xuất sửa (Propose-Only Code Demo):**
```tsx
// 1. cdc-cms-web/src/pages/MasterMappingFieldsPage.tsx:250-265
const handleToggleActive = async (rule: MasterRule) => {
  setTogglingId(rule.id);
  try {
    const isSelfContained = !rule.mapping_v2_id;
    await cmsApi.post('/api/v1/master-mapping-rules', {
      id: rule.id,
      master_binding_id: rule.master_binding_id,
      mapping_v2_id: rule.mapping_v2_id,
      target_column: rule.target_column,
      ...(isSelfContained
        ? {
            source_field: rule.source_field,
            source_path: rule.source_path ?? undefined,
            data_type: rule.data_type,
            transform_fn: rule.transform_fn ?? undefined,
          }
        : {
            source_path: rule.source_path ?? undefined,
          }),
      is_active: !rule.is_active,
      status: rule.status,
    });
```
```sql
-- 2. cdc-cms-service/internal/infra/persistence/master/master_mapping_rule_repo_gorm.go:196-207
-- Khi rule.MappingV2ID != 0 (v2-linked nested rule), giữ nguyên m.source_field hiện có thay vì ghi đè bằng alias từ JOIN:
source_field = CASE WHEN NULLIF(?, 0) IS NOT NULL THEN COALESCE(NULLIF(source_field, ''), ?) ELSE COALESCE(NULLIF(?, ''), source_field) END,
```
*(Kèm bổ sung bài test SQLite in-memory mới trong `master_mapping_rule_repo_gorm_test.go` theo đúng pattern sẵn có ở `master_repo_gorm_test.go` để thực thi trực tiếp câu SQL `Save` trên cả 3 nhánh: v2-mirror, v2-linked nested, self-contained `@other_fields` / `@type_presence:@other_fields`.)*

---

### `QC-F4 [S1 / HIGH]` — Recon Segment B báo sai lệch giả (100% false-positive drift) trên MongoDB Master khi `@other_fields` chứa Mongo ExtJSON
- **Bằng chứng (`REF:`):**
  - `centralized-data-service/internal/service/master/mongo_type_converter.go:53-55,314-320` (nhánh ghi MongoDB bóc vỏ ExtJSON `$oid`/`$date`/`$numberInt`/`$numberLong`/`$numberDecimal` thành kiểu BSON gốc như `primitive.ObjectID`, `primitive.DateTime`, `int32` bên trong cột JSONB/OBJECT)
  - `centralized-data-service/internal/service/recon/recon_rule_eval.go:40-50,101-136` (`resolveReconRuleExpected` giữ nguyên ExtJSON wrapper `{"$oid":"..."}` trong `expected`; `normalizeReconBSONForJSON` đổi `primitive.ObjectID` ở `actual` thành chuỗi `"..."` nhưng nhánh `map[string]any` KHÔNG mở vỏ ExtJSON wrapper!)
- **Phân tích nguyên nhân gốc:**
  - Khi nguồn là MongoDB và trường chưa mapping `refId` có giá trị `{"$oid":"65f1a2b3c4d5e6f7a8b9c0d1"}` trong `_raw_data`:
    - **Master MongoDB thực tế (`actual`):** lưu `primitive.ObjectID("65f1...")` → `normalizeReconBSONForJSON` chuẩn hóa thành `"65f1a2b3c4d5e6f7a8b9c0d1"`.
    - **Recon tính kỳ vọng (`expected`):** `BuildOtherFieldsSubset` trả `{"refId":{"$oid":"65f1a2b3c4d5e6f7a8b9c0d1"}}` → `canonicalizeReconJSONVal` giữ nguyên `{"refId":{"$oid":"65f1a2b3c4d5e6f7a8b9c0d1"}}`.
  - Hai chuỗi JSON khác nhau hoàn toàn → `RunRowDiffB` báo `diff` giả trên **mọi tài liệu MongoDB** có chứa bất kỳ trường ExtJSON nào trong `@other_fields`!
- **Đề xuất sửa (Propose-Only Code Demo):**
```go
// centralized-data-service/internal/service/recon/recon_rule_eval.go
func formatReconDiffVal(v any, isDirective bool, isMongoMaster bool) string {
	if !isDirective {
		return normalizeDiffVal(v)
	}
	return canonicalizeReconJSONVal(v, isMongoMaster)
}

func canonicalizeReconJSONVal(v any, unwrapExtJSON bool) string {
	// ... sau khi parse/chuẩn hóa:
	// nếu unwrapExtJSON == true -> gọi master.NormalizeMongoExtJSONDeep(parsed, master.ExtJSONModeUnwrapPlain)
	// rồi mới gọi normalizeReconBSONForJSON và json.Marshal.
}
```

---

### `QC-F5 [S2 / MEDIUM]` — Bất nhất phân biệt chữ hoa/thường giữa Registry và các hàm nhận diện directive
- **Bằng chứng (`REF:`):**
  - `centralized-data-service/internal/service/master/directive_registry.go:42` & `directive_other_fields.go:38` & `master_mapping_rule_handler.go:99`: dùng `strings.ToLower`.
  - `centralized-data-service/internal/service/master/transmuter_subset_array_utils.go:123-125` (`IsTypePresenceRule`) và `directive_other_fields.go:44-50` (`IsOtherFieldsTypePresenceRule`): so sánh **phân biệt hoa/thường** (`strings.HasPrefix(strings.TrimSpace(sourceField), "@type_presence:")`).
- **Tác động:** Nếu có bản ghi cấu hình `@TYPE_PRESENCE:@other_fields`, `EvaluateFieldDirective` vẫn chạy, nhưng `buildColTypesFromRules` và `shouldSkipMongoRowDiffRule` lại trả `false` → bỏ sót cờ metadata và không bỏ qua cột metadata khi đối soát MongoDB.
- **Đề xuất sửa:** Chuẩn hóa `strings.ToLower(strings.TrimSpace(sourceField))` trong `IsTypePresenceRule` và `ParseTypePresenceFields` / `IsOtherFieldsTypePresenceRule`.

---

### `QC-F6 [S2 / MEDIUM]` — Thiếu kiểm tra tương thích `data_type` cho rule `@other_fields` / `@type_presence:` & lệch hiển thị `transform_fn` cho ClickHouse `String`
- **Bằng chứng (`REF:`):**
  - `centralized-data-service/internal/service/master/transmuter.go:1718-1754`: nhánh directive bỏ qua `t.typeRes.ValidateValue(ctx, r.DataType, val)`.
  - `cdc-cms-service/internal/api/master/master_mapping_rule_handler.go:99-108` và `cdc-cms-service/internal/app/commands/master/update_column_metadata.go:59-72`: cho phép tạo hoặc đổi kiểu cột `@other_fields` / `@type_presence:` sang `BIGINT`, `INTEGER`, `TIMESTAMPTZ`... → khi transmute ghi chuỗi JSON vào cột số nguyên sẽ sinh poison pill (`SQLSTATE 22P02`).
  - `cdc-cms-web/src/pages/MasterMappingFieldsPage.tsx:878`: chỉ hiện dropdown chọn `transform_fn` khi `baseType === 'JSONB' || baseType === 'JSON'`, ẩn đi với ClickHouse `String`, trong khi `update_column_metadata.go:94-97` cho phép `STRING`.
- **Đề xuất sửa:**
  1. Ở `master_mapping_rule_handler.go:Save` và `update_column_metadata.go`, khóa whitelist kiểu hợp lệ cho directive `@other_fields` / `@type_presence:` thuộc nhóm JSON/Text (`JSONB`, `JSON`, `TEXT`, `STRING`, `VARCHAR`...).
  2. Ở `MasterMappingFieldsPage.tsx:878`, mở hiển thị chọn `transform_fn` thêm cho `isClickHouseMaster && baseType === 'String'` đối với các rule JSON Subset / `@other_fields`.

---

### `QC-F7 [S2 / MEDIUM]` — Sai thứ tự nhánh submit trong Modal tạo thủ công & thiếu `dbutil.IsValidColumnName` ở CMS `Save`
- **Bằng chứng (`REF:`):**
  - `cdc-cms-web/src/pages/MasterMappingFieldsPage.tsx:474-521`: `handleCreateMapping` kiểm tra `if (nested)` TRƯỚC `if (jsonSubsetMode)`, và khi người dùng bật `jsonSubsetMode` (dòng `1192-1202`), state `nestedPath` không bị xóa. Nếu người dùng gõ thử nested path rồi bật `Chế độ tạo: JSON Subset` + tick `Other Field`, bấm xác nhận tạo sẽ âm thầm tạo nhầm **nested mapping** thay vì `@other_fields`!
  - `cdc-cms-service/internal/api/master/master_mapping_rule_handler.go:93-98`: chỉ kiểm `req.TargetColumn == ""` và `IsSystemColumn`, **không gọi `dbutil.IsValidColumnName(req.TargetColumn)`** (dù `UpdateTargetColumn` ở dòng `165` có gọi). Nếu nhập khoảng trắng hoặc dấu gạch ngang (`other-fields`), rule được lưu vào DB nhưng `master_ddl_generator.go:166` (`!ddlIdentRe.MatchString`) bỏ qua không tạo cột → Transmute sập `SQLSTATE 42703`!
- **Đề xuất sửa:**
  1. Trong `MasterMappingFieldsPage.tsx`: khi toggle `jsonSubsetMode` sang `true`, reset `setNestedPath('')` và kiểm tra `if (jsonSubsetMode)` trước `if (nested)`.
  2. Trong `master_mapping_rule_handler.go:Save`: bổ sung `if !dbutil.IsValidColumnName(strings.TrimSpace(req.TargetColumn))` trả HTTP 400 (nhất quán với `UpdateTargetColumn:165`).

---

### `QC-F8 [S2 / MEDIUM]` — Rò rỉ `other_fields` của bản ghi cha vào dòng con trong `flatten.go` khi kết hợp `null_if_empty`
- **Bằng chứng (`REF:`):**
  - `centralized-data-service/internal/service/master/transmute/flatten.go:85-103`:
    `colsParent` được hợp nhất vào `finalCols` (dòng `94-98`), sau đó `colsElem` chỉ ghi đè khi `if v != nil` (dòng `99-103`).
- **Tác động:** Khi một element con đã mapping hết mọi field và cột `@other_fields` gắn `transform_fn = null_if_empty` (trả `nil`), `flatten.go:100` bỏ qua không ghi đè → **bê nguyên toàn bộ `colsParent["other_fields"]` (bao gồm cả mảng `items` gốc rất lớn!)** vào dòng con.
- **Đề xuất sửa:** Khi rule là `@other_fields` / `@type_presence:@other_fields` trong chiến lược `flatten`, ưu tiên giá trị tính trên `elem` (kể cả `nil` khi `colsElem` đã có khóa `k`) thay vì rơi ngược sang `colsParent` chứa mảng gốc.

---

### `QC-F9 [S2 / LOW]` — Tồn đọng 3 hàm wrapper không còn nơi gọi trong `transmuter_subset_array_utils.go`
- **Bằng chứng (`REF:`):**
  - `centralized-data-service/internal/service/master/transmuter_subset_array_utils.go:127-129` (`isTypePresenceRule`), `:186-188` (`parseTypePresenceFields`), `:211-213` (`buildTypePresenceSubset`).
- **Tác động:** Sau khi chuyển `transmuter.go` sang gọi `EvaluateFieldDirective` và xuất khẩu 3 hàm PascalCase, 3 hàm wrapper unexported trên không còn bất kỳ caller nào (dead code).
- **Đề xuất sửa:** Xóa 3 hàm wrapper không còn dùng sau khi kiểm tra `grep` 0 caller trên toàn repo.

---

## 4. Kiểm toán Tuân thủ Kiến trúc, Core Systems & Design Pattern (`review_profile.md`)

| Hạng mục (`review_profile.md`) | Đánh giá chi tiết | Trạng thái |
| :--- | :--- | :---: |
| **Layer Order (`§1`)** | `centralized-data-service` (`service/master`, `service/recon`), `cdc-cms-service` (`api/master`, `infra/persistence/master`), `cdc-cms-web` (`pages`) đều đúng chiều phụ thuộc một chiều, không có chiều nhập ngược giữa các tầng. | Tuân thủ |
| **`INV-1` & `INV-2` (Live Baseline / Open-Closed)** | `directive_registry.go` (`FieldDirectiveFunc` + `init()` register) tuân thủ đúng `system_overview_and_design_pattern.md §4.4` và `INV-2`. Tuy nhiên **`QC-F1`, `QC-F2`, `QC-F3`** phá vỡ hành vi hiện hữu của MongoDB Restorer và v2-linked nested toggle → **vi phạm `INV-1` (S0)**. | **Vi phạm `INV-1` tại `QC-F1/F2/F3`** |
| **`CP-1` .. `CP-5` (Shared Chokepoints)** | Không đụng `CP-1..CP-3` (`ResolveSourceRoutes`, `EventHandler`, `BatchBuffer`). Ở `CP-4` (`transmuter.go`) giữ nguyên 6 nhãn `TriggeredBy` và giảm phân nhánh cứng; tuy nhiên ở `CP-5` (`recon_tier_b.go` / `recon_rule_eval.go`) sinh lỗi false-positive Mongo ExtJSON (`QC-F4`). | **Cần vá `CP-5` (`QC-F4`)** |
| **Write-Owner & NATS Contracts (`§4`)** | Không sửa subject NATS `cdc.cmd.*`; `cdc-cms-service` chỉ ghi vào `mapping_rule_master` (đúng write-owner); `centralized-data-service` chỉ đọc read-only. | Tuân thủ |
| **`forbidden_ifelse_files` & `god_file_loc` (`§5`)** | `transmuter.go` và `recon_tier_b.go` không thêm `if/else` theo loại directive (giảm 14 dòng ở `recon_tier_b.go`). Các file mới (`directive_registry.go` 66 LOC, `directive_other_fields.go` 269 LOC, `recon_rule_eval.go` 136 LOC) đều dưới 600 LOC. **Ngoại lệ có chủ đích theo lệnh User:** `MasterMappingFieldsPage.tsx` (1.384 → 1.446 LOC) giữ Modal inline theo chỉ thị trực tiếp của User (vượt trần `god_file_loc = 600` và `INV-4` có xác nhận của User). | Tuân thủ (có ngoại lệ User cho UI) |
| **`L010` (0% Hardcode tên cột)** | Không hardcode tên cột đích nào; toàn bộ dựa trên token `@other_fields` / `@type_presence:@other_fields` và cờ `colTypes`. Tuy nhiên cần tách thêm cờ `colTypeFlagOtherFieldsTypePresence` (`QC-F2`) và truyền `ctMap` vào `collectNestedObjectMetadata` (`QC-F1`). | Tuân thủ nguyên tắc, thiếu phạm vi bảo vệ |
| **`B-SEC-02` (No `_raw_data` PII log & No Secret)** | Đã quét toàn bộ 2.076 dòng diff trên 3 repo: không log `_raw_data` hay payload `other_fields`, không có secret/credential/SQL nối chuỗi. | Tuân thủ |

---

## 5. Kết quả Decision Gate Đợt QC (`DG3` Mode B + Mode A)

- **DG3 Mode B (`laya_gate.py review` trên toàn bộ diff 12 tệp):**
  - Tệp tổng hợp: `06_laya_summary_dg3review_20261126T090101.json` (bù cho bước đã bỏ sót ở phiên `2026-11-25`, `QC-HONESTY-2`).
  - Kết quả engine: toàn bộ 12 tệp nhận `ACCEPT` với độ tin cậy thấp (`0.0172` – `0.2108`), không phát hiện được `QC-F1`..`QC-F4` — tái khẳng định nguyên tắc Rule #10: **Ground truth = đọc đối chiếu mã nguồn & thực thi thật; tuyệt đối không phụ thuộc vào verdict của engine để bỏ qua tự kiểm toán từng dòng.**
- **DG3 Mode A (`laya_gate.py run --stage dg3` cho các phát hiện QC `A-F-1`..`A-F-4`):**
  - Tệp tổng hợp: `06_laya_summary_dg3_20261126T090854.json` (`engine_url: http://127.0.0.1:8200/v1/predict`, cả 3 vòng hiệu chuẩn `r1`, `r2`, `r3` đều tin cậy — `trusted_rounds: ["r1", "r2", "r3"]`).
  - Kết quả từng phát hiện S0/S1: `A-F-1` (`QC-F1`) = `ACCEPT`, `A-F-2` (`QC-F2`) = `ACCEPT`, `A-F-3` (`QC-F3`) = `ACCEPT`, `A-F-4` (`QC-F4`) = `FLAG` đã được `laya_gate.py resolve` kèm `REF:` tuyệt đối tới `recon_rule_eval.go:115-126` & `mongo_type_converter.go:314-320` → trạng thái cổng trong tệp tổng hợp: đạt cổng kiểm định.

---

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)

### 1. Phản tỉnh trung thực (Root-Cause của chính sai sót ở phiên `2026-11-25`)
1. **Tự mãn ở S5 ("Happy-path Bias"):** Khi thấy bộ kiểm thử đơn vị mới viết cho luồng happy-path kết thúc thuận lợi ở phiên `2026-11-25` (biên lai lưu tại `audit_report_other_field.md:66-94`), đã vội kết luận "Không phát sinh bài học sai lầm mới" mà không đi hết mọi hàm phụ gọi theo dây chuyền trong `mongo_bson_restorer.go` / `mongo_bson_dynamic_normalizer.go` (bỏ sót `collectNestedObjectMetadata` và `applyBSONTypeAtPath` khi `!exists`).
2. **Vá nóng không truy ngược truy vấn đọc:** Khi vá `handleToggleActive` cho self-contained rule (`mapping_v2_id = 0`), không kiểm tra lại mệnh đề `SELECT COALESCE(v2.target_column, m.source_field) AS source_field` trong `masterRuleSelectJoin`, vô tình biến bản vá thành bug `QC-F3` làm hỏng rule nested có `mapping_v2_id > 0`.
3. **Tin vào kết quả chạy gói kiểm thử mà không rà soát danh mục tệp kiểm thử bên trong:** Báo cáo biên lai tại `audit_report_other_field.md:91` như bằng chứng hồi quy của `master_mapping_rule_repo_gorm.go` dù tệp kiểm thử duy nhất trong gói đó không hề gọi `masterRuleRepoGorm.Save`.
4. **Bỏ qua bước Mode B review đã cam kết trong kế hoạch (`09_tasks_solution_other_field.md:759`).**

### 2. Bài học Toàn cục (Global Lessons) đã ghi nhận vào `lessons.md` & đồng bộ `INDEX.md`
Đã áp dụng Rule #5 & Rule #6 chèn 2 bài học chuẩn hóa 100% Global (`[A]/[B]/[X]/[Y]`, không chứa đường dẫn/tên bảng cục bộ) vào `/Users/trainguyen/Documents/work/agent/memory/global/lessons.md` và đồng bộ lại chỉ mục qua `python3 /Users/trainguyen/Documents/work/agent/tooling/build_lessons_index.py` (tổng 873 dòng nguồn, 114 bài học đồng bộ đầy đủ, 14 tripwires):
1. **`L001` (`03_database_and_sql.summary.md`):** *Cấm Gửi Ngược Cột Hiển Thị JOIN Trong Thao Tác Bật/Tắt Và Cấm Dùng Kho Giả Lập Che Câu SQL Chưa Thực Thi (Never Round-Trip JOIN-Aliased Fields On Toggle & Never Mask Unexecuted Repo SQL Behind Stub Tests)*.
2. **`L088` (`03_database_and_sql.summary.md`):** *Cô Lập Toàn Diện Cột JSON Tổng Hợp Và Siêu Dữ Liệu Kiểu Ở Mọi Vòng Lặp Khôi Phục Tài Liệu NoSQL (Isolate Synthetic JSON Columns & Type Metadata Across Every NoSQL Document Restorer Loop)*.

### 3. Kế hoạch Khắc phục Đề xuất (Propose-Only — Dừng chờ User `APPROVE`)
Nếu User xác nhận **`APPROVE`** gói khắc phục QC, Muscle sẽ thực hiện đúng trình tự Red→Green:
1. **Batch 1 (S0/S1 bắt buộc):** Vá `QC-F1`, `QC-F2`, `QC-F3`, `QC-F4` kèm unit test tái hiện đỏ trước khi sửa (`TestMongoBSONRestorer_OtherFieldsDoesNotPruneMappedCols`, `TestMongoBSONRestorer_OtherFieldsTypePresenceNoPhantomRootNull`, `master_mapping_rule_repo_gorm_test.go` chạy SQLite in-memory trực tiếp qua `Save`, và `TestReconRuleEval_MongoExtJSONUnwrapNoFalseDrift`).
2. **Batch 2 (S2 củng cố):** Vá `QC-F5`, `QC-F6`, `QC-F7`, `QC-F8`, `QC-F9` kèm unit test cho từng ca biên (`@TYPE_PRESENCE:@other_fields`, whitelist `data_type`, `IsValidColumnName`, thứ tự nhánh Modal, `flatten.go` + `null_if_empty`, dọn dead code).
3. **S5/S6 sau khi vá:** Chạy đầy đủ `evidence_run.py` trên 3 repo, chạy cả `DG3` Mode A & Mode B sau lần sửa cuối, và `verify_governance.py`.
