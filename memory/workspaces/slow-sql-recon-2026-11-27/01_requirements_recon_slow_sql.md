---
tier: T2
suffix: recon_slow_sql
project: cdc-cms-service
status: INTAKE
created_at: 2026-11-27T10:03:00+07:00
---

# 01. Requirements — Tối ưu 3 câu SLOW SQL (>= 200ms) trên màn hình Reconciliation (`cdc-cms-service`)

## 1. Triệu chứng (Evidence từ Log Runtime `cdc-cms-service` `2026-11-27 09:56`)
1. **`recon_read_repo_gorm.go:300`** (`GET /api/reconciliation/report/:table`) — **`371.4ms`**, **`201.0ms`**, **`443.98ms`**:
   - Câu `SELECT COUNT(*)` UNION ALL trên `cdc_reconciliation_report` và `cdc_recon_smoke_result` (hiện `663,935` live rows / `759 MB`, riêng `shadow_traitestpbs.payment_bills` có `87,608` rows).
2. **`recon_read_repo_gorm.go:158`** (`GET /api/reconciliation/report`) — **`223.98ms`**:
   - Câu `listLatestPrimary` CTE `smoke_latest` (`DISTINCT ON ... WHERE checked_at >= NOW() - INTERVAL '24 hours'`) đọc `12,643` dòng (`10,585` buffers = ~85 MB) rồi quicksort 2.8 MB để lấy ra `16` dòng.
3. **`activity_log_read_repo_gorm.go:417`** (`GET /api/reconciliation/daily-flow`) — **`250.997ms`**:
   - Câu `GetDailyFlow` không push `al.operation IN (...)` vào `act_filtered`, và dùng chung `enrichmentFromClause` kéo 6 `LEFT JOIN LATERAL` chạy `loops=5,316` (`16,580` buffers), bao gồm `scope_counts`, `source_object_registry so`, `source_object_registry tm_so` không hề sử dụng trong `GetDailyFlow`.

## 2. Yêu cầu kỹ thuật & Ràng buộc (Constraints từ Lessons)
- Giảm cả 3 câu SQL xuống dưới ngưỡng `200ms` (mục tiêu: Q1 `< 10ms`, Q2 `< 25ms`, Q3 `< 80ms`) đo bằng `EXPLAIN (ANALYZE, BUFFERS)` + integration test thật trên PostgreSQL `localhost:5433`.
- **Giữ nguyên 100% API wire contract** của cả 3 endpoint (`/api/reconciliation/report/:table`, `/api/reconciliation/report`, `/api/reconciliation/daily-flow`).
- **Không tạo thêm index nặng** lên bảng 759 MB `cdc_recon_smoke_result` (tận dụng tối đa `idx_cdc_smoke_result_latest_distinct` và `idx_smoke_schema_table_segment_master` đã có).
- **L083:** Zero Runtime DDL, không full-table scan trên bảng lớn.
- **L085:** Mọi biểu thức cast (`::text`) phải khớp 100% định nghĩa index thật trên PostgreSQL để planner chọn Index Scan.
