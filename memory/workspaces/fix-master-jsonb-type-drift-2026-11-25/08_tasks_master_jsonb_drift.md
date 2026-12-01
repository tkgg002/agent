# Task List — `master_jsonb_drift` (Tier T2)

## T1 — Sửa lan truyền đổi kiểu Shadow (`mapping_rule_v2`) → Master (`mapping_rule_master`) [F1]
- **Context (`file:line`):**
  - `cdc-cms-service/internal/infra/persistence/master/mapping_rule_repo_gorm.go:263-301` (`Save`)
- **Mô tả:** Sửa khối dead code dòng `291-298`: bỏ điều kiện `&& rule.MasterBindingID != nil` và `AND master_binding_id = ?` (100% `216/216` row `mapping_rule_v2` có `master_binding_id IS NULL`), đổi sang so sánh `!strings.EqualFold(strings.TrimSpace(oldDataType), strings.TrimSpace(rule.DataType))`, và cập nhật `SET pending_type_change = TRUE, updated_at = NOW()` cho tất cả `mapping_rule_master` có `mapping_v2_id = ? AND in_master = TRUE AND NULLIF(TRIM(COALESCE(data_type, '')), '') IS NULL` (KHÔNG hạ `status = 'pending'`).
- **Logs/Test:** Viết unit/integration test chứng minh đổi `v2.data_type` `TEXT -> JSONB` bật `pending_type_change = TRUE` trên nhiều Master binding kế thừa (`m.data_type IS NULL`), không đụng rule đã override `m.data_type` riêng, và giữ nguyên `status = 'approved'`.
- **DoD:** `go test ./internal/infra/persistence/master/...` PASS (biên lai `EV-...`).

## T2 — Mở khóa chọn/xác nhận lại `data_type` trên Master & đồng bộ xóa rule cache Transmuter [F2]
- **Context (`file:line`):**
  - `cdc-cms-service/internal/domain/governance/master_rule.go:12-43`
  - `cdc-cms-service/internal/infra/persistence/master/master_mapping_rule_repo_gorm.go:27-111`
  - `cdc-cms-service/internal/app/commands/master/update_column_metadata.go:20-92`
  - `cdc-cms-service/internal/server/server.go:258`
  - `centralized-data-service/internal/service/master/transmuter.go:1089-1100`
  - `centralized-data-service/internal/server/server_config_reload.go:16-53`, `server_setup.go:286`
- **Mô tả:**
  - Trả thêm `OwnDataType string` (`json:"-"`, đọc `COALESCE(NULLIF(TRIM(m.data_type), ''), '') AS own_data_type`) trong `MasterRule` để `UpdateColumnMetadataHandler` biết cột đang kế thừa (`m.data_type IS NULL`). Khi `existing.InMaster && existing.TargetColumn != ""` và (`!strings.EqualFold(oldDT, newDT)` HOẶC `existing.MappingV2ID > 0 && existing.OwnDataType == ""`), bật `pending_type_change = true`.
  - Gắn `ReloadPublisher` tùy chọn vào `UpdateColumnMetadataHandler` (và trong `centralized-data-service` `server_config_reload.go`, subscriber `"schema.config.reload"` gọi `transmuter.InvalidateAllRuleCaches()`) để đổi `transform_fn` / `data_type` có hiệu lực tức thì trên mọi replica worker thay vì chờ 60s TTL.
- **Logs/Test:** Bổ sung test trong `update_column_metadata_test.go`, `transmuter_cache_test.go`, `server_config_reload_test.go`.
- **DoD:** Toàn bộ test cũ + mới PASS không vỡ API contract.

## T3 — Vá `MasterDDLGenerator` (`NULLIF`, `ReconcileColumn` an toàn `JSONB`, `master_binding_id`, và phát hiện physical drift trong `Apply`) [F3]
- **Context (`file:line`):**
  - `centralized-data-service/internal/service/master/master_ddl_generator.go:107-123,440-460,550-632`
  - File mới đơn trách nhiệm: `centralized-data-service/internal/service/master/master_ddl_type_drift.go`
  - `centralized-data-service/internal/handler/master/master_ddl_handler.go:30-37,99`
  - `cdc-cms-service/internal/domain/master/publisher.go:6-14`
  - `cdc-cms-service/internal/infra/messaging/nats/master_ddl_publisher.go:20-45`
  - `cdc-cms-service/internal/app/commands/master/approve_ddl_executor.go:33-85`
- **Mô tả:**
  - Sửa dòng `112`: `COALESCE(NULLIF(TRIM(m.data_type), ''), NULLIF(TRIM(v2.data_type), '')) AS data_type`.
  - Tách helper chuẩn hóa & so sánh kiểu PG (`master_ddl_type_drift.go`):
    - Trong `Apply`: mở rộng query `information_schema.columns` lấy `(column_name, data_type, udt_name)` để ngoài `in_master` còn phát hiện cột lệch kiểu và bật `pending_type_change = true` trên `cdc_system.mapping_rule_master` (không tự chạy `ALTER TYPE`).
    - Trong `ReconcileColumn`: nhận optional `bindingID ...int64`, kiểm tra nếu kiểu vật lý đã khớp kiểu đích thì bỏ qua no-op không lấy `AccessExclusiveLock`, còn khi đổi sang `JSON`/`JSONB` dùng `USING NULLIF(btrim(%s::text), '')::%s` (khớp `schema_adapter.go:848`) và broadcast `"schema.config.reload"` sau khi thành công.
  - Cập nhật `ApproveDDLExecutor` + `PublishMasterReconcile` + `masterAlterColumnRequest` truyền thêm `master_binding_id` (tương thích ngược với `master_table`).
- **Logs/Test:** Integration test chạy thật trên PostgreSQL 15 (`gpay-postgres-dest`) kiểm chứng: (1) cột vật lý `TEXT` chứa JSON object + `""` + `NULL` được `Apply` phát hiện drift → bật `pending_type_change = true`; (2) `ReconcileColumn` đổi `TEXT -> JSONB` an toàn (chuỗi rỗng thành `NULL`, JSON object truy vấn được bằng `->`, dữ liệu phi-JSON fail-fast `22P02`); (3) gọi lại `ReconcileColumn` khi cột đã là `jsonb` là no-op sạch; (4) truyền `master_binding_id` không bị `ambiguous_master_name` khi trùng `master_table`.
- **DoD:** `go build`, `go vet`, unit & live PG15 integration tests PASS 100% ở cả 2 repo (`centralized-data-service`, `cdc-cms-service`) + S5 Adversarial Audit + `DG3` PASS + `verify_governance.py` PASSED.
