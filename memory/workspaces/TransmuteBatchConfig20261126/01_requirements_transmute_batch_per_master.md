---
tier: T2
project: data-hub
suffix: transmute_batch_per_master
parent_suffix: transmute_batch_config
status: APPROVED
created_at: 2026-11-26T09:48:00+07:00
---

# 01. Requirements — Cấu hình `Transmute Batch Size` động cho từng Master (Full-Stack theo chuẩn `Snapshot Batch Size` của Shadow)

## 1. Yêu cầu đính chính từ User (2026-11-26)
- Bác bỏ hoàn toàn đề xuất cũ đưa vào YAML/ENV tĩnh.
- Yêu cầu chính xác: Tương tự như tầng Shadow đang có cấu hình per-table **`Snapshot Batch Size (snapshot.v2)`** và **`Snapshot Max RPS (snapshot.v2)`** trên DB (`cdc_system.source_object_registry`), CMS API (`cdc-cms-service`), CMS Web (`cdc-cms-web/src/pages/TableRegistry.tsx`) và Worker (`snapshot_runner_handler.go`), hãy bổ sung cấu hình **`Transmute Batch Size`** **cho từng Master** (`cdc_system.master_binding.transmute_batch_size`) xuyên suốt cả 3 repo:
  1. **`cdc-cms-service`:** Migration thêm cột `transmute_batch_size INTEGER DEFAULT NULL` vào `cdc_system.master_binding`; trả ra trong `GET /api/v1/masters`; cho phép thiết lập/sửa/xóa (`0` = clear về `NULL`, hợp lệ `[50, 10000]`) ở cả `POST /api/v1/masters` (Create) và `PATCH /api/v1/masters/:name/spec` (Edit — hoạt động cả khi master đã `approved`).
  2. **`cdc-cms-web`:** Thêm ô nhập `Transmute Batch Size` (`InputNumber`, `min={50}`, `max={10000}`, `step={500}`, placeholder `"Để trống = mặc định 2000"`, tooltip giải thích rõ ràng) trong Modal Edit Master (`MasterRegistry.tsx`) và Modal Create Master (`CreateMasterModal.tsx`), kèm xử lý clear về `0` khi user xóa trắng y hệt `TableRegistry.tsx`; hiển thị tag `batch: <n>` trên bảng Master Registry khi master có override.
  3. **`centralized-data-service`:** Đọc `mb.transmute_batch_size` theo từng master từ `cdc_system.master_binding` (có hiệu lực nóng không cần restart worker), clamp `[50, 10000]`, fallback mặc định hiện hành khi `NULL`:
     - Luồng Batch/Full/Incremental/Manual/Cron/Multi-Shadow Catchup (`TransmuterModule.Run`, `fetchShadowBatch`, `syncUpdatedShadowRowsBeforeCursor`, `syncLaggingSecondaryShadowRows`, `UpdateProgress`): dùng `transmute_batch_size` của master (mặc định `2000`).
     - Luồng Realtime CDC (`TransmuterModule.RunEvents` & `TableDebouncer`): dùng `transmute_batch_size` của master khi có override (mặc định giữ nguyên `500` cho `runEventBatches` và `1000` cho `TableDebouncer`), đồng thời bổ sung guard SQL `60000 / keysCount` trong `runEventBatches` để khi user đặt batch lớn (vd `5000–10000`) cho bảng nhiều cột không bao giờ vượt giới hạn `65,535` bind params của PostgreSQL/MySQL.

## 2. Ràng buộc Kỹ thuật từ Bài học (Technical Constraints — Boot S0 & Mid-Session Fix)
- **`L116` (Mid-Session Fix — Per-Entity Dynamic Config Parity):** Nhân bản chính xác 100% mô hình `Snapshot Batch Size` (`059_add_snapshot_batch_size.sql` + `update_source_object_v2.go` + `TableRegistry.tsx` + `snapshot_runner_handler.go`) sang `master_binding.transmute_batch_size`; tuyệt đối KHÔNG đụng YAML/ENV tĩnh.
- **`L001` (SQL Repo Testing):** Mọi câu SQL `UPDATE`/`SELECT` mới ở `cdc-cms-service` (`master_repo_gorm.go`, `master_read_repo_gorm.go`) phải có bài test thực thi trực tiếp qua SQLite/DB thật (không dùng stub che SQL chưa chạy).
- **`L094` / `L095` / `L098`:** Giữ nguyên `concurrencyLimit = 1` & FIFO cho `TableDebouncer`, giữ guard `60000 / keysCount` cho cả `processBatch` lẫn `runEventBatches`, đảm bảo đồng nhất trên cả 4 target engines (PostgreSQL, MongoDB, MySQL, ClickHouse).
- **`INV-1` / `INV-2` / `INV-4` (`review_profile.md`):** Bảo toàn chữ ký hàm & interface cũ (`ports.MasterRepo`, `NewTransmuterModule`, `NewTableDebouncer`); trường mới trên TypeScript phải optional `?`; phạm vi chặt chẽ chỉ bổ sung `transmute_batch_size` (không tự ý chế thêm field ngoài phạm vi).
- **Propose-Only (Rule #1, #13):** Không sửa source code cho tới khi hoàn tất `DG0`, `09_tasks_solution_transmute_batch_per_master.md`, `DG1+DG2` (`PASS`) và nhận `APPROVE` từ User.
