# 09. Technical Solution & Code Demo — Khắc phục QC (`QC-F1` – `QC-F9`)

> Giải pháp tối ưu duy nhất cho 9 phát hiện QC trong `audit_report_qc_other_field_20261126.md` (Self-Healing S5 → S3 → S4; đã có User `APPROVE` ngày `2026-11-26`), tuân thủ `INV-1`, `INV-2`, `CP-4`, `CP-5`, `L001`, `L010`, `L088`.

## 1. Ánh xạ 1-1 Phát hiện QC → Thiết kế Vá Duy Nhất

1. **`QC-F1` (S0 — MongoDB Restorer xóa nhầm cột top-level):**
   - Sửa `collectNestedObjectMetadata(doc bson.M, ctMap map[string]string)` tại `mongo_bson_dynamic_normalizer.go:109-137` bỏ qua `isOtherFieldsColType(ctMap[k]) || isOtherFieldsTypePresenceColType(ctMap[k])`; cập nhật lời gọi tại `pruneRedundantFlatColumnsDynamic:181`.
   - Sửa `hasNestedBSONObject(doc bson.M, colTypes ...map[string]string)` tại `transmuter_subset_array_utils.go:336-346` bỏ qua `isOtherFieldsColType(ctMap[k])`, truyền `ctMap` tại `normalizeTopLevelSnakeToCamelDynamic:218,221`.
2. **`QC-F2` (S0 — MongoDB Restorer bơm phantom `null` lên root từ `@type_presence:@other_fields`):**
   - Thêm cờ tách biệt `colTypeFlagOtherTypePresence = "@other_type_presence"` (không trùng substring với `@other_fields` hay `@type_presence`) trong `transmuter_subset_array_utils.go`, gán ưu tiên trong `buildColTypesFromRules` khi `IsOtherFieldsTypePresenceRule(r.SourceField)`.
   - Thêm `isOtherFieldsTypePresenceColType(dataType string) bool`; loại trừ ở `extractTypePresenceMetadata`, `extractValueSubsetMetadata`, `StaleMongoKeysToPrune`.
   - Trong `mongo_bson_restorer.go`: trích `otherTypeMap := extractOtherFieldsTypePresenceMetadata(doc, colTypes)` (xóa cột metadata, KHÔNG trộn vào root `typeMap`); sau `unwrapAllNestedJSONFieldsInBSONDoc`, gọi `applyOtherFieldsBSONTypes(doc, otherTypeMap, colTypes)` chỉ áp kiểu cho các khóa **đang tồn tại** bên trong sub-document `@other_fields` (cấm tạo khóa mới / cấm bơm `null` lên root).
3. **`QC-F3` (S1 — `handleToggleActive` ghi đè hỏng `m.source_field` của v2-linked nested rule):**
   - Web (`MasterMappingFieldsPage.tsx:250-265`): chỉ gửi `source_field`, `data_type`, `transform_fn` khi `!rule.mapping_v2_id` (self-contained); với rule có `mapping_v2_id > 0` chỉ gửi `source_path` (nếu có) + `is_active` + `status`.
   - Backend SQL (`master_mapping_rule_repo_gorm.go:195-208`): bảo vệ phòng thủ kép ở câu `UPDATE`:
     `source_field = CASE WHEN NULLIF(?, 0) IS NOT NULL THEN COALESCE(NULLIF(source_field, ''), ?) ELSE COALESCE(NULLIF(?, ''), source_field) END`, dùng `CURRENT_TIMESTAMP` (ANSI SQL tương đương `NOW()` trên Postgres & chạy trực tiếp trên SQLite).
   - Tạo `master_mapping_rule_repo_gorm_test.go` chạy SQL thực tế trên SQLite in-memory (`ATTACH DATABASE ':memory:' AS cdc_system`) kiểm chứng `Save` trên cả v2-linked nested toggle lẫn self-contained `@other_fields`.
4. **`QC-F4` (S1 — Recon Segment B báo false-positive Mongo ExtJSON):**
   - Mở rộng `formatReconDiffVal(v any, isDirective bool, isMongoMaster ...bool) string` (`INV-1` backward-compatible) trong `recon_rule_eval.go`: khi `isMongoMaster` là `true`, chuẩn hóa ExtJSON qua `master.NormalizeMongoExtJSONDeep(parsed, master.ExtJSONModeUnwrapPlain)` trước khi chạy `normalizeReconBSONForJSON` + `json.Marshal`.
   - Cập nhật 2 điểm gọi tại `recon_tier_b.go:700,703` truyền `isMongoMaster`.
5. **`QC-F5` (S2 — Case-insensitive directive):**
   - Dùng `strings.ToLower(strings.TrimSpace(sourceField))` trong `IsTypePresenceRule`, `ParseTypePresenceFields`, `IsOtherFieldsTypePresenceRule`.
6. **`QC-F6` (S2 — Whitelist `data_type` cho directive & ClickHouse `String` `transform_fn` UI):**
   - Backend (`master_mapping_rule_handler.go:Save` & `update_column_metadata.go:Handle`): trả HTTP 400 / `ErrIncompatibleDirectiveDataType` nếu rule `@other_fields` hoặc `@type_presence:` dùng kiểu không thuộc nhóm JSON/Text (`JSONB`, `JSON`, `TEXT`, `STRING`, `VARCHAR`, `CHAR`, `NVARCHAR`, `CLOB`, `LONGTEXT`, `MEDIUMTEXT`).
   - Web (`MasterMappingFieldsPage.tsx:878`): hiển thị chọn `transform_fn` thêm khi `isClickHouseMaster && baseType === 'String'`.
7. **`QC-F7` (S2 — Thứ tự nhánh Modal & `dbutil.IsValidColumnName`):**
   - Web (`MasterMappingFieldsPage.tsx:474-521,1151-1157`): kiểm tra `if (jsonSubsetMode)` trước `if (nested)` và reset `setNestedPath('')` / `setSelectedMappingV2ID(undefined)` khi bật `jsonSubsetMode`.
   - Backend (`master_mapping_rule_handler.go:93-98`): bổ sung kiểm tra `dbutil.IsValidColumnName(targetCol)` trả HTTP 400 (đồng nhất `UpdateTargetColumn:165`).
8. **`QC-F8` (S2 — `flatten.go` parent bleed khi `null_if_empty`):**
   - Tại `transmute/flatten.go:93-135`: nhận diện rule directive (`strings.HasPrefix(strings.ToLower(strings.TrimSpace(r.SourceField)), "@")`): không kế thừa `colsParent[k]` vào `finalCols[k]` và không fallback query gjson trên `rawStr` cho cột directive; giữ nguyên giá trị từ `colsElem[k]` (kể cả `nil` khi `null_if_empty`).
9. **`QC-F9` (S2 — Dọn 3 hàm wrapper dead code):**
   - Xóa `isTypePresenceRule`, `parseTypePresenceFields`, `buildTypePresenceSubset` tại `transmuter_subset_array_utils.go` (0 caller trên toàn repo).

## 2. Code Demo Khắc phục Trọng tâm
```go
// 1. transmuter_subset_array_utils.go (QC-F2 + QC-F5 + QC-F1)
const colTypeFlagOtherTypePresence = "@other_type_presence"

func IsTypePresenceRule(sourceField string) bool {
	return strings.HasPrefix(strings.ToLower(strings.TrimSpace(sourceField)), typePresencePrefix)
}

func isOtherFieldsTypePresenceColType(dataType string) bool {
	return strings.Contains(strings.ToLower(dataType), colTypeFlagOtherTypePresence)
}

// 2. mongo_bson_dynamic_normalizer.go (QC-F1)
func collectNestedObjectMetadata(doc bson.M, ctMap map[string]string) (map[string]bool, map[string][]any) {
	for k, v := range doc {
		if k == "_id" || strings.HasPrefix(k, "_") || v == nil || isOtherFieldsColType(ctMap[k]) || isOtherFieldsTypePresenceColType(ctMap[k]) {
			continue
		}
		// ...
	}
}

// 3. mongo_bson_restorer.go (QC-F2)
otherTypeMap := extractOtherFieldsTypePresenceMetadata(doc, colTypes)
// ... sau unwrapAllNestedJSONFieldsInBSONDoc(doc):
applyOtherFieldsBSONTypes(doc, otherTypeMap, colTypes)

// 4. recon_rule_eval.go (QC-F4)
func formatReconDiffVal(v any, isDirective bool, isMongoMaster ...bool) string {
	if !isDirective {
		return normalizeDiffVal(v)
	}
	unwrapExt := len(isMongoMaster) > 0 && isMongoMaster[0]
	return canonicalizeReconJSONVal(v, unwrapExt)
}

// 5. transmute/flatten.go (QC-F8)
// Với rule bắt đầu bằng "@", giá trị chỉ lấy từ colsElem (kể cả nil từ null_if_empty), cấm kế thừa colsParent.
```
