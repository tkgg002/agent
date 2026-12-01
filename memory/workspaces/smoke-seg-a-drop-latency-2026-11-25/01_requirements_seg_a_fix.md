---
tier: T2
workspace: smoke-seg-a-drop-latency-2026-11-25
suffix: seg_a_fix
project: centralized-data-service
created_at: 2026-11-25T13:13:30+07:00
---

# 01. Requirements — Khắc phục rớt vế `Source → Shadow` & Latency COLLSCAN 3s trong Smoke Check (`seg_a_fix`)

## 1. Bối cảnh & Triệu chứng thực tế
Từ nhật ký Smoke Check định kỳ 20 phút/lần (`04:16` → `11:32` ngày `25/11/2026` trên bảng ~1.27M dòng):
- **R1 (Mất vế `Source → Shadow` theo đợt):** Ở 6 chu kỳ (`05:36`, `05:56`, `09:52`, `10:12`, `11:12`, `11:32`), cùng một `TraceID` chỉ ghi nhận dòng `Shadow → Master` (`17–26ms`), hoàn toàn vắng bóng dòng `Source → Shadow`.
- **R2 (Latency vế `Source → Shadow` chạm cứng trần `3.00s`):** Các chu kỳ giờ hành chính (`06:36`, `09:12`, `09:32`, `10:32`, `10:52`) luôn neo ở `2.84s – 3.00s` do `adjustSourceCountAtFreezeCutoff` gọi mù `CountInWindow(..., srcTS)` với `winCtx = 3s` gây COLLSCAN/SeqScan trước khi fallback.
- **R3 (An toàn thực thi V2.1 đã chốt với User):**
  1. Tách namespace khoá advisory lock của Smoke (`withScopedTableLock`) khỏi Deep Check/Tier A mà vẫn giữ sạch label tên bảng trên log & metric `ReconLockContention`; đảm bảo `unlock()` là no-op khi `acquired == false`.
  2. Ghi log `Status = "skipped"` (và sửa luôn `smokeErrorReportA` bổ sung `TraceID`, `MasterSchema`, `MasterTable`) qua `context.WithoutCancel(ctx)` + timeout `2s` để không chết ngầm khi `ctx.Done()` huỷ lúc chờ semaphore.
  3. Không ghi đè giá trị `3` (`skipped`) lên 2 last-value health gauge `ReconSmokeStatus` và `PipelineTableStatus` để tránh báo động giả trên SigNoz/Prometheus.
  4. Dùng `isMongoSource(entry)` tường minh thay cho `!isPostgres(entry.SourceURL)` ở cả `adjustSourceCountAtFreezeCutoff` và `verifySegmentAAtFreezeCutoff`.
  5. Kiểm tra index cột `srcTS` có cache (`HasSourceFieldIndexCached`, hỗ trợ cả PostgreSQL `pg_indexes` và MongoDB `listIndexes`, cache âm `false` 30 phút khi thiếu quyền `Unauthorized` hoặc lỗi mạng để không retry mỗi chu kỳ); kiểm tra kiểu `_id` của MongoDB (`HasMongoObjectIDPKCached` qua quyền `find` cơ bản) để chặn lỗi `0 == 0` nuốt drift thật khi `_id` là `string`/`UUID`, và dùng `CountObjectIDWindow` (`CountDocuments`) thay vì kéo cursor `HashObjectIDWindow` ở bước trừ cutoff.
  6. Tách riêng semaphore `semA` (I/O nguồn ngoài) và `semB` (PG nội bộ) trong `CheckAllUnified`.

## 2. Ràng buộc Thực thi (Technical Constraints từ Lessons)
- **L096 (Recon Window Alignment & Freeze-Cutoff):** Giữ nguyên tính đối xứng tại mốc `hi = lockTime - WindowFreezeMargin`; không phá vỡ luồng `CountInWindow` khi bảng có index hợp lệ trên `srcTS`.
- **L095 / INV-1 / INV-2 (`review_profile.md`):** Không đổi chữ ký public API đang dùng bởi callers ngoài; không nhồi chuỗi `if/else` phân nhánh engine mới vào `recon_source_agent.go` / `recon_smoke.go` (tách file helper đơn trách nhiệm `< 600` LOC).
- **L088 (Per-Pipeline Full Identity Scope):** Khoá advisory lock của Smoke Segment A phải mang đầy đủ `entry.QualifiedTarget()` (`schema.table`), kết quả `skipped`/`error` phải giữ đủ `TraceID`, `ShadowSchema`, `ShadowTable`, `MasterSchema`, `MasterTable`.
