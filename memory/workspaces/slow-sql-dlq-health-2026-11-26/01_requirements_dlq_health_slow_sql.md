---
tier: T2
suffix: dlq_health_slow_sql
project: cdc-cms-service
status: INTAKE
created_at: 2026-11-26T15:26:00+07:00
---

# 01. Requirements — Fix SLOW SQL (>= 200ms) trên DLQ Health Aggregate (`system_health_queries.go:134`)

## 1. Triệu chứng (Evidence từ Log Runtime)
- Tại `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/observability/system_health_queries.go:134`, câu SQL tổng hợp trạng thái DLQ trên bảng `cdc_system.failed_sync_logs` (`WHERE created_at >= thirtyDaysAgo AND created_at <= now`) liên tục ghi nhận `SLOW SQL >= 200ms` (dao động **207ms – 492ms**) lặp lại theo chu kỳ collector (mặc định `5s` tại `system_health_collector.go:115`).
- Các cột trả về:
  - `unresolved_count`: `status IN ('pending', 'failed', 'retrying', 'dead_letter')`
  - `failed_count`: `status IN ('pending', 'failed')`
  - `retrying_count`: `status = 'retrying'`
  - `dead_letter_count`: `status = 'dead_letter'`
  - `resolved_24h_count`: `status = 'resolved' AND resolved_at > twentyFourHoursAgo`
  - `transmute_dlq_unresolved`: `status IN ('pending', 'failed', 'retrying', 'dead_letter') AND operation IN ('master_transmute_dlq', 'master_poison_pill', 'transmute_poison_pill')`

## 2. Yêu cầu kỹ thuật & Phạm vi (Scope)
- Giảm thời gian thực thi câu truy vấn DLQ aggregate từ **200–500ms** xuống **< 10–20ms** (loại bỏ hoàn toàn cảnh báo `SLOW SQL >= 200ms` mỗi 5s).
- Giữ nguyên **100% ngữ nghĩa và contract JSON đầu ra** của `queryFailedCount` (`unresolved_count`, `failed_count`, `retrying_count`, `dead_letter_count`, `resolved_24h_count`, `transmute_dlq_unresolved`, cơ chế fail-closed `dlq_query_error` khi query lỗi).
- Không thay đổi logic alert trong `system_health_compute.go` và `system_health_alerts.go`.
- Tương thích hoàn toàn với bảng partitioned `cdc_system.failed_sync_logs` (PostgreSQL `PARTITION BY RANGE (created_at)`).

## 3. Ràng buộc Thực thi (Technical Constraints từ Lessons)
- **L081 / L082 (No DB Cheat):** Không can thiệp trực tiếp DB bằng CLI hay write-shaped SQL ngoài test/migration hợp lệ.
- **L083 (Zero Runtime DDL & No Full-Table Scans):** Cấm chạy DDL trong luồng runtime/worker; mọi index mới phải khai báo qua file migration chuẩn trong `migrations/schema/recon_dlq/` (auto-embedded bởi `migrations/embed.go`).
- **L085 (Schema Verification):** Mọi tên cột (`status`, `operation`, `created_at`, `resolved_at`) và partition key (`created_at`) phải xác minh đối chiếu `010_partitioning.sql` + `105_alter_failed_sync_logs_dlq_v2.sql`.
- **L119 (Guard Alert Auto-Resolve On Query Error):** Bảo toàn cơ chế fail-closed (`dlqQueryErr != nil` -> set `dlq_query_error = true`, không ghi 0 giả vào `unresolved_count`/`dead_letter_count`).
