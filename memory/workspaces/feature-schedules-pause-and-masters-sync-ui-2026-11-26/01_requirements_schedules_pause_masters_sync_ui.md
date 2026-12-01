# Requirements: Quản lý User Pause / Resume / Cancel Transmute tại `/schedules` & Sửa UI cột Sync trên `/masters`

tier: T2
mode: design-propose-only
workspace: feature-schedules-pause-and-masters-sync-ui-2026-11-26
suffix: schedules_pause_masters_sync_ui
created_at: 2026-11-26T11:08:30+07:00

## 1. Yêu cầu của User
- Yêu cầu nguyên văn: `"quản lý thêm ở /schedules . với fix ui /masters cột Sync, cái thông tin số lượng record đang bị bóp quá nhỏ."`
- Hai phần việc chính:
  - **R1 (Quản lý Transmute Job Pause / Resume / Cancel tại `/schedules`):**
    - Kiểm tra chính xác route `/schedules` đang render trang nào (dự kiến `TransmuteSchedules.tsx` hoặc `ActivityManager.tsx` — xác minh qua router thật `L036`).
    - Cho phép operator theo dõi tiến độ job Transmute live (`PENDING`, `RUNNING`, `PAUSED`, `USER_PAUSED`, `COMPLETED`, `FAILED`, `CANCELLED`), hiển thị trạng thái tạm dừng (`USER_PAUSED` / `Pausing...`, `paused_by`, `paused_at`, số lượng record) và thao tác **Pause / Resume / Cancel** trực tiếp trên `/schedules` (tái sử dụng `TransmuteJobStatus` hoặc thống nhất 1 nguồn sự thật với `/masters`, tránh nhân bản logic).
    - Nếu API `GET /api/v1/schedules` chưa trả thông tin job Transmute mới nhất (`last_transmute_job_id`, `last_transmute_status`, `last_transmute_rows`, `last_transmute_total_rows`, `last_transmute_pause_requested`, `last_transmute_paused_at`, `last_transmute_paused_by`, `last_transmute_trace_id`, `last_transmute_error`) thì mở rộng truy vấn SQL + DTO tại `cdc-cms-service` để trang `/schedules` hiển thị ngay không cần bắn N+1 request khi tải bảng.
    - Bảo vệ nút **Run-Now** trên `/schedules`: disable / cảnh báo rõ khi master tương ứng đang có job `USER_PAUSED` hoặc đang chạy, và cập nhật `activeJobId` khi bấm Run-Now để theo dõi tiến độ live + Pause/Cancel ngay.
  - **R2 (Fix UI cột `Sync` trên `/masters` — thông tin số lượng record đang bị bóp quá nhỏ):**
    - Rà soát chính xác độ rộng cột `Sync` trong `MasterRegistry.tsx`, `MasterGroupedCollapse.tsx` và layout bên trong `TransmuteJobStatus.tsx` (CSS flexbox, `width`, `minWidth`, `whiteSpace: 'nowrap'`, `Progress` bar + `rowsLabel`, các tag Realtime/Cron).
    - Sửa bố cục sao cho thông tin số lượng record (`rows_affected / total_rows` hoặc `rows_affected rows`, phần trăm tiến độ, thanh progress và các nút Pause/Resume/Cancel) hiển thị rộng rãi, không bị bóp méo, không cắt chữ / vỡ dòng xấu (`L106` — No Ellipsis trên số liệu quan trọng).

## 2. Ràng buộc Thực thi (Technical Constraints từ S0 Boot)
- **Propose-Only (Rule #1A, #13):** Trong pha thiết kế này **CẤM** sửa bất kỳ file source code nào; chỉ lập 1 phương án tối ưu nhất kèm Code Demo tại `09_tasks_solution_schedules_pause_masters_sync_ui.md`, qua `DG0` + `DG1/DG2`, rồi **DỪNG CHỜ USER `APPROVE`**.
- **Call-Site Tracing (`L036`):** Phải đọc file router (`App.tsx` / routes) để xác minh 100% đường dẫn `/schedules` và `/masters` map tới component và endpoint nào trước khi thiết kế.
- **No Ellipsis & Truthful UI (`L106`) + Full Pipeline Progress (`L027`):** Số liệu record và trạng thái job không bị cắt/bóp nhỏ khó đọc; polling dừng khi `USER_PAUSED` hoặc terminal (`COMPLETED`/`FAILED`/`CANCELLED`).
- **Strict TS/Vite & Single Responsibility (`L103`, `.agent-project.json`):** Không phình to God-file (`MasterRegistry.tsx` / `TransmuteSchedules.tsx`); tái sử dụng `TransmuteJobStatus.tsx`, 0 `any` mới, sạch `tsc -b --noEmit` & `eslint` trên mọi file sửa.
