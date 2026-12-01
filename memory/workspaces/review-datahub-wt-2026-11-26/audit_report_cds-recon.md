---
tier: Audit
suffix: cds-recon
parent_suffix: review_datahub_wt
skill: diff-review
repo: /Users/trainguyen/Documents/work/data-hub/centralized-data-service
base: c055a7f2fa8c5047b7d9cad9e1ff6237c63804e8
snap: 5755dfde9a0d51b455614614bf60c00c1d35d238
---
# Audit report — lens slice `cds-recon` (Propose-Only)

> Báo cáo này chỉ phủ slice recon. Dữ liệu máy đọc nằm ở `lens_cds-recon.json`. Báo cáo tổng hợp toàn review (`review_report_review_datahub_wt.md`, DG3) thuộc về coordinator.

## 1. Phạm vi
`internal/handler/recon/recon_sysops_handler.go`, `internal/service/recon/{recon_engine,recon_engine_run,recon_master_agent_cache,recon_rule_eval,recon_smoke,recon_smoke_guard,recon_smoke_skip,recon_source_agent,recon_source_index_probe,recon_stream_bucket_engine,recon_tier_a,recon_tier_b}.go` + test liên quan. Không gồm `dlq_*`.

## 2. Design verdict (R3.0)
**ON-PATTERN**. Khuôn: e82ed6e (master-agent cache), ab37d47 (index probe), 9d41783 (core recon). Có 2 chỗ lệch:
- Cache của index probe lưu cả kết quả lỗi, và khoá cache mất host.
- `GetMasterAgent` bị chép thành 2 bản (ReconCore và ChunkStreamBucketEngine) và đã khác nhau.

## 3. Findings
| ID | Sev | Status | Ref | Tóm tắt |
|---|---|---|---|---|
| B-LOG-01 | S1 | VERIFIED | centralized-data-service/internal/service/recon/recon_source_index_probe.go:80-96 | Khoá cache dùng `redactURL` nên mất host. Hai source cùng db.table dùng chung kết quả probe → có thể che drift thật (FN) hoặc chạy COLLSCAN trên source |
| B-LOG-03 | S1 | VERIFIED | centralized-data-service/internal/handler/recon/recon_sysops_handler.go:166-170 | `ExtendManualLease` update vô điều kiện, lỗi bị bỏ qua → retry thủ công chạy song song với DLQ worker; `MarkRetryFailure` có thể lật row đã `resolved` |
| B-LOG-02 | S2 | VERIFIED | centralized-data-service/internal/service/recon/recon_smoke_guard.go:265-288 | Source PG khi probe báo không có index thì không trừ bản ghi sau `hi` → drift giả |
| B-LOG-04 | S2 | VERIFIED | centralized-data-service/internal/service/recon/recon_smoke.go:212-216 | Lỗi khi lấy lock bị báo là "skipped: lock already held" và không cập nhật gauge → che lỗi DB |
| B-CON-01 | S2 | VERIFIED | centralized-data-service/internal/service/recon/recon_smoke.go:1074-1084 | Nhãn `cdc_pipeline_table_status` lệch với `recon_engine_run.go:285-291` |
| B-DES-01 | S2 | HYPOTHESIS | centralized-data-service/internal/service/recon/recon_stream_bucket_engine.go:188-194 | Factory master agent của bucket engine thiếu engineType |

Tổng: S0 = 0 · S1 = 2 · S2 = 4 · S3 = 0. Đề xuất cho slice này: **REQUEST_CHANGES** (do 2 finding S1).

## 4. Validation / Evidence
| EV | Lệnh | Exit |
|---|---|---|
| EV-20261126T152225-3830 | `go build ./...` | 0 |
| EV-20261126T152234-2e64 | `go vet ./internal/service/recon/ ./internal/handler/recon/` | 0 |
| EV-20261126T152240-7930 | `go test -run` có ký tự pipe (lệnh hỏng — bỏ qua) | 127 |
| EV-20261126T152247-b17f | `go test -count=1 -race ./internal/service/recon/ ./internal/handler/recon/` | 0 |

Phạm vi bằng chứng: EV-20261126T152247-b17f chỉ chạy unit/sqlmock. Các live test cần PG thật (INV-5) không nằm trong biên lai này, nên chưa có xác nhận trên hệ thống thật.

## 5. Adversarial notes
- Bỏ silent fallback về default master: chỉ áp dụng cho named connection. Key `''`/`default` vẫn trả `masterAgent` (recon_engine.go:178-183).
- Tách lock `smokeA_` khỏi `recon_` là chủ đích. Tier A/B vẫn giữ key cũ.
- Không land riêng được: `recon_rule_eval.go` phụ thuộc `internal/service/master/directive_registry.go`, file này đang untracked ở slice khác.

## 6. Security
- Index probe dùng placeholder `?` và `regexp.QuoteMeta`, không có lỗ SQL injection.
- Log dial dùng `redactURL`, không lộ secret.
- Không thấy PII/secret trong diff của slice này.

## 7. Phản biện từng dòng git diff
- Đã đọc `git diff c055a7f2..5755dfde` theo từng file trong phạm vi: sysops handler, engine, engine_run, master_agent_cache, smoke, smoke_guard, smoke_skip, source_agent, source_index_probe, stream_bucket_engine, tier_a, tier_b. File mới `recon_rule_eval.go` và `recon_source_index_probe.go` thì đọc toàn văn.
- Mỗi hàm đổi chữ ký hoặc hành vi đều đã grep caller (danh sách ở `no_finding_checked` trong `lens_cds-recon.json`).

## 8. Kiểm tra suy diễn & báo cáo láo
- Finding VERIFIED nào cũng có ref `file:line` và quote code khớp SNAP trên đĩa. Các ref đã đối chiếu lại bằng `sed -n` sau khi ghi JSON.
- B-DES-01 ghi rõ là HYPOTHESIS vì chưa chạy với master MySQL.
- Không suy diễn "hệ thống thật đã pass" từ test unit/sqlmock (xem mục 4).
- Lens này không chạy DG3/laya_gate; bước đó thuộc coordinator khi gộp các `lens_*.json`.

## 9. Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)
- Lỗi tự gặp trong phiên: truyền `-run 'A|B'` qua `evidence_run.py` thì shell hiểu `|` là pipe (EV-20261126T152240-7930, exit 127). Cách sửa: chạy cả package không dùng `-run`. Nếu coordinator muốn, có thể ghi thành lesson (truyền regex có ký tự shell qua wrapper evidence).
- Không có lần nào User sửa lưng trong phiên; không vi phạm lesson G1/G2.
