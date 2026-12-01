# Task Checklist — Sửa lỗi Transmute Pause/Resume `71 / 36` & dừng sớm trên `payment_bills` (#46) (Tier T2)

## Phase 1: Điều tra Root Cause & Thiết kế (Propose-Only — Chờ User APPROVE)

- [x] **T1 (S2 Investigate — Runtime DB Forensics Read-Only):**
  - Truy vấn Read-Only `cdc_dw`: `transmute_jobs` (binding `#46` & trace `d74a1c26%`), `transmute_schedule`, `sync_runtime_state`, `master_binding #46`, `cdc_activity_log`, và đếm số dòng thật trên bảng shadow `shadow_traitestpbs.payment_bills` (67,704 rows, `_gpay_id` max `119294272443777027`, tồn tại `119293525803139122` nhưng không có `119293525803139120`) + bảng master `master_payment_bill_service.payment_bills` (67,704 rows).
- [x] **T2 (S2 Investigate — Code Trace):**
  - Truy vết từng dòng code tại `transmuter.go`, `transmuter_lifecycle.go`, `transmute_handler.go`, `transmute_job_repo.go`, `list_transmute_schedules.go`, `TransmuteSchedules.tsx`: phát hiện 5 root causes liên đới (`RC1`..`RC5`).
- [x] **T3 (S2.5 Pre-Plan Critique — DG0):**
  - Xác minh mọi giả thuyết root cause bằng bằng chứng vật lý DB + `file:line`; chạy `laya_gate.py run --stage dg0` + resolve `C-REALITY-3`/`C-REALITY-4` đạt `PASS` (`06_laya_summary_dg0_20261126T114313.json`).
- [x] **T4 (S3 Solution + Code Demo + DG1/DG2):**
  - Đã lập duy nhất 1 phương án sửa gốc rễ (`RC1`..`RC5`) kèm Code Demo vào `09_tasks_solution_transmute_pause_resume_count_bug.md`, qua `DG1+DG2 PASS` (`06_laya_summary_dg1_20261126T114618.json`), trình lên chat chờ User `APPROVE`.

## Phase 2: Thực thi & Kiểm định (CHỈ chạy sau khi User gửi `APPROVE`)

- [x] **T5 (S4 Execute — Reproduce Red → Fix → Green):**
  - Đã tạo restore-point cục bộ, chạy tái hiện Red (`71 / 36` và tag `[init_cursor=]`/`[upd_cursor=]` chưa strip), vá dứt điểm `RC1`..`RC5` + S5 self-healing crash-safety cho Phase-2 `[upd_cursor=]`, và verify Green full-loop trên Postgres local thật + build/lint 3 repo (`EV-20261126T120111-d9f8`, `EV-20261126T120121-d247`, `EV-20261126T115945-1d5d`, `EV-20261126T115952-5e49`, `EV-20261126T115743-d492`, `EV-20261126T115748-e2f0`, `EV-20261126T115749-e316`).
- [x] **T6 (S5 Adversarial Audit & S6 Close):**
  - Đã soát `git diff` + `wc -l` từng file, phát hiện và tự vá lỗ hổng crash-safety Phase 2 (`S5→S4→S5`), quét bảo mật (0 secret/PII), chạy `evidence_run.py` + `DG3 PASS` (`06_laya_summary_dg3_20261126T120315.json`), lập `audit_report_transmute_pause_resume_count_bug.md`, ghi bài học toàn cục + đồng bộ `INDEX.md`, append `DONE` vào `05_progress`, chạy `verify_governance.py` đạt `PASSED`.
- [x] **T7 (S5 Self-Healing H7 Pass #1 — Tooltip Consistency trên `TransmuteSchedules.tsx`):**
  - Đã xuất `denom` & `isCumulative` từ `parseLastStats` để tooltip fallback tiến độ hiển thị `rowsProcessed / denom` và tooltip `Rows Processed` tách rõ tổng cộng dồn vs đoạn cuối; verify `EV-20261126T121025-2ba0`, `EV-20261126T121029-6dc3`, `EV-20261126T121031-2060` + `git diff` thật + `DG3 PASS` (`06_laya_summary_dg3_20261126T121121.json`).
