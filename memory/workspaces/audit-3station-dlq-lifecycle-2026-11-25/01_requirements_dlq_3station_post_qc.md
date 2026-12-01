---
tier: T2
mode: propose-only
suffix: dlq_3station_post_qc
---

# 01_requirements_dlq_3station_post_qc.md — Yêu cầu Vá Toàn diện Gói 3 (`QC-01` .. `QC-12`)

## 1. Phạm vi User đã chốt (`"làm hết"` — Gói 3)
Triển khai trọn vẹn 12 phát hiện đã kiểm toán tại `audit_report_dlq_3station_post_qc.md` theo đúng kỷ luật **`L027` (Code Demo 1-1 đầy đủ trước khi sửa dù chỉ 1 dòng code)**:
- **Nhóm `P0` + `S0` (Bắt buộc):**
  - `QC-01`: Hỗ trợ đúng nhánh soft-delete (`op = 'd' | 'delete'`) trong `DLQExecutor` (`_deleted = true`, OCC guard, `IsDelete: true` khi bắn Master).
  - `QC-02`: Sửa `GetDailyFlow` khớp 100% kế hoạch (`rec.Master.Written >= rec.Shadow.Written`, chỉ union `transmute_poison_pill` vào `dlq_daily` kèm ràng buộc `fs_res.day_str = e.day_str`, ghi `"record_id"` ở `kafka_consumer.go`).
  - `QC-08`: Xóa bỏ `routes[0]` ở `dlq_helper.go` để tuân thủ bất biến `CP-1` (`review_profile.md:22`, hỗ trợ fan-out `1 → N` shadow).
- **Nhóm `P1`:**
  - `QC-03`: `resolveShadowDB` trả `(*gorm.DB, error)` cấm fallback sang DB khác khi `connKey != ""`; xóa fallback bỏ `shadow_schema` trong `resolveShadowTarget`.
  - `QC-04`: Chống double-masking (`DynamicMapper.MapDataPreMasked` + idempotent `EncryptValue`) và bảo toàn `_hash` khi replay từ MongoDB/DLQ.
  - `QC-05`: Khóa concurrency/lease (`HandleRetryFailed` kiểm tra `resolved`, gia hạn lease `5m`, cộng `retry_count` nguyên tử trong SQL; `DLQWorker` đặt per-row timeout `< ClaimLease`, tôn trọng `max_retries` từng dòng, thu hồi `dead_letter` quá hạn lease, `refreshStuckGauge` partition-pruned 30 ngày; CMS bỏ cache `Idempotency-Key` cho `MarkFailedLogRetryingCommand` và kiểm tra `revErr`).
  - `QC-06`: Sửa `_ = mb` tại `transmute_poison_pill_dlq.go` bằng `GetShadowScopeByMasterBindingID`; bỏ `msg.Time` giả ở `dlq_helper.go`; điền `SourceDB`/`SourceTable` ở `batch_buffer_*`; thêm advisory xact lock + `created_at` pruning cho `CreateMasterPoisonPillDeduped`.
  - `QC-07`: Tách query `unresolvedFailed` giữ cố định thẻ KPI `Lỗi đồng bộ` trên `DataIntegrity.tsx`, hiển thị `last_error || error_message`, xử lý 3 lỗi eslint `no-explicit-any` + 2 cảnh báo `exhaustive-deps` để `eslint` sạch lỗi.
- **Nhóm `S1` (Kiến trúc & Test thật):**
  - `QC-09`: Gom toàn bộ SQL `cdc_system.failed_sync_logs` vào `internal/repository/shadow/failed_sync_log_repo.go` (Clean Layered `handler > service > repository`), xóa gói chết `internal/handler/dlq/` (0 callers), giữ nguyên `ListPending` và `BuildRetryRawJSONForTest` (`INV-1`).
  - `QC-10` & `QC-12`: Ghi nhận minh bạch `Bulk Retry` & `Resolve/Ignore` là hạng mục UX tách riêng (không tick `[x]` khống) và đồng bộ báo cáo cuối.
  - `QC-11`: Mở rộng integration tests thật trên PostgreSQL/Fiber phủ `op='d'`, `DynamicMapper` + AES/HMAC, lỗi `resolveShadowDB`, `CP-1` 1→N, `5407 > 5405`, lỗi `kafka-consumer`, và `Idempotency-Key` replay.

## 2. Ràng buộc Kỹ thuật Bất biến
- **L027:** Trình bày **Code Demo đầy đủ 1-1** mọi file sẽ sửa/xóa trước khi chờ lệnh `APPROVE`; sau `APPROVE` chỉ thực thi khớp 100% Code Demo, cấm tạo file tách refactor ngoài danh mục.
- **L006 & `review_profile.md`:** Tuân thủ `INV-1`, `INV-2`, `CP-1`, `handler > service > repository`, không đụng `forbidden_ifelse_files`.
- **Miễn trừ `< 600` LOC của User:** Giữ nguyên tại chỗ trên 4 file cũ (`server_setup.go`, `recon_read_repo_gorm.go`, `useReconStatus.ts`, `DataIntegrity.tsx`).
- **Rule #15 & `L021`:** Cấm `git push`, cấm `git reset --hard`, cấm dừng tiến trình đang chạy.
