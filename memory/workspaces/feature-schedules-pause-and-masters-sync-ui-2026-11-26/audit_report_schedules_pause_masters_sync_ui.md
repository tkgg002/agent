# Audit & Validation Report (Tier T2 — S5/S6) — Quản Lý Transmute Pause / Resume / Cancel Tại `/schedules`

- **Workspace:** `feature-schedules-pause-and-masters-sync-ui-2026-11-26` (Tier `T2`, suffix `schedules_pause_masters_sync_ui`)
- **Ngày hoàn tất:** `2026-11-26`
- **Phạm vi thực thi (thu hẹp theo chỉ đạo User):** Chỉ triển khai Frontend `cdc-cms-web` tại `/schedules` ([TransmuteSchedules.tsx](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/TransmuteSchedules.tsx)); **KHÔNG chạm** `MasterRegistry.tsx`, `MasterGroupedCollapse.tsx`, `TransmuteJobStatus.tsx`, và không cần sửa/restart backend `cdc-cms-service` (tận dụng trực tiếp 9 trường `last_transmute_*` đã sanitize từ query `GET /api/v1/masters` sẵn có trong `TransmuteSchedules.tsx`).
- **Restore-point cục bộ:** `/Users/trainguyen/.gemini/antigravity/brain/266003d8-61de-4d17-9796-b8b4217e8941/scratch/restore_point_schedules_fe/TransmuteSchedules.tsx` (**không chạy `git push`**).

---

## 1. Đối Chiếu Line-by-Line `git diff` & `wc -l` Thực Tế

| File | Dòng (`wc -l`) | Thay đổi (`git diff --stat`) | Nội dung chính |
| :--- | :---: | :---: | :--- |
| `cdc-cms-web/src/pages/TransmuteSchedules.tsx` | `812` | `+314 / -66` | (1) Định nghĩa typed `MasterLookupRow` + `ResolvedJobMeta` (xóa sạch 3 chỗ `any` cũ); (2) Tra cứu trạng thái job theo `master_binding_id` (kèm fallback bảng) từ `/api/v1/masters` (`refetchInterval: 15_000`) & hỗ trợ sẵn trường trực tiếp trên `ScheduleRow`; (3) Thay cột `Progress` (`percent={0}`) bằng cột **`Job / Điều khiển`** (`width: 250`) tái sử dụng `<TransmuteJobStatus />` (Pause / Resume / Cancel + live 3s polling; tách biệt `post_ingest` bằng tag `Realtime (dùng Enabled)`); (4) Cột `Last run` hiển thị tag cam `user paused` khi `USER_PAUSED`; (5) Cột `Rows Processed` hiển thị trực tiếp `rows / total` dạng `tabular-nums`; (6) Disable nút `Run now` + `<Tooltip>` giải thích khi đang `USER_PAUSED` hoặc active, ghi `job_id` vào `activeTransmuteJobs` khi dispatch và invalidate cache khi gặp HTTP `409`; (7) Badge đếm số binding `USER_PAUSED` ở header + `scroll={{ x: 1480 }}`. |

---

## 2. Kết Quả Kiểm Chứng Thực Thi & Biên Lai Vật Lý (`evidence_run.py`)

| Repo | Lệnh kiểm chứng | Loại | Biên lai `EV-...` | Exit |
| :--- | :--- | :---: | :--- | :---: |
| `cdc-cms-web` | `npx tsc -b --noEmit` | unit | `EV-20261126T112111-eeb7` | `0` |
| `cdc-cms-web` | `npx eslint src/pages/TransmuteSchedules.tsx` | unit | `EV-20261126T112116-7d43` | `0` |
| `cdc-cms-web` | `npm run build` | unit | `EV-20261126T112048-ff54` | `0` |

**Khai báo minh bạch chống suy diễn (Anti-Smoke-Test Speculation Gate):**
- Các tiến trình live (`cdc-cms-service`, `centralized-data-service`, Vite dev server) không được khởi động để bấm thử trực tiếp trên trình duyệt trong phiên này; biên dịch TypeScript (`EV-20261126T112111-eeb7`), ESLint (`EV-20261126T112116-7d43`, 0 lỗi, 0 `any`), và production bundle Vite (`EV-20261126T112048-ff54`, tách chunk `TransmuteJobStatus` dùng chung 7.39 kB) đều đã chạy trực tiếp sau lần sửa cuối với `exit=0`.
- `TransmuteJobStatus.tsx` và các endpoint backend (`/api/v1/master-bindings/:id/transmute-pause`, `transmute-resume`, `transmute-cancel`, `transmute-job-status`, `/api/v1/masters`, `/api/v1/schedules/:id/run-now`) đã được xác minh tích hợp trên Postgres local ở workspace trước (`feature-transmute-user-pause-resume-2026-11-25`).

---

## 3. Kiểm Tra Concurrency, Đồng Bộ Trạng Thái & Cách Ly Luồng Realtime

1. **Đồng bộ đa tab (`immediate` ↔ `cron` ↔ `/masters`):** `activeTransmuteJobs` dùng khóa `b:${master_binding_id}` chung cho mọi schedule cùng `master_binding_id`; mọi callback `onJobResumed` / `onJobPaused` / `onJobFinished`, `runNowMut.onSuccess` và HTTP `409` trên `runNowMut.onError` đều gọi `invalidateScheduleQueries()` làm mới đồng thời 3 query (`['transmute-schedules']`, `['masters-lookup-schedules']`, `['master-registry']`).
2. **Cách ly Realtime (`L087`, `L090`):** Tab `post_ingest` hiển thị rõ tag `Realtime (dùng Enabled)` kèm tooltip giải thích Pause/Resume chỉ áp dụng cho batch job; chỉ render `<TransmuteJobStatus />` bổ sung khi binding đó đang có một batch job active hoặc `USER_PAUSED`.
3. **Nút `Run now` guard (`L106`):** Bị khóa (`disabled`) kèm tooltip tiếng Việt rõ ràng khi binding đang `USER_PAUSED` hoặc đang chạy (`PENDING`/`RUNNING`/`PAUSED`/`activeJobId`), đồng bộ với HTTP `409` của backend.

---

## 4. Kiểm Tra Bảo Mật (`/security-agent`)

- Quét `rg` secret/PII trên `TransmuteSchedules.tsx` → `SECURITY_SCAN_CLEAN`.
- Không gắn closure mock vào code production; chỉ sửa đúng 1 file trong phạm vi User yêu cầu (`MasterRegistry.tsx`, `MasterGroupedCollapse.tsx`, `TransmuteJobStatus.tsx`, và backend `cdc-cms-service` giữ nguyên không chạm tới); **không chạy `git push`**.

---

## 5. Kết Quả Decision Gate `DG0`, `DG1+DG2`, `DG3`

- **`DG0`:** `06_laya_summary_dg0_20261126T111146.json` (`trusted_rounds: ["r3"]`, 4 `ACCEPT` + 1 `RESOLVED`, `gate: PASS` với `EV-20261126T112111-eeb7`).
- **`DG1 + DG2`:** `06_laya_summary_dg1_20261126T111520.json` & `06_laya_summary_dg2_20261126T111520.json` (`trusted_rounds: ["r3"]`, 4 `ACCEPT`, `gate: PASS` với `EV-20261126T112111-eeb7`).
- **`DG3` (sau lần sửa code cuối):** `06_laya_summary_dg3_20261126T112228.json` (`engine: http://127.0.0.1:8222/v1/predict`, `trusted_rounds: ["r2"]`, 3 `ACCEPT`: `A-SCHED1`, `A-SCHED2`, `A-SCHED3`, `gate: PASS` kèm biên lai `EV-20261126T112111-eeb7`, `EV-20261126T112116-7d43`).

---

## 6. Self-Improvement Loop & Lesson Audit

- **Lessons đã áp dụng thành công:** `L036` (trace đúng route `/schedules` → `TransmuteSchedules.tsx` & wire contract `GET /api/v1/masters` trước khi code), `L027` (thay thế `percent={0}` cứng bằng tiến độ job thật), `L103` (tái sử dụng `TransmuteJobStatus`, loại bỏ sạch `any`, 0 lỗi TS/ESLint), `L106` (tooltip giải thích trung thực khi disable `Run now`, số liệu `tabular-nums` không bị cắt), `L087` & `L090` (tách biệt rõ batch Pause khỏi realtime `post_ingest`).
- **Vi phạm phát hiện:** Không có vi phạm mới; không cần thêm bài học trùng vào `lessons.md`.
