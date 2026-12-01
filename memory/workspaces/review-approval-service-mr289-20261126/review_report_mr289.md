MR !289 | UNAVAILABLE (candidate: `feat/GP2-5648`) → `develop` (`target_source=user`, `base_assumed=false`) | `state=UNAVAILABLE` | `nguồn=git-only` (`unavailable=[title, description, state, source_branch, target_branch]`) | `head=d9c686da`

> **Lưu ý R0a:** API GitLab (`glab`/REST) chưa xác thực trên máy nên metadata MR (`title`, `description`, `state`) ở trạng thái `UNAVAILABLE`. Nhánh đích `develop` đã được User xác nhận trực tiếp (`merge-base = 39577e0b`). Cách bật API nếu cần lấy description: `glab auth login --hostname gitlab.goopay.vn` hoặc export `GITLAB_TOKEN` (scope `read_api`).

# Review Report — `mr289`

- **Repo:** `/Users/trainguyen/Documents/work/approval-service` | **Range:** `39577e0b..origin/mr/289` (`39577e0..d9c686d`)
- **Commit:** `d9c686da` — `[GP2-5635][GP2-5648] feat: add error codes for 06RS approval process and implement validation rules`
- **Ngày:** `2026-11-26` | **Agent:** Gemini 4 Neon | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4: security, logic, design, contract) | L2 packs: `fintech` (đọc trực tiếp vì repo chưa có `.agent-project.json`) | L3 profile: `none` (`CLAUDE.md` của repo đã được đối chiếu)
- **Scope file:** [scope_mr289.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-approval-service-mr289-20261126/scope_mr289.json) (R0, 0 token)
- **Trạng thái head:** fetch R0a lúc `2026-11-26T15:35:23+07:00`, xác nhận lại trước R6 lúc `2026-11-26T15:42:57+07:00` (`git ls-remote origin refs/merge-requests/289/head`) | head `d9c686da980f9680b473a1bf2e70af4b79511ad4` | **còn mới, chưa merge vào `origin/develop`**.

## 0. Design Verdict (R3.0, đứng đầu, bắt buộc)
**`ON-PATTERN`** — khuôn: `05BS DecisionGuard` @ `ce824bd` & `05BT action_template migration` @ `9bd6a87` (tìm bằng: `git log --oneline -n 15 39577e0b -- publish/ migrations/ test/publish/offline/`)

| Lớp | Khuôn dùng (`ce824bd` / `9bd6a87`) | Diff dùng (`d9c686d`) | Lệch? | REF khuôn / REF diff |
| :--- | :--- | :--- | :---: | :--- |
| Mã lỗi (`defined` + `gperr`) | Append `ErrBS05*` cuối `const iota` ở `err.resp.go` + helper tại `pkg/gperr/gperr.go` | Append `ErrRS06ReasonRequired`, `ErrRS06AlreadyDecided` cuối `const iota` + `RS06ReasonRequired`, `RS06AlreadyDecided` | ✔ | `domain/defined/err.resp.go:114-116` / `:125-126`; `pkg/gperr/gperr.go:519-536` |
| Guard quyết định (`DecisionGuard`) | Implement `BeforeDecision` trên `Handler05BS` (`apprtype.05bs.go:166`), **fail-closed** khi lỗi đọc state (`:193-195`) | Implement `BeforeDecision` trên `Handler06RS` (`apprtype.06rs.go:123`), nhưng **fail-open** (`return nil`) trên 3 nhánh lỗi (`:134-151`) | ✘ (lỗi hành vi, xem F1) | `publish/apprtype.05bs.go:166-211` / `publish/apprtype.06rs.go:123-160` |
| Đăng ký callback (`action_template`) | `migrations/adjust_002_register_05bt.sql` dùng `INSERT ... ON DUPLICATE KEY UPDATE` idempotent, không `;` trong comment | `migrations/adjust_005_register_06rs_callback.sql` dùng `INSERT ... ON DUPLICATE KEY UPDATE` idempotent, render `{{jsonStr ...}}` qua `executeTemplates` | ✔ | `migrations/adjust_002_register_05bt.sql:8-16` / `migrations/adjust_005_register_06rs_callback.sql:12-20` |
| Test offline | `test/publish/offline/act_on_step_05bs_packversion_case.go` + `test/migrations/offline/register_05bs_case.go` | `test/publish/offline/act_on_step_06rs_guards_case.go` (chưa bổ sung test migration cho `adjust_005`) | ✔ (nhẹ, xem F5) | `test/publish/offline/act_on_step_05bs_packversion_case.go:1-120` / `test/publish/offline/act_on_step_06rs_guards_case.go:1-136` |

- **Số đo 0-token:** file mới theo lớp: `diff 2 / khuôn 0` (1 migration `adjust_005` + 1 offline test file) | LOC: `diff +226 / khuôn +301` (`0.75x`) | điểm mở rộng có sẵn bị bỏ qua: `none` (tái dùng đúng `DecisionGuard`, `gperr`, `adjust_*.sql` auto-runner, `executeTemplates` + `jsonStr`, `framework.Register`).
- **Kết luận R3.0:** Diff đi đúng khuôn kiến trúc của repo (`ON-PATTERN`), không dựng stack song song hay chèn `if/else` vào core `ActOnStep`. Các vấn đề cần chặn nằm ở logic bảo vệ Quy tắc 4 (fail-open + lệch định danh nội bộ/đối tác) và contract `periodCode`.

## 1. Verdict
**`REQUEST_CHANGES`** — S0: `0` | S1: `3` | S2: `2` | S3: `1`

> Có **3 finding mức S1** cần sửa trước khi merge: (1) `Handler06RS.BeforeDecision` đang **fail-open** trên control phân tách trách nhiệm (Quy tắc 4) dù tiền đề trong comment sai đối với `GetDecisionsByFlowId`; (2) phép so sánh `d.By == decidedBy` bị **bypass Quy tắc 4** khi cùng 1 người duyệt bước nội bộ (`DIVISION` lưu `EmpNo`) và bước đối tác (`EXTERNAL` trả raw email); (3) callback `adjust_005` phụ thuộc `.InitialState.periodCode` nhưng `ValidateInitialState` chưa kiểm tra `periodCode` (có thể gửi `"periodCode":null` sang `auto-recon-service`).

## 2. Scope (từ `scope_mr289.json`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `5 / 2 / 0` |
| LOC +/- | `+226 / -0` |
| Layers touched | `domain/defined`, `migrations`, `pkg/gperr`, `publish`, `test/publish/offline` |
| `chokepoints_touched` | `none` (repo chưa khai báo `.agent-project.json`) |
| `god_files` (> `600`) | `pkg/gperr/gperr.go (804 LOC, +19)` |
| `money_path` files | `1` (`publish/apprtype.06rs.go` — luồng đối soát/quyết toán 06RS) |
| `layer_violations` | `0` |

## 3. Findings (xếp theo severity, gộp theo `root_cause`)

### [S1] `B-LOG-06` / `B-SEC-13` — Fail-open trên control phân tách trách nhiệm (Quy tắc 4) trong `Handler06RS.BeforeDecision`
- **root_cause:** `rs06-sod-fail-open`
- **REF:** `/Users/trainguyen/Documents/work/approval-service/publish/apprtype.06rs.go:132-151`
- **Quote:**
  ```go
  	stepsResult := stores.GetStepsByFlowId(approval.ApproveFlowNo)
  	decisionsResult := stores.GetDecisionsByFlowId(approval.ApproveFlowNo)
  	if stepsResult.IsErr() || decisionsResult.IsErr() {
  		logger.Warn("BeforeDecision: đọc steps/decisions của flowNo=%d thất bại, bỏ qua Quy tắc 4: steps=%v decisions=%v",
  			approval.ApproveFlowNo, stepsResult.Error(), decisionsResult.Error())
  		return nil
  	}
  ...
  	currentStep, found := flow.FindCurrentStep()
  	if !found {
  		logger.Warn("BeforeDecision: không tìm thấy bước đang chờ của flowNo=%d, bỏ qua Quy tắc 4", approval.ApproveFlowNo)
  		return nil
  	}
  	decidedBy, resolveErr := ResolveActor(currentStep.StepType, r.DecidedBy, stores)
  	if resolveErr != nil {
  		logger.Warn("BeforeDecision: ResolveActor(%s) thất bại, bỏ qua Quy tắc 4: %v", r.DecidedBy, resolveErr)
  		return nil
  	}
  ```
- **Vì sao:** Comment ở dòng 119–122 lập luận fail-open an toàn vì *"ActOnStep đã đọc được cùng dữ liệu đó ngay trước khi gọi guard"*, nhưng kiểm tra call-site cho thấy tiền đề này **sai**: `ActOnStep` tại `publish/act-on-step.appr.publish.go:86-90` **nuốt lỗi `decisionsResult.IsErr()`** và đi tiếp với `flowDecisions = nil`. Khi DB chập chờn/timeout trên `GetDecisionsByFlowId`, cả `ActOnStep` lẫn `BeforeDecision` đều bỏ qua lỗi và trả `nil`, cho phép cùng 1 người duyệt 2 bước trên luồng tiền `06RS` — trái nguyên tắc fail-closed của control SoD (`B-SEC-13`, `B-LOG-06`) và lệch khuôn `Handler05BS.BeforeDecision` (`publish/apprtype.05bs.go:192-195`).
- **Blast-radius:** `publish/act-on-step.appr.publish.go:138-143` (call-site `DecisionGuard.BeforeDecision`), mọi yêu cầu duyệt `06RS`.
- **Gợi ý sửa:** Đổi 3 nhánh lỗi sang **fail-closed**: trả `gperr.Store(...)` khi `stepsResult.IsErr() || decisionsResult.IsErr()`, `gperr.NoUndecidedStep(approval.ApprNo)` khi `!found`, và trả `resolveErr` khi `ResolveActor` lỗi (đồng thời cân nhắc xử lý `decisionsResult.IsErr()` ngay tại `ActOnStep:86-90`).
- **Gate:** `laya dg3 = PASS (resolved)` | `laya review = BLOCK (publish/apprtype.06rs.go: REJECT_LOGIC)`

### [S1] `B-LOG-05` / `F-SEC-03` — Bypass Quy tắc 4 khi cùng 1 người duyệt bước nội bộ (`DIVISION`/`EMPLOYEE`) và bước đối tác (`EXTERNAL`) do lệch định danh (`EmpNo` vs `email`)
- **root_cause:** `rs06-cross-step-identity-mismatch`
- **REF:** `/Users/trainguyen/Documents/work/approval-service/publish/apprtype.06rs.go:147-159`
- **Quote:**
  ```go
  	decidedBy, resolveErr := ResolveActor(currentStep.StepType, r.DecidedBy, stores)
  	if resolveErr != nil {
  		logger.Warn("BeforeDecision: ResolveActor(%s) thất bại, bỏ qua Quy tắc 4: %v", r.DecidedBy, resolveErr)
  		return nil
  	}

  	for _, d := range flowDecisions {
  		if d.By == decidedBy && (d.Decision == models.DecisionApprove || d.Decision == models.DecisionReject) {
  			ec := gperr.RS06AlreadyDecided(approval.ApprNo)
  			return &ec
  		}
  	}
  	return nil
  ```
- **Vì sao:** Với `06RS`, bước `EXTERNAL` luôn đứng sau ít nhất 1 bước nội bộ (`publish/apprtype.06rs.go:60-73`). Ở bước nội bộ (`DIVISION`/`EMPLOYEE`), `ResolveActor` (`publish/common.go:116-121`) chuẩn hoá email → `EmpNo` (VD: `"E001"`) rồi ghi vào `d.By`. Ở bước `EXTERNAL`, `ResolveActor` trả nguyên raw email (VD: `"ops@goopay.vn"`). Khi cùng 1 người (superuser qua `isSuperUser` tại `publish/common.go:182-197`, vốn chấp nhận cả email chứa `@` lẫn `EmpNo`, hoặc nhân viên có email nằm trong danh sách email đối tác của `CanAct` tại `publish/apprtype.06rs.go:106-110`) duyệt bước 1 rồi duyệt bước 2, phép so sánh `d.By == decidedBy` (`"E001" == "ops@goopay.vn"`) trả `false` → **bypass hoàn toàn Quy tắc 4**.
- **Blast-radius:** Mọi flow `06RS` có cấu trúc `DIVISION → EXTERNAL` khi superuser hoặc nhân viên trùng email đối tác thao tác.
- **Gợi ý sửa:** Chuẩn hoá/so khớp đồng thời cả `EmpNo` và `EmpEmail` (không phân biệt hoa-thường bằng `strings.EqualFold`) thông qua `EmployeeStore` khi đối chiếu `d.By` với `decidedBy` và `r.DecidedBy`; bổ sung test case `DIVISION → EXTERNAL` vào `act_on_step_06rs_guards_case.go`.
- **Gate:** `laya dg3 = PASS (resolved)` | `laya review = BLOCK (publish/apprtype.06rs.go: REJECT_LOGIC)`

### [S1] `B-CON-04` / `B-LOG-05` — Callback `adjust_005` dùng `.InitialState.periodCode` nhưng `Handler06RS.ValidateInitialState` không validate `periodCode`
- **root_cause:** `rs06-callback-periodcode-unvalidated`
- **REF:** `/Users/trainguyen/Documents/work/approval-service/migrations/adjust_005_register_06rs_callback.sql:12-14`
- **Quote:**
  ```sql
  INSERT INTO action_template (template_code, service_name, action_name, params_schema, approval_prefix, effect_day, trigger_state, change_type, created_by) VALUES
  ('06RS_period_approved', 'auto-recon-service', 'onReconcilePeriodApproved', '{"approvalNo":{{jsonStr .ApprNo}},"periodCode":{{jsonStr .InitialState.periodCode}}}', '06RS', '2020-01-01', NULL, NULL, 'SYSTEM'),
  ('06RS_period_rejected', 'auto-recon-service', 'onReconcilePeriodRejected', '{"approvalNo":{{jsonStr .ApprNo}},"periodCode":{{jsonStr .InitialState.periodCode}},"reason":{{jsonStr .RejectReason}}}', '06RS', '2020-01-01', 'REJECT', NULL, 'SYSTEM')
  ```
- **Vì sao:** `Handler06RS.ValidateInitialState` (`publish/apprtype.06rs.go:33-39`) hiện chỉ yêu cầu `partnerCode` và không kiểm tra `periodCode`. Nếu một phiếu `06RS` được tạo thiếu `periodCode` trong `initialState`, `jsonStr` (`domain/logic/template.go:27-33`) sẽ `json.Marshal(nil)` thành `"periodCode":null`, khiến callback `onReconcilePeriodApproved` / `onReconcilePeriodRejected` chỉ nổ lỗi ở bước terminal sau khi đã duyệt xong. Ngoài ra, theo `B-CON-18`: `HYPOTHESIS: cần kiểm repo auto-recon-service` (không có bản clone local trong workspace) để xác nhận tên action `onReconcilePeriodApproved` / `onReconcilePeriodRejected` và schema các field `approvalNo`, `periodCode`, `reason`.
- **Blast-radius:** `publish/act-on-step.appr.publish.go:190-194,268-286` (`executeTemplates`), `publish/executor.go:34-121` (`TemplateExecutor.Execute`), và consumer `auto-recon-service`.
- **Gợi ý sửa:** Bổ sung kiểm tra `periodCode` non-empty trong `Handler06RS.ValidateInitialState` (hoặc xác nhận rõ chính sách với phiếu cũ không có `periodCode`), và xác nhận contract 2 đầu với `auto-recon-service`.
- **Gate:** `laya dg3 = PASS (resolved)`

### [S2] `B-DES-06` — Nhồi thêm vào god-file `pkg/gperr/gperr.go` (804 LOC > 600 LOC)
- **root_cause:** `gperr-god-file-growth`
- **REF:** `/Users/trainguyen/Documents/work/approval-service/pkg/gperr/gperr.go:519-536`
- **Quote:**
  ```go
  // RS06ReasonRequired is Quy tắc 5: rejecting a 06RS step requires a reason.
  func RS06ReasonRequired() defined.ErrorCode {
  	return defined.ErrorCode{
  		Code:    defined.ErrRS06ReasonRequired,
  		State:   defined.Error,
  		Message: "Vui lòng nhập lý do từ chối",
  	}
  }
  ```
- **Vì sao:** `scope.py` ghi nhận `pkg/gperr/gperr.go` đạt `804 LOC` (+19 LOC trong MR này), vượt ngưỡng `600 LOC`. Đây là nợ kỹ thuật sẵn có của repo; không chặn riêng lẻ nhưng nên tách dần theo nhóm nghiệp vụ (VD: `pkg/gperr/rs06.go`).
- **Blast-radius:** Chỉ nội bộ package `pkg/gperr`.
- **Gợi ý sửa:** Có thể giữ tạm để khớp khuôn hiện tại hoặc tách các helper `RS06*` sang file riêng trong package `gperr` ở đợt dọn dẹp tiếp theo.
- **Gate:** `laya dg3 = PASS (resolved)`

### [S2] `B-LOG-20` — Thiếu test case biên/lỗi cho `BeforeDecision` và thiếu test migration cho `adjust_005_register_06rs_callback.sql`
- **root_cause:** `rs06-test-coverage-gaps`
- **REF:** `/Users/trainguyen/Documents/work/approval-service/test/publish/offline/act_on_step_06rs_guards_case.go:97-135`
- **Quote:**
  ```go
  func init() {
  	framework.Register(
  		framework.AssertCase{
  			TestType: framework.Offline, TestDomain: framework.DomainStep,
  			CaseName: "ActOnStep blocks a 06RS reject without a reason",
  ...
  		framework.AssertCase{
  			TestType: framework.Offline, TestDomain: framework.DomainStep,
  			CaseName: "ActOnStep blocks the same person deciding a second 06RS step of the same approval",
  ```
- **Vì sao:** File test mới chỉ kiểm 2 kịch bản cơ bản (reject với `""` và approve 2 bước `DIVISION → DIVISION`). Còn thiếu: (1) reject với lý do toàn khoảng trắng `"   "`; (2) người đã approve bước 1 thực hiện `REJECT` ở bước 2; (3) fail-closed khi `GetDecisionsByFlowId` trả lỗi (sau khi sửa F1); (4) `DIVISION → EXTERNAL` cùng 1 actor (sau khi sửa F2); (5) test trong `test/migrations/offline/` xác nhận `adjust_005_register_06rs_callback.sql` idempotent và `ResolveTemplate` render ra JSON hợp lệ cho cả `BuildNotificationData` lẫn `BuildRejectData`.
- **Blast-radius:** Độ phủ kiểm thử offline của `06RS`.
- **Gợi ý sửa:** Bổ sung các case trên vào `act_on_step_06rs_guards_case.go` và `test/migrations/offline/register_06rs_case.go`.
- **Gate:** `laya dg3 = PASS (resolved)` | `laya review = BLOCK (test/publish/offline/act_on_step_06rs_guards_case.go: REJECT_LOGIC)`

### [S3] `B-DES-15` — Comment cũ ở `Handler06RS.BuildChanges` mâu thuẫn với `adjust_005_register_06rs_callback.sql`
- **root_cause:** `rs06-stale-buildchanges-comment`
- **REF:** `/Users/trainguyen/Documents/work/approval-service/publish/apprtype.06rs.go:41-45`
- **Quote:**
  ```go
  // BuildChanges never produces a change: 06RS has no action_template to fire
  // on decision (GP2-5241), so there is nothing for a change row to drive.
  func (Handler06RS) BuildChanges(ids repos.ChangeStore, initialState json.RawMessage, apiChanges []CorrectionChange) ([]repos.ChangeData, *defined.ErrorCode) {
  	return nil, nil
  }
  ```
- **Vì sao:** MR này vừa đăng ký 2 `action_template` cho `06RS` ở `migrations/adjust_005_register_06rs_callback.sql:12-14` (đi qua nhánh `change_type IS NULL` trong `executeTemplates`), nên comment cũ nói *"06RS has no action_template to fire on decision"* đã sai lệch.
- **Blast-radius:** Tài liệu nội bộ cho người bảo trì sau này.
- **Gợi ý sửa:** Cập nhật comment giải thích `06RS` không tạo `DECISION` change vì callback chạy theo nhánh `change_type IS NULL` trong `executeTemplates`.
- **Gate:** `laya dg3 = PASS (resolved)`

## 4. Blast-radius tổng hợp
| Chokepoint / Contract | Thay đổi trong diff | Callers/Consumers phải kiểm | Trạng thái |
| :--- | :--- | :--- | :---: |
| `DecisionGuard.BeforeDecision` | Thêm implement cho `Handler06RS` | `publish/act-on-step.appr.publish.go:138-143` | **RISK** (F1 fail-open, F2 cross-step) |
| `action_template` (`06RS_period_approved`, `06RS_period_rejected`) | Seed 2 template mới gọi `auto-recon-service` | `publish/act-on-step.appr.publish.go:190-194,268-286`, `publish/executor.go:34-121`, `auto-recon-service` (HYPOTHESIS) | **RISK** (F3 `periodCode` chưa validate) |
| `defined.ResponseCode` (`ErrRS06ReasonRequired`, `ErrRS06AlreadyDecided`) | Append 2 mã lỗi mới cuối `const iota` | Client/Gateway đọc error code `>= 100` | **OK** (append-only, không đổi mã cũ) |

## 5. Gate (R5)
- **Mode B `laya_gate.py review`:** [06_laya_summary_dg3review_20261126T154237.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-approval-service-mr289-20261126/06_laya_summary_dg3review_20261126T154237.json) → `gate=BLOCK`, rounds `2/3` (`domain/defined/err.resp.go`: ACCEPT, `migrations/adjust_005_register_06rs_callback.sql`: ACCEPT, `publish/apprtype.06rs.go`: BLOCK `REJECT_LOGIC`, `test/publish/offline/act_on_step_06rs_guards_case.go`: BLOCK `REJECT_LOGIC`, `pkg/gperr/gperr.go`: BLOCK `REJECT_LOGIC`). Engine fallback: Vega `:8222` timeout >3s → Laya `:8200`.
- **Mode A `laya_gate.py run --stage dg3`:** [06_laya_summary_dg3_20261126T154229.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-approval-service-mr289-20261126/06_laya_summary_dg3_20261126T154229.json) → ban đầu `NEEDS_RESOLUTION` (6/6 claims `FLAG`, `evidence_error=""` — mọi `REF:` khớp file thật), sau `laya_gate.py resolve` kèm `REF:` → **`gate=PASS`**; controls: `true=1`, `false=2`.
- **Dropped:** `none`.

## 6. Evidence
| EV | Kind | Lệnh | exit |
| :--- | :--- | :--- | :---: |
| `EV-20261126T153935-3a80` | unit | `go test ./...` | 0 |
| `EV-20261126T154047-b945` | unit | `TEST_TYPE=offline go test -v ./test -run TestSuite/step` (`332 passed, 0 failed`) | 0 |

## 7. Không-finding đáng ghi (đã kiểm, OK)
- `B-CON-01` / `B-DES-04`: `domain/defined/err.resp.go:125-126` chỉ append 2 hằng lỗi mới cuối block `iota`, không đánh số lại hay phá tương thích ngược mã lỗi cũ.
- `B-SEC-01` / `B-SEC-02` / `F-SEC-01`: Quét 0-token toàn diff sạch secret/PII; log ở `publish/apprtype.06rs.go:130,135,144,149` không in token/PII nhạy cảm.
- `B-DES-16` / `CLAUDE.md` Migrations: `migrations/adjust_005_register_06rs_callback.sql` dùng `INSERT ... ON DUPLICATE KEY UPDATE` (khớp `UNIQUE INDEX idx_template_code` tại `migrations/012_create_action_template.sql:18`), idempotent và không có dấu `;` trong comment `--`.
- `B-SEC-05` / JSON injection: `migrations/adjust_005_register_06rs_callback.sql:13-14` dùng `{{jsonStr .RejectReason}}` (`domain/logic/template.go:27-33`) thay vì raw-quoted string, tránh vỡ JSON khi lý do từ chối chứa ký tự đặc biệt.
