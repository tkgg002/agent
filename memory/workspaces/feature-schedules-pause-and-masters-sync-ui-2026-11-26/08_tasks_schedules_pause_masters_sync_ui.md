# Task Checklist — Quản lý Pause/Resume tại `/schedules` & Fix UI cột Sync `/masters` (Tier T2)

## Phase 1: Điều tra & Thiết kế (Propose-Only — Chờ User APPROVE)

- [x] **T1 (S2 Investigate — Frontend Routing & UI Layout):**
  - Đọc router (`App.tsx:216,219`) xác minh `/masters` → `MasterRegistry`, `/schedules` → `TransmuteSchedules` (`L036`).
  - Đọc toàn bộ `TransmuteSchedules.tsx` (564 dòng): chưa có UI quản lý Pause/Resume/Cancel, cột `Progress` hardcode `percent={0}` khi `last_status === 'running'`, nút `Run now` chưa guard `USER_PAUSED`/`RUNNING` và chưa theo dõi `activeJobId`.
  - Đọc `MasterRegistry.tsx:750-972`, `MasterGroupedCollapse.tsx:384`, `TransmuteJobStatus.tsx:246-389`: nguyên nhân gốc bóp nhỏ số lượng record là cột `Sync` chỉ `width: 110` (`scroll={{ x: 1100 }}`) và `TransmuteJobStatus` nhồi chung `rowsLabel` + 2 nút (`Pause`/`Cancel` hoặc `Resume`/`Cancel`) trên 1 dòng flex ngang.
- [x] **T2 (S2 Investigate — Backend `/api/v1/schedules`):**
  - Đọc `list_transmute_schedules.go` & `transmute_schedule_read_repo_gorm.go`: `ListSchedules` chưa `LEFT JOIN LATERAL` bảng `cdc_system.transmute_jobs` nên FE không biết job hiện tại là `USER_PAUSED`, tiến độ bao nhiêu `%`, hay bao nhiêu rows đã xử lý.
- [x] **T3 (S2.5 Pre-Plan Critique — DG0):**
  - Phản biện ngược mọi giả định với `REF: file:line` thật; chạy `laya_gate.py run --stage dg0` đạt `PASS` (`06_laya_summary_dg0_20261126T111146.json`).
- [x] **T4 (S3 Solution + Code Demo + DG1/DG2):**
  - Đã lập duy nhất 1 phương án tối ưu nhất kèm Code Demo tại `09_tasks_solution_schedules_pause_masters_sync_ui.md`, chuẩn bị chạy `DG1+DG2` và trình lên chat chờ `APPROVE`.

## Phase 2: Thực thi & Kiểm định (CHỈ chạy sau khi User gửi `APPROVE`)

- [x] **T5 (Skipped per User scope narrowing):**
  - User chỉ yêu cầu triển khai phần Frontend `cdc-cms-web` tại `/schedules` (bỏ qua backend & `MasterRegistry.tsx`/`MasterGroupedCollapse.tsx` vì User đã tự sửa `/masters`). `TransmuteSchedules.tsx` tái sử dụng trực tiếp 9 trường `last_transmute_*` từ query `GET /api/v1/masters` sẵn có (không cần restart backend).
- [x] **T6 (S4 Execute — Frontend `cdc-cms-web` `/schedules`):**
  - Đã tạo restore-point cục bộ `TransmuteSchedules.tsx`, tích hợp `<TransmuteJobStatus />` (Pause / Resume / Cancel & live progress), đồng bộ `Last run` / `Rows Processed` / badge `USER_PAUSED`, guard nút `Run now`, theo dõi `activeTransmuteJobs`, thêm `scroll={{ x: 1480 }}`, xóa sạch `any`.
- [x] **T7 (S5 Adversarial Audit & S6 Close):**
  - Đã chạy `tsc -b --noEmit` (`EV-20261126T112111-eeb7`), `eslint src/pages/TransmuteSchedules.tsx` (`EV-20261126T112116-7d43`), `npm run build` (`EV-20261126T112048-ff54`), soát line-by-line `git diff`, qua `DG3` trên VegaML `:8222` (`06_laya_summary_dg3_20261126T112228.json`, 3/3 `ACCEPT`), lưu `audit_report_schedules_pause_masters_sync_ui.md`, append `DONE` vào `05_progress`.
