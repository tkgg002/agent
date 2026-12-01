# Requirements: Thiết kế & bổ sung tính năng User Pause / Resume thực thụ cho Transmute

tier: T2
mode: design-propose-only
workspace: feature-transmute-user-pause-resume-2026-11-25
suffix: transmute_user_pause_resume
created_at: 2026-11-25T17:15:00+07:00

## 1. Yêu cầu của User
- Yêu cầu nguyên văn: `"đề xuất thiết kế & bổ sung tính năng User Pause / Resume thực thụ cho Transmute"`
- Phạm vi (3 repos trong `/Users/trainguyen/Documents/work/data-hub`):
  - `cdc-cms-service` (DB migrations + persistence repo + HTTP API + stuck_job_reaper + system health + schedule/run-now guard)
  - `centralized-data-service` (transmute job repo + NATS command subscription + TransmuteHandler + Transmuter chunk loop + TransmuteScheduler guard + bootstrap SQL DDL parity)
  - `cdc-cms-web` (MasterRegistry UI nút Pause/Resume + trạng thái hiển thị, SystemHealthPanels, TransmuteSchedules nếu liên quan)
- Yêu cầu chức năng cốt lõi:
  - **R1 (User Pause thực thụ):** Người dùng có thể bấm Pause trên một job Transmute đang `PENDING` hoặc `RUNNING` (theo `master_table` hoặc `master_binding_id`); worker dừng sạch tại ranh giới chunk (không làm mất/hỏng dữ liệu đang ghi, bảo toàn checkpoint `last_gpay_id` và `rows_affected`, `total_rows`, `run_type`).
  - **R2 (Cách ly tuyệt đối khỏi Auto-Resume 30s & Reaper):** Job bị người dùng chủ động Pause **TUYỆT ĐỐI KHÔNG** bị `ClaimRecoverableJobs` (vòng lặp 30s của worker) tự động chạy lại, và **KHÔNG** bị `stuck_job_reaper` đánh `FAILED` hay ghi đè trạng thái; đồng thời giữ nguyên cơ chế `PAUSED` auto-resume khi worker graceful shutdown / mất heartbeat.
  - **R3 (User Resume thực thụ):** Người dùng có thể bấm Resume trên job đang ở trạng thái user-paused để worker tiếp tục chạy đúng `job_id` đó (kế thừa `rows_affected`, `total_rows`, `run_type` kể cả `[run_type=full]` mà không reset cursor về `0`, tiếp tục từ `sync_runtime_state.last_cursor_json`).
  - **R4 (Tương tác an toàn với Cancel / RunNow / Cron / Concurrency):**
    - Job đang user-paused vẫn có thể bấm **Cancel** để hủy hẳn (và giải phóng `transmute_schedule.last_status` nếu đang `running`/`paused`).
    - Ngăn race condition giữa: (a) User Pause vs Graceful Shutdown (`t.IsStopping()`), (b) User Pause vs User Cancel, (c) User Resume đúp (double-click / 2 request song song), (d) Cron `TransmuteScheduler` hoặc `RunNow` mới chen vào cùng `master_table`/`master_binding_id` khi đang có job user-paused hoặc đang chạy.
    - Hỗ trợ cả single-shadow loop lẫn các nhánh transmute còn lại (`syncUpdatedShadowRowsBeforeCursor`, multi-shadow nếu có).
  - **R5 (Backward-Compatible & DDL Parity):** Migration schema an toàn (zero-downtime `ADD COLUMN IF NOT EXISTS` / trạng thái rõ ràng), đồng bộ đầy đủ giữa `cdc-cms-service/migrations/` và `centralized-data-service/deployments/sql/` (bootstrap v2).

## 2. Ràng buộc Thực thi (Technical Constraints từ S0 Boot)
- **Propose-Only (Rule #1A, #13):** Trong giai đoạn thiết kế này, **CẤM** sửa bất kỳ file source code nào; trình bày **ĐÚNG 1 PHƯƠNG ÁN TỐI ƯU NHẤT** kèm **Code Demo** trong `09_tasks_solution_transmute_user_pause_resume.md`, qua `DG0` + `DG1/DG2`, rồi **DỪNG CHỜ USER `APPROVE`**.
- **DDL Parity & OCC Guard (`L111`):** Mọi thay đổi DDL bảng `cdc_system.transmute_jobs` phải đồng bộ trên cả migration lẫn bootstrap SQL; các chuyển trạng thái DB phải dùng điều kiện nguyên tử (`WHERE status = ...`) chống race condition.
- **No Destructive Broker Ops (`L090`) & Shared Chokepoint (`L087`):** Không tác động tới luồng NATS JetStream realtime `cdc.cmd.transmute-shadow` (post-ingest realtime vẫn điều khiển qua `is_enabled` của schedule, tách biệt với batch job user-pause).
- **Zero-Speculation & Pre-Plan Critique (`DG0`):** Kiểm tra toàn bộ mã nguồn thực tế trước khi thiết kế; mọi giả định và tham chiếu API/field phải gắn `REF: file:line` thật.
