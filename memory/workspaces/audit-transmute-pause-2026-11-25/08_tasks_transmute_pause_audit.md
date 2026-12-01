# Task Checklist — Kiểm tra chức năng Pause cho Transmute

## Danh sách công việc (Read-Only Audit)

- [x] **T1 — Kiểm tra API Routes & Handlers trên `cdc-cms-service`:**
  - **Context:** `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/router/router.go:254-255,319-320,421-422`, `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/api/master/master_transmute_job_handler.go:40-147`, `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/api/scheduler/transmute_schedule_handler.go:157-181`.
  - **DoD:** Xác nhận rõ danh sách endpoint transmute hiện có (`transmute-job-status`, `transmute-cancel`, `schedules/:id` toggle) và xác nhận không có `transmute-pause`/`transmute-resume`.

- [x] **T2 — Kiểm tra NATS Subjects, Lifecycle & Engine Checkpoint trên `centralized-data-service`:**
  - **Context:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_handler.go:287-288`, `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_handler_lifecycle.go:45-184`, `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter.go:398-492,692-744`, `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/repository/transmute_job_repo.go:245-329`, `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_realtime_gate.go:110-158`.
  - **DoD:** Xác minh điều kiện ghi `PAUSED` (`t.IsStopping()`, reaper timeout), vòng lặp auto-resume 30 giây (`ClaimRecoverableJobs`), và hành vi giữ checkpoint `last_gpay_id` khi `CANCELLED`.

- [x] **T3 — Kiểm tra giao diện UI trên `cdc-cms-web`:**
  - **Context:** `/Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/MasterRegistry.tsx:43-200,1416-1444`, `/Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/SystemHealthPanels.tsx:350-389`.
  - **DoD:** Xác nhận các nút thao tác hiện có cho Transmute đang chạy (`Cancel`, `Chạy ngay (tiếp theo)`, `Full Sync`) và hiển thị tag `PAUSED`.

- [x] **T4 — Chạy Decision Gate DG3 (`laya_gate.py`), ghi `13_analysis_transmute_pause_audit.md` và chạy `verify_governance.py`:**
  - **DoD:** `DG3` hoàn tất có bằng chứng trong workspace, `13_analysis_transmute_pause_audit.md` lưu đủ `file:line`, `05_progress` append `DONE`, `verify_governance.py` trả `PASSED`.
