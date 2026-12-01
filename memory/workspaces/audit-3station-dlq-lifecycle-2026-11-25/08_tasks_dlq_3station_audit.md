# 08_tasks_dlq_3station_audit.md

## Danh sách Task Audit (Propose-Only)

- [x] **T1 — Truy vết UI & API dựng bảng "Thống kê đối soát 3 trạm & DLQ theo ngày":**
  - Context: `ReconDailyFlowModal.tsx:59-294`, `activity_log_read_repo_gorm.go:166-439`.
  - DoD: Đã xác định chính xác công thức tính của từng cột và phát hiện `F1a`, `F1b`, `F2`.
- [x] **T2 — Truy vết toàn trình Vòng đời DLQ, DDL vật lý & Cơ chế Retry (`centralized-data-service`):**
  - Context: `010_partitioning.sql:27-50`, `dlq_state_machine.go:89-320`, `dlq_worker.go:155-374`, `transmute_poison_pill_split.go:22-69`, `schema_adapter.go:345-404, 745-794`.
  - DoD: Đã lập bản đồ 4 luồng DLQ, phát hiện `F3`, `F4` và hậu kiểm vòng 2 phát hiện thêm `F7` (nhầm Control-Plane DB & `cdc_table_registry` cũ), `F8` (`operation VARCHAR(10)` & thiếu cột `shadow_schema`/`source_ts_ms`/`event_date`), `F9` (tắt cổng OCC khi `sourceTsMs <= 0`).
- [x] **T3 — Truy vết khả năng Quản trị DLQ trên CMS (`cdc-cms-service` & `cdc-cms-web`):**
  - Context: `DataIntegrity.tsx:96-575`, `reconciliation_handler_retry.go:12-60`, `failed_sync_log_repo_gorm.go:80-96`.
  - DoD: Đã xác định `F5`, `F6` và bổ sung cơ chế CAS Lease + Compensating Rollback khi NATS Dispatch lỗi.
- [x] **T4 — Hậu kiểm Vòng 2 & Cổng Kiểm định DG0 / DG1 / DG2 / DG3 (V2):**
  - Context: Cập nhật `09_tasks_solution_dlq_3station_audit.md` bản V2 khóa kín Lỗi A, Lỗi B và 3 điểm khuyết dữ liệu, chạy lại `laya_gate.py` (`dg1`, `dg3`) và `verify_governance.py --stage S3`.
  - DoD: Tất cả claims V2 qua `laya_gate.py` (`PASS`), dừng chờ lệnh `APPROVE`.

## Danh sách Task Thực thi S4 – S6 (Sau `APPROVE`)

- [x] **T5 — Pre-flight Check & Migration `105_alter_failed_sync_logs_dlq_v2.sql` (`F8`):**
  - Context: `migrations/schema/recon_dlq/105_alter_failed_sync_logs_dlq_v2.sql:1-27`, `internal/model/shadow/failed_sync_log.go:8-38`, `internal/model/recon/failed_sync_log.go:8-38`.
  - DoD: Kiểm tra pre-flight (`total=42918`, `unresolved=1`, `EV-20261125T120451-0b8e`), chạy migration `105` bọc `DO $$ BEGIN ... END $$` (`EV-20261125T120454-610e`), xác nhận `operation VARCHAR(50)`, đủ cột `shadow_schema`, `source_ts_ms`, `event_date`, `master_table`, `master_binding_id` và partial index `idx_fsl_active_lease`.
- [x] **T6 — Lõi thực thi dùng chung `DLQExecutor`, `DLQWorker`, `SysOpsHandler` & 4 nhánh ghi lỗi (`F3, F4, F7, F9`):**
  - Context: `dlq_executor.go:61-478`, `dlq_worker.go:84-308`, `recon_sysops_handler.go:84-169`, `server_setup_dlq.go:24-73`, `server_setup.go:190-550`.
  - DoD: Xóa sạch `DLQStateMachine`/`dlqHandler` chết khỏi `server_setup.go`; dùng chung `DLQExecutor` giữa `DLQWorker` và `SysOpsHandler.HandleRetryFailed`; pass test Postgres thật cho 4 nhánh ghi lỗi (`EV-20261125T120457-884a`, `EV-20261125T120503-e11a`) và race lease / OCC guard / 72h cutoff (`EV-20261125T120507-bb19`).
- [x] **T7 — CMS CAS Lease, Dispatch Rollback, `GetDailyFlow` & UI `FailedSyncLogsTab` (`F1, F2, F5, F6`):**
  - Context: `failed_sync_log_repo_gorm.go:85-210`, `reconciliation_handler_retry.go:20-120`, `activity_log_read_repo_gorm.go:261-469`, `FailedSyncLogsTab.tsx:1-425`, `DataIntegrity.tsx:1-486`.
  - DoD: `MarkRetrying` chạy trước `Dispatch` kèm `RevertFailedLogClaimCommand` khi NATS lỗi (`EV-20261125T120531-2d91`); `GetDailyFlow` loại `execute-heal-b`/`dlq-retry` khỏi Master Stream, gỡ `DRIFT` khi `failed_sync_logs` `resolved`, và bỏ `WARNING` giả khi dòng DB vật lý khớp (`EV-20261125T120535-bb02`); UI build + eslint sạch lỗi (`EV-20261125T120546-30fc`, `EV-20261125T120617-f22a`).
- [x] **T8 — S5 Final Adversarial Audit, Security Gate, DG3 & S6 Governance Close:**
  - Context: `audit_report_dlq_3station_audit.md`, `06_laya_summary_dg3_20261125T120023.json`.
  - DoD: Mọi file sửa/tạo mới `< 600` LOC, `DG3` `PASS` sau lần sửa cuối, `verify_governance.py --stage S6` đạt `PASSED`.
- [x] **T9 — Phương án 1: Dọn sạch Nhóm C & Sửa tối thiểu tại chỗ 4 file gốc (Miễn trừ 600 LOC):**
  - Context: `server_setup.go`, `recon_read_repo_gorm.go`, `useReconStatus.ts`, `DataIntegrity.tsx` (xóa 6 file Nhóm C: `server_setup_http.go`, `server_setup_dlq.go`, `recon_read_failed_logs_gorm.go`, `useReconActivity.ts`, `FailedSyncLogsTab.tsx`, `useFailedSyncLogs.ts`).
  - DoD: Đã xóa 6 file Nhóm C, sửa tối thiểu tại chỗ 4 file gốc, nghiệm thu lại qua `evidence_run.py` (`EV-20261125T132942-d2c0`, `EV-20261125T132959-e229`, `EV-20261125T132947-59c2`, `EV-20261125T132743-5a87`, `EV-20261125T132927-b41e`, `EV-20261125T132908-0688`, `EV-20261125T132909-deff`), `DG3 PASS` (`06_laya_summary_dg3_20261125T133249.json`), cập nhật `audit_report_dlq_3station_audit.md` và sẵn sàng báo cáo `git diff --stat`.
