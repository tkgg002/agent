# Tasks — fix-shadow-upsert-varchar25-22001-2026-11-26

## Danh sách Task (Chờ `APPROVE` trước khi thực thi S4)

### Task 1 (F1a + F5a): Tải `character_maximum_length` trong `SchemaAdapter`
- **File đích:**
  - `centralized-data-service/internal/service/shadow/schema_adapter.go` (`ColumnInfo` L32-36, `loadSchemaInSchema` L106-132, `ListColumnsWithType` L1121-1145)
- **Nội dung:**
  - Bổ sung `MaxLength int` vào `ColumnInfo`, đọc `COALESCE(character_maximum_length, 0)` trong `loadSchemaInSchema`.
  - Cập nhật `ListColumnsWithType` trả `"character varying(N)"` / `"character(N)"` khi `character_maximum_length > 0`.
- **Tests / DoD:** Unit test xác minh `ListColumnsWithType` và `loadSchemaInSchema` bảo toàn `(25)` và `(0 -> unbounded)`.

### Task 2 (F1b): Bảo toàn độ dài `(N)` trong `normalizePGType` để Sync Shadow DDL phát hiện drift `VARCHAR(25)` → `VARCHAR(255)` / `VARCHAR`
- **File đích:**
  - `centralized-data-service/internal/handler/shadow/schema_ddl_handler_utils.go` (`normalizePGType` L42-73)
  - `centralized-data-service/internal/handler/shadow/schema_ddl_handler_type_guard_test.go` (bổ sung test table-driven)
- **Nội dung:** Giữ nguyên `(N)` cho `varchar(N)` / `character varying(N)` / `char(N)` / `character(N)` và map `char` → `character` trong `normalizePGType` để `schema_ddl_handler.go:300` chạy `ALTER COLUMN TYPE` khi nới rộng cột.
- **Tests / DoD:** `go test ./internal/handler/shadow/... -count=1` PASS với các case `VARCHAR(25) != VARCHAR(255)`, `VARCHAR(25) != VARCHAR`, `VARCHAR(25) == character varying(25)`, `NUMERIC(18,2) == numeric`.

### Task 3 (F1c): Hiển thị chính xác `VARCHAR(N)` trên CMS Reader & FE `MappingFieldsPage`
- **File đích:**
  - `cdc-cms-service/internal/infra/persistence/shadow/shadow_schema_reader_gorm.go` (`normalizePostgresType` L33-84, `GetColumnsWithTypes` L89-108)
  - `cdc-cms-web/src/pages/MappingFieldsPage.tsx` (`normalizeTypeForDriftComparison` L21-43)
- **Nội dung:** Đọc `COALESCE(character_maximum_length, 0)` trả `"VARCHAR(25)"` / `"CHAR(N)"` khi có độ dài; FE giữ `(N)` trên `VARCHAR(N)` / `CHAR(N)` để thẻ `Data Type Current` bật cảnh báo cam `VARCHAR(25) ⚠️` khi lệch target.
- **Tests / DoD:** Unit test `cdc-cms-service` (`go test ./internal/infra/persistence/shadow/...`) + `npx tsc -b` / `npx vite build` trên `cdc-cms-web` PASS.

### Task 4 (F2): Chặn & cảnh báo cột `VARCHAR(N)` / `CHAR(N)` quá ngắn cho Masking (`hmac` < 64, `aes_gcm` < 128)
- **File đích:**
  - `cdc-cms-service/internal/domain/governance/rule.go` (L130-136)
  - `cdc-cms-service/internal/app/commands/master/update_mapping_rule.go` (L149-151)
  - `cdc-cms-service/internal/api/dto/mapping_rule_dto.go` (L115-121)
- **Nội dung:** Thêm hàm `ValidateMaskingDataType(dataType, maskStrategy string) string` kiểm tra cả kiểu cứng (`IsHardDataType`) lẫn giới hạn độ dài `VARCHAR(N)`/`CHAR(N)` (`N < 64` cho `hmac`, `N < 128` cho `aes_gcm`), áp dụng tại command cập nhật rule và DTO warning.
- **Tests / DoD:** Unit test trên `cdc-cms-service` chứng minh `VARCHAR(25)` bị chặn khi bật `hmac`/`aes_gcm`, trong khi `TEXT`, `VARCHAR`, `VARCHAR(64)` (hmac), `VARCHAR(255)` (aes_gcm) được chấp nhận.

### Task 5 (F3 + F4 + F5b): Sửa fallback `BatchBuffer`, triệt tiêu double/false DLQ và thêm chẩn đoán cột `SQLSTATE 22001` không rò PII
- **File đích:**
  - `centralized-data-service/internal/handler/shadow/batch_buffer_diag.go` (file mới — tách trách nhiệm tránh phình `batch_buffer.go`)
  - `centralized-data-service/internal/handler/shadow/batch_buffer.go` (L632-730)
  - `centralized-data-service/internal/handler/shadow/batch_buffer_dlq.go` (L22-60)
  - `centralized-data-service/internal/handler/shadow/batch_buffer_event_date.go` (L42-73)
  - `centralized-data-service/internal/handler/shadow/batch_buffer_utils.go` (`classifyError` L94-109)
- **Nội dung:**
  - (F3) Đổi điều kiện escalate ở `batch_buffer.go:721` từ `chunkWritten == 0` sang `len(successfulRecords) == 0 && failedCount > 0` để không báo lỗi giả khi các dòng hợp lệ bị OCC no-op (`RowsAffected == 0`) và poison pill đã vào DLQ.
  - (F4) Bảo toàn `written` + `results` khi gặp lỗi permanent (`!isRetryableDBError`) qua `batchUpsertWithRetry`, đánh dấu `StatusFailed` cho các chunk chưa chạy, và chỉ gọi `evacuateFailedChunkToDLQ` cho bản ghi `StatusFailed` (không ghi trùng `StatusDLQ` và không DLQ nhầm `StatusPersisted`). Bổ sung `SQLSTATE 22001 -> "value_too_long"` trong `classifyError`.
  - (F5b) Khi bắt gặp `SQLSTATE 22001`, chạy `diagnoseValueTooLong(schema, schemaName, tableName, effectivePK, r)` tính `utf8.RuneCountInString` đối chiếu `ColumnInfo.MaxLength` (chỉ in tên bảng, tên cột, `actual`, `max` — tuyệt đối không in giá trị thô).
- **Tests / DoD:**
  - Unit + PostgreSQL integration test thật (trên `gpay-postgres-shadow` bảng tạm test) tái hiện Red → Green cho cả 3 kịch bản: (1) OCC no-op + 1 poison pill `22001` không abort batch; (2) 100% chunk lỗi `22001` trả lỗi rõ tên bảng + cột + không double-DLQ; (3) nhiều chunk trong 1 flush không DLQ nhầm chunk đã commit.
  - Chạy `go build ./...`, `go vet ./...`, `go test ./... -count=1` theo `.agent-project.json` qua `evidence_run.py`.
