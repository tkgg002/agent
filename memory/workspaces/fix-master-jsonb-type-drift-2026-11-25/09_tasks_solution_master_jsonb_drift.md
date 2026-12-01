# Giải Pháp Kỹ Thuật Duy Nhất (Single Best Solution) — `master_jsonb_drift`

- **Workspace:** `fix-master-jsonb-type-drift-2026-11-25` | **Tier:** `T2` | **Role:** Brain (Propose-Only — chờ `APPROVE`)
- **Mục tiêu:** Chấm dứt tận gốc bẫy lệch kiểu im lặng 5 tầng giữa Shadow (`mapping_rule_v2`) và Master (`mapping_rule_master` + bảng vật lý đích PostgreSQL) khiến cột như `embed_data` bị giữ ở kiểu `TEXT` (string) dù UI Master hiển thị `JSONB` + `Mặc định (Canonical ExtJSON)`, đồng thời vá các lỗ hổng trên luồng `ReconcileColumn` & cache `Transmuter`.

---

## 1. Bảng Ánh Xạ 1-1 Phát Hiện (`F1..F4`) → Giải Pháp

| Mã | Phát hiện đã xác minh (`file:line` / DB thật) | Giải pháp chuẩn Pure Forward Core |
| :--- | :--- | :--- |
| **F1** | `cdc-cms-service/internal/infra/persistence/master/mapping_rule_repo_gorm.go:291-298`: khối `UPDATE mapping_rule_master SET pending_type_change = TRUE, status = 'pending'` đòi `rule.MasterBindingID != nil` + `AND master_binding_id = ?`. Thực tế `0/216` row `mapping_rule_v2` có `master_binding_id` (`100% NULL`) → **dead code**, đổi `TEXT -> JSONB` ở Shadow không bao giờ báo sang Master (và nếu chạy lại còn hạ `status = 'pending'` làm `Transmuter` ngừng sync cột!). | Bỏ điều kiện `rule.MasterBindingID != nil` và `AND master_binding_id = ?`; so sánh `!strings.EqualFold(strings.TrimSpace(oldDataType), strings.TrimSpace(rule.DataType))`; cập nhật `SET pending_type_change = TRUE, updated_at = CURRENT_TIMESTAMP` cho MỌI `mapping_rule_master` có `mapping_v2_id = ? AND in_master = TRUE AND NULLIF(TRIM(COALESCE(data_type, '')), '') IS NULL` (giữ nguyên `status`). |
| **F2** | `master_mapping_rule_repo_gorm.go:101` (`COALESCE(m.data_type, v2.data_type)`) + `update_column_metadata.go:59-66`: khi `m.data_type` là `NULL` (kế thừa từ Shadow), UI hiển thị ngay `JSONB` dù cột vật lý vẫn là `TEXT`; thậm chí operator chọn lại `JSONB` bằng tay cũng bị `!strings.EqualFold("JSONB", "JSONB") == false` nuốt mất nên không hiện nút `Approve`. Ngoài ra `update_column_metadata.go:85-89` và `server_config_reload.go:45-53` không xóa rule cache 60s của `TransmuterModule` trên các replica khi đổi `transform_fn`/`data_type`. | Trả thêm field nội bộ `OwnDataType string` (`json:"-"`) từ `COALESCE(NULLIF(TRIM(m.data_type), ''), '') AS own_data_type`. Trong `UpdateColumnMetadataHandler`, bật `pending_type_change = true` khi `existing.InMaster && existing.TargetColumn != ""` và (`!strings.EqualFold(oldDT, newDT)` HOẶC `existing.MappingV2ID > 0 && existing.OwnDataType == ""`). Bổ sung `WithReloadPublisher` + `TransmuterModule.InvalidateAllRuleCaches()` nối vào subscriber `"schema.config.reload"`. |
| **F3** | `centralized-data-service/internal/service/master/master_ddl_generator.go:112` thiếu `NULLIF(TRIM(m.data_type), '')`; `master_ddl_generator.go:440-453` (`Apply`) chỉ đồng bộ `in_master` mà không kiểm tra physical type drift; `master_ddl_generator.go:599` (`ReconcileColumn`) dùng `USING col::text::JSONB` sẽ chết `22P02` khi gặp chuỗi rỗng `""`; `approve_ddl_executor.go:39,64` + `master_ddl_publisher.go:32-38` + `master_ddl_handler.go:30-37,99` thiếu `master_binding_id` (nguy cơ `ambiguous_master_name`). | Sửa dòng `112` sang `COALESCE(NULLIF(TRIM(m.data_type), ''), NULLIF(TRIM(v2.data_type), ''))`. Tách file đơn trách nhiệm `master_ddl_type_drift.go` chuẩn hóa & so sánh kiểu PG: (1) `Apply` tái sử dụng query `information_schema.columns` lấy `(column_name, data_type, udt_name)` để tự bật `pending_type_change = true` khi cột vật lý lệch kiểu (detect-only, không tự `ALTER TYPE`); (2) `ReconcileColumn` nhận optional `bindingID ...int64`, skip no-op nếu kiểu vật lý đã khớp, dùng `NULLIF(btrim(%s::text), '')::%s` cho `JSON`/`JSONB`; (3) truyền `master_binding_id` từ `ApproveDDLExecutor` → NATS → `MasterDDLHandler` và broadcast `"schema.config.reload"` sau DDL thành công. |
| **F4** | `devpaymentv2` (`10.200.187.110:5432`) không kết nối được từ mạng local nên chưa query trực tiếp được `information_schema.columns` và `jsonb_typeof(embed_data)` của bảng `public.cdc_payment_bill_payload`. | Cung cấp 1 block SQL read-only để anh xác minh trong 5 giây xem `embed_data` là: **(A)** cột vật lý `text` (khớp 100% F1–F3), **(B)** cột đã là `jsonb` nhưng chứa wrapper Canonical ExtJSON `{"$numberInt":"1732"}` (đúng thiết kế `Mặc định`, đổi dropdown sang `extjson_unwrap_plain` / `extjson_relaxed` nếu muốn số phẳng), hay **(C)** nguồn Mongo lưu sẵn string / đích là ClickHouse. |

---

## 2. Code Demo (Chi tiết chính xác theo từng file)

### 2.1. `[F1]` `cdc-cms-service/internal/infra/persistence/master/mapping_rule_repo_gorm.go` (dòng `291-298`)

```go
	if oldDataType != "" && !strings.EqualFold(strings.TrimSpace(oldDataType), strings.TrimSpace(rule.DataType)) {
		// Propagate Shadow data_type change to EVERY inherited Master rule across
		// all master bindings (mapping_rule_v2.master_binding_id is NULL for shared
		// Shadow rules). Preserve status='approved' so live Transmuter sync never
		// drops the column while awaiting operator Approve DDL.
		updateMasterQ := `UPDATE ` + masterRuleTable + `
			SET pending_type_change = TRUE, updated_at = CURRENT_TIMESTAMP
			WHERE mapping_v2_id = ?
			  AND in_master = TRUE
			  AND NULLIF(TRIM(COALESCE(data_type, '')), '') IS NULL`
		if err := r.db.WithContext(ctx).Exec(updateMasterQ, rule.ID).Error; err != nil {
			return err
		}
	}
```

### 2.2. `[F2]` `cdc-cms-service` — Mở khóa `UpdateColumnMetadata` cho rule kế thừa & invalidate Transmuter cache

**a) `cdc-cms-service/internal/domain/governance/master_rule.go`** (thêm 1 field ẩn khỏi JSON response):
```go
	DataType       string  `json:"data_type"`
	OwnDataType    string  `json:"-"` // giá trị m.data_type gốc trước COALESCE ("" = kế thừa từ mapping_rule_v2)
	ShadowDataType *string `json:"shadow_data_type"`
```

**b) `cdc-cms-service/internal/infra/persistence/master/master_mapping_rule_repo_gorm.go`** (`masterRuleRow`, `toDomain`, `masterRuleSelectJoin`):
```go
// Trong masterRuleRow:
	DataType       string  `gorm:"column:data_type"`
	OwnDataType    string  `gorm:"column:own_data_type"`

// Trong toDomain():
	DataType:       r.DataType,
	OwnDataType:    r.OwnDataType,

// Trong masterRuleSelectJoin (ngay sau dòng data_type):
	       COALESCE(NULLIF(TRIM(m.data_type), ''), NULLIF(TRIM(v2.data_type), ''), '')        AS data_type,
	       COALESCE(NULLIF(TRIM(m.data_type), ''), '')                                        AS own_data_type,
```

**c) `cdc-cms-service/internal/app/commands/master/update_column_metadata.go`**:
```go
type UpdateColumnMetadataHandler struct {
	repo      master.MasterRuleRepository
	reloadPub ports.ReloadPublisher
}

func NewUpdateColumnMetadataHandler(repo master.MasterRuleRepository) *UpdateColumnMetadataHandler {
	return &UpdateColumnMetadataHandler{repo: repo}
}

func (h *UpdateColumnMetadataHandler) WithReloadPublisher(pub ports.ReloadPublisher) *UpdateColumnMetadataHandler {
	h.reloadPub = pub
	return h
}
```
```go
	// Case 2: Cập nhật kiểu dữ liệu (DataType)
	if cmd.DataType != nil {
		newDT := strings.TrimSpace(*cmd.DataType)
		oldDT := strings.TrimSpace(existing.DataType)
		// Nếu rule đang kế thừa từ Shadow (m.data_type IS NULL), cột vật lý Master có
		// thể đang lệch kiểu cũ (vd TEXT trong khi v2 đã đổi sang JSONB). Cho phép
		// operator chọn/xác nhận lại kiểu trên Master bật pending_type_change=true.
		inheritedFromShadow := existing.MappingV2ID > 0 && strings.TrimSpace(existing.OwnDataType) == ""
		updates["data_type"] = newDT
		if existing.InMaster && existing.TargetColumn != "" && (!strings.EqualFold(oldDT, newDT) || inheritedFromShadow) {
			updates["pending_type_change"] = true
			result["ddl_pending"] = true
		}
		result["data_type"] = newDT
		if cmd.TransformFn == nil && !isJSONOrJSONBType(newDT) && existing.TransformFn != nil && isJSONBTransformFn(*existing.TransformFn) {
			updates["transform_fn"] = nil
			result["transform_fn"] = ""
		}
	}
```
```go
	if len(updates) > 0 {
		if err := h.repo.UpdateColumnMetadata(ctx, cmd.ID, updates); err != nil {
			return nil, err
		}
		if h.reloadPub != nil {
			_ = h.reloadPub.PublishReload(ctx, "*", "master-metadata", "master_column_metadata_update", "")
		}
	}
```

**d) `centralized-data-service/internal/service/master/transmuter.go` & `internal/server/server_config_reload.go`:**
```go
// transmuter.go:
func (t *TransmuterModule) InvalidateAllRuleCaches() {
	t.mu.Lock()
	cleared := len(t.cache)
	clear(t.cache)
	t.mu.Unlock()
	if t.logger != nil && cleared > 0 {
		t.logger.Info("transmuter rule cache cleared on schema.config.reload",
			zap.Int("entries_cleared", cleared))
	}
}

// server_config_reload.go (trong subscriber "schema.config.reload"):
	subscribe("schema.config.reload", func(_ *nats.Msg) {
		if registrySvc != nil {
			registrySvc.ReloadAll(context.Background())
		}
		if redisCache != nil {
			redisCache.DeletePattern(context.Background(), "schema:*")
		}
		flushBatchBufferSchemaCaches(cdcBatchBuffer, snapshotBatchBuffer, healBatchBuffer)
		for _, fn := range onSchemaReload {
			if fn != nil {
				fn()
			}
		}
	})
```

### 2.3. `[F3]` `centralized-data-service` & `cdc-cms-service` — `MasterDDLGenerator` + `master_ddl_type_drift.go` + `master_binding_id`

**a) File mới đơn trách nhiệm `centralized-data-service/internal/service/master/master_ddl_type_drift.go`:**
```go
package master

import (
	"context"
	"fmt"
	"strings"

	"go.uber.org/zap"
	"gorm.io/gorm"
)

type pgPhysicalColumn struct {
	ColumnName string `gorm:"column:column_name"`
	DataType   string `gorm:"column:data_type"`
	UDTName    string `gorm:"column:udt_name"`
}

// canonicalPGType normalizes PostgreSQL information_schema (data_type, udt_name)
// and mapping_rule data_type declarations into comparable canonical tokens.
func canonicalPGType(dataType, udtName string) string {
	dt := strings.ToLower(strings.TrimSpace(dataType))
	udt := strings.ToLower(strings.TrimSpace(udtName))

	if dt == "array" && strings.HasPrefix(udt, "_") {
		return canonicalPGType(strings.TrimPrefix(udt, "_"), "") + "[]"
	}
	if strings.HasSuffix(dt, "[]") {
		return canonicalPGType(strings.TrimSuffix(dt, "[]"), "") + "[]"
	}
	if strings.HasPrefix(dt, "_") && udt == "" {
		return canonicalPGType(strings.TrimPrefix(dt, "_"), "") + "[]"
	}
	if idx := strings.IndexByte(dt, '('); idx > 0 {
		dt = strings.TrimSpace(dt[:idx])
	}
	switch dt {
	case "character varying", "varchar", "character", "char", "bpchar", "text", "string":
		return "text"
	case "timestamp with time zone", "timestamptz":
		return "timestamptz"
	case "timestamp without time zone", "timestamp":
		return "timestamp"
	case "int2", "smallint":
		return "smallint"
	case "int", "int4", "integer":
		return "integer"
	case "int8", "bigint":
		return "bigint"
	case "float4", "real":
		return "real"
	case "float8", "double precision":
		return "double precision"
	case "numeric", "decimal":
		return "numeric"
	case "bool", "boolean":
		return "boolean"
	case "jsonb":
		return "jsonb"
	case "json":
		return "json"
	case "uuid":
		return "uuid"
	case "date":
		return "date"
	case "bytea":
		return "bytea"
	default:
		return dt
	}
}

func isPGTypeDrifted(actualDataType, actualUDT, ruleDataType string) bool {
	want := canonicalPGType(ruleDataType, "")
	if want == "" {
		return false
	}
	actual := canonicalPGType(actualDataType, actualUDT)
	if actual == "" {
		return false
	}
	return actual != want
}

func buildMasterAlterTypeSQL(tbl, targetColumn, dataType string) string {
	colIdent := quoteDDLIdent(targetColumn)
	upperType := strings.ToUpper(strings.TrimSpace(dataType))
	if upperType == "JSONB" || upperType == "JSON" {
		return fmt.Sprintf(
			`ALTER TABLE %s ALTER COLUMN %s TYPE %s USING NULLIF(btrim(%s::text), '')::%s`,
			tbl, colIdent, dataType, colIdent, dataType,
		)
	}
	return fmt.Sprintf(
		`ALTER TABLE %s ALTER COLUMN %s TYPE %s USING %s::text::%s`,
		tbl, colIdent, dataType, colIdent, dataType,
	)
}

func (g *MasterDDLGenerator) syncMasterInMasterAndTypeDrift(
	ctx context.Context,
	destDB *gorm.DB,
	reg *masterDDLBindingRow,
	ruleTypes map[string]string,
) {
	var physCols []pgPhysicalColumn
	if err := destDB.WithContext(ctx).Raw(
		`SELECT column_name, data_type, udt_name FROM information_schema.columns WHERE table_schema = ? AND table_name = ?`,
		reg.MasterSchema, reg.MasterTable,
	).Scan(&physCols).Error; err != nil {
		g.logger.Warn("read master columns for in_master/drift sync failed",
			zap.Int64("master_binding_id", reg.ID), zap.Error(err))
		return
	}
	if len(physCols) == 0 {
		return
	}
	actualNames := make([]string, 0, len(physCols))
	var driftedCols []string
	for _, c := range physCols {
		actualNames = append(actualNames, c.ColumnName)
		if wantDT, ok := ruleTypes[c.ColumnName]; ok && isPGTypeDrifted(c.DataType, c.UDTName, wantDT) {
			driftedCols = append(driftedCols, c.ColumnName)
		}
	}
	if err := g.systemDB.WithContext(ctx).Exec(
		`UPDATE cdc_system.mapping_rule_master SET in_master = (target_column IN (?)) WHERE master_binding_id = ?`,
		actualNames, reg.ID,
	).Error; err != nil {
		g.logger.Warn("failed to update in_master status", zap.Int64("master_binding_id", reg.ID), zap.Error(err))
	}
	if len(driftedCols) > 0 {
		if err := g.systemDB.WithContext(ctx).Exec(
			`UPDATE cdc_system.mapping_rule_master
			    SET pending_type_change = true, updated_at = NOW()
			  WHERE master_binding_id = ? AND target_column IN (?) AND in_master = true`,
			reg.ID, driftedCols,
		).Error; err != nil {
			g.logger.Warn("failed to stage pending_type_change for drifted master columns",
				zap.Int64("master_binding_id", reg.ID), zap.Strings("drifted_columns", driftedCols), zap.Error(err))
		} else {
			g.logger.Warn("master physical column type drift detected — staged pending_type_change=true",
				zap.Int64("master_binding_id", reg.ID), zap.String("master", reg.MasterTable), zap.Strings("drifted_columns", driftedCols))
		}
	}
}
```

**b) `centralized-data-service/internal/service/master/master_ddl_generator.go`:**
- Dòng `112`: `COALESCE(NULLIF(TRIM(m.data_type), ''), NULLIF(TRIM(v2.data_type), '')) AS data_type,`
- Dòng `440-453`: gọi `g.syncMasterInMasterAndTypeDrift(ctx, db, reg, ruleTypes)` thay cho `SELECT column_name` cũ.
- Dòng `550-605` (`ReconcileColumn`):
```go
func (g *MasterDDLGenerator) ReconcileColumn(ctx context.Context, masterName, renameFrom, targetColumn, dataType string, bindingID ...int64) error {
	reg, err := g.loadBinding(ctx, masterName, bindingID...)
	...
	if dataType != "" {
		if !shadow.IsTypeWhitelisted(dataType) {
			return fmt.Errorf("reconcile: data_type %q không hợp lệ", dataType)
		}
		if willRename {
			stmts = append(stmts, buildMasterAlterTypeSQL(tbl, targetColumn, dataType))
		} else {
			var cur pgPhysicalColumn
			if errCol := db.WithContext(ctx).Raw(
				`SELECT column_name, data_type, udt_name FROM information_schema.columns WHERE table_schema = ? AND table_name = ? AND column_name = ? LIMIT 1`,
				reg.MasterSchema, reg.MasterTable, targetColumn,
			).Scan(&cur).Error; errCol == nil && cur.ColumnName != "" {
				if isPGTypeDrifted(cur.DataType, cur.UDTName, dataType) {
					stmts = append(stmts, buildMasterAlterTypeSQL(tbl, targetColumn, dataType))
				} else {
					g.logger.Info("reconcile alter_type skip — physical column type already matches",
						zap.String("master", reg.MasterTable), zap.String("col", targetColumn),
						zap.String("actual", cur.DataType), zap.String("target", dataType))
				}
			} else {
				g.logger.Info("reconcile alter_type skip — col absent",
					zap.String("master", reg.MasterTable), zap.String("col", targetColumn))
			}
		}
	}
```

**c) Truyền `master_binding_id` qua NATS (`approve_ddl_executor.go`, `publisher.go`, `master_ddl_publisher.go`, `master_ddl_handler.go`):**
```go
// cdc-cms-service/internal/app/commands/master/approve_ddl_executor.go:
if err := e.publisher.PublishMasterReconcile(ctx, rule.MasterBindingID, masterTable, renameFrom, rule.TargetColumn, dataType); err != nil { ... }

// cdc-cms-service/internal/infra/messaging/nats/master_ddl_publisher.go:
payload, _ := json.Marshal(map[string]any{
	"master_binding_id": masterBindingID,
	"master_table":      masterTable,
	"rename_from":       renameFrom,
	"target_column":     targetColumn,
	"data_type":         dataType,
	"reply_to":          replySubj,
})

// centralized-data-service/internal/handler/master/master_ddl_handler.go:
type masterAlterColumnRequest struct {
	MasterBindingID int64  `json:"master_binding_id,omitempty"`
	MasterTable     string `json:"master_table"`
	...
}
// Tại HandleMasterAlterColumn:
if err := h.gen.ReconcileColumn(ctx, req.MasterTable, req.RenameFrom, req.TargetColumn, req.DataType, req.MasterBindingID); err != nil { ... }
if h.natsConn != nil {
	_ = h.natsConn.Publish("schema.config.reload", []byte(req.MasterTable))
}
```

---

## 3. Câu SQL Read-Only Để Anh Xác Nhận Trong 5 Giây Trên DB Master (`devpaymentv2`)

```sql
-- 1) Kiểm tra kiểu vật lý thật của cột embed_data trên Master
SELECT column_name, data_type, udt_name
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND table_name = 'cdc_payment_bill_payload'
   AND column_name = 'embed_data';

-- 2) Kiểm tra kiểu giá trị thực tế lưu bên trong (chạy được cho cả text lẫn jsonb)
SELECT pg_typeof(embed_data) AS physical_type,
       CASE WHEN pg_typeof(embed_data)::text IN ('json', 'jsonb')
            THEN jsonb_typeof(embed_data::jsonb)
            ELSE 'non_json_column' END AS inner_json_type,
       COUNT(*),
       MIN(left(embed_data::text, 140)) AS sample_value
  FROM public.cdc_payment_bill_payload
 WHERE embed_data IS NOT NULL
 GROUP BY 1, 2;
```
- Nếu kết quả `physical_type = text`: khớp 100% bẫy lệch kiểu **F1–F3**.
- Nếu kết quả `physical_type = jsonb` và `inner_json_type = object` nhưng các số con có dạng `{"$numberInt": "1732"}`: đó là hành vi chủ đích của `Mặc định (Canonical ExtJSON)` — muốn số phẳng / ISO date thì chọn `extjson_unwrap_plain` hoặc `extjson_relaxed` trên dropdown.
- Nếu kết quả `physical_type = jsonb` và `inner_json_type = string`: kiểm tra xem bản ghi nguồn Mongo gốc có lưu `embedData` dạng chuỗi thuần (vd `"FEE_CLIENT"`) hay không.
