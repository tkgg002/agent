# Audit Report — MR !289 (`approval-service`)

- **Workspace:** `review-approval-service-mr289-20261126` | **Suffix:** `mr289` | **Mode:** Propose-Only Diff Review
- **Báo cáo chi tiết:** [review_report_mr289.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-approval-service-mr289-20261126/review_report_mr289.md)
- **Design Verdict:** `ON-PATTERN` | **Review Verdict:** `REQUEST_CHANGES` (`S0: 0 | S1: 3 | S2: 2 | S3: 1`)

## Mục 1: Phản biện từng dòng update / git diff & từng task
- Range: `39577e0b8e8920bded1431531a839842e2f60d5a..d9c686da980f9680b473a1bf2e70af4b79511ad4` (`feat/GP2-5648` → `develop`), 5 files (+226/-0 LOC), god-file `pkg/gperr/gperr.go` (804 LOC).
- Đã phản biện từng dòng diff trên cả 5 file (`domain/defined/err.resp.go`, `migrations/adjust_005_register_06rs_callback.sql`, `pkg/gperr/gperr.go`, `publish/apprtype.06rs.go`, `test/publish/offline/act_on_step_06rs_guards_case.go`) đối chiếu với call-site (`publish/act-on-step.appr.publish.go`, `publish/common.go`, `domain/logic/template.go`) và khuôn `05BS` (`ce824bd`).
- Kết luận 6 findings: 3 S1 (`rs06-sod-fail-open`, `rs06-cross-step-identity-mismatch`, `rs06-callback-periodcode-unvalidated`), 2 S2 (`gperr-god-file-growth`, `rs06-test-coverage-gaps`), 1 S3 (`rs06-stale-buildchanges-comment`). Không chỉnh sửa source code (Propose-Only).

## Mục 2: Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật
- Chạy test thật qua `evidence_run.py`: `EV-20261126T153935-3a80` (`go test ./...`, exit `0`) và `EV-20261126T154047-b945` (`TEST_TYPE=offline go test -v ./test -run TestSuite/step`, `332 passed, 0 failed`, exit `0`).
- Dù `EV-20261126T154047-b945` xanh, không suy diễn an toàn từ `rs06GuardStores` in-memory: đọc trực tiếp call-site `ActOnStep:86-90`, `ResolveActor:116-121` và `isSuperUser:182-197` đã chỉ ra F1 (fail-open khi DB lỗi) và F2 (bypass `DIVISION → EXTERNAL`).
- Ghi rõ `HYPOTHESIS` cho contract phía `auto-recon-service` (`onReconcilePeriodApproved`, `onReconcilePeriodRejected`) vì repo đó không có trên máy local.

## Mục 3: Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity
- MR không mở thêm goroutine nền hay ticker/heartbeat; `executeTemplates` dùng cơ chế `go s.executeTemplates(...)` có sẵn của `ActOnStep:190-194` với `InsertActionCallHistoryIfAbsent` (`publish/executor.go:52`) để chống gọi trùng.
- Với Quy tắc 4 trong `Handler06RS.BeforeDecision`: lưu ý kiểm tra đọc `flowDecisions` rồi `InsertDecision` ở `ActOnStep` nằm ngoài DB transaction/lock (đặc điểm chung của `ActOnStep`), và đặc biệt trên đường lỗi DB (`GetDecisionsByFlowId` timeout/err), việc fail-open ở `apprtype.06rs.go:134-138` làm gãy tính toàn vẹn control phân tách trách nhiệm.

## Mục 4: Kiểm tra suy diễn & báo cáo láo
- Mọi finding (F1–F6) đều gắn `REF: <abs_path>:<start>-<end>` khớp 100% file thật trên disk và đã được `laya_gate.py` xác thực vật lý (`evidence_error: ""`).
- Đã đối chiếu SHA head ở R0a (`d9c686da`) và kiểm lại trước R6 (`git ls-remote origin refs/merge-requests/289/head` → `d9c686da`, chưa merge vào `origin/develop`).
- Không che giấu trạng thái `source=git-only` (`title`/`description`/`state` = `UNAVAILABLE`), đã hỏi User xác nhận nhánh đích `develop` trước khi chạy diff.

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)
- Không vi phạm bài học nào trong `lessons/INDEX.md` (`L007`, `L015`, `L017`, `L054`, `L067`, `L071` đều được tuân thủ).
- R5 Decision Gate: Mode A `dg3` (`06_laya_summary_dg3_20261126T154229.json`, 6/6 claims resolved với `REF:` + `EV-20261126T153935-3a80`, `EV-20261126T154047-b945`, controls `true=1`, `false=2`); Mode B `review` (`06_laya_summary_dg3review_20261126T154237.json` → `gate=BLOCK`).
