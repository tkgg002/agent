---
tier: T2
project: data-hub
suffix: skip_type_cast
status: PROPOSED
created_at: 2026-11-25T17:26:00+07:00
---

# 09. Technical Solution — Chức năng Bỏ Ép Kiểu & Trả Về Default Tự Setup (Shadow → Master, Per-Rule)

## 1. Bảng Ánh Xạ 1-1 Phát Hiện (`F1..F9`) → Giải Pháp Tối Ưu Duy Nhất

| Mã | Phát hiện vật lý (`file:line`) | Giải pháp thống nhất |
| :--- | :--- | :--- |
| **F1** | `cdc_system.mapping_rule_master` (`migrations/schema/cdc_system_model/075..083`) chưa có cột `skip_type_cast` và `default_value` riêng; `runner.go:145-147` sort global theo basename và file mới nhất là `105_alter_failed_sync_logs_dlq_v2.sql`. | Tạo migration `106_mapping_rule_master_skip_type_cast.sql` thêm `skip_type_cast BOOLEAN NOT NULL DEFAULT FALSE` và `default_value TEXT` (nullable) lên `cdc_system.mapping_rule_master`. |
| **F2** | `master_mapping_rule_repo_gorm.go:99-110,167-220` và `domain/governance/master_rule.go:12-43` chỉ đọc `v2.default_value` từ Shadow, không đọc/lưu `m.skip_type_cast` & `m.default_value`. | Thêm `SkipTypeCast bool` trên `MasterRule`; sửa SELECT dùng `COALESCE(m.skip_type_cast, false)` và `COALESCE(m.default_value, v2.default_value)` (**KHÔNG** dùng `NULLIF` để bảo toàn chuỗi rỗng `""`); lưu đủ 2 cột trong `Save` và `UpdateColumnMetadata`. |
| **F3** | `master_mapping_rule_handler.go:70-135,199-244` và `update_column_metadata.go:13-92` chưa nhận `skip_type_cast` / `default_value`, chưa phân biệt `không gửi` vs `null` vs `""`, chưa validate `default_value` theo `data_type`, chưa broadcast xóa cache Worker. | Tạo validator SRP `master_rule_default_validator.go`; mở rộng `Save` & `UpdateDataType` nhận `skip_type_cast *bool` + `default_value json.RawMessage` (phân biệt `omitted` / `null` / `""` / giá trị); không bật `pending_type_change`; thêm optional `WithPublisher` bắn `schema.config.reload`. |
| **F4** | `transmuter.go:64-76,1034-1045,1695-1704`, `transmute/strategy.go:20-29`, `master_ddl_generator.go:115` chưa nạp `m.skip_type_cast` và `m.default_value`. | Thêm `SkipTypeCast bool` vào `mappingRuleRow` & `transmute.MappingRule`; cập nhật SQL SELECT đọc `COALESCE(m.skip_type_cast, false)` và `COALESCE(m.default_value, v2.default_value)`. |
| **F5** | `transmuter_utils.go:382-392` (`coerceForColumn`) ép `false -> "false"` cho `TEXT`; `transmuter_utils.go:370-381` ép `false -> "false"` cho `JSONB`; `transmuter_utils.go:514` ép `"123"` thành timestamp; `type_resolver.go:67-158` bỏ sót kiểm tra `BOOLEAN`/`TIMESTAMP`/`UUID`/`JSONB`/`ARRAY` và skip cả record khi sai kiểu. | Tạo file SRP mới `internal/service/master/type_guard.go` gồm `EvaluateStrictTypeGuard`, `ResolveTypedDefaultValue`, `ApplySkipTypeCastRule`: kiểm tra kiểu thật của giá trị nguồn (nhận diện ExtJSON trước khi unwrap) theo từng nhóm `data_type`. Đúng kiểu → đi qua (vẫn tôn trọng `transform_fn`); sai kiểu → trả về `ResolveTypedDefaultValue(r)` (hoặc `nil` nếu để `NULL`). |
| **F6** | `transmute/flatten.go:106-135` chạy fallback `if val, has := finalCols[r.TargetColumn]; !has || val == nil` và gọi thẳng `gjson.Get`, sẽ ghi đè giá trị `nil` do `SkipTypeCast` trả về bằng giá trị sai kiểu gốc (vd `false`). | Trong `flatten.BuildEmits`, đánh dấu `skipGuardedCols[r.TargetColumn] = true` cho các rule `r.SkipTypeCast` đã được `ExtractColumns` xử lý (kể cả khi kết quả là `nil`/`""`) để nhánh fallback không ghi đè. |
| **F7** | Ở MongoDB Master, `CoerceRecordToBSONDoc` (`mongo_type_converter.go:83-102`) luôn ép lại theo `data_type` (lỗi nếu default là `""` hoặc sai định dạng) và `ApplySourceFieldTypesToBSONDocWithColTypes` (`mongo_bson_restorer.go:32-72`) + `pruneAbsentOrBlankTopLevelFields` (`mongo_bson_dynamic_normalizer.go:246-277`) ép lại theo `source_field_types` và xóa mất chuỗi rỗng `""`. | Thêm rule flag `colTypeFlagSkipTypeCast = "@skip_type_cast"` trong `buildColTypesFromRules` (`transmuter_subset_array_utils.go:215-247`, tuân thủ `L010` — 0% hardcode tên cột); bảo vệ cột mang cờ này tại `CoerceRecordToBSONDoc`, `ApplySourceFieldTypesToBSONDocWithColTypes`, `unwrapAllNestedJSONFieldsInBSONDoc`, và `mongo_bson_dynamic_normalizer.go`. |
| **F8** | `recon_tier_b.go:624-635` & `recon_rule_eval.go:15-61` chưa đọc `data_type`/`skip_type_cast`/`default_value`, sẽ báo drift giả khi Transmuter trả về default; `server_config_reload.go:45-53` chưa xóa `TransmuterModule` rule cache khi nhận `schema.config.reload`. | Cập nhật `recon_tier_b.go` + `recon_rule_eval.go` dùng chung `master.EvaluateRuleValueWithGuard`; thêm `TransmuterModule.InvalidateAllRuleCaches()` và nối vào `registerConfigReloadSubscribers` qua variadic `onSchemaReload ...func()` (giữ nguyên chữ ký cũ `INV-1`). |
| **F9** | `MasterMappingFieldsPage.tsx` chưa có checkbox `Không ép kiểu` và ô nhập/sửa `Default` (`default_value`) trên từng dòng rule lẫn trong Modal tạo mapping thủ công; `handleToggleActive` chưa truyền `skip_type_cast`/`default_value`. | Thêm trường optional `skip_type_cast?: boolean` (`INV-4`); thêm cột `Ép kiểu / Default` trên bảng (Checkbox `Không ép kiểu` + bộ chọn/nhập `Default` phân biệt rõ `NULL` vs `""` rỗng vs giá trị tự nhập) và bổ sung vào Modal tạo rule thủ công ngay trong `MasterMappingFieldsPage.tsx`; giữ nguyên 2 trường khi `handleToggleActive`. |

---

## 2. Kiến Trúc Luồng Dữ Liệu (Data Flow)

```mermaid
flowchart LR
    A["Shadow _raw_data (gjson)"] --> B{"r.SkipTypeCast?"}
    B -- "false (Mặc định INV-1)" --> C["Legacy Flow: unwrap → transform_fn → tryParseTime → ValidateValue → coerceForColumn"]
    B -- "true (Đã tick)" --> D["ApplySkipTypeCastRule (type_guard.go)"]
    D --> E{"Khớp kiểu tự nhiên với r.DataType?"}
    E -- "ĐÚNG kiểu" --> F["Unwrap/Transform (nếu có transform_fn) → Format wire-safe theo DataType"]
    E -- "SAI kiểu (vd bool false cho TEXT)" --> G["KHÔNG ép kiểu → ResolveTypedDefaultValue (r.DefaultValue hoặc NULL)"]
    F --> H["PG / MySQL / ClickHouse / MongoDB (cờ @skip_type_cast chặn BSON restorer & prune)"]
    G --> H
```

---

## 3. Code Demo Chi Tiết (3 Repos)

### 3.1. `[F1]` Migration `cdc-cms-service/migrations/schema/cdc_system_model/106_mapping_rule_master_skip_type_cast.sql` (NEW)

```sql
-- Migration 106: Thêm cờ bỏ ép kiểu (skip_type_cast) và giá trị mặc định riêng (default_value)
-- cho từng mapping rule ở tầng Master (cdc_system.mapping_rule_master).
--   - skip_type_cast = FALSE (mặc định): giữ nguyên 100% hành vi ép kiểu hiện hữu.
--   - skip_type_cast = TRUE: kiểm tra khớp kiểu nghiêm ngặt theo data_type; đúng kiểu thì đi qua,
--     sai kiểu thì KHÔNG ép kiểu mà trả về default_value (hoặc NULL nếu để trống).
BEGIN;

ALTER TABLE cdc_system.mapping_rule_master
  ADD COLUMN IF NOT EXISTS skip_type_cast BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS default_value  TEXT;

COMMIT;
```

### 3.2. `[F2]` Domain & Repo `cdc-cms-service`

**`internal/domain/governance/master_rule.go`** (bổ sung 1 field):
```go
	TransformFn     *string `json:"transform_fn,omitempty"`
	SkipTypeCast    bool    `json:"skip_type_cast"`
	IsNullable      bool    `json:"is_nullable"`
	DefaultValue    *string `json:"default_value,omitempty"`
```

**`internal/infra/persistence/master/master_mapping_rule_repo_gorm.go`** (SELECT + Save):
```go
const masterRuleSelectJoin = `
	SELECT m.id, m.master_binding_id, m.mapping_v2_id, m.target_column, m.is_active, m.status, m.in_master,
	       m.pending_rename_from, m.pending_type_change, m.notes,
	       m.created_by, m.updated_by, m.created_at, m.updated_at,
	       COALESCE(NULLIF(TRIM(v2.target_column), ''), NULLIF(TRIM(m.source_field), ''), '') AS source_field,
	       COALESCE(NULLIF(TRIM(m.source_path), ''), v2.source_path)   AS source_path,
	       COALESCE(NULLIF(TRIM(m.data_type), ''), NULLIF(TRIM(v2.data_type), ''), '')        AS data_type,
	       v2.data_type AS shadow_data_type,
	       v2.source_data_type, v2.source_format,
	       COALESCE(NULLIF(m.transform_fn, ''), v2.transform_fn) AS transform_fn,
	       COALESCE(m.skip_type_cast, false)                     AS skip_type_cast,
	       COALESCE(v2.is_nullable, true)                        AS is_nullable,
	       COALESCE(m.default_value, v2.default_value)           AS default_value,
	       v2.status AS shadow_status,
	       COALESCE(v2.shadow_binding_id, 0) AS shadow_binding_id,
	       COALESCE(sb.shadow_table, '')     AS shadow_table
	  FROM cdc_system.mapping_rule_master m
	  LEFT JOIN cdc_system.mapping_rule_v2 v2 ON v2.id = m.mapping_v2_id
	  LEFT JOIN cdc_system.shadow_binding sb ON sb.id = v2.shadow_binding_id`

const masterRuleUpsert = `
	INSERT INTO cdc_system.mapping_rule_master
	  (master_binding_id, mapping_v2_id, target_column, transform_fn, skip_type_cast, default_value, is_active, status, notes, created_by, updated_by, created_at, updated_at)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
	ON CONFLICT (master_binding_id, target_column) DO UPDATE SET
	  mapping_v2_id  = EXCLUDED.mapping_v2_id,
	  transform_fn   = COALESCE(EXCLUDED.transform_fn, cdc_system.mapping_rule_master.transform_fn),
	  skip_type_cast = EXCLUDED.skip_type_cast,
	  default_value  = EXCLUDED.default_value,
	  is_active      = EXCLUDED.is_active,
	  status         = EXCLUDED.status,
	  notes          = EXCLUDED.notes,
	  updated_by     = EXCLUDED.updated_by,
	  updated_at     = NOW()`
```
*(Ghi chú: Trong `SaveMasterRuleHandler.Handle`, nếu `cmd.ID != 0` và client cũ không truyền `SkipTypeCast` hoặc `!cmd.DefaultValueSet`, handler đọc rule hiện có và giữ nguyên giá trị DB trước khi `Save` — bảo toàn 100% tương thích ngược `INV-1`.)*

### 3.3. `[F3]` Validator & Metadata Update `cdc-cms-service`

**`internal/api/master/master_rule_default_validator.go`** (NEW — SRP):
```go
package master

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

// parseOptionalDefaultValue phân biệt 3 trạng thái JSON:
//   - omitted (len == 0): set=false, val=nil (không thay đổi DB)
//   - null:               set=true,  val=nil (reset về NULL)
//   - string (kể cả ""):  set=true,  val=&s  (lưu đúng chuỗi, kể cả rỗng "")
func parseOptionalDefaultValue(raw json.RawMessage) (set bool, val *string, err error) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return false, nil, nil
	}
	if bytes.Equal(trimmed, []byte("null")) {
		return true, nil, nil
	}
	var s string
	if err := json.Unmarshal(trimmed, &s); err != nil {
		return false, nil, fmt.Errorf("default_value phải là chuỗi hoặc null")
	}
	return true, &s, nil
}

// ValidateDefaultValueForDataType kiểm tra giá trị default hợp lệ cho kiểu cột Master đích.
func ValidateDefaultValueForDataType(defaultVal string, dataType string) error {
	dt := strings.ToUpper(strings.TrimSpace(dataType))
	if dt == "" {
		return nil
	}
	// Nhóm Text / String: cho phép mọi chuỗi kể cả rỗng ""
	if dt == "TEXT" || dt == "STRING" || strings.HasPrefix(dt, "VARCHAR") || strings.HasPrefix(dt, "CHAR") || strings.HasPrefix(dt, "FIXEDSTRING") {
		return nil
	}
	trimmed := strings.TrimSpace(defaultVal)
	if trimmed == "" {
		return fmt.Errorf("kiểu %s không hỗ trợ chuỗi rỗng làm default_value (hãy để NULL hoặc nhập giá trị hợp lệ)", dataType)
	}
	switch {
	case dt == "SMALLINT" || dt == "INT2" || dt == "INT16":
		if _, err := strconv.ParseInt(trimmed, 10, 16); err != nil {
			return fmt.Errorf("default_value %q không hợp lệ cho kiểu %s", defaultVal, dataType)
		}
	case dt == "INTEGER" || dt == "INT" || dt == "INT4" || dt == "INT32":
		if _, err := strconv.ParseInt(trimmed, 10, 32); err != nil {
			return fmt.Errorf("default_value %q không hợp lệ cho kiểu %s", defaultVal, dataType)
		}
	case dt == "BIGINT" || dt == "INT8" || dt == "INT64":
		if _, err := strconv.ParseInt(trimmed, 10, 64); err != nil {
			return fmt.Errorf("default_value %q không hợp lệ cho kiểu %s", defaultVal, dataType)
		}
	case strings.HasPrefix(dt, "UINT"):
		if _, err := strconv.ParseUint(trimmed, 10, 64); err != nil {
			return fmt.Errorf("default_value %q không hợp lệ cho kiểu %s", defaultVal, dataType)
		}
	case strings.HasPrefix(dt, "NUMERIC") || strings.HasPrefix(dt, "DECIMAL") || dt == "REAL" || dt == "DOUBLE PRECISION" || dt == "FLOAT32" || dt == "FLOAT64":
		if _, err := strconv.ParseFloat(trimmed, 64); err != nil {
			return fmt.Errorf("default_value %q không hợp lệ cho kiểu %s", defaultVal, dataType)
		}
	case dt == "BOOLEAN" || dt == "BOOL":
		l := strings.ToLower(trimmed)
		if l != "true" && l != "false" {
			return fmt.Errorf("default_value %q cho kiểu %s phải là true hoặc false", defaultVal, dataType)
		}
	case dt == "JSON" || dt == "JSONB":
		if !json.Valid([]byte(trimmed)) || (!strings.HasPrefix(trimmed, "{") && !strings.HasPrefix(trimmed, "[")) {
			return fmt.Errorf("default_value %q cho kiểu %s phải là JSON object {} hoặc array [] hợp lệ", defaultVal, dataType)
		}
	case dt == "UUID":
		if _, err := uuid.Parse(trimmed); err != nil {
			return fmt.Errorf("default_value %q không phải UUID hợp lệ", defaultVal)
		}
	case dt == "OBJECTID" || dt == "OID":
		if len(trimmed) != 24 {
			return fmt.Errorf("default_value %q phải là chuỗi hex 24 ký tự cho %s", defaultVal, dataType)
		}
		for _, ch := range trimmed {
			if !((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F')) {
				return fmt.Errorf("default_value %q phải là chuỗi hex 24 ký tự cho %s", defaultVal, dataType)
			}
		}
	case strings.HasPrefix(dt, "TIMESTAMP") || strings.HasPrefix(dt, "DATETIME") || dt == "DATE" || dt == "DATE32":
		if !isValidStrictDateTimeString(trimmed) {
			return fmt.Errorf("default_value %q không phải định dạng ngày/giờ hợp lệ cho %s (vd: 2026-01-01T00:00:00Z)", defaultVal, dataType)
		}
	case strings.Contains(dt, "[]") || strings.HasPrefix(dt, "_"):
		if !((strings.HasPrefix(trimmed, "{") && strings.HasSuffix(trimmed, "}")) ||
			(strings.HasPrefix(trimmed, "[") && strings.HasSuffix(trimmed, "]") && json.Valid([]byte(trimmed)))) {
			return fmt.Errorf("default_value %q cho kiểu mảng %s phải có dạng {} hoặc []", defaultVal, dataType)
		}
	}
	return nil
}

func isValidStrictDateTimeString(s string) bool {
	layouts := []string{
		time.RFC3339Nano, time.RFC3339,
		"2006-01-02 15:04:05.999999999", "2006-01-02 15:04:05", "2006-01-02",
	}
	for _, layout := range layouts {
		if _, err := time.Parse(layout, s); err == nil {
			return true
		}
	}
	return false
}
```

**`internal/app/commands/master/update_column_metadata.go`** (bổ sung Case 4 & Case 5, không bật `ddl_pending`, kèm `WithSchemaReloader`):
```go
type UpdateColumnMetadataCommand struct {
	ID              int64
	TargetColumn    *string
	DataType        *string
	TransformFn     *string
	SkipTypeCast    *bool
	DefaultValueSet bool
	DefaultValue    *string
}

// Trong Handle():
	// Case 4: Cập nhật cờ bỏ ép kiểu (SkipTypeCast) — runtime rule, KHÔNG kích hoạt DDL pending
	if cmd.SkipTypeCast != nil {
		updates["skip_type_cast"] = *cmd.SkipTypeCast
		result["skip_type_cast"] = *cmd.SkipTypeCast
	}

	// Case 5: Cập nhật giá trị mặc định (DefaultValue) — phân biệt nil (NULL) vs "" (rỗng)
	if cmd.DefaultValueSet {
		if cmd.DefaultValue == nil {
			updates["default_value"] = nil
			result["default_value"] = nil
		} else {
			updates["default_value"] = *cmd.DefaultValue
			result["default_value"] = *cmd.DefaultValue
		}
	}

	if len(updates) > 0 {
		if err := h.repo.UpdateColumnMetadata(ctx, cmd.ID, updates); err != nil {
			return nil, err
		}
		if h.onMetadataUpdated != nil {
			h.onMetadataUpdated(ctx)
		}
	}
```

### 3.4. `[F4, F5, F6]` Strict Type Guard & Transmuter Integration (`centralized-data-service`)

**`internal/service/master/type_guard.go`** (NEW — SRP, 0% bloat trong `transmuter.go`):
```go
package master

import (
	"context"
	"encoding/json"
	"math"
	"strconv"
	"strings"
	"time"

	"centralized-data-service/internal/service/master/transmute"
	"centralized-data-service/internal/service/shadow"

	"github.com/google/uuid"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

// ApplySkipTypeCastRule thực thi luồng "không ép kiểu — đúng kiểu thì qua, sai kiểu thì trả về default"
// cho 1 rule có SkipTypeCast=true. Vẫn tôn trọng transform_fn nếu người dùng chủ động cấu hình.
func ApplySkipTypeCastRule(
	ctx context.Context,
	typeRes *shadow.TypeResolver,
	rawVal any,
	r transmute.MappingRule,
) any {
	if rawVal == nil {
		if !r.IsNullable && r.DefaultValue != nil {
			return ResolveTypedDefaultValue(r)
		}
		return nil
	}

	hasTransform := r.TransformFn != nil && strings.TrimSpace(*r.TransformFn) != ""
	isJSONCol := isJSONColumnType(r.DataType)

	// 1. Với cột JSONB/JSON có gắn transform_fn (vd extjson_relaxed), kiểm tra rawVal phải là
	//    JSON object/array hợp lệ TRƯỚC khi chạy transform (tránh biến bool false thành "false").
	if isJSONCol && !MatchesDataTypeStrict(rawVal, r.DataType) {
		return ResolveTypedDefaultValue(r)
	}

	val := rawVal
	if hasTransform {
		if !isJSONCol {
			val = unwrapMongoExtJSON(val)
		}
		converted, err := ApplyTransform(*r.TransformFn, val)
		if err != nil {
			return ResolveTypedDefaultValue(r)
		}
		val = converted
		if val == nil {
			if !r.IsNullable && r.DefaultValue != nil {
				return ResolveTypedDefaultValue(r)
			}
			return nil
		}
	}

	// 2. Kiểm tra khớp kiểu nghiêm ngặt với Master Data Type (nhận diện ExtJSON trước khi unwrap)
	if !MatchesDataTypeStrict(val, r.DataType) {
		return ResolveTypedDefaultValue(r)
	}

	// 3. Giá trị ĐÃ ĐÚNG KIỂU -> chỉ unwrap ExtJSON & format wire-safe cho driver DB
	if !isJSONCol {
		val = unwrapMongoExtJSON(val)
	}
	if isTimestampOrDateColumnType(r.DataType) {
		if s, ok := val.(string); ok {
			if parsed, okParse := parseStrictTimeString(s); okParse {
				val = parsed
			}
		} else if n, okInt := extractStrictEpochInt(val); okInt {
			val = epochToTime(n)
		}
	}
	if typeRes != nil {
		if violation := typeRes.ValidateValue(ctx, r.DataType, val); violation != "" {
			return ResolveTypedDefaultValue(r)
		}
	}
	return coerceForColumn(val, r.DataType)
}

// MatchesDataTypeStrict kiểm tra giá trị nguồn có khớp ĐÚNG kiểu tự nhiên với dataType khai báo hay không
// (KHÔNG ép kiểu chéo: bool false ≠ TEXT, string "123" ≠ BIGINT, scalar false ≠ JSONB, ...).
func MatchesDataTypeStrict(val any, dataType string) bool {
	if val == nil {
		return true
	}
	dt := strings.ToUpper(strings.TrimSpace(stripColTypeFlags(dataType)))
	if dt == "" {
		return true
	}

	switch {
	case dt == "TEXT" || dt == "STRING" || strings.HasPrefix(dt, "VARCHAR") || strings.HasPrefix(dt, "CHAR") || strings.HasPrefix(dt, "FIXEDSTRING"):
		if _, ok := val.(string); ok {
			return true
		}
		if m, ok := val.(map[string]any); ok && len(m) == 1 {
			if _, hasOID := m["$oid"].(string); hasOID {
				return true
			}
		}
		return false

	case isStrictIntType(dt):
		return isStrictIntegerValue(val, dt)

	case isStrictNumericFloatType(dt):
		return isStrictNumericValue(val)

	case dt == "BOOLEAN" || dt == "BOOL":
		_, ok := val.(bool)
		return ok

	case isTimestampOrDateColumnType(dt):
		return isStrictTimestampValue(val)

	case isJSONColumnType(dt):
		return isStrictJSONContainerValue(val)

	case dt == "UUID":
		if s, ok := val.(string); ok {
			_, err := uuid.Parse(strings.TrimSpace(s))
			return err == nil
		}
		return false

	case dt == "OBJECTID" || dt == "OID":
		if s, ok := val.(string); ok {
			_, err := primitive.ObjectIDFromHex(strings.TrimSpace(s))
			return err == nil
		}
		if m, ok := val.(map[string]any); ok && len(m) == 1 {
			if oid, okStr := m["$oid"].(string); okStr {
				_, err := primitive.ObjectIDFromHex(strings.TrimSpace(oid))
				return err == nil
			}
		}
		return false

	case isPostgresArrayColumnType(dt):
		return isStrictArrayValue(val, dt)

	case strings.HasPrefix(dt, "ENUM:"):
		_, ok := val.(string)
		return ok
	}
	return true
}

// ResolveTypedDefaultValue chuyển đổi *r.DefaultValue sang kiểu Go hợp lệ cho r.DataType.
// Nếu r.DefaultValue == nil → trả về nil (NULL). Nếu Text + "" → trả về "" (chuỗi rỗng).
func ResolveTypedDefaultValue(r transmute.MappingRule) any {
	if r.DefaultValue == nil {
		return nil
	}
	raw := *r.DefaultValue
	dt := strings.ToUpper(strings.TrimSpace(stripColTypeFlags(r.DataType)))
	if dt == "" || dt == "TEXT" || dt == "STRING" || strings.HasPrefix(dt, "VARCHAR") || strings.HasPrefix(dt, "CHAR") || strings.HasPrefix(dt, "FIXEDSTRING") || strings.HasPrefix(dt, "ENUM:") {
		return raw
	}
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil // Defensive: SQL numeric/timestamp/uuid/jsonb không nhận ""
	}
	switch {
	case isStrictIntType(dt):
		if i, err := strconv.ParseInt(trimmed, 10, 64); err == nil {
			return i
		}
		return nil
	case isStrictNumericFloatType(dt):
		if strings.HasPrefix(dt, "NUMERIC") || strings.HasPrefix(dt, "DECIMAL") {
			if _, err := strconv.ParseFloat(trimmed, 64); err == nil {
				return trimmed
			}
			return nil
		}
		if f, err := strconv.ParseFloat(trimmed, 64); err == nil && !math.IsNaN(f) && !math.IsInf(f, 0) {
			return f
		}
		return nil
	case dt == "BOOLEAN" || dt == "BOOL":
		if b, err := strconv.ParseBool(strings.ToLower(trimmed)); err == nil {
			return b
		}
		return nil
	case isTimestampOrDateColumnType(dt):
		if t, ok := parseStrictTimeString(trimmed); ok {
			return t
		}
		return nil
	case isJSONColumnType(dt):
		if json.Valid([]byte(trimmed)) {
			return trimmed
		}
		return nil
	case isPostgresArrayColumnType(dt):
		if lit, ok := formatPostgresArrayLiteral(trimmed); ok {
			return lit
		}
		return nil
	case dt == "UUID":
		if u, err := uuid.Parse(trimmed); err == nil {
			return u.String()
		}
		return nil
	case dt == "OBJECTID" || dt == "OID":
		if _, err := primitive.ObjectIDFromHex(trimmed); err == nil {
			return trimmed
		}
		return nil
	}
	return raw
}
```

**`internal/service/master/transmuter.go`** (`extractColumns`, chỉ thêm 4 dòng gọi gọn):
```go
		val := gjsonValueToGo(gres)
		if r.SkipTypeCast {
			rec[r.TargetColumn] = ApplySkipTypeCastRule(ctx, t.typeRes, val, r)
			continue
		}
		if !isJSONColumnType(r.DataType) {
			val = unwrapMongoExtJSON(val)
		}
```

**`internal/service/master/transmute/flatten.go`** (bảo vệ nhánh fallback không ghi đè cột `SkipTypeCast`):
```go
		skipGuarded := make(map[string]bool)
		for _, r := range rc.Rules {
			if !r.SkipTypeCast {
				continue
			}
			if _, ok := colsElem[r.TargetColumn]; ok {
				finalCols[r.TargetColumn] = colsElem[r.TargetColumn]
				skipGuarded[r.TargetColumn] = true
			} else if _, ok := colsParent[r.TargetColumn]; ok {
				finalCols[r.TargetColumn] = colsParent[r.TargetColumn]
				skipGuarded[r.TargetColumn] = true
			}
		}
		// Trong vòng fallback:
		for _, r := range rc.Rules {
			if skipGuarded[r.TargetColumn] {
				continue
			}
			if val, has := finalCols[r.TargetColumn]; !has || val == nil { ... }
		}
```

### 3.5. `[F7]` MongoDB Restorer & Normalizer Protection (`L010` Rule-Flag Driven)

**`internal/service/master/transmuter_subset_array_utils.go`**:
```go
const (
	typePresencePrefix      = "@type_presence:"
	colTypeFlagTypePresence = "@type_presence"
	colTypeFlagValueSubset  = "@value_subset"
	colTypeFlagSkipTypeCast = "@skip_type_cast"
)

func buildColTypesFromRules(rules []mappingRuleRow) map[string]string {
	colTypes := make(map[string]string, len(rules))
	for _, r := range rules {
		dt := strings.TrimSpace(r.DataType)
		if IsTypePresenceRule(r.SourceField) {
			dt += " " + colTypeFlagTypePresence
		} else if IsOtherFieldsRule(r.SourceField) {
			dt += " " + colTypeFlagOtherFields
		} else if IsJSONValueSubsetRule(r.SourceField) {
			dt += " " + colTypeFlagValueSubset
		}
		if r.SkipTypeCast {
			dt += " " + colTypeFlagSkipTypeCast
		}
		colTypes[r.TargetColumn] = dt
	}
	return colTypes
}

func isSkipTypeCastColType(dataType string) bool {
	return strings.Contains(strings.ToLower(dataType), colTypeFlagSkipTypeCast)
}
```

**`internal/service/master/mongo_type_converter.go` (`CoerceRecordToBSONDoc`)**:
```go
		if isSkipTypeCastColType(dt) {
			doc[k] = wrapSkipTypeCastBSONValue(v, dt)
			continue
		}
		coerced, err := CoerceToBSONValue(v, dt, "")
```
*(Với `wrapSkipTypeCastBSONValue`: giữ nguyên scalar/default `""`, `0`, `false`, `time.Time` thành `primitive.DateTime` nếu đã là `time.Time`; chỉ chuyển `map`/`slice` hoặc JSON string khi cột là JSON/JSONB sang `bson.M`/`bson.A` — tuyệt đối không gọi `CoerceToBSONValue` ép kiểu hay lỗi vì `""`.)*

**`internal/service/master/mongo_bson_restorer.go` & `mongo_bson_dynamic_normalizer.go`**:
- Trong `ApplySourceFieldTypesToBSONDocWithColTypes`: bỏ qua `applyBSONTypeAtPath` khi `isSkipTypeCastColType(colTypes[parts[0]])` (không ghi đè lại bằng `source_field_types`).
- Trong `unwrapAllNestedJSONFieldsInBSONDoc`, `pruneRedundantFlatColumnsDynamic`, `normalizeTopLevelSnakeToCamelDynamic`, `pruneAbsentOrBlankTopLevelFields`: thêm guard `isSkipTypeCastColType(ctMap[k])` cạnh `isOtherFieldsColType(ctMap[k])` để không bao giờ xóa mất giá trị rỗng `""` / `nil` hoặc đổi tên cột đã bật `SkipTypeCast`.

### 3.6. `[F8]` Recon Segment B Parity & Hot Cache Reload (`centralized-data-service`)

- `internal/service/recon/recon_tier_b.go`: SELECT thêm `COALESCE(NULLIF(TRIM(m.data_type), ''), v2.data_type) AS data_type`, `COALESCE(m.skip_type_cast, false) AS skip_type_cast`, `COALESCE(m.default_value, v2.default_value) AS default_value`, `COALESCE(v2.is_nullable, true) AS is_nullable`.
- `internal/service/recon/recon_rule_eval.go`: khi `rule.SkipTypeCast`, đánh giá bằng `master.EvaluateRuleValueWithGuard(rawData, tmRule)` (gọi chung `ApplySkipTypeCastRule`) và bỏ qua bước chạy `ApplyTransform` lần 2 trong `recon_tier_b.go`.
- `internal/service/master/transmuter.go`: thêm `InvalidateAllRuleCaches()` xóa toàn bộ `t.cache` dưới `t.mu.Lock()`.
- `internal/server/server_config_reload.go` + `server_setup.go`: thêm tham số variadic `onSchemaReload ...func()` vào `registerConfigReloadSubscribers` và truyền `transmuter.InvalidateAllRuleCaches`.

### 3.7. `[F9]` UI `cdc-cms-web/src/pages/MasterMappingFieldsPage.tsx`

- Trên `MasterRule`: thêm `skip_type_cast?: boolean;` (optional, `INV-4`).
- Thêm cột **`Ép kiểu / Default`** trong bảng `MasterMappingFieldsPage.tsx` (hiển thị trên mọi dòng `record.id > 0`):
  - `<Checkbox checked={!!record.skip_type_cast} onChange={(e) => handleUpdateTypeGuard(record, e.target.checked, record.default_value)}>Không ép kiểu</Checkbox>`
  - Ô nhập/chọn nhanh **Default** (`AutoComplete` / `Input` + nút chọn nhanh `"" (rỗng)` cho nhóm Text, `0` cho số, `false` cho boolean, `{}` cho JSONB, và `allowClear` để về `NULL`):
    - Hiển thị badge `"" (rỗng)` rõ ràng khi `record.default_value === ''`, hoặc placeholder `NULL (mặc định)` khi `record.default_value == null`.
    - Lưu qua `PUT /api/v1/master-mapping-rules/${record.id}/data-type` với `{ skip_type_cast, default_value }`.
- Trong Modal **`Tạo Master Mapping Rule thủ công`** (`MasterMappingFieldsPage.tsx:1129-1280`):
  - Thêm Checkbox **Không ép kiểu** (`createSkipTypeCast`) + ô **Default Value** (`createDefaultValue`) áp dụng cho cả chế độ tạo thủ công (`Field Đơn / Nested` và `JSON Subset`), gửi kèm vào `POST /api/v1/master-mapping-rules`.
- Trong `handleToggleActive`: gửi kèm `skip_type_cast: !!rule.skip_type_cast` và `default_value: rule.default_value ?? null`.

---

## 4. Kế Hoạch Kiểm Thử (Test Plan — Red→Green)

1. **`cdc-cms-service` (`go test ./... -count=1`):**
   - `TestValidateDefaultValueForDataType`: `""` hợp lệ cho `TEXT`/`VARCHAR`/`String`, bị từ chối cho `BIGINT`/`TIMESTAMPTZ`/`UUID`/`BOOLEAN`/`JSONB`; `"0"` hợp lệ cho `BIGINT`/`NUMERIC`; `"{}"` hợp lệ cho `JSONB`/`TEXT[]`.
   - `TestUpdateColumnMetadataHandler_SkipTypeCastAndDefaultValue`: cập nhật `skip_type_cast=true` + `default_value=""` không bật `ddl_pending`, reset `default_value=null` lưu `nil`, và kích hoạt callback reload cache.
   - `TestMasterMappingRuleHandler_SaveAndUpdateTypeGuard`: HTTP Fiber test kiểm tra phân biệt `omitted` vs `null` vs `""`, trả 400 nếu `default_value` không hợp lệ cho `data_type`.
2. **`centralized-data-service` (`go test -race ./internal/service/master/... ./internal/service/recon/... ./internal/server/... -count=1`):**
   - `TestApplySkipTypeCastRule_Matrix`:
     - `TEXT` + `"hello"` → `"hello"`; `TEXT` + `false` + `default=""` → `""`; `TEXT` + `123` + `default=""` → `""`; `TEXT` + `false` + `default=nil` → `nil`; khi `skip_type_cast=false` vẫn ép `false` → `"false"` (`INV-1`).
     - `BIGINT` + `123` / `{"$numberLong":"123"}` → `123`; `BIGINT` + `"abc"` / `"123"` / `false` + `default="0"` → `int64(0)`.
     - `TIMESTAMPTZ` + `{"$date":"2026-11-25T10:00:00Z"}` → `time.Time`; `TIMESTAMPTZ` + `false` / `"123"` / `"abc"` + `default=nil` → `nil`.
     - `JSONB` + `{"a":1}` → `{"a":1}`; `JSONB` + `false` + `default="{}"` → `"{}"` (kể cả khi gắn `transform_fn = "extjson_relaxed"`).
     - `BOOLEAN` + `false` → `false`; `BOOLEAN` + `"false"` + `default="false"` → `false` (từ default); `UUID`, `OBJECTID`, `TEXT[]`.
   - `TestFlatten_SkipTypeCastDoesNotOverwriteNilFallback`: kiểm chứng `flatten.BuildEmits` không ghi đè `nil` bằng `false` thô.
   - `TestCoerceRecordToBSONDoc_SkipTypeCastPreservesEmptyDefaultAndSkipsSourceFieldTypes`: kiểm chứng MongoDB BSON Restorer giữ nguyên `""` (không bị `pruneAbsentOrBlankTopLevelFields` xóa và không bị `source_field_types` ép lại).
   - `TestReconRuleEval_SkipTypeCastParity`: kiểm chứng Segment B RowDiff tính ra đúng default `""`/`0`/`nil` khớp Master.
3. **`cdc-cms-web` (`npx tsc -b --noEmit`, `npm run lint`, `npm run build`):** kiểm chứng sạch lỗi TS/ESLint và bundle thành công.
