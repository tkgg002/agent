---
tier: T2
mode: standard
suffix: shadow_varchar25_22001
workspace: fix-shadow-upsert-varchar25-22001-2026-11-26
created_at: 2026-11-26T13:21:00+07:00
---
# Requirements — Điều tra & Xử lý lỗi `batch upsert chunk failed: ERROR: value too long for type character varying(25) (SQLSTATE 22001) (fallback persisted 0 rows)`

## 1. Bối cảnh & Triệu chứng từ User
- User báo cáo chuỗi lỗi runtime chính xác:
  `batch upsert chunk failed: ERROR: value too long for type character varying(25) (SQLSTATE 22001) (fallback persisted 0 rows)`
- Yêu cầu: Truy vết nguyên nhân gốc rễ dựa trên bằng chứng mã nguồn (`file:line`) và kiểm chứng thực tế; đề xuất đúng 1 phương án xử lý tối ưu kèm Code Demo và câu lệnh SQL chẩn đoán read-only cho môi trường đích (Propose-Only, chờ `APPROVE`).

## 2. Phân tách VERIFIED vs OPEN/UNVERIFIED (Zero Speculation)

### Đã xác minh vật lý (`VERIFIED`)
1. **Điểm phát sinh duy nhất của chuỗi lỗi:**
   - `centralized-data-service/internal/handler/shadow/batch_buffer.go:721-724` là nơi **duy nhất** trong toàn bộ codebase sinh chuỗi `fmt.Errorf("batch upsert chunk failed: %w (fallback persisted 0 rows)", txErr)`.
   - Chuỗi này được ghi trực tiếp vào `cdc_activity_log.error_message` bởi `defer` của `batchUpsert` (`batch_buffer.go:469-476`), và được bọc bởi `batchUpsertWithRetry` (`batch_buffer_dlq.go:59`) rồi đẩy lên `snapshot_runner_handler.go:876,949` (`markProgressError`).
   - `txErr` đến trực tiếp từ `db.Transaction(...)` (`batch_buffer.go:561-630`) khi thực thi `BuildBatchUpsertSQLInSchema` hoặc `executeSoftDelete` lên bảng **Shadow** đích (không phải từ `failed_sync_logs` hay `cdc_activity_log`).
2. **Không có `VARCHAR(25)` nào hardcode trong 3 repo `data-hub` hay local Docker DB:**
   - Toàn bộ 3 repo (`centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`) có `0` kết quả khớp `(25)`. Các cột hệ thống do codebase tạo là `_source VARCHAR(20)` (`schema_adapter.go:22,979`, `shadow_automator.go:83`), `_hash VARCHAR(64)` (`schema_adapter.go:26,983`, `shadow_automator.go:87`), `_source_id TEXT` (`shadow_automator.go:81`).
   - Kiểm tra read-only trên local Docker DB (`cdc_shadow`, `cdc_dw`, `gpay-postgres-source`) đều trả về `0` cột có `character_maximum_length = 25` và `0` bản ghi lỗi `22001` gần đây.
   - ⇒ `character varying(25)` là **cột nghiệp vụ vật lý trên bảng Shadow đích** ở môi trường User đang chạy (được tạo trước đó hoặc qua `mapping_rule_v2.data_type = 'VARCHAR(25)'` / `ApproveSchemaProposal`), nhận chuỗi dài hơn 25 ký tự (thường do: (a) nguồn nới cột hoặc dữ liệu vượt 25 ký tự, (b) bật masking HMAC 64 ký tự / AES-GCM ≥ 46–106 ký tự lên cột `VARCHAR(25)`, hoặc (c) đã sửa `mapping_rule_v2` lên `VARCHAR(255)`/`VARCHAR` nhưng Sync Fields âm thầm bỏ qua ALTER).
3. **5 Lỗi Mã Nguồn Thực Tế Đã Xác Minh (`F1`–`F5`):**
   - **F1 (Mù độ dài `VARCHAR(N)` khi đối chiếu & Sync Shadow DDL + CMS UI):**
     - `centralized-data-service/internal/service/shadow/schema_adapter.go:1121-1145`: `ListColumnsWithType` chỉ đọc `column_name, data_type, udt_name`, bỏ qua `character_maximum_length` → `character varying(25)` bị đọc thành `"character varying"`.
     - `centralized-data-service/internal/handler/shadow/schema_ddl_handler_utils.go:42-73` + `schema_ddl_handler.go:299-303`: `normalizePGType("VARCHAR(255)")` cắt bỏ `(255)` thành `"character varying"`, khớp đúng `normalizePGType("character varying")` → **âm thầm bỏ qua `ALTER COLUMN TYPE`** (`columnsAlreadyExist++`). Dù người vận hành sửa rule sang `VARCHAR(255)` hoặc `VARCHAR` (không giới hạn) rồi bấm Sync Fields, cột vật lý vẫn kẹt mãi ở `character varying(25)`.
     - `cdc-cms-service/internal/infra/persistence/shadow/shadow_schema_reader_gorm.go:33-36, 89-108` + `cdc-cms-web/src/pages/MappingFieldsPage.tsx:21-22, 475-499`: `GetColumnsWithTypes` cũng bỏ qua `character_maximum_length` (trả `"VARCHAR"`), còn FE xóa `\(\d+\)` bằng regex → UI hiển thị thẻ xanh `VARCHAR` khớp 100%, che giấu hoàn toàn việc cột vật lý bị khóa ở `VARCHAR(25)`.
   - **F2 (Guard Masking cho phép bật HMAC/AES-GCM lên cột `VARCHAR(25)` quá ngắn):**
     - `cdc-cms-service/internal/domain/governance/rule.go:130-136`: `IsHardDataType("VARCHAR(25)")` trả về `false` vì chứa `"char"`.
     - `cdc-cms-service/internal/app/commands/master/update_mapping_rule.go:149-151` và `cdc-cms-service/internal/api/dto/mapping_rule_dto.go:115-121` cho phép bật `hmac` (64 hex chars, `masking_service.go:474-476`) hoặc `aes_gcm` (`aesv1:` + base64 ≥ 46+ chars, `masking_service.go:524`) lên `VARCHAR(25)` mà không chặn hay cảnh báo → 100% bản ghi không rỗng nổ `SQLSTATE 22001`.
   - **F3 (Báo động giả `(fallback persisted 0 rows)` khi fallback gặp dòng hợp lệ không đổi `_hash` + 1 poison pill):**
     - `centralized-data-service/internal/handler/shadow/batch_buffer.go:706-724`: khi chunk fallback chạy tuần tự từng dòng, các dòng hợp lệ đã tồn tại trùng `_hash` bị cổng OCC `WHERE _hash IS DISTINCT FROM EXCLUDED._hash` bỏ qua (`res.Error == nil`, `res.RowsAffected == 0`, được thêm vào `successfulRecords` và `StatusPersisted`). Nếu chỉ 1 dòng lỗi `22001` đã được đưa vào DLQ, `chunkWritten` vẫn bằng `0` → điều kiện `if chunkWritten == 0` (`line 721`) vẫn nổ lỗi `batch upsert chunk failed ... (fallback persisted 0 rows)` và ngắt luôn batch/snapshot dù 199/200 dòng đã thành công.
   - **F4 (Nhân đôi DLQ & DLQ giả cho các chunk đã commit khi fallback escalate lỗi không retry được):**
     - Khi `batchUpsert` fallback gặp lỗi `22001` trên mọi dòng trong chunk `k`: dòng `batch_buffer.go:699` đã gọi `writeFailedSyncLog` (ghi DLQ lần 1) rồi thoát tại `line 723`.
     - `batchUpsertWithRetry` (`batch_buffer_dlq.go:27-59`) thấy `!isRetryableDBError(err)` → `break`, **vứt bỏ `written` và `results`**, trả toàn bộ `len(records)` thành `StatusFailed`.
     - `flushTableGroupByEventDate` (`batch_buffer_event_date.go:55-59`) gọi `evacuateFailedChunkToDLQ(recs, gerr)` cho **cả nhóm `recs`**: ghi DLQ lần 2 (duplicate) cho chunk `k`, ghi DLQ giả cho các chunk `0..k-1` đã commit trước đó. Ngoài ra `classifyError` (`batch_buffer_utils.go:94-109`) chưa phân loại `SQLSTATE 22001` (rơi vào `"unknown"`).
   - **F5 (Thiếu chẩn đoán cột gây lỗi `SQLSTATE 22001`):**
     - PostgreSQL `SQLSTATE 22001` không bao giờ in tên cột vượt độ dài. `SchemaAdapter.loadSchemaInSchema` (`schema_adapter.go:106-132`) không tải `character_maximum_length` vào `ColumnInfo` (`schema_adapter.go:32-36`), khiến `BatchBuffer` không thể báo tên `schema.table` và cột nào đang có `max=25` bị vượt (`actual_len > 25`).

### Chưa thể xác minh trực tiếp (`OPEN / UNVERIFIED`)
- Bảng Shadow và cột cụ thể có kiểu `character varying(25)` trên môi trường dev/staging/prod của anh (không có trên Docker local). Cần cung cấp 2 câu SQL read-only để anh kiểm tra trong 5 giây: (1) tìm đúng `table_schema, table_name, column_name` có `character_maximum_length = 25` trên Shadow DB; (2) kiểm tra `mapping_rule_v2` (`data_type`, `is_sensitive_field`, `mask_strategy`) tương ứng trên `cdc_dw`.

## 3. Ràng buộc Kỹ thuật từ Bài học Global (S0 Technical Constraints)
- **Propose-Only (Rule #1, #13, G2):** Cấm sửa source code trước khi có `APPROVE` từ anh.
- **Zero Runtime DDL (L083):** Tuyệt đối KHÔNG tự động chạy `ALTER TABLE` trong luồng `BatchBuffer` runtime khi gặp `SQLSTATE 22001`. Việc nới cột chỉ chạy ở luồng quản trị DDL (`SchemaDDLHandler` / Sync Fields) khi có thay đổi `mapping_rule_v2`.
- **Schema Verification & ANSI Normalization (L085):** Đọc chính xác `character_maximum_length` từ `information_schema.columns`, không đoán tên cột và chuẩn hóa nhất quán giữa Shadow Adapter, DDL Handler, CMS Reader và UI.
- **Transaction Aborted Isolation (L086):** Giữ nguyên cơ chế chạy fallback trên `db` độc lập bên ngoài `tx` đã rollback; bảo toàn kết quả `StatusPersisted`/`StatusDLQ` theo từng chunk.
- **Zero PII/Secret Leak (Rule #20):** Thông điệp chẩn đoán `SQLSTATE 22001` chỉ in `schema.table`, `column_name`, `actual_len`, `max_len` — tuyệt đối KHÔNG in giá trị thô của cột nghiệp vụ vào log hay `cdc_activity_log`/`failed_sync_logs`.
- **Single-Responsibility / Anti-God-File (`.agent-project.json`, `god_file_loc: 600`):** `batch_buffer.go` hiện 763 dòng — đặt helper chẩn đoán `22001` ra file riêng `batch_buffer_diag.go`, chỉ chỉnh sửa tối thiểu tại `batch_buffer.go`.
- **Decision Gate (Rule #10, G3):** Mọi kết luận điều tra (DG0) và giải pháp + Code Demo (DG1+DG2) phải qua `laya_gate.py` (`PASS`).
