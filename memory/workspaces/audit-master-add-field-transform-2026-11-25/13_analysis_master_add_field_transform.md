# Analysis Report — Luồng Transform khi Thêm 1 Field Mapping mới ở Master

- **Workspace:** `audit-master-add-field-transform-2026-11-25`
- **Tier:** `T1` (`mode: read-only-audit`)
- **Ngày kiểm tra:** `2026-11-25`
- **Phạm vi:** `cdc-cms-web`, `cdc-cms-service`, `centralized-data-service` (Read-Only, không sửa source code).

## 1. Quy trình chuẩn (End-to-End) khi thêm 1 field mới ở Master

### Bước 1 — Tạo mapping rule cho field mới ở trang Master Mapping Fields
- Thao tác trên UI [MasterMappingFieldsPage.tsx](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/MasterMappingFieldsPage.tsx) (Thêm thủ công / Sync from Shadow / Scan Flatten), gọi `POST /api/v1/master-mapping-rules` tạo rule mới mặc định `status = 'pending'` ([save_master_rule.go:34-37](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/app/commands/master/save_master_rule.go#L34-L37)).
- **Điều kiện tiên quyết (nếu là field lấy từ Shadow `mapping_v2_id != null`):** Field đó phải đã tồn tại trên bảng Shadow (`inShadow`) và có `shadow_status === 'approved'` thì UI mới cho tick chọn Duyệt; riêng field tự định nghĩa (`mapping_v2_id == null` như field thêm thủ công / flatten / `@other_fields`) không bị ràng buộc này ([MasterMappingFieldsPage.tsx:1090-1112](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/MasterMappingFieldsPage.tsx#L1090-L1112)).

### Bước 2 — Duyệt rule (`status = 'approved'`) → Tự động chạy DDL thêm cột & xóa cache rule
- Khi bấm **Duyệt** trên UI (`PUT /api/v1/master-mapping-rules/batch` với `status: 'approved'` hoặc `POST /api/v1/master-mapping-rules` kèm `status: 'approved'`):
  - `BatchUpdateRulesHandler` / `SaveMasterRuleHandler` tự động publish NATS `cdc.cmd.master-create` (`PublishMasterCreate`) ([batch_update_rules.go:42-53](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/app/commands/master/batch_update_rules.go#L42-L53), [save_master_rule.go:65-74](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/app/commands/master/save_master_rule.go#L65-L74)).
  - Worker `MasterDDLHandler` chạy `MasterDDLGenerator.Apply` ([master_ddl_generator.go:344-458](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/master_ddl_generator.go#L344-L458)):
    - Phát sinh và chạy `ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...` (PostgreSQL [master_ddl_generator.go:216-225](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/master_ddl_generator.go#L216-L225), ClickHouse [master_ddl_generator_clickhouse.go:143](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/master_ddl_generator_clickhouse.go#L143)), `ALTER TABLE ... ADD COLUMN ...` (MySQL [master_ddl_generator_mysql.go:141](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/master_ddl_generator_mysql.go#L141)), hoặc cập nhật collection/index (MongoDB [master_ddl_generator_mongo.go:185-186](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/master_ddl_generator_mongo.go#L185-L186)).
    - Gọi `g.cacheInvalidator(reg.ID, reg.MasterTable)` = `TransmuterModule.InvalidateRuleCache` để Worker nạp ngay rule mới thay vì phải đợi hết `cacheTTL = 60s` ([master_ddl_generator.go:457-458](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/master_ddl_generator.go#L457-L458), [server_setup.go:286](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/server/server_setup.go#L286)).
  - Worker chỉ đọc các rule thỏa `m.is_active = true AND m.status = 'approved'` ([transmuter.go:1042-1045](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter.go#L1042-L1045)).

### Bước 3 — Transform dữ liệu sang Master (Phân biệt Dữ liệu MỚI vs Dữ liệu CŨ)
- **Với dữ liệu MỚI (insert/update mới từ Shadow):**
  - Nếu bảng Master đang bật **Realtime (`post_ingest`)**, các sự kiện mới sẽ tự động chạy qua `TransmuterModule` và điền giá trị cho cột mới ngay.
- **Với dữ liệu CŨ đã tồn tại sẵn trong bảng Master (cột mới đang `NULL` / thiếu field):**
  - **KHÔNG dùng `"Chạy ngay (tiếp theo)"`** (`run_type: ""` / incremental): Worker đọc tiếp từ mốc `last_gpay_id` trong `sync_runtime_state` (hoặc suy diễn từ Master) nên **chỉ quét dòng mới hơn checkpoint và bỏ qua toàn bộ dữ liệu cũ** ([transmuter.go:407-445](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter.go#L407-L445)).
  - **BẮT BUỘC dùng `"Chạy ngay (toàn bộ)"`** (`run_type: "full"`) trong popup **Sync** ở trang [MasterRegistry.tsx:738-745](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/MasterRegistry.tsx#L738-L745) và [MasterRegistry.tsx:1433-1448](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/MasterRegistry.tsx#L1433-L1448):
    1. Reset checkpoint `last_gpay_id` về `0` để quét lại toàn bộ bảng Shadow từ đầu ([transmuter.go:398-406](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter.go#L398-L406)).
    2. Bật `isFullSync = true` ([transmuter.go:544](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter.go#L544)) → **bỏ qua điều kiện chặn OCC theo `_source_ts`** trên cả 4 DB đích:
       - PostgreSQL: `ON CONFLICT (...) DO UPDATE SET ...` không có `WHERE _source_ts` ([transmuter.go:1647-1661](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter.go#L1647-L1661)).
       - MongoDB: bỏ nhánh guard `if !isFullSync` ([transmuter_mongo.go:209-214,231](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter_mongo.go#L209-L231)).
       - MySQL: `ON DUPLICATE KEY UPDATE col = VALUES(col)` không kèm `IF(_source_ts ...)` ([transmuter_mysql.go:270-281](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter_mysql.go#L270-L281)).
       - ClickHouse: `FilterClickHouseOCCRecords` không skip khi `isFullSync == true` ([transmuter_clickhouse.go:231-245](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter_clickhouse.go#L231-L245)).

## 2. Các lưu ý / cạm bẫy vận hành cần biết (`VERIFIED`)
1. **Đổi tên cột (`target_column`) hoặc đổi kiểu dữ liệu (`data_type`) sau khi cột đã vào Master:** Không tự chạy ngay lúc lưu — phải bấm thêm **Approve DDL** (`POST /api/v1/master-mapping-rules/:id/approve-ddl` hoặc `approve-ddl-all`) để chạy `ReconcileColumn` trên DB đích ([update_column_metadata.go:51-66](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/app/commands/master/update_column_metadata.go#L51-L66), [approve_ddl_executor.go:33-69](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/app/commands/master/approve_ddl_executor.go#L33-L69)).
2. **Đổi `transform_fn` trên rule đã `approved`:** `UpdateColumnMetadataHandler` chỉ update DB mà **không** bắn `PublishMasterCreate` ([update_column_metadata.go:74-91](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/app/commands/master/update_column_metadata.go#L74-L91)), nên cần chờ tối đa **`60s`** (`cacheTTL`) trước khi bấm `"Chạy ngay (toàn bộ)"` để tránh Worker đọc rule cache cũ ([transmuter.go:155,1020-1028](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter.go#L1020-L1028)).
3. **PostgreSQL `lock_timeout = 5s` khi `ADD COLUMN`:** Nếu bảng Master đang có lưu lượng ghi cao gây tranh chấp lock quá 5s, DDL có thể fail-fast ([master_ddl_generator.go:374-379](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/master_ddl_generator.go#L374-L379)); cần kiểm tra trạng thái cột (`In Master`) đã lên chưa trước khi chạy Full Sync.
4. **Chưa có tính năng backfill riêng 1 cột trên UI:** `"Chạy ngay (toàn bộ)"` sẽ quét toàn bộ Shadow và upsert lại toàn bộ các cột đã approve (ở tầng NATS `cdc.cmd.transmute` có hỗ trợ `source_ids` để chạy cục bộ một nhóm bản ghi, nhưng chưa có UI).

## 3. Kết quả Decision Gate DG3 (`laya_gate.py`)
- **Engine:** `GATE_FALLBACK` (`:8222` timeout > 3s → fallback Laya `:8200`) · **Summary:** `06_laya_summary_dg3_20261125T172241.json`
- **Trusted rounds:** `["r1", "r3"]` · **Verdict:** **`PASS`** (4 `ACCEPT` + 1 `FLAG` `A-F4` đã resolve kèm `REF:` tại `04_decisions_audit-master-add-field-transform-2026-11-25.md`).

| Claim | Nội dung kiểm chứng | Quyết định | REF |
| :--- | :--- | :---: | :--- |
| `A-F1` | `BatchUpdateRulesHandler` bắn `PublishMasterCreate` khi duyệt rule (`status = approved`) | `ACCEPT` | `batch_update_rules.go:42-53` |
| `A-F2` | `MasterDDLGenerator` phát sinh `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` cho cột rule mới | `ACCEPT` | `master_ddl_generator.go:216-225` |
| `A-F3` | `TransmuterModule.Run` reset `LastCursorJSON` về `last_gpay_id: 0` khi chạy mới `runType == "full"` | `ACCEPT` | `transmuter.go:398-406` |
| `A-F4` | PostgreSQL upsert nhánh `isFullSync` bỏ `WHERE _source_ts` (nhánh thường có guard `-2000ms`) | `FLAG → RESOLVED` | `transmuter.go:1647-1661` |
| `A-F5` | UI `MasterRegistry.tsx` gửi `run_type: "full"` khi bấm `"Chạy ngay (toàn bộ)"` | `ACCEPT` | `MasterRegistry.tsx:738-745` |
