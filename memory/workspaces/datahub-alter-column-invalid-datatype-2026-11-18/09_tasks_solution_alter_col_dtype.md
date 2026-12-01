---
tier: T2
status: PROPOSED (chờ APPROVE)
---
# 09 Solution — cmd-alter-column "invalid data_type"

## Luồng (VERIFIED)
1. UI Mapping Fields → Approve rule → `cdc-cms-service/internal/api/shadow/mapping_rule_handler_batch.go:62-68` dispatch `AlterColumnCommand{DataType: rule.DataType, Action:"add"}` → NATS `cdc.cmd.alter-column`.
2. Worker `centralized-data-service/internal/handler/shadow/schema_ddl_handler.go:694-697`: `if !base.IsSafeType(payload.DataType)` → publish error `"invalid data_type"`.
3. Nếu qua được, adapter `internal/service/shadow/schema_adapter.go:831` validate lại bằng `IsTypeWhitelisted` (whitelist chuẩn, cũng dùng ở `master_ddl_generator.go:174,216,594`).

## Findings
- **F1 (Root cause — VERIFIED):** Handler dùng whitelist cũ `base.IsSafeType` (`internal/handler/base/base_handler.go:194-199`) hẹp hơn whitelist chuẩn `shadowservice.IsTypeWhitelisted` (`internal/service/shadow/type_resolver.go:41,57`). Repro: 20/44 option của UI `cdc-cms-web/src/constants/postgresDataTypes.ts` bị reject: `VARCHAR, CHAR, OBJECTID, VARCHAR[], BOOLEAN[], NUMERIC[], TIMESTAMPTZ[], DATE[], JSONB[], _TEXT, _INT8, _INT4, _INT2, _UUID, _VARCHAR, _BOOL, _NUMERIC, _TIMESTAMPTZ, _DATE, _JSONB`.
- **F2 (Góp phần — VERIFIED):** `cdc_system.mapping_rule_v2.data_type` không có CHECK constraint (khác bảng legacy `cdc_mapping_rules`), và API shadow create/patch (`mapping_rule_handler_create.go:31`, `mapping_rule_handler_commands.go:64-68`) không validate data_type → giá trị lệch whitelist lọt vào DB, chỉ nổ khi approve.
- **HYPOTHESIS:** data_type cụ thể của rule schedule_histories (env lỗi, local không có binding này) thuộc nhóm F1 — source PostgreSQL thường sinh `VARCHAR`/`_TEXT`/`xxx[]`. Kiểm bằng SQL bên dưới.

## Giải pháp (1 phương án)
Handler dùng chung whitelist chuẩn của adapter (single source of truth), không nới bảo mật vì `IsTypeWhitelisted` vẫn là regex anchored.

### Code Demo — `internal/handler/shadow/schema_ddl_handler.go`
```go
// :694-697
if action == "add" || action == "alter_type" {
-   if !base.IsSafeType(payload.DataType) {
+   if !shadowservice.IsTypeWhitelisted(strings.TrimSpace(payload.DataType)) {
        h.PublishResultWithSubject(ctx, msg, "cdc.result.alter-column", base.CommandResult{
            Command: "alter-column", TargetTable: payload.TargetTable, Status: "error",
-           Error: "invalid data_type"})
+           Error: fmt.Sprintf("invalid data_type %q", payload.DataType)})
        return
    }
```
(Đồng bộ luôn guard pkType tại `:209` sang `shadowservice.IsTypeWhitelisted`.) Thêm data_type vào error để lần sau nhìn activity log là biết giá trị.

### Test (S4)
Table-driven: `VARCHAR`, `VARCHAR(255)`, `TEXT[]`, `BOOLEAN[]`, `_INT8`, `TIMESTAMPTZ` → pass; `TEXT; DROP TABLE x`, `INT)--`, `""` → reject.

### Ngoài scope (ghi nhận, không sửa lần này)
- F2: thêm validate data_type ở CMS shadow create/patch bằng cùng whitelist — đề xuất task riêng.
- `OBJECTID`/kiểu ClickHouse (`STRING`, `Int8`…) có trong `IsTypeWhitelisted` nhưng không phải kiểu PG → sẽ qua guard rồi lỗi `type does not exist` ở PG. Cần map shadow-side (vd `OBJECTID→VARCHAR(24)`) — task riêng.

## Kiểm tra trên env lỗi (read-only)
```sql
SELECT mr.id, mr.source_field, mr.target_column, mr.data_type, mr.source_data_type, mr.status
FROM cdc_system.mapping_rule_v2 mr
JOIN cdc_system.shadow_binding sb ON sb.id = mr.shadow_binding_id
   OR (mr.shadow_binding_id IS NULL AND sb.source_object_id = mr.source_object_id AND sb.is_active)
WHERE sb.shadow_schema = 'shadow_schedulerservice' AND sb.shadow_table = 'schedule_histories'
ORDER BY mr.updated_at DESC;
```
Workaround tạm (không cần deploy): đổi data_type rule đó trên UI sang dạng chuẩn (`VARCHAR`→`TEXT`/`VARCHAR(255)`, `_TEXT`/`VARCHAR[]`→`TEXT[]`, `_INT8`→`BIGINT[]`) rồi approve lại.
