# Analysis Report: Kiểm tra chức năng Pause cho Transmute đang chạy

- **Workspace:** `audit-transmute-pause-2026-11-25`
- **Tier:** `T1` (`read-only-audit`, không sửa source code)
- **Ngày điều tra:** `2026-11-25`
- **Câu hỏi của User:** `"đang chạy transmute, có chức năng pause chưa"`

---

## 1. Kết luận trực diện

**Chưa có chức năng Pause/Resume chủ động từ phía người dùng** cho Transmute (cả API, NATS lẫn UI hiện chỉ mới hỗ trợ **Cancel**). Trạng thái `PAUSED` đang tồn tại trong bảng `cdc_system.transmute_jobs` là trạng thái nội bộ phục vụ **auto-resume khi worker tắt/mất heartbeat**, và worker sẽ tự động chạy tiếp job `PAUSED` trong vòng tối đa 30 giây.

---

## 2. Các phát hiện đã kiểm chứng (Verified Findings)

| ID | Nội dung phát hiện | Mức độ | Xác thực | Bằng chứng (`REF: file:line`) |
| :--- | :--- | :---: | :---: | :--- |
| **F1** | **API, NATS & UI chỉ có `Cancel`, chưa có `Pause/Resume` cho Transmute** (khác với Snapshot đã có `/v1/snapshot-progress/:id/pause` và `/resume`). | Info | `VERIFIED` | `cdc-cms-service/internal/router/router.go:254-255,319-320,421-422`; `cdc-cms-service/internal/api/master/master_transmute_job_handler.go:102-147`; `centralized-data-service/internal/handler/master/transmute_handler.go:287-288`; `centralized-data-service/internal/handler/master/transmute_handler_lifecycle.go:45-60`; `cdc-cms-web/src/pages/MasterRegistry.tsx:108-166` |
| **F2** | **Trạng thái `PAUSED` chỉ được ghi nội bộ khi graceful shutdown hoặc reaper timeout:** Worker chỉ chuyển job sang `PAUSED` khi `t.IsStopping()` là `true`; `stuck_job_reaper` trên CMS chuyển job mất heartbeat > 10 phút sang `PAUSED`. | Info | `VERIFIED` | `centralized-data-service/internal/service/master/transmuter.go:483-492,501-505,553-557,583-588,716-720,733-737`; `centralized-data-service/internal/handler/master/transmute_handler_lifecycle.go:149-166`; `cdc-cms-service/internal/infra/messaging/stuck_job_reaper.go:135-155` |
| **F3** | **Worker tự động resume mọi job `PAUSED` mỗi 30 giây:** Vòng lặp `recoverOrphanedTransmuteJobs` gọi `ClaimRecoverableJobs` lấy các bản ghi `cancel_requested = false AND status = 'PAUSED'` và tái phát lệnh `cdc.cmd.transmute`. | Info | `VERIFIED` | `centralized-data-service/internal/handler/master/transmute_handler_lifecycle.go:62-147`; `centralized-data-service/internal/repository/transmute_job_repo.go:300-328`; UI hiển thị tag vàng tại `cdc-cms-web/src/pages/SystemHealthPanels.tsx:370-384` |
| **F4** | **Cancel giữ nguyên checkpoint `last_gpay_id`:** Mỗi chunk không lỗi (`batchRes.lastErr == nil`) đều lưu `{"last_gpay_id": ...}` vào `sync_runtime_state.last_cursor_json`; chỉ reset `{}` khi Full Sync hoàn tất 100%. Khi chạy lại bằng **Chạy ngay (tiếp theo)** (`run_type != "full"`), worker đọc lại `last_gpay_id` để chạy tiếp. | Info | `VERIFIED` | `centralized-data-service/internal/service/master/transmuter.go:398-434,692-698,739-744`; `cdc-cms-web/src/pages/MasterRegistry.tsx:739,1416-1444` |
| **F5** | **Tắt schedule (`is_enabled=false`) chỉ chặn lượt tự động mới / realtime post-ingest**, không dừng batch job đang chạy dở. | Info | `VERIFIED` | `cdc-cms-service/internal/api/scheduler/transmute_schedule_handler.go:157-181`; `centralized-data-service/internal/handler/master/transmute_realtime_gate.go:110-158` |

---

## 3. Kết quả kiểm định Decision Gate `DG3`

- **Lần chạy 1 (`06_laya_summary_dg3_20261125T170732.json`):** `GATE_FALLBACK` (`:8222` timeout <= 3.0s → fallback `:8200`), verdict `UNVALIDATED` (`trusted_rounds: []`).
- **Lần chạy 2 (`06_laya_summary_dg3_20261125T170934.json`):** VegaML `:8222` (`trusted_rounds: ["r1", "r2"]`), **Verdict: `PASS`**:
  - `A-F1`: `ACCEPT` (`r1=0.9665`, `r2=0.6024`, `r3=0.9631`)
  - `A-F2`: `ACCEPT` (`r1=0.7979`, `r2=0.5809`, `r3=0.9281`)
  - `A-F3`: `ACCEPT` (`r1=0.5851`, `r2=0.5592`, `r3=0.8745`)
  - `A-F4`: `ACCEPT` (`r1=0.9587`, `r2=0.6487`, `r3=0.8801`)
  - `A-F5`: `FLAG` → đã `resolve` bằng `laya_gate.py resolve` kèm `REF: centralized-data-service/internal/handler/master/transmute_handler_lifecycle.go:63-89` (ghi vào `04_decisions_dg3.md`).

---

## 4. Hướng xử lý tạm thời & Đề xuất nếu triển khai sau

1. **Tạm dừng thực tế ngay lúc này:**
   - Bấm **Cancel** cho job đang chạy (`POST /api/v1/master-bindings/:id/transmute-cancel` hoặc `/api/v1/masters/:name/transmute-cancel`).
   - Sau đó khi muốn chạy tiếp từ checkpoint, bấm **Chạy ngay (tiếp theo)** (incremental, không chọn Full Sync).
   - Nếu cần chặn thêm luồng tự động trong thời gian tạm nghỉ, tắt `is_enabled = false` trên lịch tương ứng ở `TransmuteSchedules`.
2. **Định hướng nếu User yêu cầu bổ sung chức năng User Pause/Resume (chỉ triển khai sau khi User yêu cầu & `APPROVE` ở `T2`):**
   - Bổ sung trạng thái/cờ tách biệt (ví dụ `pause_requested` / phân biệt `USER_PAUSED` với `PAUSED` auto-resume) để `ClaimRecoverableJobs` không tự chạy lại job người dùng chủ động tạm dừng, kèm endpoint `transmute-pause` / `transmute-resume`, subject NATS và nút UI tương ứng.
