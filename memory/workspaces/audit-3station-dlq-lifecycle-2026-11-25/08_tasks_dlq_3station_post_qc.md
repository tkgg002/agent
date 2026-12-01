# 08_tasks_dlq_3station_post_qc.md

## Danh sách Task Vá Gói 3 (`QC-01` .. `QC-12`) — Đã Hoàn tất (`2026-11-26`)

- [x] **QC-T1 — Gom tầng Repository & Dọn Dead Package (`QC-05b, QC-06a, QC-06d, QC-09`):**
  - Files: `centralized-data-service/internal/repository/shadow/failed_sync_log_repo.go`, `internal/repository/master/master_binding_repo.go`, xóa `internal/handler/dlq/dlq_handler.go` & `dlq_state_machine.go`.
  - DoD: Toàn bộ SQL `failed_sync_logs` nằm gọn trong `FailedSyncLogRepo`; `CreateMasterPoisonPillDeduped` có advisory xact lock + 72h pruning; `ListPending` giữ nguyên `INV-1`; `GetShadowScopeByMasterBindingID` giải mã đúng `(shadow_schema, shadow_table)`.
- [x] **QC-T2 — Chống Double-Masking & Bổ sung `SourceDB`/`SourceTable` (`QC-04, QC-06c`):**
  - Files: `centralized-data-service/internal/model/shadow/cdc_event.go`, `internal/handler/shadow/event_handler.go`, `internal/service/governance/masking_service.go`, `internal/service/shadow/dynamic_mapper.go`.
  - DoD: `EncryptValue` idempotent với tiền tố `aesv1:`; `DynamicMapper.MapDataPreMasked` không mask chồng; `UpsertRecord` mang đủ `SourceDB` & `SourceTable`.
- [x] **QC-T3 — Vá 4 Nhánh Ghi DLQ & Tuân thủ `CP-1` (`QC-02b, QC-06a/b/c, QC-08, QC-09`):**
  - Files: `centralized-data-service/internal/handler/master/transmute_poison_pill_dlq.go`, `internal/handler/shadow/dlq_helper.go`, `internal/handler/shadow/kafka_consumer.go`, `internal/handler/shadow/batch_buffer_dlq.go`, `internal/handler/shadow/batch_buffer_logs.go`.
  - DoD: Xóa `_ = mb`; xóa `routes[0]` hỗ trợ 1→N shadow fan-out; bỏ `msg.Time` giả; ghi `"record_id"` trong `kafka_consumer`; điền `SourceDB`/`SourceTable`; dùng `FailedSyncLogRepo`.
- [x] **QC-T4 — Vá Lõi Thực thi `DLQExecutor`, `DLQWorker`, `SysOpsHandler` & `server_setup.go` (`QC-01, QC-03, QC-04, QC-05a/b, QC-09`):**
  - Files: `centralized-data-service/internal/service/recon/dlq_executor.go`, `dlq_executor_helpers.go`, `dlq_worker.go`, `internal/handler/recon/recon_sysops_handler.go`, `internal/server/server_setup.go`.
  - DoD: Nhánh `op='d'` chạy soft-delete + OCC + `IsDelete: true`; `resolveShadowDB` trả lỗi khi custom `connKey` lỗi; bỏ fallback mất `shadow_schema`; `DLQWorker` có per-row timeout `< ClaimLease`, reaper `dead_letter`, `refreshStuckGauge` 30d; `HandleRetryFailed` guard `resolved`, gia hạn lease `5m`, `MarkManualRetryFailure` atomic SQL.
- [x] **QC-T5 — Vá `GetDailyFlow` & CMS `RetryFailedLog` (`QC-02, QC-05c`):**
  - Files: `cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go`, `internal/api/recon/reconciliation_handler_retry.go`.
  - DoD: `coalescedPhysicalMatch` dùng `>=`; `dlq_daily` chỉ union `transmute_poison_pill` + ràng buộc `fs_res.day_str = e.day_str`; `markCtx`/`revCtx` dùng `idemKey = ""` và không nuốt `revErr`.
- [x] **QC-T6 — Vá UI `DataIntegrity.tsx` & Sạch ESLint (`QC-07`):**
  - Files: `cdc-cms-web/src/pages/DataIntegrity.tsx`.
  - DoD: KPI `Lỗi đồng bộ` tách riêng dùng `unresolvedFailed`; hiển thị `last_error || error_message`; `eslint` & `tsc -b && vite build` đạt 0 lỗi / 0 cảnh báo.
- [x] **QC-T7 — Bổ sung Integration Test Thật & Nghiệm thu Cuối (`QC-11, QC-12`):**
  - Files: `centralized-data-service/test/internal/service/dlq_v2_postgres_integration_test.go`, `internal/handler/shadow/dlq_write_paths_v2_test.go`, `cdc-cms-service/internal/infra/persistence/system/activity_log_dlq_v2_test.go`, `internal/api/recon/reconciliation_handler_dlq_v2_test.go`.
  - DoD: Phủ `op='d'`, `DynamicMapper` + AES/HMAC, lỗi `resolveShadowDB`, `CP-1` 1→N, `5407 > 5405`, lỗi `kafka-consumer` + cross-day, `Idempotency-Key` replay; chạy đủ `go vet`/`go test`/`tsc`/`vite build`/`eslint` qua `evidence_run.py` + `DG3` + `verify_governance.py --stage S6`.
- [ ] **Lưu ý tách phạm vi (`QC-10` — Tách task UX riêng):** Tính năng `Bulk Retry` & `Resolve/Ignore` trên UI CMS được ghi nhận tách sang task UX riêng sau khi chốt ổn định lõi DLQ.
