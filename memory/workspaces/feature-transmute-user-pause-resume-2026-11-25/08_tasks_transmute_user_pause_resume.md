# Task Checklist — User Pause / Resume thực thụ cho Transmute (Tier T2)

## Phase 1: Điều tra & Thiết kế (Propose-Only — Chờ User APPROVE)

- [x] **T1 (S2 Investigate — Reference Pattern & DDL Inventory):**
  - Đọc luồng Pause/Resume hiện có của Snapshot (`cdc-cms-service`, `centralized-data-service`, `cdc-cms-web`) để khớp 100% Project DNA.
  - Quét toàn bộ file SQL/migration chứa `transmute_jobs` across cả 2 backend repos để đảm bảo DDL parity (`L111`).
- [x] **T2 (S2 Investigate — End-to-End Transmute Lifecycle):**
  - Đọc chi tiết `cdc-cms-service`: `transmute_job_repo.go`, `master_transmute_job_handler.go`, `router.go`, `stuck_job_reaper.go`, `system_health_queries.go`, `transmute_run.go`, `nats_monitor_governance.go`, và tất cả caller đọc `transmute_jobs`.
  - Đọc chi tiết `centralized-data-service`: `server_setup.go`, `transmute_handler.go`, `transmute_handler_lifecycle.go`, `transmuter.go` (bao gồm `syncUpdatedShadowRowsBeforeCursor`, `finishTransmuteJob`, multi-shadow), `transmute_scheduler.go`, `transmute_job_repo.go`.
  - Đọc chi tiết `cdc-cms-web`: `MasterRegistry.tsx`, `SystemHealthPanels.tsx`, `TransmuteSchedules.tsx`, `MasterGroupedCollapse.tsx`, và mọi chỗ hiển thị status/nút bấm transmute job.
- [x] **T3 (S2.5 Pre-Plan Critique — DG0):**
  - Phản biện ngược mọi giả định thiết kế (trạng thái DB, race condition, multi-worker, `run_type=full` resume, schedule `last_status`, reaper, DDL bootstrap) với `REF: file:line` thật; chạy `laya_gate.py run --stage dg0` đạt `PASS`.
- [x] **T4 (S3 Solution + Code Demo + DG1/DG2):**
  - Lập duy nhất 1 phương án tối ưu nhất kèm Code Demo chi tiết tại `09_tasks_solution_transmute_user_pause_resume.md`.
  - Chạy `laya_gate.py run --stage dg1` (gộp claims `S-*` + `D-*`) đạt `PASS`; trình bày Code Demo lên chat và **DỪNG CHỜ USER `APPROVE`**.

## Phase 2: Thực thi & Kiểm định (CHỈ chạy sau khi User gửi `APPROVE`)

- [x] **T5 (S4 Execute — DB Migration & Backend `cdc-cms-service`):**
  - Restore-point cục bộ, bổ sung migration `106_add_user_pause_to_transmute_jobs.sql` (đã áp lên `gpay-postgres-cdc/cdc_dw`), mở rộng `TransmuteJobRepo`, handler `PauseTransmute` / `ResumeTransmute`, router, `run_now` guard 409, reaper, system health, list_masters, và real Postgres rollback-tx tests.
- [x] **T6 (S4 Execute — Worker `centralized-data-service`):**
  - Restore-point cục bộ, mở rộng `TransmuteJobRepo`, subscribe `cdc.cmd.transmute-pause`, cập nhật `TransmuteHandler` / `Transmuter` (`checkInterrupt`, `WithPauseSignal`, multi-shadow catch-up) / `TransmuteScheduler`, unit + real Postgres rollback-tx tests.
- [x] **T7 (S4 Execute — Frontend `cdc-cms-web`):**
  - Restore-point cục bộ, tách `src/components/master/TransmuteJobStatus.tsx`, cập nhật `MasterRegistry.tsx`, `SystemHealthPanels.tsx`, `MasterGroupedCollapse.tsx`, chạy `tsc -b --noEmit`, `eslint` (touched files), và `npm run build`.
- [x] **T8 (S5 Final Adversarial Audit & S6 Close):**
  - Self-healing 3 lỗi phát hiện trong S5, chạy toàn bộ checks/tests qua `evidence_run.py`, chạy `laya_gate.py --stage dg3` đạt `PASS` (5/5 `ACCEPT`), lập `audit_report_transmute_user_pause_resume.md`, append `DONE` vào `05_progress`, chạy `verify_governance.py` đạt `PASSED`.

## Phase 3: QC Remediation (`QC-F1`..`QC-F7` — APPROVED kèm 3 lưu ý bổ sung)

- [x] **T9 (S4 — `cdc-cms-service` QC-F1, QC-F4, QC-F7 & `[cursor_init=1]` Sanitizer):**
  - Rà soát đủ mọi caller `CreateWithBindingID` (`run_now.go:120`, `Create` wrapper `transmute_job_repo.go:95`) và truyền `runType` để chuẩn hóa `[run_type=full]` ngay lúc tạo job `PENDING` (`L068`).
  - Thêm `"[cursor_init="` vào `technicalCheckpointTagList` (`StripJobCheckpointTags`) để đảm bảo tag nội bộ không bao giờ lọt ra UI (`ListEnriched`, `SystemHealth`, `GetByID`, `GetLatestBy*`).
  - Bổ sung `FindBlockingJobForRunNow` (chặn `USER_PAUSED`, `pause_requested=true`, fresh `PENDING/RUNNING <45s`, và legacy `master_binding_id IS NULL`) + `TransmuteJobAlreadyRunningError` -> HTTP `409 transmute_job_already_running`.
  - Cập nhật `RequestResume` ưu tiên khớp `last_trace_id` trước khi fallback `master_binding_id` (`QC-F7` — hỗ trợ cả `cron` lẫn `immediate`).
- [x] **T10 (S4 — `centralized-data-service` QC-F1 Worker-side & QC-F3 Cursor Init Tag):**
  - Thêm helper `HasCursorInitTag` & `WithCursorInitTag` trong `transmute_job_repo.go`, bảo toàn `[cursor_init=1]` trong orphan auto-resume (`transmute_handler_lifecycle.go:147-149`).
  - Thêm `resolveResumeCheckpointState` (`transmuter_lifecycle.go:31-62`) và áp dụng vào `transmuter.go`: nhánh early-exit `USER_PAUSED` giữ `FormatTransmuteCheckpointNote(..., runType)` khi `existingJob.ErrorMessage == ""`; Full Sync chỉ set `isResumedJob = true` khi `existingJob.RowsAffected > 0 || HasCursorInitTag(...)`, và gắn `[cursor_init=1]` ngay sau khi reset `sync_runtime_state.last_cursor_json` về `{"last_gpay_id":0}`.
- [x] **T11 (S4 — `cdc-cms-web` QC-F2, QC-F6 & 409 `transmute_job_already_running`):**
  - `TransmuteJobStatus.tsx`: thêm `prev === 'USER_PAUSED'` vào nhánh `CANCELLED` (`QC-F2`); set `prevStatusRef.current = 'USER_PAUSED'` trước `fetchStatus()` trong `handlePause` và guard double GET trong `handleResume` (`QC-F6`).
  - `apiError.ts` & `MasterRegistry.tsx`: map thân thiện tiếng Việt (`APP_ERROR_HUMAN`) cho `transmute_job_already_running`, `transmute_job_user_paused`, `job_not_pausable`, `job_not_resumable`, đồng thời invalidate `['master-registry']` & `['transmute-schedules']` khi gặp HTTP `409` ở `syncMut.onError`.
- [x] **T12 (S4/S5 — QC-F5 Real Postgres/Concurrency/Unit Tests + Final Adversarial Audit & DG3):**
  - Đã bổ sung & chạy pass thực tế toàn bộ 5 khoảng trống QC-F5: 2 goroutine đồng thời `RequestResume` OCC (`TestTransmuteJobRepo_RequestResume_ConcurrentGoroutines_RealPostgres`), `QC-F1`/`QC-F4`/`QC-F7` (`TestTransmuteJobRepo_QCF1_QCF4_QCF7_RealPostgres`), `stuck_job_reaper` (`TestStuckJobReaper_TransmuteUserPause_RealPostgres`), `RunNow` HTTP `409` & `202` (`TestTransmuteScheduleHandler_RunNow_409ConflictsAndFullSyncPersist_RealPostgres`), `ListEnriched` (`TestMasterReadRepoGorm_ListEnriched_PauseFieldsAndCursorInitSanitize_RealPostgres`), `SystemHealth` (`TestSystemHealthQueries_ActiveTransmutes_UserPausedAndSanitize_RealPostgres`), và worker (`TestResolveResumeCheckpointState_QCF1_QCF3`, `TestChunkBoundaryPauseLoop_WithPauseSignal_RealPostgres`).
  - Hoàn tất toàn bộ `evidence_run.py` + `DG3` + `audit_report_qc_remediation_2026_11_26.md` + `verify_governance.py`.
- [x] **T13 (S5 H7 Self-Healing — `TransmuteJobStatus.tsx` `prevStatusRef` sync on prop update):**
  - Đã đồng bộ `prevStatusRef.current = initialStatus.toUpperCase()` khi `!job && initialStatus` cập nhật từ React Query refetch; kiểm tra `git diff` cuối, re-run `tsc` / `eslint` / `npm run build` qua `evidence_run.py` và `DG3`.
