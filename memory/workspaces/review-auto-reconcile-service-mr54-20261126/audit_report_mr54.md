# Audit Report — Diff Review MR !54 (`auto-reconcile-service`)

> Báo cáo review chi tiết đầy đủ theo chuẩn `diff-review` nằm tại [review_report_mr54.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-auto-reconcile-service-mr54-20261126/review_report_mr54.md). Verdict: **`BLOCK`** (S0: 6, S1: 11, S2: 5).

## 1. Phản biện từng dòng git diff & từng task (Line-by-Line Audit)
- Phạm vi `git diff 5bd0ce92..32fd4e48`: `70` files (`+7,970 / -196 LOC`), đã đối chiếu khuôn `938d240` (`feeengine`) & `e33a4f6` (`settlementconfig`) và rà soát qua 4 lens độc lập (Security, Logic, Design, Contract).
- Phát hiện trọng yếu có `REF: <abs_path>:<start>-<end>` và quote nguyên văn: thiếu `excelize` trong `go.mod` (`export/xlsx.go:17`, `EV-20261126T153855-f0b0`), `InexactFloat64()` trên money-path (`service.go:941`), gọi `SubmitPeriodApproval` trước `periods.Save` không có idempotency/compensation (`service.go:418-432`), rò rỉ S3 presigned URL (`storage/client.go:188-191`), route `/v1/settlement/periods*` thiếu auth (`router.go:25-29`), lệch bộ lọc `SETTLED` giữa Bảng kê và `SettlementAmount` (`reconcile_period_repository.go:345-358` vs `fee_row_repository.go:178-184`), migration `018`/`019` trùng staging (`018_reconcile_periods.sql:4-14`), `RecreatePeriod` không gửi duyệt (`service.go:518-532`), God-file `service.go` (1,316 LOC) & `broker.go` (1,019 LOC).

## 2. Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật
- Không suy diễn từ unit test giả lập; đã chạy trực tiếp `go test ./...` qua `evidence_run.py` và thu biên lai thật:
  - `EV-20261126T153855-f0b0` (`go test ./...`, exit=1): chứng minh vật lý MR !54 **không biên dịch được** do thiếu `github.com/xuri/excelize/v2` trong `go.mod`.
  - `EV-20261126T154109-2223` (`go test` các package không phụ thuộc `reconcileperiod/export`, exit=0): toàn bộ unit/SQL/write-guard test còn lại đều đạt (`exit=0`).
- Đã đối chiếu trực tiếp schema cột `merchant_reconcile_results.reconcile_date` (`004_service_owned_tables.sql:88` là `Nullable(Date)`) và kiểm tra 2 repo đối ứng (`approval-service`, `merchant-service`) thay vì đoán mò.

## 3. Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity
- **Concurrency / TOCTOU (`B-LOG-09`):** Dashboard `Reload`/`UpdateMerchant`/`Job` kiểm `periodHolder` ngoài khoá chung với `CreatePeriod`, cho phép `Reload` (có 2 RPC mạng ở giữa) ghi đè `amount` sau khi kỳ đã chụp số.
- **Lock TTL & Cancellation (`B-LOG-15`/`B-LOG-10`):** `submitApprovalLocked` giữ lock `PeriodKey` qua build `.xlsx` + S3 PUT (3×30s) + 2 RPC approval nhưng không kiểm `lease.Done()` trước `SubmitPeriodApproval`/`Save`; cả 3 Moleculer clients block cứng `<-brk.Call(...)` bỏ qua `ctx.Done()`; 8 Moleculer actions dùng `context.Background()` không timeout.
- **Data Continuity (`F-LOG-09`):** `periodTransactions` gồm `MATCHED + SETTLED` nhưng `SettlementAmount` (`monthlyFeeTransactions`) bỏ qua `SETTLED`, gây lệch dữ liệu ngay trên cùng bản ghi kỳ.

## 4. Kiểm tra suy diễn & báo cáo láo (Anti-Speculation & Honesty Check)
- Tách bạch rõ các mục đã xác chứng bằng mã nguồn / biên lai thật (`EV-20261126T153855-f0b0`, `EV-20261126T154109-2223`) với các mục `HYPOTHESIS` (biên mạng Ingress/NetworkPolicy, mức cô lập NATS ACL, và hợp đồng `storage-gateway.getPresignedUploadUrlS3` / `admin-portal-*` chưa có trên bản local).
- Trung thực ghi rõ R0a chạy `git-only` (`title`/`description`/`state` là `UNAVAILABLE`) và nhánh đích `develop` do User xác nhận.

## 5. Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons)
- **Bài học đã áp dụng:** `L007` (R3.0 template-first + layer dependency check), `L015`/`L017` (verbatim REF + control calibration cho `laya_gate.py`), `L054` (tuyệt đối Propose-Only, không sửa source code), `L067` (chạy `go test ./...` qua `evidence_run.py` bắt được lỗi thiếu `go.mod` — `EV-20261126T153855-f0b0`), `L071` (Direct Summary đầu phản hồi).
- **Tự rà soát lỗi trong phiên:** Lần chạy DG3 đầu tiên có 1 claim `F08` chứa dấu `...` trong quote nên bị `laya_gate.py` `BLOCK`; đã sửa ngay về quote nguyên văn (`broker.go:328-336`) và re-run sạch. Không vi phạm quy tắc bảo vệ memory hay Propose-Only.

## 6. Kết quả QC & nhận xét từ `/laya_router` (`laya_gate.py` — DG3)
- **Mode B (`laya_gate.py review`):** `06_laya_summary_dg3review_20261126T154436.json` → `gate=BLOCK` (`70` files: `44 ACCEPT`, `26 BLOCK`).
- **Mode A (`laya_gate.py run --stage dg3`):** `06_laya_summary_dg3_20261126T154807.json` → `gate=PASS` (`EV-20261126T154109-2223`; `3 ACCEPT` + `7 FLAG` đã resolve kèm `REF:` tuyệt đối vào `04_decisions_*`; controls `2 true / 2 false`).
