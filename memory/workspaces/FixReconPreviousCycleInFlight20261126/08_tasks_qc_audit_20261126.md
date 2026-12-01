---
tier: T2
suffix: qc_audit_20261126
parent_suffix: recon_in_flight
status: DONE
---

# 08. Tasks — QC Audit gắt gao & Kế hoạch khắc phục (`qc_audit_20261126`)

- [x] **Q1 (Line-by-Line Diff & Plan Parity Audit):** Đọc verbatim `09_tasks_solution_recon_in_flight.md` và toàn bộ diff thực tế, kiểm tra mọi caller của `GetMasterAgent` & `GetMasterDB`, kiểm tra `pgx/v5/pgconn/pgconn.go` & `database/sql/sql.go`.
- [x] **Q2 (Anti-Lie & Anti-Speculation Audit):** Rà soát mọi khẳng định trong `audit_report_recon_in_flight.md` và phản hồi trước; bổ sung `DG3 Mode B` cho `recon_smoke.go` bị sót và chạy bù test cho các caller package còn thiếu.
- [x] **Q3 (DG3 Verification of Audit Findings):** Chạy `laya_gate.py run --stage dg3` xác nhận các phát hiện `QC-F1`..`QC-F5` (`06_laya_summary_dg3_20261126T134636.json`).
- [x] **Q4 (Propose-Only Deliverables):** Lưu `09_tasks_solution_qc_audit_20261126.md` + `audit_report_qc_audit_20261126.md` (chờ User `APPROVE` mới sửa `QC-F1`, `QC-F2`, `QC-F4`, `QC-F6` sau khi chốt đồng bộ `QC-F3`).
- [x] **Q5 (S4 Execute `QC-F1`, `QC-F2`, `QC-F4`, `QC-F6` + Đồng bộ `QC-F3`):** Sau `APPROVE` & `DG1+DG2 PASS` (`06_laya_summary_dg1_20261126T141734.json`), triển khai sạch `finishRun` detached context (`recon_engine_run.go`), gỡ silent fallback tại toàn bộ 7 caller (`recon_stream_bucket_engine.go`, `recon_smoke.go`, `recon_tier_b.go`), tách `resolveMasterAgentsForRefs` (`ctx.Err()` + dedup), sửa `hasSQLQueryParam` boundary cho MySQL DSN (`connection_manager_sql_masters.go`), xóa dead `handleError`, bảo toàn hoàn toàn kết quả của phiên song song `conn_mgr_lock_free`.
- [x] **Q6 (Unit, Concurrency, Stalled-TCP & Timeout-Branch Tests):** Bổ sung 6 bài test mới (`TestReconCore_FinishRun_DetachedCtxSucceedsWhenCallerCanceled`, `TestReconCore_AllSegmentBCallers_NoFallbackToDefaultMaster`, `TestReconCore_ResolveMasterAgentsForRefs_ShortCircuitsOnExpiredCtxAndDedupes`, `TestNormalizeMasterSQLDSN_MySQLNativeTimeoutAndReadTimeoutBoundary`, `TestConnectionManager_GetMasterDB_StalledTCPAbortsAtConnectTimeout`, `TestReconcileJob_TimedOutLogsErrorAndReleasesInFlightLock`).
- [x] **Q7 (S5 Self-Healing, Full EV Suite & DG3 Mode A/B):** Tự bắt & vá flake PG StartupMessage trong test dedup; chạy đủ 6 biên lai hậu sửa cuối (`EV-20261126T145220-9bc7`, `EV-20261126T145228-c774`, `EV-20261126T145229-f433`, `EV-20261126T145249-b959`, `EV-20261126T145255-30aa`, `EV-20261126T145301-b8ed`), `DG3` Mode A (`06_laya_summary_dg3_20261126T145357.json`) & Mode B đủ 8 file (`06_laya_summary_dg3review_20261126T145444.json`), `SECURITY_SCAN_CLEAN`.
- [x] **Q8 (S6 Close):** Lưu báo cáo hợp nhất `audit_report_qc_fix_20261126.md`, append `DONE` vào `05_progress_recon_in_flight.md`, kiểm tra `verify_governance.py`.
