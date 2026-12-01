# 08. Tasks — `dlq_health_slow_sql`

## Task List
- [x] **T1 (S1–S2):** Điều tra câu SQL tại `system_health_queries.go:120-134`, đối chiếu DDL/index trên `cdc_system.failed_sync_logs` (`010_partitioning.sql`, `105_alter_failed_sync_logs_dlq_v2.sql`), callers (`system_health_collector.go`, `system_health_compute.go`, `system_health_alerts.go`) và tests (`system_health_dlq_alerts_test.go`, `system_health_queries_test.go`).
- [x] **T2 (S2.5 — DG0):** Chạy Pre-Plan Critique (`laya_gate.py run --stage dg0`) kiểm chứng giả định nguyên nhân gốc rễ.
- [x] **T3 (S3 — Solution + DG1/DG2):** Thiết kế 1 giải pháp tối ưu duy nhất tại `09_tasks_solution_dlq_health_slow_sql.md` (partial covering indexes + tách nhánh truy vấn active unresolved vs resolved 24h trong 1 roundtrip SQL), chạy `laya_gate.py run --stage dg12` và chờ User `APPROVE`.
- [x] **T4 (S4 — Execute, sau APPROVE):** Tạo migration mới `migrations/schema/recon_dlq/107_optimize_failed_sync_logs_dlq_health_indexes.sql`, cập nhật `system_health_queries.go`, bổ sung test verify cả kết quả đúng + latency thật trên Postgres (`EV-20261126T153952-9872`).
- [x] **T5 (S5–S6 — Audit & Close):** Chạy `go build ./...` (`EV-20261126T153920-8f4a`), `go vet ./...` (`EV-20261126T153946-f6a9`), `go test ./internal/infra/observability/... -count=1 -v` (`EV-20261126T153952-9872`), `DG3`, ghi `audit_report_dlq_health_slow_sql.md` và chạy `verify_governance.py`.

## Definition of Done
- Câu SQL DLQ health không còn full heap scan 30 ngày các dòng `resolved` cũ.
- Bảo toàn 100% 6 chỉ số DLQ và cơ chế fail-closed khi query lỗi.
- Pass `go build`, `go vet`, integration test thật với Postgres, `DG3` và `verify_governance.py`.
