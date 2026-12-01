# Audit Report — Diff Review MR !56 (`auto-reconcile-service`)

> Báo cáo review chi tiết đầy đủ theo chuẩn `diff-review` nằm tại [review_report_mr56.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-auto-reconcile-service-mr56-20261130/review_report_mr56.md). Verdict: **`REQUEST_CHANGES`** (Design Verdict: `ON-PATTERN`, S0: 0, S1: 7, S2: 3, S3: 0).

## 1. Phản biện từng dòng git diff & từng task (Line-by-Line Audit)
- Phạm vi `git diff b13a1cc4..2c16c3ea`: `16` files (`+2,018 / -37 LOC`), đã đối chiếu khuôn `03b9715` (`reconcileperiod` trên `develop`) và rà soát qua 4 lens độc lập (Security, Logic, Design, Contract).
- Phát hiện trọng yếu có `REF: <abs_path>:<start>-<end>` và quote nguyên bản trong `review_report_mr56.md`:
  - F1 [S1]: `GetPeriodForMerchant` (`service.go:275-289`, `dto.go:131-142`) không chặn kỳ chưa duyệt / kỳ `SHADOW` / kỳ bị huỷ và nhúng nguyên `PeriodView` nội bộ (lộ `createdBy`, `statusReason` chứa email nhân viên OPS, `approvalNo`, `configFeeId`).
  - F2 [S1]: `RecordApprovalDecision` (`service.go:908-924`, `messages.json:135-144`) gọi `requirePartnerConfirm` trước khi check `approvalNo`/idempotency và giả định sai rằng `approval-service` tự retry (`approval-service/publish/executor.go:52-70, 102-112`, `execute.appr.publish.go:138-145`).
  - F3 [S1]: `recordDecisionLocked` (`service.go:1131-1203`, `alerts.go:98-111`) thiếu rào `lease.Done()`, dùng `ctx` có thể đã huỷ cho `saveDecisionRowWithRetry` sau `periods.Save`, không đọc lại kiểm tra khi `Save` timeout, và `alertDecisionHistoryLost` bỏ sót `evidence`/`requestId`.
  - F4 [S1]: `getReconcilePeriodForMerchantAction` (`broker.go:469-486`) gọi trực tiếp `params.Get("txnSize").Int()` khi `params` có thể `nil`, gây panic không được bắt (`loggedAction` re-panic ở `broker.go:190`).
  - F5 [S1]: Thiếu giới hạn độ dài/format `reason`/`evidence` từ đối tác ngoài (`broker.go:492-512`) và nhánh `applied = 0` (`service.go:1139-1144`) cho phép flood `INSERT` đơn lẻ trên ClickHouse MergeTree.
  - F6 [S1]: Nhánh `mixedFlows` (`service.go:301-325`, `rows.go:91-123`) gán `SettlementAmount = 0` không phân biệt được với 0 VND thật, trả `transactions: null` thay vì `[]`, và cộng trừ tiền bằng `float64` (`entities.Amount`).
  - F7 [S1]: Tiếp tục phình god-file `service.go` (`1,931 LOC`, `+515`), `broker.go` (`1,166 LOC`, `+120`), `service_test.go` (`2,779 LOC`, `+789`).
  - F8–F10 [S2]: `context.Background()` không timeout (`broker.go:474,497`), thiếu SQL dry-run/write-guard/broker handler tests (`reconcile_period_repository.go:167-214`), và đối chiếu liên-repo `merchant-portal-gateway` (`response.helper.js:64-69` trả `message` ở top-level thay vì `data.errorMessage`; consumer routes chưa tồn tại trên bản local).

## 2. Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật
- Không suy diễn từ bộ unit test in-memory (`fakes_test.go`); đã chạy trực tiếp `go test -race -count=1 ./...` qua `evidence_run.py`:
  - `EV-20261130T161846-f515` (`go test -race -count=1 ./...`, exit=0): toàn bộ unit test hiện có biên dịch và chạy không race.
- Đã kiểm chứng chéo mã nguồn của 3 repo đối ứng thay vì đoán mò: `approval-service` (`executor.go`, `execute.appr.publish.go`, `retry-change.appr.publish.go`), `merchant-portal-gateway` (`authenticate.middleware.ts`, `response.helper.js`), `auth-service` (`auth.logic.js`). Phiên audit độc lập này chưa kết nối cụm ClickHouse/NATS live nên nêu rõ 3 truy vấn mới (`SaveDecision`, `DecisionByRequestID`, `LatestAppliedDecision`) chưa có dry-run SQL test hay kiểm chứng integration trên ClickHouse.

## 3. Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity
- **Concurrency & Lease (`pkgs/lock/jskv.go:194-222`):** `recordDecisionLocked` giữ lock `commitLockTTL` nhưng không rào `lease.Done()` trước `periods.Save` và `saveDecisionRowWithRetry`; do `reconcile_period_decisions` là MergeTree append-only không có `_ver`, hai worker khi mất lease có thể ghi 2 dòng `applied = 1` trái ngược nhau làm `LatestAppliedDecision` lệch khỏi `reconcile_periods.status`.
- **Timeout & Context Cancel:** `broker.go:474,497` truyền `context.Background()` không deadline vào write-path chờ lock (`decisionLockAttempts = 10`, `decisionLockBackoff = 200ms`); ngược lại `saveDecisionRowWithRetry` (`service.go:1173`) sau `periods.Save` lại không tách bằng `context.WithoutCancel(ctx)`, có thể làm mất dòng lịch sử `applied = 1` nếu `ctx` vừa bị huỷ.
- **Data Continuity:** `TerminalPeriodStatuses` (`reconcile_period.go:75`) giữ nguyên danh sách 3 trạng thái kết thúc, đảm bảo 3 trạng thái mới (`WAITING_PARTNER_CONFIRM`, `CONFIRMED`, `PARTNER_DISCREPANCY`) vẫn giữ khoá giao dịch trong `ActiveByGoopayCodes`.

## 4. Kiểm tra suy diễn & báo cáo láo (Anti-Speculation & Honesty Check)
- Tách bạch rõ các mục `VERIFIED` (có `file:line` nguyên bản và biên lai unit `EV-20261130T161846-f515`) với các mục `HYPOTHESIS` (thiếu L3 `.agent-project.json` và consumer routes phía `merchant-portal-gateway` chưa xuất hiện trên bản local).
- Trung thực ghi rõ R0a chạy ở chế độ `git-only` (`title`/`description`/`state` là `UNAVAILABLE`), nhánh đích `develop` do User xác nhận (`target_source=user`, `base_assumed=false`), và chế độ Propose-Only giữ nguyên 0 chỉnh sửa trong source code đích.

## 5. Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons)
- **Bài học đã áp dụng:** `G1` (No Overwrite file memory, append-only `05_progress`), `G2` (Propose-Only, tuyệt đối không sửa source code), `G3` (Laya Gate Mode B + Mode A đủ controls), `L076`/`L077`/`L082` (kiểm lock/network I/O, lease fencing, nil-safety và hợp đồng cross-repo).
- **Tự rà soát lỗi trong phiên:** Không vi phạm quy tắc bảo vệ memory hay Propose-Only; tách bạch rõ phạm vi bằng chứng unit test (`EV-20261130T161846-f515`) với các giới hạn chưa có hạ tầng ClickHouse/NATS live.

## 6. Kết quả QC & nhận xét từ `/laya_router` (`laya_gate.py` — DG1 & DG3)
- **Mode B (`laya_gate.py review`):** `06_laya_summary_dg3review_20261130T162810.json` → `gate=BLOCK` (`GATE_FALLBACK` từ `:8222` sang `:8200`; `16` files: `9 ACCEPT`, `7 BLOCK` gồm `messages.json`, `alerts.go`, `broker_test.go`, `reconcile_period.go`, `cluster_test.go`, `fakes_test.go`, `service_test.go`).
- **Mode A (`laya_gate.py run --stage dg3`):** `06_laya_summary_dg3_20261130T163712.json` → **`gate=PASS`** (`EV-20261130T161846-f515`; `trusted_rounds=["r3"]`; controls `2 true`, `2 false`; `7 ACCEPT` + `2 FLAG` đã resolve kèm `REF:` tuyệt đối vào `04_decisions_review-auto-reconcile-service-mr56-20261130.md`).
- **Mode A (`laya_gate.py run --stage dg1`):** `06_laya_summary_dg1_20261130T163714.json` → **`gate=PASS`** (`EV-20261130T161846-f515`; `trusted_rounds=["r3"]`; controls `2 true`, `2 false`; `1 ACCEPT` + `3 FLAG` đã resolve kèm `REF:` tuyệt đối vào `04_decisions_review-auto-reconcile-service-mr56-20261130.md`).
