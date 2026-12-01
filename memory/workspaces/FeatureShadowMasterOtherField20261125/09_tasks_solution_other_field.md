---
tier: T2
project: data-hub
suffix: other_field
status: PROPOSED
created_at: 2026-11-25T16:30:00+07:00
---

# 09. Technical Solution & Code Demo — Chức năng `Other Field` (Shadow → Master)

> **Trạng thái:** Propose-Only (chưa chỉnh sửa source code, chờ `APPROVE` từ User).
> **Đầu vào:** [01_requirements_other_field.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/FeatureShadowMasterOtherField20261125/01_requirements_other_field.md)

---

## 1. Bảng Phát hiện S2 (F1–F6) & Ánh xạ 1-1 sang Giải pháp

| ID | Phát hiện thực tế (`file:line`) | Giải pháp tương ứng (1 phương án tối ưu duy nhất) |
| :--- | :--- | :--- |
| **F1** | `cdc-cms-web/src/pages/MasterMappingFieldsPage.tsx:1089-1218`: Modal *"Tạo Master Mapping Rule thủ công"* đang có Switch `JSON Subset` và Radio `Loại Subset` (`Value (JSON)` \| `Type/Presence`), chưa có checkbox `Other Field`. User yêu cầu **KHÔNG tách khỏi `MasterMappingFieldsPage.tsx`** và hỗ trợ **Other Field cho cả 2 loại `Value (JSON)` lẫn `Type/Presence`**. | Cập nhật trực tiếp Modal trong `MasterMappingFieldsPage.tsx` (không tách file mới). Khi `JSON Subset = ON`: hiển thị Checkbox `Other Field` dùng chung cho cả `Value (JSON)` và `Type/Presence`. Khi tick: ẩn `Fields (Shadow)`, gửi `source_field: "@other_fields"` (nếu `Value`) hoặc `"@type_presence:@other_fields"` (nếu `Type/Presence`), `mapping_v2_id: 0`, `data_type: isClickHouseMaster ? 'String' : 'JSONB'`. |
| **F2** | `cdc-cms-web/src/pages/MasterMappingFieldsPage.tsx:249-260` + `cdc-cms-service/internal/api/master/master_mapping_rule_handler.go:90` + `master_mapping_rule_repo_gorm.go:196`: `handleToggleActive` chỉ gửi `id/master_binding_id/mapping_v2_id/target_column/is_active/status` (thiếu `source_field`, `data_type`) nên mọi rule self-contained (`mapping_v2_id=0`, gồm `Other Field` & `JSON Subset`) bị HTTP 400 khi bật/tắt Active. | FE gửi đủ `source_field`, `source_path`, `data_type`, `transform_fn` trong `handleToggleActive`; BE `master_mapping_rule_repo_gorm.go` dùng `COALESCE(NULLIF(?, ''), source_field)` & `COALESCE(NULLIF(?, ''), data_type)` trên nhánh UPDATE và default `JSONB` nếu API tạo `@other_fields` / `@type_presence:...` bỏ trống `data_type`. |
| **F3** | `centralized-data-service/internal/service/master/transmuter.go:1717-1724` đang hardcode `if isTypePresenceRule(r.SourceField)` trong `extractColumns`, còn `transmuter.go` nằm trong `forbidden_ifelse_files` và `system_overview_and_design_pattern.md §4.4` yêu cầu dùng `FieldDirectiveRegistry`. | Tạo `directive_registry.go` (`FieldDirectiveFunc` + `fieldDirectiveRegistry`) và `directive_other_fields.go` đăng ký `@other_fields` + hỗ trợ `@type_presence:@other_fields` ngay trong handler `@type_presence:` (vừa giữ nguyên `@type_presence:{...}`). Trong `transmuter.go:extractColumns`, thay block hardcoded bằng 1 lời gọi generic `EvaluateFieldDirective(rawStr, r, rules)` + hỗ trợ `ApplyTransform` và `coerceForColumn`. |
| **F4** | Cần định nghĩa chính xác thuật toán bóc *"những field chưa được mapping"* cho cả 2 chế độ: **Value (`@other_fields`)** và **Type/Presence (`@type_presence:@other_fields`)** trên mọi dạng `_raw_data` (flat JSON, Debezium `after` object/stringified JSON, Multi-Shadow, Flatten, nested path `a.b`, stringified JSON, `{a,b}` subset, số nguyên 64-bit, `_id` MongoDB). | `BuildOtherFieldsSubset(rawStr, rules)` trích xuất map giá trị của các field chưa map (dùng `json.Decoder` + `UseNumber()`, bỏ cột hệ thống CDC, prune chính xác direct + nested `SourcePath` + `{a,b}`, không tính `@type_presence` là đã map giá trị). `BuildOtherFieldsTypePresenceSubset(rawStr, rules)` tái sử dụng kết quả `BuildOtherFieldsSubset` rồi suy ra `{field -> bsonType}` (xử lý chuẩn `json.Number` → `long`/`double`, `nil` → `null`, EJSON wrappers → `objectId`/`date`/`int32`/`long`/`decimal128`). |
| **F5** | `mongo_bson_restorer.go:134`, `mongo_extjson_unwrapper.go:185-206`, `mongo_bson_dynamic_normalizer.go:208-267`: trên MongoDB Master, cột `@value_subset` bị xóa & bung phẳng lên top-level, còn cột `@type_presence` là metadata để khôi phục kiểu BSON. | Tuân thủ `L010` (0% hardcode tên cột): (1) `@other_fields` (Value) gắn cờ riêng `colTypeFlagOtherFields = "@other_fields"` để được bảo vệ nguyên vẹn như sub-document `doc[target_column]` (không bị xóa hay nhận nhầm là `@type_presence`/`@value_subset`); (2) `@type_presence:@other_fields` tự động khớp `IsTypePresenceRule` → mang cờ `colTypeFlagTypePresence` (`@type_presence`), lưu thành cột JSON trên SQL và tự động dùng làm metadata khôi phục BSON type trên MongoDB giống hệt `@type_presence:{...}`. |
| **F6** | `centralized-data-service/internal/service/recon/recon_tier_b.go:636,696-720`: `RunRowDiffB` dùng `gjson.GetBytes(sr.RawData, path)` sẽ trả về `<NULL>` với `source_field = "@other_fields"` và `"@type_presence:@other_fields"`, gây false-positive drift trên SQL Master (PG/MySQL/CH). | Tạo `internal/service/recon/recon_rule_eval.go` (không nhồi `if/else` vào `recon_tier_b.go`) gọi `master.EvaluateFieldDirective` cho cả `@other_fields` lẫn `@type_presence:@other_fields` và canonicalize JSON khi so sánh. Trên MongoDB, `IsJSONSubsetRule` đã bao phủ `@type_presence:@other_fields` (skip metadata đã strip) còn `@other_fields` được đối chiếu thật với `doc[target_column]`. |

---

## 2. Kiểm tra 5 Bước Thiết kế Kiến trúc (`system_overview_and_design_pattern.md §5`)

1. **Nhóm chức năng & Tầng (Layer Routing):**
   - `centralized-data-service`: `service/master` (`directive_registry.go`, `directive_other_fields.go`, `transmuter_subset_array_utils.go`, `transmuter.go`, `mongo_bson_restorer.go`, `mongo_extjson_unwrapper.go`, `mongo_bson_dynamic_normalizer.go`) và `service/recon` (`recon_rule_eval.go`, `recon_tier_b.go`).
   - `cdc-cms-service`: `api/master` (`master_mapping_rule_handler.go`) và `infra/persistence/master` (`master_mapping_rule_repo_gorm.go`).
   - `cdc-cms-web`: `pages` (`MasterMappingFieldsPage.tsx` — giữ nguyên Modal trong trang theo yêu cầu trực tiếp của User).
   - **Database Migration:** **KHÔNG CẦN** (`cdc_system.mapping_rule_master.source_field` đã là `TEXT` từ migration 083, `mapping_v2_id` cho phép `NULL` từ migration 077).
2. **File Mẫu Hiện Hữu (Canonical Pattern Reference):**
   - Rule-flag driven metadata & subset: `transmuter_subset_array_utils.go:13-220`.
   - Registry + self-register `init()`: `transform_registry.go:31-80` & `transmute/copy_1_to_1.go:10`.
   - Manual Mapping Modal & JSON Subset UI: `cdc-cms-web/src/pages/MasterMappingFieldsPage.tsx:515-560,1089-1218`.
3. **Đối chiếu 5 Shared Chokepoints (`CP-1..CP-5` — Blast-Radius = 0):**
   - `CP-1`, `CP-2`, `CP-3`: Không thay đổi.
   - `CP-4` (`TransmuterModule.extractColumns`): Không đổi chữ ký hàm, không đổi `TriggeredBy`, giữ nguyên 100% hành vi mọi rule thường / `{a,b}` / `@type_presence:{...}` trên cả 3 chiến lược (`copy_1_to_1`, `flatten`, `multi_shadow`) × 4 đích (PG, MySQL, ClickHouse, MongoDB).
   - `CP-5` (`ReconCore.RunRowDiffB`): Mọi rule không phải directive vẫn đi đúng nhánh `gjson.GetBytes(rawData, path)` như cũ; không đổi chữ ký hàm public nào.
4. **Ràng buộc `L010` & `INV-1..INV-4`:**
   - **0% hardcode tên cột đích:** Nhận diện 100% qua `IsOtherFieldsRule(r.SourceField)` (`@other_fields`) và `colTypeFlagOtherFields` (`@other_fields`). User đặt tên cột là `other_fields`, `extra_json`, `raw_extra`... đều hoạt động đồng nhất.
   - **Security (`B-SEC-02`):** Không log `_raw_data` hay giá trị của `other_fields` ra log.
   - **Write-owner:** `cdc-cms-service` ghi `mapping_rule_master`, `centralized-data-service` chỉ đọc.

---

## 3. Code Demo Chi tiết (Chờ `APPROVE`)

### A. `centralized-data-service`

#### A1. `[NEW]` `internal/service/master/directive_registry.go`
```go
package master

import (
	"strings"

	"centralized-data-service/internal/service/master/transmute"
)

// FieldDirectiveFunc evaluates a rule whose SourceField starts with "@" (e.g.
// "@type_presence:{a,b}", "@other_fields"). It receives the full sibling rule list
// so context-aware directives such as "@other_fields" can inspect mapped fields.
type FieldDirectiveFunc func(rawJSON string, directiveArg string, rule transmute.MappingRule, allRules []transmute.MappingRule) (any, error)

var fieldDirectiveRegistry = map[string]FieldDirectiveFunc{}

// RegisterFieldDirective registers a handler for a "@" directive prefix/token.
func RegisterFieldDirective(prefix string, fn FieldDirectiveFunc) {
	key := strings.ToLower(strings.TrimSpace(prefix))
	if key == "" || fn == nil {
		return
	}
	fieldDirectiveRegistry[key] = fn
}

func init() {
	RegisterFieldDirective(typePresencePrefix, func(rawJSON, arg string, rule transmute.MappingRule, allRules []transmute.MappingRule) (any, error) {
		if IsOtherFieldsRule(arg) {
			return BuildOtherFieldsTypePresenceSubset(rawJSON, allRules), nil
		}
		fields := ParseTypePresenceFields(rule.SourceField)
		return BuildTypePresenceSubset(rawJSON, fields), nil
	})
}

// EvaluateFieldDirective dispatches a "@" directive rule if registered.
// Returns (value, handled, err). Non-directive rules return (nil, false, nil).
func EvaluateFieldDirective(rawJSON string, rule transmute.MappingRule, allRules []transmute.MappingRule) (any, bool, error) {
	sf := strings.TrimSpace(rule.SourceField)
	if !strings.HasPrefix(sf, "@") {
		return nil, false, nil
	}
	lower := strings.ToLower(sf)

	// 1. Exact token match (e.g. "@other_fields")
	if fn, ok := fieldDirectiveRegistry[lower]; ok {
		val, err := fn(rawJSON, "", rule, allRules)
		return val, true, err
	}

	// 2. Prefix match ending with ":" (e.g. "@type_presence:{...}", "@other_fields:{...}")
	if colonIdx := strings.IndexByte(lower, ':'); colonIdx > 0 {
		prefix := lower[:colonIdx+1]
		if fn, ok := fieldDirectiveRegistry[prefix]; ok {
			val, err := fn(rawJSON, strings.TrimSpace(sf[colonIdx+1:]), rule, allRules)
			return val, true, err
		}
		// Allow "@token:arg" to also resolve handlers registered as "@token"
		token := lower[:colonIdx]
		if fn, ok := fieldDirectiveRegistry[token]; ok {
			val, err := fn(rawJSON, strings.TrimSpace(sf[colonIdx+1:]), rule, allRules)
			return val, true, err
		}
	}

	return nil, false, nil
}
```

#### A2. `[NEW]` `internal/service/master/directive_other_fields.go`
```go
package master

import (
	"encoding/json"
	"strings"

	"centralized-data-service/internal/service/master/transmute"
)

const (
	otherFieldsDirective   = "@other_fields"
	colTypeFlagOtherFields = "@other_fields"
)

var cdcInternalShadowKeys = map[string]struct{}{
	"_gpay_id":    {},
	"_source_id":  {},
	"_raw_data":   {},
	"_source":     {},
	"_source_ts":  {},
	"_synced_at":  {},
	"_version":    {},
	"_hash":       {},
	"_deleted":    {},
	"_created_at": {},
	"_updated_at": {},
}

func init() {
	RegisterFieldDirective(otherFieldsDirective, func(rawJSON, _ string, _ transmute.MappingRule, allRules []transmute.MappingRule) (any, error) {
		return BuildOtherFieldsSubset(rawJSON, allRules), nil
	})
}

// IsOtherFieldsRule returns true when a mapping rule is configured with JSON Subset
// Value + Other Field mode ("@other_fields" or "@other_fields:...").
func IsOtherFieldsRule(sourceField string) bool {
	sf := strings.ToLower(strings.TrimSpace(sourceField))
	return sf == otherFieldsDirective || strings.HasPrefix(sf, otherFieldsDirective+":")
}

// IsOtherFieldsTypePresenceRule returns true when a mapping rule is configured with
// JSON Subset Type/Presence + Other Field mode ("@type_presence:@other_fields").
func IsOtherFieldsTypePresenceRule(sourceField string) bool {
	if !IsTypePresenceRule(sourceField) {
		return false
	}
	inner := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(sourceField), typePresencePrefix))
	return IsOtherFieldsRule(inner)
}

func isOtherFieldsColType(dataType string) bool {
	return strings.Contains(strings.ToLower(dataType), colTypeFlagOtherFields)
}

// BuildOtherFieldsSubset extracts all fields from rawStr that are NOT mapped by any
// sibling active/approved rule in rules. Preserves json.Number (no float64 precision loss)
// and Mongo Extended JSON sub-objects.
func BuildOtherFieldsSubset(rawStr string, rules []transmute.MappingRule) map[string]any {
	doc := decodeOtherFieldsPayload(rawStr)
	if len(doc) == 0 {
		return map[string]any{}
	}

	// Strip internal CDC shadow metadata columns (keep business fields including _id unless mapped).
	for k := range cdcInternalShadowKeys {
		delete(doc, k)
	}

	mappedPaths := collectMappedPaths(doc, rules)
	for _, p := range mappedPaths {
		prunePathFromMap(doc, p)
	}
	return doc
}

// BuildOtherFieldsTypePresenceSubset produces a flat map of {field -> bsonTypeString}
// for every field in rawStr that is NOT mapped by any sibling active/approved rule.
func BuildOtherFieldsTypePresenceSubset(rawStr string, rules []transmute.MappingRule) map[string]any {
	unmapped := BuildOtherFieldsSubset(rawStr, rules)
	if len(unmapped) == 0 {
		return map[string]any{}
	}
	result := make(map[string]any, len(unmapped))
	for k, v := range unmapped {
		result[k] = detectOtherFieldBsonType(v)
	}
	return result
}

func detectOtherFieldBsonType(val any) string {
	if val == nil {
		return "null"
	}
	if jn, ok := val.(json.Number); ok {
		if strings.ContainsAny(jn.String(), ".eE") {
			return "double"
		}
		return "long"
	}
	return detectBsonType(val)
}

func decodeOtherFieldsPayload(rawStr string) map[string]any {
	trimmed := strings.TrimSpace(rawStr)
	if trimmed == "" || !strings.HasPrefix(trimmed, "{") {
		return nil
	}
	dec := json.NewDecoder(strings.NewReader(trimmed))
	dec.UseNumber()
	var m map[string]any
	if err := dec.Decode(&m); err != nil || m == nil {
		return nil
	}
	if afterRaw, hasAfter := m["after"]; hasAfter && isDebeziumEnvelope(m) {
		switch av := afterRaw.(type) {
		case map[string]any:
			return av
		case string:
			at := strings.TrimSpace(av)
			if strings.HasPrefix(at, "{") {
				innerDec := json.NewDecoder(strings.NewReader(at))
				innerDec.UseNumber()
				var inner map[string]any
				if err := innerDec.Decode(&inner); err == nil && inner != nil {
					return inner
				}
			}
		}
	}
	return m
}

func isDebeziumEnvelope(m map[string]any) bool {
	if len(m) == 1 {
		return true
	}
	for _, k := range []string{"op", "before", "source", "ts_ms", "transaction"} {
		if _, ok := m[k]; ok {
			return true
		}
	}
	return false
}

func normalizeMappedFieldPath(raw string) string {
	s := strings.TrimSpace(raw)
	s = strings.TrimPrefix(s, "$.")
	s = strings.TrimPrefix(s, "$")
	s = strings.TrimPrefix(s, ".")
	s = strings.TrimPrefix(s, "after.")
	return strings.TrimSpace(s)
}

func collectMappedPaths(doc map[string]any, rules []transmute.MappingRule) []string {
	seen := make(map[string]struct{}, len(rules))
	paths := make([]string, 0, len(rules))
	addPath := func(p string) {
		p = normalizeMappedFieldPath(p)
		if p == "" {
			return
		}
		if _, dup := seen[p]; !dup {
			seen[p] = struct{}{}
			paths = append(paths, p)
		}
	}

	for _, r := range rules {
		sf := strings.TrimSpace(r.SourceField)
		// Skip "@" directives: @type_presence is metadata-only, @other_fields is self.
		if strings.HasPrefix(sf, "@") {
			continue
		}
		if IsJSONValueSubsetRule(sf) {
			for _, f := range ParseJSONValueSubsetFields(sf) {
				addPath(f)
			}
			continue
		}

		path := sf
		if r.SourcePath != nil && strings.TrimSpace(*r.SourcePath) != "" {
			path = strings.TrimSpace(*r.SourcePath)
		}
		norm := normalizeMappedFieldPath(path)
		if norm == "" {
			continue
		}
		addPath(norm)

		// Parity with resolveRuleGJSONValue (flatten / leaf fallback):
		// when dotted path's root does not exist in doc (e.g. array element JSON),
		// exclude the leaf segment if it exists at doc top level (except _id).
		if dotIdx := strings.IndexByte(norm, '.'); dotIdx > 0 {
			rootSeg := strings.TrimSuffix(norm[:dotIdx], "[*]")
			if _, hasRoot := doc[rootSeg]; !hasRoot {
				lastSeg := strings.TrimSuffix(norm[strings.LastIndexByte(norm, '.')+1:], "]")
				if lastSeg != "" && lastSeg != "_id" {
					if _, hasLeaf := doc[lastSeg]; hasLeaf {
						addPath(lastSeg)
					}
				}
			}
		}
	}
	return paths
}

func prunePathFromMap(m map[string]any, path string) {
	if len(m) == 0 || path == "" {
		return
	}
	parts := strings.Split(path, ".")
	pruneSegments(m, parts)
}

func pruneSegments(m map[string]any, parts []string) {
	if len(m) == 0 || len(parts) == 0 {
		return
	}
	seg := parts[0]
	isWildcardArr := strings.HasSuffix(seg, "[*]")
	key := strings.TrimSuffix(seg, "[*]")
	if key == "" {
		return
	}
	if len(parts) == 1 {
		delete(m, key)
		return
	}
	child, exists := m[key]
	if !exists || child == nil {
		return
	}
	rest := parts[1:]

	switch cv := child.(type) {
	case map[string]any:
		pruneSegments(cv, rest)
		if len(cv) == 0 {
			delete(m, key)
		}
	case []any:
		if isWildcardArr {
			for _, elem := range cv {
				if em, ok := elem.(map[string]any); ok {
					pruneSegments(em, rest)
				}
			}
		}
	case string:
		// Support stringified JSON object root (mirrors resolveRuleGJSONValue).
		trimmed := strings.TrimSpace(cv)
		if strings.HasPrefix(trimmed, "{") && strings.HasSuffix(trimmed, "}") {
			dec := json.NewDecoder(strings.NewReader(trimmed))
			dec.UseNumber()
			var sub map[string]any
			if err := dec.Decode(&sub); err == nil && sub != nil {
				pruneSegments(sub, rest)
				if len(sub) == 0 {
					delete(m, key)
				} else {
					m[key] = sub
				}
			}
		}
	}
}
```

#### A3. `[MODIFY]` `internal/service/master/transmuter_subset_array_utils.go`
```go
// ParseJSONValueSubsetFields extracts field paths from `{fieldA,fieldB,...}` (also supports gjson `alias:path`).
func ParseJSONValueSubsetFields(sourceField string) []string {
	sf := strings.TrimSpace(sourceField)
	if !IsJSONValueSubsetRule(sf) {
		return nil
	}
	inner := strings.TrimSuffix(strings.TrimPrefix(sf, "{"), "}")
	parts := strings.Split(inner, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if colon := strings.IndexByte(p, ':'); colon >= 0 {
			p = strings.TrimSpace(p[colon+1:])
		}
		if p != "" {
			out = append(out, p)
		}
	}
	return out
}

func buildColTypesFromRules(rules []mappingRuleRow) map[string]string {
	colTypes := make(map[string]string, len(rules))
	for _, r := range rules {
		dt := strings.TrimSpace(r.DataType)
		if IsTypePresenceRule(r.SourceField) {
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
```

#### A4. `[MODIFY]` `internal/service/master/transmuter.go` (`extractColumns`, lines 1717-1725)
```go
		// --- Registered "@" Field Directives (@type_presence:, @other_fields, ...) ---
		if val, handled, dirErr := EvaluateFieldDirective(rawStr, r, rules); handled {
			if dirErr != nil {
				t.logger.Warn("extractColumns: directive evaluation error",
					zap.String("target_column", r.TargetColumn),
					zap.String("source_field", r.SourceField),
					zap.Error(dirErr))
				typeErrCount++
				rec[r.TargetColumn] = nil
				continue
			}
			if r.TransformFn != nil && *r.TransformFn != "" {
				converted, err := ApplyTransform(*r.TransformFn, val)
				if err != nil {
					if r.DefaultValue != nil {
						rec[r.TargetColumn] = *r.DefaultValue
						continue
					}
					typeErrCount++
					if r.IsNullable {
						rec[r.TargetColumn] = nil
						continue
					}
					return nil, missCount, typeErrCount, false
				}
				val = converted
			}
			rec[r.TargetColumn] = coerceForColumn(val, r.DataType)
			continue
		}
```

#### A5. `[MODIFY]` Bảo vệ `@other_fields` trên MongoDB BSON Restorer (0% hardcode tên cột — `L010`)
- `mongo_bson_restorer.go:131` (`extractTypePresenceMetadata`):
  ```go
  if k == "_id" || strings.HasPrefix(k, "_") || rawVal == nil || isOtherFieldsColType(colTypes[k]) {
      continue
  }
  ```
- `mongo_extjson_unwrapper.go:189` (`extractValueSubsetMetadata`):
  ```go
  if k == "_id" || strings.HasPrefix(k, "_") || rawVal == nil || isOtherFieldsColType(colTypes[k]) {
      continue
  }
  ```
- `mongo_bson_restorer.go:52-53,63` & `mongo_bson_dynamic_normalizer.go:208,237`: truyền `colTypes` vào `normalizeTopLevelSnakeToCamelDynamic` và `pruneAbsentOrBlankTopLevelFields` → `if isOtherFieldsColType(colTypes[k]) { continue }` để giữ nguyên tên `target_column` của cột `@other_fields` và không xóa khi map rỗng/null.

#### A6. `[NEW]` `internal/service/recon/recon_rule_eval.go` + `[MODIFY]` `internal/service/recon/recon_tier_b.go`
```go
package recon

import (
	"encoding/json"
	"fmt"
	"strings"

	"centralized-data-service/internal/service/master"
	"centralized-data-service/internal/service/master/transmute"

	"github.com/tidwall/gjson"
)

type reconRowDiffRule struct {
	SourceField  string  `gorm:"column:source_field"`
	SourcePath   *string `gorm:"column:source_path"`
	TargetColumn string  `gorm:"column:target_column"`
	TransformFn  *string `gorm:"column:transform_fn"`
}

func toReconTransmuteRules(rules []reconRowDiffRule) []transmute.MappingRule {
	out := make([]transmute.MappingRule, len(rules))
	for i, r := range rules {
		out[i] = transmute.MappingRule{
			SourceField:  r.SourceField,
			SourcePath:   r.SourcePath,
			TargetColumn: r.TargetColumn,
			TransformFn:  r.TransformFn,
		}
	}
	return out
}

func resolveReconRuleExpected(rawData []byte, rule reconRowDiffRule, allRules []transmute.MappingRule) (any, bool) {
	tmRule := transmute.MappingRule{
		SourceField:  rule.SourceField,
		SourcePath:   rule.SourcePath,
		TargetColumn: rule.TargetColumn,
		TransformFn:  rule.TransformFn,
	}
	if val, handled, err := master.EvaluateFieldDirective(string(rawData), tmRule, allRules); handled {
		if err != nil {
			return nil, true
		}
		return val, true
	}
	path := rule.SourceField
	if rule.SourcePath != nil && *rule.SourcePath != "" {
		path = *rule.SourcePath
	}
	val := gjson.GetBytes(rawData, path)
	if val.Exists() {
		return val.Value(), false
	}
	return nil, false
}

func canonicalizeReconJSONVal(v any) string {
	if v == nil {
		return "<NULL>"
	}
	switch x := v.(type) {
	case []byte:
		return canonicalizeReconJSONVal(string(x))
	case string:
		s := strings.TrimSpace(x)
		if s == "" {
			return "<NULL>"
		}
		if strings.HasPrefix(s, "{") || strings.HasPrefix(s, "[") {
			dec := json.NewDecoder(strings.NewReader(s))
			dec.UseNumber()
			var parsed any
			if err := dec.Decode(&parsed); err == nil {
				if b, errM := json.Marshal(parsed); errM == nil {
					return string(b)
				}
			}
		}
		return s
	default:
		if b, err := json.Marshal(v); err == nil {
			return string(b)
		}
		return strings.TrimSpace(fmt.Sprint(v))
	}
}
```
Và tại `recon_tier_b.go:636,697-719`:
- Query thêm `COALESCE(NULLIF(m.transform_fn, ''), v2.transform_fn) AS transform_fn`.
- Gọi `expected, isDirective := resolveReconRuleExpected(sr.RawData, rule, transmuteRules)` và dùng `formatReconDiffVal(expected, isDirective)` / `formatReconDiffVal(resolveMasterRowDiffVal(mrow, rule.TargetColumn), isDirective)` (không thêm `if/else` vào `recon_tier_b.go`).

---

### B. `cdc-cms-service`

#### B1. `[MODIFY]` `internal/api/master/master_mapping_rule_handler.go` (lines 99-105)
```go
	lowerSF := strings.ToLower(strings.TrimSpace(req.SourceField))
	if strings.TrimSpace(req.DataType) == "" && (strings.HasPrefix(lowerSF, "@other_fields") || strings.HasPrefix(lowerSF, "@type_presence:")) {
		req.DataType = "JSONB"
	}
	if strings.TrimSpace(req.DataType) != "" {
		req.DataType = dbutil.NormalizeMasterDataType(req.DataType)
		if !dbutil.IsValidDataType(req.DataType) {
			return c.Status(400).JSON(fiber.Map{"error": "data_type không hợp lệ"})
		}
	}
```

#### B2. `[MODIFY]` `internal/infra/persistence/master/master_mapping_rule_repo_gorm.go` (lines 195-204)
```go
	if rule.ID != 0 {
		return repo.db.WithContext(ctx).Exec(`
			UPDATE cdc_system.mapping_rule_master SET
			  mapping_v2_id = NULLIF(?, 0), target_column = ?,
			  source_field = COALESCE(NULLIF(?, ''), source_field),
			  source_path = COALESCE(?, source_path),
			  data_type = COALESCE(NULLIF(?, ''), data_type),
			  transform_fn = COALESCE(?, transform_fn),
			  is_active = ?, status = ?, notes = ?, updated_by = ?, updated_at = NOW()
			WHERE id = ?`,
			rule.MappingV2ID, rule.TargetColumn, rule.SourceField, rule.SourcePath, rule.DataType, rule.TransformFn,
			rule.IsActive, string(rule.Status), rule.Notes, rule.UpdatedBy, rule.ID,
		).Error
	}
```

---

### C. `cdc-cms-web`

#### C1. `[MODIFY]` `src/pages/MasterMappingFieldsPage.tsx` (giữ nguyên Modal trong trang, KHÔNG tách file mới)
```tsx
// 1. Import thêm Checkbox từ 'antd' và bổ sung state:
const [jsonSubsetOtherField, setJsonSubsetOtherField] = useState(false);

// 2. Trong handleCreateMapping khi jsonSubsetMode === true:
if (jsonSubsetMode) {
  const target = targetColumnName.trim();
  if (!target) {
    message.warning('Nhập target column name');
    return;
  }
  if (isSystemColumn(target)) {
    message.error('Target column không được trùng tên cột hệ thống: ' + target);
    return;
  }
  if (rules.some((r) => r.target_column.toLowerCase() === target.toLowerCase())) {
    message.warning(`Target column "${target}" đã tồn tại trong Master này`);
    return;
  }

  let formattedPath = '';
  let modeLabel = jsonSubsetType === 'type_presence' ? 'Type/Presence' : 'Value';
  if (jsonSubsetOtherField) {
    formattedPath = jsonSubsetType === 'type_presence'
      ? '@type_presence:@other_fields'
      : '@other_fields';
    modeLabel = jsonSubsetType === 'type_presence'
      ? 'Other Field (Type/Presence)'
      : 'Other Field (Value)';
    const hasExistingOther = rules.some(
      (r) => (r.source_field || '').trim().toLowerCase() === formattedPath && r.status !== 'rejected',
    );
    if (hasExistingOther) {
      message.warning(`Master table này đã có rule ${modeLabel} đang hoạt động/chờ duyệt.`);
      return;
    }
  } else {
    const cleanFields = Array.from(new Set(jsonSubsetFields.map((f) => f.trim().replace(/\s+/g, '')).filter(Boolean)));
    if (cleanFields.length === 0) {
      message.warning('Vui lòng nhập/chọn ít nhất 1 field hợp lệ để gộp JSONB');
      return;
    }
    const fieldsList = cleanFields.join(',');
    formattedPath = jsonSubsetType === 'type_presence'
      ? `@type_presence:{${fieldsList}}`
      : `{${fieldsList}}`;
  }

  setCreatingRule(true);
  try {
    await cmsApi.post('/api/v1/master-mapping-rules', {
      master_binding_id: masterBindingID,
      mapping_v2_id: 0,
      source_field: formattedPath,
      data_type: isClickHouseMaster ? 'String' : 'JSONB',
      target_column: target,
      status: 'pending',
      is_active: true,
    });
    message.success(`Đã tạo JSON Subset ${modeLabel} mapping → ${target} (pending)`);
    setCreateOpen(false);
    setJsonSubsetFields([]);
    setJsonSubsetMode(false);
    setJsonSubsetType('value');
    setJsonSubsetOtherField(false);
    setTargetColumnName('');
    fetchRules();
  } catch (err) {
    message.error(humanizeApiError(err, 'Tạo JSON Subset mapping thất bại'));
  } finally {
    setCreatingRule(false);
  }
  return;
}

// 3. JSX trực tiếp trong Modal của MasterMappingFieldsPage.tsx (hỗ trợ CẢ Value lẫn Type/Presence):
<>
  <div>
    <span style={{ display: 'inline-block', width: 140, fontWeight: 'bold' }}>Loại Subset:</span>
    <Radio.Group
      value={jsonSubsetType}
      onChange={(e) => setJsonSubsetType(e.target.value)}
      optionType="button"
      buttonStyle="solid"
      size="small"
    >
      <Radio.Button value="value">Value (JSON)</Radio.Button>
      <Radio.Button value="type_presence">Type/Presence</Radio.Button>
    </Radio.Group>
  </div>
  <div>
    <span style={{ display: 'inline-block', width: 140, fontWeight: 'bold' }}>Other Field:</span>
    <Checkbox
      checked={jsonSubsetOtherField}
      onChange={(e) => setJsonSubsetOtherField(e.target.checked)}
    >
      Tự động bốc các field chưa được mapping
    </Checkbox>
  </div>
  <Alert
    message={
      jsonSubsetOtherField
        ? jsonSubsetType === 'type_presence'
          ? 'Chế độ Other Field (Type/Presence): Tự động ghi nhận kiểu BSON (type) và trạng thái hiện diện của TẤT CẢ field chưa được mapping từ Shadow (_raw_data) vào 1 cột JSONB/JSON metadata trên Master.'
          : 'Chế độ Other Field (Value): Tự động gom giá trị của TẤT CẢ field chưa được mapping từ Shadow (_raw_data) thành 1 cột JSONB/JSON trên Master. Không cần chọn danh sách field thủ công.'
        : jsonSubsetType === 'type_presence'
          ? 'Chế độ JSON Subset Type/Presence: Ghi nhận kiểu BSON (type) và trạng thái hiện diện (presence: present/null/missing) của từng field được chọn, gộp thành 1 cột JSONB metadata trên Master.'
          : 'Chế độ tạo JSON Subset: Chọn hoặc nhập nhiều field từ Shadow để gộp thành 1 cột JSONB trên Master. Dữ liệu sẽ giữ nguyên format JSON.'
    }
    type="info"
    showIcon
  />
  {!jsonSubsetOtherField && (
    <div>
      <span style={{ display: 'inline-block', width: 140, fontWeight: 'bold' }}>Fields (Shadow):</span>
      <Select mode="tags" ... />
    </div>
  )}
</>
```

- Các cập nhật phụ đi kèm ngay trong `MasterMappingFieldsPage.tsx`:
  - Reset `setJsonSubsetOtherField(false)` trong `onCancel` của Modal.
  - Sửa `handleToggleActive` gửi kèm `source_field`, `source_path`, `data_type`, `transform_fn` để bật/tắt Active trên rule self-contained (`mapping_v2_id = 0`) không bị HTTP 400.
  - Cột `Shadow Field`: hiển thị badge `<Tag color="purple">Other Field (Value)</Tag>` cho `@other_fields` và `<Tag color="geekblue">Other Field (Type/Presence)</Tag>` cho `@type_presence:@other_fields`.
  - Lọc `@...` và `{...}` khỏi `availableColumns` của `TableIndexManager`.

---

## 4. Kế hoạch Kiểm chứng Sau `APPROVE` (S4–S6)
1. `centralized-data-service`: `go build ./...`, `go vet ./...`, `go test ./internal/service/master/... ./internal/service/recon/... -count=1` qua `evidence_run.py` (kèm test cho 10+ kịch bản của `BuildOtherFieldsSubset`, MongoDB Restorer protection, Recon Segment B diff).
2. `cdc-cms-service`: `go build ./...`, `go vet ./...`, `go test ./... -count=1` qua `evidence_run.py`.
3. `cdc-cms-web`: `npx tsc -b --noEmit`, `npm run lint`, `npm run build` qua `evidence_run.py`.
4. `S5` Adversarial Audit + `DG3` (`laya_gate.py run --stage dg3` & `laya_gate.py review`) + Security scan → `audit_report_other_field.md` → `verify_governance.py`.
