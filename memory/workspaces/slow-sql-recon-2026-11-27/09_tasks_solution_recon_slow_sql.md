---
tier: T2
suffix: recon_slow_sql
project: cdc-cms-service
status: PROPOSED
created_at: 2026-11-27T10:04:30+07:00
---

# 09. Technical Solution — Tối ưu 3 câu SLOW SQL trên màn hình Reconciliation (`cdc-cms-service`)

## 1. Bảng Đối chiếu Thực nghiệm (`EXPLAIN (ANALYZE, BUFFERS)` trên `cdc_dw`, `localhost:5433`)

| # | Vị trí (`file:line`) | Endpoint | Log thật (ms) | Benchmark cũ | Benchmark mới (đo thật) | Ghi chú độ chính xác |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| **F1** | `recon_read_repo_gorm.go:300` | `GET /api/reconciliation/report/:table` | **201–444 ms** | `55.67 ms` (`87,608` rows, `4,462` buffers) | **`1.86 ms`** (capped `1,000` rows/nhánh) | Chính xác 100% khi `< 1,000`; tự mở rộng `max(page*pageSize + pageSize, 1000)` khi phân trang sâu |
| **F2** | `recon_read_repo_gorm.go:158` | `GET /api/reconciliation/report` | **224 ms** | `93.05 ms` (`12,643` rows, `10,585` buffers, sort `2.8 MB`) | **`13.40 ms`** (Loose Index Scan trên index sẵn có) | Khớp 100% (`16/16` ID trùng khớp tuyệt đối) |
| **F3** | `activity_log_read_repo_gorm.go:417` | `GET /api/reconciliation/daily-flow` | **251 ms** | `57–158 ms` riêng `enriched` (`16,580` buffers, `loops=5,316`) | **`40.16 ms`** (push `operation` + Hash Left Join) | Loại bỏ hoàn toàn `scope_counts`, `so`, `tm_so` không dùng; giữ 100% logic fallback binding |

**Không cần tạo thêm index nặng** lên bảng `759 MB` (`cdc_recon_smoke_result`), tránh phình dung lượng và tránh làm chậm tốc độ ghi smoke recon nền.

---

## 2. Phương án Tối ưu Duy nhất & Code Demo (Ánh xạ 1-1 theo F1–F3)

### F1 — `recon_read_repo_gorm.go:294-302` (`GetTableHistory` Capped Count)
Thay câu `SELECT COUNT(*)` không giới hạn trên `87,608+` dòng smoke bằng capped count `LIMIT countCap` cho từng nhánh (`countCap = max(fetchLimit + pageSize, 1000)`):

```go
	countCap := fetchLimit + pageSize
	if countCap < 1000 {
		countCap = 1000
	}

	var total int64
	countQuery := fmt.Sprintf(`SELECT
		(SELECT COUNT(*) FROM (
			SELECT 1 FROM cdc_system.cdc_reconciliation_report
			WHERE (%s) AND check_type IN ('smoke', 'segment_b_smoke')
			LIMIT %d
		) r_cnt)
		+
		(SELECT COUNT(*) FROM (
			SELECT 1 FROM cdc_system.cdc_recon_smoke_result
			WHERE (%s)
			LIMIT %d
		) s_cnt)`, where, countCap, where, countCap)
	if err := r.db.WithContext(ctx).Raw(countQuery, unionArgs...).Scan(&total).Error; err != nil {
		return nil, 0, err
	}
```

### F2 — `recon_read_repo_gorm.go:47-59` (`listLatestPrimary` Recursive Loose Index Scan)
Tận dụng trực tiếp index đã có `idx_cdc_smoke_result_latest_distinct (COALESCE(shadow_schema, ''::text), shadow_table, COALESCE(NULLIF(master_schema, ''::text), ''::text), COALESCE(NULLIF(master_table, ''::text), ''::text), COALESCE(segment, 'source_shadow'::text), checked_at DESC)` bằng PostgreSQL `WITH RECURSIVE` Loose Index Scan (bắt buộc ép `::text` khớp 100% định nghĩa index):

```sql
	WITH RECURSIVE active_bindings AS (
		SELECT id, source_object_id, shadow_schema, shadow_table,
		       ROW_NUMBER() OVER (PARTITION BY shadow_schema, shadow_table ORDER BY updated_at DESC, id DESC) AS rn,
		       COUNT(*) OVER (PARTITION BY shadow_table)::int AS binding_count
		FROM cdc_system.shadow_binding
		WHERE is_active = TRUE
	),
	smoke_loose AS (
		(
			SELECT id, run_id, trace_id, cycle_id, segment, source_type, source_host, source_db,
			       source_total, source_active, shadow_total, shadow_active,
			       master_schema, master_table, master_total, master_active,
			       diff, status, error_message, duration_ms, checked_at,
			       shadow_schema, shadow_table, source_table,
			       COALESCE(shadow_schema, ''::text) AS k1,
			       shadow_table AS k2,
			       COALESCE(NULLIF(master_schema, ''::text), ''::text) AS k3,
			       COALESCE(NULLIF(master_table, ''::text), ''::text) AS k4,
			       COALESCE(segment, 'source_shadow'::text) AS k5
			FROM cdc_system.cdc_recon_smoke_result
			ORDER BY COALESCE(shadow_schema, ''::text), shadow_table, COALESCE(NULLIF(master_schema, ''::text), ''::text), COALESCE(NULLIF(master_table, ''::text), ''::text), COALESCE(segment, 'source_shadow'::text), checked_at DESC
			LIMIT 1
		)
		UNION ALL
		SELECT nxt.*
		FROM smoke_loose l
		CROSS JOIN LATERAL (
			SELECT id, run_id, trace_id, cycle_id, segment, source_type, source_host, source_db,
			       source_total, source_active, shadow_total, shadow_active,
			       master_schema, master_table, master_total, master_active,
			       diff, status, error_message, duration_ms, checked_at,
			       shadow_schema, shadow_table, source_table,
			       COALESCE(shadow_schema, ''::text) AS k1,
			       shadow_table AS k2,
			       COALESCE(NULLIF(master_schema, ''::text), ''::text) AS k3,
			       COALESCE(NULLIF(master_table, ''::text), ''::text) AS k4,
			       COALESCE(segment, 'source_shadow'::text) AS k5
			FROM cdc_system.cdc_recon_smoke_result
			WHERE (COALESCE(shadow_schema, ''::text), shadow_table, COALESCE(NULLIF(master_schema, ''::text), ''::text), COALESCE(NULLIF(master_table, ''::text), ''::text), COALESCE(segment, 'source_shadow'::text))
			    > (l.k1, l.k2, l.k3, l.k4, l.k5)
			ORDER BY COALESCE(shadow_schema, ''::text), shadow_table, COALESCE(NULLIF(master_schema, ''::text), ''::text), COALESCE(NULLIF(master_table, ''::text), ''::text), COALESCE(segment, 'source_shadow'::text), checked_at DESC
			LIMIT 1
		) nxt
	),
	smoke_latest AS (
		SELECT id, run_id, trace_id, cycle_id, segment, source_type, source_host, source_db,
		       source_total, source_active, shadow_total, shadow_active,
		       master_schema, master_table, master_total, master_active,
		       diff, status, error_message, duration_ms, checked_at,
		       shadow_schema, shadow_table, source_table,
		       CASE WHEN segment = 'shadow_master' THEN COALESCE(shadow_active, 0) ELSE COALESCE(source_active, 0) END AS source_count,
		       CASE WHEN segment = 'shadow_master' THEN COALESCE(master_active, 0) ELSE COALESCE(shadow_active, 0) END AS dest_count
		FROM smoke_loose
		WHERE checked_at >= NOW() - INTERVAL '24 hours'
	)
```

### F3 — `activity_log_read_repo_gorm.go:183-216` (`GetDailyFlow` Operation Pushdown + Hash Left Join)
1. Push `AND al.operation IN ('kafka-consumer', 'transmute', 'transmute_sub', 'transmute_poison_pill')` ngay vào `act_filtered` (cắt bỏ mọi log `recon`, `snapshot`, `dlq_auto_recover` trước khi join).
2. Tách helper riêng `dailyFlowBindingCTEs()` + `dailyFlowEnrichmentFromClause()` thay vì dùng chung `enrichmentFromClause`:
   - Bỏ hoàn toàn 3 join thừa không dùng ở `GetDailyFlow`: `scope_counts` (`LATERAL COUNT`), `source_object_registry so`, `source_object_registry tm_so`.
   - Thay `LATERAL` lặp `5,316` vòng bằng các Hash Left Join trên CTE nhỏ `sb_by_id`, `sb_by_schema_tbl`, `sb_by_tbl`, `mb_by_id`, `mb_by_name`, `mb_by_sb` (bảo toàn 100% thứ tự ưu tiên `binding_id` → `shadow_schema + shadow_table` → `shadow_table`, và `master_binding_id` → `master_schema.master_table` / `master_table`).

```sql
	act_filtered AS (
		SELECT al.id, al.operation, al.target_table, al.status,
		       al.rows_affected, al.details, al.triggered_by, al.started_at
		FROM cdc_activity_log al
		WHERE al.created_at >= NOW() - ((? + 1) * INTERVAL '1 day')
		  AND al.operation IN ('kafka-consumer', 'transmute', 'transmute_sub', 'transmute_poison_pill')
		  AND (
		        (al.target_table = ? OR al.target_table LIKE ?)
		        OR (?::text <> '' AND (al.target_table = ? OR al.target_table LIKE ?))
		  )
	),
```
*(Kết hợp các CTE binding nhỏ `sb_by_id`, `sb_by_schema_tbl`, `sb_by_tbl`, `mb_by_id`, `mb_by_name`, `mb_by_sb` với `LEFT JOIN` hash-join 1 lần duy nhất thay vì 4 `LEFT JOIN LATERAL` lặp 5,316 vòng.)*

---

## 3. Lưu ý phụ về log OTel `localhost:4318: connection refused`
- Log spam mỗi 5s đến từ việc `signoz-otel-collector` đang tắt trong khi `config/config-local.yml` có `otel.enabled: true`. Nếu anh muốn tắt tạm trong local dev chỉ cần đổi `enabled: false` ở `config-local.yml` (hoặc bật lại SigNoz); em không tự sửa config nếu anh chưa yêu cầu.

## 4. Kế hoạch Kiểm chứng (sau APPROVE)
1. Cập nhật `recon_read_repo_gorm.go` (F1 + F2) và `activity_log_read_repo_gorm.go` (F3).
2. Chạy `go build ./...`, `go vet ./...`, và toàn bộ integration test thật trên Postgres (`internal/infra/persistence/recon/...`, `internal/infra/persistence/system/...`, bao gồm `activity_log_dlq_v2_test.go`, `activity_log_read_repo_gorm_test.go`) + kiểm chứng kết quả F2 & F3 khớp 1:1 với câu cũ và latency `< 100ms` (không còn `SLOW SQL >= 200ms`).
3. Chạy `DG3` và `verify_governance.py`.
