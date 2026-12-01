# 08. Tasks — `recon_slow_sql`

## Task List
- [x] **T1 (S1–S2):** Điều tra 3 SLOW SQL bằng `EXPLAIN (ANALYZE, BUFFERS)` & benchmark thật trên PostgreSQL `localhost:5433` (`cdc_recon_smoke_result`: 663,935 rows / 759 MB).
- [x] **T2 (S2.5 — DG0):** Chạy Pre-Plan Critique (`laya_gate.py run --stage dg0` → `PASS`).
- [x] **T3 (S3 — Solution + DG1/DG2):** Viết giải pháp chi tiết + Code Demo tại `09_tasks_solution_recon_slow_sql.md`, chạy `laya_gate.py run --stage dg12` → `PASS`, phản biện bổ sung evidence 2-way `EXCEPT`, schema `NOT NULL` và FE caller, nhận User `APPROVE`.
- [x] **T4 (S4 — Execute, sau APPROVE):** Cập nhật `recon_read_repo_gorm.go` (F1 capped count + deep pagination short-circuit + bảo toàn `excludeSmoke=true`; F2 recursive loose index scan với `WHERE shadow_table IS NOT NULL`), `activity_log_read_repo_gorm.go` (F3 operation pushdown + 6 CTE Hash Left Join), và thêm 2 file integration test thật (`recon_read_repo_perf_test.go`, `activity_log_daily_flow_perf_test.go`).
- [x] **T5 (S5–S6 — Verify & Close):** Chạy `go build ./...` (`EV-20261127T102817-2f3b`), `go vet ./...` (`EV-20261127T102820-bc2b`), `go test ./internal/infra/persistence/recon/... ./internal/infra/persistence/system/... -count=1 -v` (`EV-20261127T102821-1e9c`), `DG3 PASS`, `audit_report_recon_slow_sql.md`, `verify_governance.py`.
