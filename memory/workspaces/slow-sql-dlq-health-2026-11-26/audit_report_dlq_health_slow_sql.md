---
tier: T2
suffix: dlq_health_slow_sql
project: cdc-cms-service
status: DONE
created_at: 2026-11-26T15:41:00+07:00
---

# Audit & Validation Report — Fix SLOW SQL (`system_health_queries.go:134`)

## (a) Phản biện từng dòng `git diff` & Kiểm soát kích thước (`wc -l`)
- `cdc-cms-service/migrations/schema/recon_dlq/107_optimize_failed_sync_logs_dlq_health_indexes.sql` (`19` dòng):
  - Tạo 2 partial covering index idempotent (`CREATE INDEX IF NOT EXISTS`) trên bảng cha partitioned `cdc_system.failed_sync_logs`:
    - `idx_fsl_unresolved_health (created_at, status, operation) WHERE status IN ('pending', 'failed', 'retrying', 'dead_letter')`
    - `idx_fsl_resolved_at_health (resolved_at DESC, created_at) WHERE status = 'resolved' AND resolved_at IS NOT NULL`
  - Không chạy DDL trong runtime (L083); migration được embed trong `migrations/embed.go` và chạy bởi `internal/migrate/runner.go` (`EV-20261126T153952-9872`).
- `cdc-cms-service/internal/infra/observability/system_health_queries.go` (`315` dòng < `600` LOC giới hạn God-file):
  - Tách câu truy vấn DLQ aggregate thành 2 nhánh trong **1 roundtrip SQL duy nhất** (subquery `u` cho 5 chỉ số unresolved + scalar subquery cho `resolved_24h_count`).
  - Giữ tường minh `WHERE status = 'resolved' AND resolved_at IS NOT NULL AND resolved_at > ? AND created_at >= ? AND created_at <= ?` và `WHERE status IN ('pending', 'failed', 'retrying', 'dead_letter') AND created_at >= ? AND created_at <= ?` để khớp predicate của 2 partial index và bảo toàn partition pruning trên `created_at`.
  - Bảo toàn tuyệt đối nhánh fail-closed `dlqQueryErr != nil` (L119).
- `cdc-cms-service/internal/infra/observability/system_health_dlq_alerts_test.go` (`315` dòng < `600` LOC):
  - Bổ sung `TestSystemHealth_DLQHealthIndexes_And_FastQuery_RealPostgres` gọi `migrate.Run`, kiểm tra sự tồn tại của cả 2 partial index trong `pg_indexes`, và đo thời gian chạy `queryFailedCount` trên PostgreSQL thật (`EV-20261126T153952-9872`).

## (b) Phản biện Concurrency, Runtime & Edge Cases (Chống suy diễn Smoke Test)
- **Bảng rỗng / 0 bản ghi unresolved:** Subquery `u` chỉ gồm các hàm `count(*)` không có `GROUP BY`, nên PostgreSQL luôn trả đúng 1 dòng với giá trị `0` (không làm mất `resolved_24h_count`).
- **Concurrency / Multi-worker:** Truy vấn hoàn toàn read-only (`PrepareStmt: false`, timeout theo `c.cfg.ProbeTimeout`), không giữ lock ghi; migration dùng `pg_advisory_lock` trong `internal/migrate/runner.go:48`.
- **Fail-closed:** Khi DB lỗi/timeout, `dlqQueryErr != nil` vẫn set `res["dlq_query_error"] = true` và không ghi 0 giả vào 6 count (`TestEvaluateAlerts_FailClosedWhenDLQQueryErrors_RealPostgres`, `EV-20261126T153952-9872`).
- **Security Gate:** Không có secret/PII, toàn bộ timestamp truyền bằng parameterized `?`, không chạy `git push`.

## (c) Bằng chứng Thực thi Vật lý (`EV-...` Receipts)
- `go build ./...`: `PASS` — biên lai `EV-20261126T153920-8f4a` (`exit=0`).
- `go vet ./...`: `PASS` — biên lai `EV-20261126T153946-f6a9` (`exit=0`).
- `go test ./internal/infra/observability/... -count=1 -v`: `PASS` — biên lai `EV-20261126T153952-9872` (`exit=0`):
  - `TestSystemHealth_DLQQueries_Alerts_And_SingleOwnerAutoResolve_RealPostgres`: `PASS` (0.62s) [`EV-20261126T153952-9872`]
  - `TestComputeAlerts_EmptyReturnsJSONArrayNotNull`: `PASS` (0.00s) [`EV-20261126T153952-9872`]
  - `TestEvaluateAlerts_FailClosedWhenDLQQueryErrors_RealPostgres`: `PASS` (0.11s) [`EV-20261126T153952-9872`]
  - `TestSystemHealth_DLQHealthIndexes_And_FastQuery_RealPostgres`: `PASS` (0.51s) — `migrate.Run` tạo cả 2 partial index trên `cdc_system.failed_sync_logs`; toàn bộ `queryFailedCount` (6 câu SQL) hoàn tất trong **47.47ms**, không còn cảnh báo `SLOW SQL >= 200ms` [`EV-20261126T153952-9872`].
  - `TestSystemHealthQueries_ActiveTransmutes_UserPausedAndSanitize_RealPostgres`: `PASS` (0.13s) [`EV-20261126T153952-9872`]

## (d) Self-Healing Log & Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)
- Không phát hiện lỗi hay regression ở S5; không cần vòng lặp tự sửa (`EV-20261126T153952-9872`).
- Rà soát Lessons cuối phiên: áp dụng `L081/L082`, `L083`, `L085`, `L119`; không vi phạm bài học nào (`EV-20261126T153952-9872`).

## (e) Decision Gate (`DG0` / `DG1` / `DG2` / `DG3`)
- `DG0`: `06_laya_summary_dg0_20261126T153009.json` (gate `PASS` sau resolve 4 FLAG, `EV-20261126T153952-9872`).
- `DG1` & `DG2`: `06_laya_summary_dg1_20261126T153129.json`, `06_laya_summary_dg2_20261126T153129.json` (gate `PASS` sau resolve 5 FLAG, `EV-20261126T153952-9872`).
- `DG3`: `06_laya_summary_dg3_20261126T154400.json` (gate `PASS` sau resolve 3 FLAG với `trusted_rounds: ["r1"]` sau lần sửa code cuối; đối chứng cùng biên lai runtime `EV-20261126T153920-8f4a`, `EV-20261126T153946-f6a9`, `EV-20261126T153952-9872`).

## (f) Tổng kết Bàn giao & Definition of Done (G1–G8)
- Đạt đầy đủ G1–G8 kèm bằng chứng vật lý `EV-20261126T153920-8f4a`, `EV-20261126T153946-f6a9`, `EV-20261126T153952-9872`.
