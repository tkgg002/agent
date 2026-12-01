# 08. Tasks — Kiểm tra & Bổ sung Config Batch Size cho Transmute (`transmute_batch_config`)

## Danh sách đầu việc (Master Workflow S0 → S6)

- [x] **T1 (S0–S1):** Boot S0, đọc `GEMINI.md` + `lessons/INDEX.md` + `04_pipeline_cdc_and_kafka.summary.md`, kiểm tra VegaML `:8222`, khởi tạo workspace `TransmuteBatchConfig20261126` (`01`, `05`, `08`).
- [x] **T2 (S2 — Investigate):** Quét toàn bộ điểm kiểm soát số lượng record trong luồng Transmute trên `centralized-data-service` (và kiểm tra liên đới `cdc-cms-service` nếu có):
  - `config/config.go`, `config/config-*.yml`
  - `internal/server/*` (wiring `WorkerConfig` & hot-reload nếu có)
  - `internal/handler/master/*` (`transmute_handler.go`, `debounce.go`, `transmute_consumer_pool.go`, `transmute_poison_pill_split.go`, `transmute_event_date_split.go`, ...)
  - `internal/service/master/*` (`transmuter.go`, `transmuter_events_batch.go`, `transmuter_multi_shadow.go`, `transmuter_multi_shadow_catchup.go`, `transmuter_mongo.go`, `transmuter_mysql.go`, `transmuter_clickhouse.go`, `transmute/*`, ...)
  - `internal/handler/shadow/*` (nếu có chỗ gom trigger events gửi sang Transmute)
- [x] **T3 (S2.5 — Pre-Plan Critique / DG0):** Phản biện giả định từ câu hỏi của User (`"path"` vs `"batch"`, các thông số đang hardcode vs đã có sẵn trong `WorkerConfig`), chạy `laya_gate.py run --stage dg0` (PASS).
- [x] **T4 (S3 — Solution + DG1/DG2):** Viết phương án tối ưu duy nhất + Code Demo vào `09_tasks_solution_transmute_batch_config.md`, chạy `laya_gate.py run --stage dg1` (gộp `S-*` + `D-*`, PASS), trình User báo cáo hiện trạng + Code Demo và dừng chờ `APPROVE`.
- [ ] **T5 (S4 — Execute sau APPROVE):** Tạo git restore-point local, triển khai sửa config + wiring + unit tests (Red→Green), chạy `go build ./...`, `go vet ./...`, `go test ./... -count=1` qua `evidence_run.py`.
- [ ] **T6 (S5–S6 — Audit & Close):** Adversarial audit line-by-line, chạy `laya_gate.py run --stage dg3` & `review`, ghi `audit_report_transmute_batch_config.md`, append `DONE` vào `05_progress_transmute_batch_config.md`, chạy `verify_governance.py`.

## Definition of Done
1. Trả lời đầy đủ, chính xác kèm `file:line` tất cả các mức batch/chunk/limit hiện tại của luồng Transmute.
2. Cấu hình được đưa vào `config/config.go` (`WorkerConfig` + `envBinds` + default an toàn), đồng bộ YAML (`config-sample.yml`, `config-local.yml`, `config-local_dev.yml`, `config-production.yml`), và nối dây đầy đủ từ `server` xuống `handler`/`service` (không bỏ sót điểm hardcode nào trong phạm vi đồng ý).
3. Unit test chứng minh đọc từ YAML, override qua ENV, fallback default khi không cấu hình/`<= 0`, và thực sự chi phối runtime của Transmute (Red→Green).
4. `go build ./...`, `go vet ./...`, `go test ./... -count=1` PASS với biên lai `EV-...`; `DG3` PASS; `verify_governance.py` PASSED.
