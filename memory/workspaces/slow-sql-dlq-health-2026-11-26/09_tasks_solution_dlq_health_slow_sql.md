---
tier: T2
suffix: dlq_health_slow_sql
project: cdc-cms-service
status: PROPOSED
created_at: 2026-11-26T15:31:00+07:00
---

# 09. Technical Solution — Fix SLOW SQL (`system_health_queries.go:134`) trên `cdc_system.failed_sync_logs`

## 1. Phân tích Nguyên nhân Gốc rễ (Verified `file:line`)
- **F1 — Full Heap Scan 30 ngày không lọc `status` tại `WHERE`:**
  - `cdc-cms-service/internal/infra/observability/system_health_queries.go:120-134` chạy mỗi `5s` (`system_health_collector.go:115`) với `WHERE created_at >= thirtyDaysAgo AND created_at <= now` và đẩy toàn bộ điều kiện `status`, `operation`, `resolved_at` vào `count(*) FILTER (WHERE ...)`.
  - Bảng `cdc_system.failed_sync_logs` (`010_partitioning.sql:27-55`, `105_alter_failed_sync_logs_dlq_v2.sql:24-26`) chỉ có 5 index: `idx_fsl_target`, `idx_fsl_status`, `idx_fsl_created (created_at DESC, id)`, `idx_fsl_retry_poll (next_retry_at, status)`, `idx_fsl_active_lease (status, next_retry_at) WHERE status IN ('pending', 'failed', 'retrying', 'dead_letter')`.
  - Không có index nào cover `(created_at, status, operation)` hoặc `(resolved_at, created_at)`. Postgres buộc phải heap-fetch toàn bộ bản ghi trong 30 ngày (bao gồm hàng chục/trăm nghìn bản ghi `status = 'resolved'` cũ mang theo cột `raw_json JSONB`, `error_message TEXT`), gây `SLOW SQL 207ms–492ms`.
  - Đối chứng: truy vấn `count_24h / count_1h` ngay phía trên (`system_health_queries.go:103-110`) chỉ dùng `created_at` nên đi Index-Only Scan trên `idx_fsl_created` và hoàn toàn không xuất hiện trong slow log.

- **F2 — Gộp 2 miền dữ liệu chênh lệch selectivity vào 1 phép quét chung:**
  - 5 chỉ số unresolved (`unresolved_count`, `failed_count`, `retrying_count`, `dead_letter_count`, `transmute_dlq_unresolved`) chỉ chạm tập dòng `status IN ('pending', 'failed', 'retrying', 'dead_letter')` (cardinality rất nhỏ).
  - Chỉ số `resolved_24h_count` chỉ chạm lát cắt `status = 'resolved' AND resolved_at > twentyFourHoursAgo` (cũng rất nhỏ so với tổng số dòng `resolved` trong 30 ngày).

## 2. Phương án Tối ưu Duy nhất (Single Best Solution)

### Ánh xạ 1-1 theo phát hiện
- **Khắc phục F1 (Schema Migration — Zero Runtime DDL theo L083):**
  Tạo file migration mới `cdc-cms-service/migrations/schema/recon_dlq/107_optimize_failed_sync_logs_dlq_health_indexes.sql` (được `migrations/embed.go` tự động embed và `internal/migrate/runner.go` chạy lúc khởi động) để bổ sung **2 partial covering index** gọn nhẹ trên bảng cha `cdc_system.failed_sync_logs` (PostgreSQL tự propagate xuống mọi partition tháng hiện có và tương lai):
  1. `idx_fsl_unresolved_health (created_at, status, operation) WHERE status IN ('pending', 'failed', 'retrying', 'dead_letter')` — phục vụ **Index-Only Scan** cho 5 chỉ số unresolved.
  2. `idx_fsl_resolved_at_health (resolved_at DESC, created_at) WHERE status = 'resolved' AND resolved_at IS NOT NULL` — phục vụ **Index-Only Scan** cho lát cắt `resolved_24h_count` mà bỏ qua hoàn toàn 29 ngày dòng `resolved` cũ.

- **Khắc phục F2 (Rewrite SQL 1 roundtrip tại `system_health_queries.go:120-134`):**
  Tách truy vấn thành 2 nhánh con độc lập trong cùng 1 câu SQL (subquery `u` cho 5 chỉ số unresolved + scalar subquery cho `resolved_24h_count`), giữ nguyên:
  - **1 DB roundtrip duy nhất** và scan thẳng vào `dlqRow`.
  - **Partition pruning** theo `created_at >= ? AND created_at <= ?` ở cả 2 nhánh.
  - **Partial index predicate match tường minh** (`status IN ('pending', 'failed', 'retrying', 'dead_letter')` và `status = 'resolved' AND resolved_at IS NOT NULL AND resolved_at > ?`).
  - **100% tương đương ngữ nghĩa** kể cả khi bảng rỗng (subquery `u` chỉ có aggregate không `GROUP BY` nên luôn trả đúng 1 dòng với các count = 0).
  - **100% bảo toàn cơ chế fail-closed** (`dlqQueryErr != nil` -> `res["dlq_query_error"] = true`, không ghi 0 giả — L119).

## 3. Code Demo

### 3.1. `cdc-cms-service/migrations/schema/recon_dlq/107_optimize_failed_sync_logs_dlq_health_indexes.sql`
```sql
-- ============================================================
-- 107_optimize_failed_sync_logs_dlq_health_indexes.sql
-- Target Schema: cdc_system
-- Table: cdc_system.failed_sync_logs
-- Description:
--   Partial covering indexes eliminating 30-day heap scans on
--   system_health_queries.go:queryFailedCount (SLOW SQL >= 200ms).
--   1. idx_fsl_unresolved_health: Index-Only Scan for unresolved DLQ counts.
--   2. idx_fsl_resolved_at_health: Index-Only Scan for 24h resolved count
--      without touching 29 days of historical resolved rows.
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_fsl_unresolved_health
    ON cdc_system.failed_sync_logs (created_at, status, operation)
    WHERE status IN ('pending', 'failed', 'retrying', 'dead_letter');

CREATE INDEX IF NOT EXISTS idx_fsl_resolved_at_health
    ON cdc_system.failed_sync_logs (resolved_at DESC, created_at)
    WHERE status = 'resolved' AND resolved_at IS NOT NULL;
```

### 3.2. `cdc-cms-service/internal/infra/observability/system_health_queries.go` (lines 120–135)
```go
	dlqQueryErr := db.Raw(
		`SELECT
			u.unresolved_count,
			u.failed_count,
			u.retrying_count,
			u.dead_letter_count,
			(
				SELECT count(*)
				FROM cdc_system.failed_sync_logs
				WHERE status = 'resolved'
				  AND resolved_at IS NOT NULL
				  AND resolved_at > ?
				  AND created_at >= ?
				  AND created_at <= ?
			) AS resolved_24h_count,
			u.transmute_dlq_unresolved
		 FROM (
			SELECT
				count(*) AS unresolved_count,
				count(*) FILTER (WHERE status IN ('pending', 'failed')) AS failed_count,
				count(*) FILTER (WHERE status = 'retrying') AS retrying_count,
				count(*) FILTER (WHERE status = 'dead_letter') AS dead_letter_count,
				count(*) FILTER (
					WHERE operation IN ('master_transmute_dlq', 'master_poison_pill', 'transmute_poison_pill')
				) AS transmute_dlq_unresolved
			FROM cdc_system.failed_sync_logs
			WHERE status IN ('pending', 'failed', 'retrying', 'dead_letter')
			  AND created_at >= ?
			  AND created_at <= ?
		 ) u`,
		twentyFourHoursAgo, thirtyDaysAgo, now,
		thirtyDaysAgo, now,
	).Scan(&dlqRow).Error
```

## 4. Kế hoạch Kiểm chứng (sau APPROVE)
1. Áp dụng migration `107_optimize_failed_sync_logs_dlq_health_indexes.sql` qua test/migration runner chuẩn của `cdc-cms-service`.
2. Chạy `go build ./...`, `go vet ./...`, và `go test ./internal/infra/observability/... -count=1 -v` (bao gồm `TestSystemHealth_DLQQueries_Alerts_And_SingleOwnerAutoResolve_RealPostgres` và test mới verify kết quả chính xác + `EXPLAIN` dùng 2 partial index, không còn full heap scan).
3. Chạy `DG3` (`laya_gate.py run --stage dg3`) và `verify_governance.py`.
