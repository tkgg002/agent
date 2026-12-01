MR !56 | UNAVAILABLE (candidate: feat-v2/GP2-5651) → develop (target_source=user) | state=UNAVAILABLE | nguồn=git-only | head=2c16c3ea | unavailable=[title,description,state,source_branch,target_branch]

> **Lưu ý R0a (`source=git-only`):** Thiếu `glab` auth / `GITLAB_TOKEN` (scope `read_api`) nên không truy vấn được `title`/`description`/`state` từ GitLab API (cách sửa: `glab auth login --hostname gitlab.goopay.vn` hoặc `export GITLAB_TOKEN=<token>`). Nhánh đích `develop` (`merge-base b13a1cc4`) đã được User xác nhận tường minh (`target_source=user`, `base_assumed=false`). Mục đích MR đọc từ commit `2c16c3e`: `[GP2-5639][GP2-5651] feat: Implement merchant decision handling and decision history tracking for reconcile periods`.

# Review Report — `mr56`

- **Repo:** `/Users/trainguyen/Documents/work/auto-reconcile-service` | **Range:** `b13a1cc4477bf114976c8e2db95c290fef9f62a2..origin/mr/56` (`b13a1cc..2c16c3e`)
- **Ngày:** `2026-11-30` | **Agent:** `Gemini 4 Neon` | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4) | L2 packs: `fintech` | L3 profile: `none` (chưa có `.agent-project.json` — mọi nhận định thuần túy về layer/chokepoint từ profile được đánh dấu `HYPOTHESIS`)
- **Scope file:** [scope_mr56.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-auto-reconcile-service-mr56-20261130/scope_mr56.json) (R0, 0 token)
- **Trạng thái head:** fetch & kiểm tra lúc `2026-11-30T16:29:21+07:00` | head `2c16c3eac399c592a3943d0641e176315214e561` | **còn mới** (khớp R0a, chưa merge vào `origin/develop` `b13a1cc4`, `MERGED_INTO_DEVELOP=false`)

## 0. Design Verdict (R3.0, đứng đầu, bắt buộc)
**`ON-PATTERN`** — khuôn: `03b9715` (`#patch [GP2-5635][GP2-5647] feat: Add reconcile period feature with application,...`) trên base `b13a1cc4` (tìm bằng: `git -C /Users/trainguyen/Documents/work/auto-reconcile-service log --oneline -n 15 b13a1cc4477bf114976c8e2db95c290fef9f62a2 -- internal/app/reconcileperiod/application.go internal/infrastructure/moleculer/broker.go internal/service/reconcileperiod/service.go internal/infrastructure/repository/reconcile_period_repository.go`)

| Lớp | Khuôn dùng | Diff dùng | Lệch? | REF khuôn / REF diff |
| :--- | :--- | :--- | :---: | :--- |
| Nguồn dữ liệu & Migration | `018_reconcile_periods.sql` + `019_reconcile_period_approval.sql` + `cluster_test.go` + `entities/reconcile_period.go` (và MergeTree append-only `006_reconcile_status_history.sql`) | `020_reconcile_period_decisions.sql` (append-only MergeTree, qua `chmigrate.Rewrite` + `cluster_test.go:75`) + `ReconcilePeriodDecision` trong `entities/reconcile_period.go` | ✔ | `018_reconcile_periods.sql:64-93` / `020_reconcile_period_decisions.sql:36-53`, `reconcile_period.go:207-222` |
| Truy vấn / Repository | `reconcile_period_repository.go` + dry-run SQL tests (`reconcile_period_sql_test.go`) + write-guard (`ch_write_guard_test.go`) | Thêm `SaveDecision`, `DecisionByRequestID`, `LatestAppliedDecision` vào `reconcile_period_repository.go`, **thiếu** dry-run SQL test & write-guard test | ✘ (test) | `reconcile_period_sql_test.go:28-385`, `ch_write_guard_test.go:94-121` / `reconcile_period_repository.go:167-214` |
| Logic nghiệp vụ / Lock / Rows | `service/reconcileperiod/{service,rows,errors,alerts}.go` + `lock.Locker` | Mở rộng đúng package `service/reconcileperiod`, không dựng stack song song; nhưng nhồi thêm `+515` LOC vào god-file `service.go` (1440 → 1931 LOC) | ✘ (`B-DES-06`) | `service.go:1-1440` (base) / `service.go:265-416, 975-1247` |
| Validate & Đăng ký (App + Moleculer) | `app/reconcileperiod/application.go` + `moleculer/broker.go` (`NewLocalServiceSchema`, `actorFromContext`, `failedFromError`) | Thêm 2 CQRS handlers vào `application.go`, đăng ký 3 action vào `broker.go` + `merchantFromContext` + `failedFromPeriodError`; nhồi thêm `+120` LOC vào god-file `broker.go` (1046 → 1166 LOC) | ✘ (`B-DES-06`) | `application.go:20-53`, `broker.go:112-120` / `application.go:26,33,97-107`, `broker.go:121-123, 429-512` |
| Xuất / DTO | `domain/dto/reconcileperiod/dto.go` | Thêm `MerchantPeriodQuery`, `MerchantPeriodView`, `PeriodDecisionView`, `RecordDecisionCommand`, `DecisionResult`; nhưng `MerchantPeriodView` nhúng nguyên `PeriodView` nội bộ CMS | ✘ (ranh giới DTO) | `dto.go:20-72` / `dto.go:118-181` |
| Alert Telegram | `telegram/messages.go` + `messages.json` + `reconcileperiod/alerts.go` | Thêm 2 key `period_confirm_flag_unavailable`, `period_decision_history_lost` đúng template | ✔ | `messages.go:25-38`, `alerts.go:50-74` / `messages.go:45-50`, `messages.json:135-157`, `alerts.go:80-111` |
| Test | `service_test.go`, `fakes_test.go`, `broker_test.go`, `cluster_test.go`, `reconcile_period_sql_test.go`, `ch_write_guard_test.go` | Mở rộng `service_test.go` (+789 → 2779 LOC), `fakes_test.go`, `broker_test.go`, `cluster_test.go`; bỏ trống SQL/write-guard test và bỏ trống test trực tiếp 2 action handler mới | ✘ (coverage + god-file) | `service_test.go:1-1995` (base) / `service_test.go:2017-2779`, `broker_test.go:337-413` |

- **Số đo 0-token:** file mới theo lớp: diff `1` (`020_reconcile_period_decisions.sql`) / khuôn `19` | LOC: diff `+2018` / khuôn `6539` (`0.31×`) | điểm mở rộng có sẵn bị bỏ qua: `none`.
- **Ghi chú kiến trúc:** Diff đi đúng khuôn CQRS/Moleculer/ClickHouse của `reconcileperiod` (không tạo stack song song `B-DES-18`, không vượt 2× LOC), nhưng tiếp tục làm phình 3 god-files (`B-DES-06`, S1) và dùng lại nguyên `PeriodView` nội bộ cho API đối tác ngoài.

## 1. Verdict
**`REQUEST_CHANGES`** — S0: `0` | S1: `7` | S2: `3` | S3: `0`

> MR triển khai rõ ràng luồng Merchant Portal đọc Bảng kê và chốt quyết định kèm lịch sử append-only, đồng thời giải quyết tốt việc lấy `merchantCode` từ `ctx.meta.user` thay vì `params` và chốt quyền theo snapshot rows. Tuy nhiên cần chặn merge để sửa 7 lỗi mức **S1**: (1) `GetPeriodForMerchant` không chặn kỳ chưa duyệt / kỳ `SHADOW` / kỳ bị huỷ và lộ trực tiếp trường nội bộ (`createdBy`, `statusReason` chứa email OPS, `approvalNo`, `configFeeId`) cho đối tác ngoài; (2) `RecordApprovalDecision` gọi `requirePartnerConfirm` trước khi kiểm tra `approvalNo`/idempotency và giả định sai rằng `approval-service` tự động retry khi callback lỗi (thực tế `approval-service` đánh dấu `ActionFailed` và bỏ qua khi chạy lại, khiến kỳ kẹt vĩnh viễn ở `PENDING_APPROVAL`); (3) `recordDecisionLocked` thiếu rào `lease.Done()` trước khi ghi lịch sử append-only, không dùng `context.WithoutCancel` cho retry lịch sử sau `Save`, và không kiểm tra lại nếu `Save` timeout; (4) nil-pointer panic khi `params == nil` trong `getReconcilePeriodForMerchantAction`; (5) thiếu giới hạn kích thước input `reason`/`evidence` và cho phép flood `INSERT` `applied = 0` trên ClickHouse; (6) nhánh `mixedFlows` trả `settlementAmount: 0` gây hiểu nhầm tiền quyết toán cùng `transactions: null` và cộng trừ `float64`; (7) tiếp tục phình god-file `service.go` (1931 LOC) và `broker.go` (1166 LOC).

## 2. Scope (từ `scope.py`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `16 / 1 / 0` |
| LOC +/- | `+2018 / -37` |
| Layers touched | `none` (chưa khai `.agent-project.json`; thủ công: `app`, `dto`, `entities`, `chmigrate`, `moleculer`, `repository`, `telegram`, `service/reconcileperiod`) |
| `chokepoints_touched` | `none` (chưa có L3 profile — `HYPOTHESIS`) |
| `god_files` (> `600` LOC) | `internal/infrastructure/moleculer/broker.go (1166, +120)`, `internal/service/reconcileperiod/service.go (1931, +515)`, `internal/service/reconcileperiod/service_test.go (2779, +789)` |
| `money_path` files | `3` (`rows.go`, `service.go`, `service_test.go`) |
| `layer_violations` | `0` (`HYPOTHESIS`, chưa có `layer_order` trong manifest) |

## 3. Findings (xếp theo severity, mỗi finding 1 khối)

### [S1] `B-SEC-11` / `B-SEC-04` — `GetPeriodForMerchant` cho phép đối tác đọc kỳ chưa duyệt/kỳ `SHADOW` và lộ trường nội bộ (email OPS, lý do từ chối/huỷ)
- **root_cause:** `merchant-portal-read-exposes-unapproved-and-internal-period-fields`
- **REF:** [service.go:275-289](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go#L275-L289), [dto.go:131-142](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/domain/dto/reconcileperiod/dto.go#L131-L142), [service.go:852-856](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go#L852-L856), [service.go:1872-1904](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go#L1872-L1904)
- **Quote:**
  ```go
  func (s *service) GetPeriodForMerchant(ctx context.Context, q reconcileperioddto.MerchantPeriodQuery) (*reconcileperioddto.MerchantPeriodView, error) {
  	merchantCode := strings.TrimSpace(q.MerchantCode)
  	if merchantCode == "" {
  		return nil, fmt.Errorf("%w: merchantCode is required", ErrInvalidRequest)
  	}
  	periodCode := strings.TrimSpace(q.PeriodCode)
  	period, view, rows, err := s.readPeriodWithRows(ctx, periodCode)
  	if err != nil {
  		return nil, err
  	}
  	ownRows := filterRowsByMerchant(rows, merchantCode)
  	if len(ownRows) == 0 {
  		return nil, fmt.Errorf("%w: %s", ErrNotFound, periodCode)
  	}
  ```
  ```go
  type MerchantPeriodView struct {
  	PeriodView
  	Transactions  []string `json:"transactions"`
  ```
- **Vì sao:** `GetPeriodForMerchant` chỉ kiểm tra `len(ownRows) > 0` mà không kiểm tra `period.FeeMode == ModeLive` và không lọc trạng thái đã được phòng ban duyệt (`PostApprovalStatuses`). Vì mọi kỳ `CREATED`, `PENDING_APPROVAL`, `REJECTED`, `CANCELLED`, `SUPERSEDED` và cả kỳ chạy thử nội bộ `SHADOW` đều đã chụp `reconcile_period_rows` (`service.go:1580`), đối tác chỉ cần đoán mã kỳ theo mẫu cố định `{PARTNER}-{yyyyMMdd}-v{n}` (`service.go:1847-1856`) là đọc được kỳ nội bộ chưa phê duyệt. Hơn nữa, `MerchantPeriodView` nhúng nguyên `PeriodView` của CMS (`dto.go:20-50`), làm lộ thẳng ra đối tác ngoài: `createdBy` (email nhân viên CMS từ `actorFromContext`, `broker.go:345`), `statusReason` (lý do từ chối 06RS nội bộ hoặc `"<lý do> (huỷ bởi <email OPS>)"`, `service.go:854`), `approvalNo`, `configFeeId`, `feeConfigVersion`, `feeMode`, `configSettlementId`, `settlementConfigVersion`.
- **Blast-radius:** `broker.go:469-486` (`getReconcilePeriodForMerchantAction`) → `merchant-portal-gateway` → đối tác ngoài trên Merchant Portal.
- **Gợi ý sửa:** Chặn trong `GetPeriodForMerchant` (trả `ErrNotFound`) khi `period.FeeMode != feeenginedto.ModeLive` hoặc `!slices.Contains(entities.PostApprovalStatuses, period.Status)` (xác nhận lại với PO nếu cần hiện kỳ `CANCELLED` sau khi từng gửi đối tác); tách DTO riêng cho đối tác thay vì nhúng nguyên `PeriodView` nội bộ (bỏ `createdBy`, `approvalNo`, `configFeeId`, `feeConfigVersion`, `feeMode`, `configSettlementId`, `settlementConfigVersion`, `existing`, và không đẩy `statusReason` nội bộ).
- **Gate:** `laya dg3 = PASS` (`ACCEPT` trong `06_laya_summary_dg3_20261130T163712.json`)

### [S1] `B-CON-18` / `B-LOG-07` — `RecordApprovalDecision` kiểm tra `requirePartnerConfirm` trước `approvalNo`/idempotency và giả định sai rằng `approval-service` tự retry khi lỗi (nguy cơ kỳ kẹt vĩnh viễn ở `PENDING_APPROVAL`)
- **root_cause:** `approval-callback-assumes-nonexistent-auto-retry`
- **REF:** [service.go:908-924](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go#L908-L924), [messages.json:135-144](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/telegram/messages.json#L135-L144), [executor.go:52-70](file:///Users/trainguyen/Documents/work/approval-service/publish/executor.go#L52-L70), [executor.go:102-112](file:///Users/trainguyen/Documents/work/approval-service/publish/executor.go#L102-L112), [execute.appr.publish.go:138-145](file:///Users/trainguyen/Documents/work/approval-service/publish/execute.appr.publish.go#L138-L145), [retry-change.appr.publish.go:46-77](file:///Users/trainguyen/Documents/work/approval-service/publish/retry-change.appr.publish.go#L46-L77)
- **Quote:**
  ```go
  // auto-reconcile-service/internal/service/reconcileperiod/service.go:910-924
  	approvedTarget := entities.PeriodStatusConfirmed
  	if approved {
  		confirmRequired, err := s.requirePartnerConfirm(ctx, period.PartnerCode)
  		if err != nil {
  			// ... Trả lỗi để action_template gọi lại, và alert vì
  			// nếu không, kỳ nằm im ở Chờ phòng ban duyệt dù approval đã xong.
  			s.alertConfirmFlagUnavailable(ctx, periodCode, period.PartnerCode, err)
  			return err
  		}
  ```
  ```go
  // approval-service/publish/executor.go:102-112
  	if code := payload.Get("code"); code.Exists() && code.Int() != int(defined.SuccessResp) {
  		if updateErr := e.callHistoryStore.UpdateActionCallHistoryStatus(callId, models.ActionFailed, nil, &respStr, nil); updateErr.IsErr() {
  			logger.Warn("TemplateExecutor: update history status failed for %s: %v", tmpl.TemplateCode, updateErr)
  		}
  		...
  		return ExecuteCallResult{
  			TemplateCode: tmpl.TemplateCode,
  			Status:       string(models.ActionFailed),
  			Error:        respStr,
  		}
  	}
  ```
- **Vì sao:**
  1. **Sai hợp đồng retry liên-repo (`B-CON-18`):** `service.go:916` và alert Telegram `messages.json:141` khẳng định `"kỳ vẫn ở Chờ phòng ban duyệt, approval sẽ gọi lại"`. Kiểm chứng code thật phía `approval-service` cho thấy: `TemplateExecutor.Execute` chèn 1 dòng `action_call_history` qua `InsertActionCallHistoryIfAbsent` (`executor.go:52`), khi `onReconcilePeriodApproved` trả `rs.Failed` (`code != 1`), nó đánh dấu `ActionFailed` và **kết thúc luôn không tự retry** (`executor.go:102-112`). Ngay cả khi OPS chạy tay `ExecuteApproval`, `InsertActionCallHistoryIfAbsent` thấy dòng đã tồn tại và trả `ActionSkipped` (`execute.appr.publish.go:138-140`); còn `RetryChange` bắt buộc có `changeId`/`changeType` trong khi 06RS không sinh `approval_change` (`adjust_005_register_06rs_callback.sql:2`). Do đó chỉ 1 lỗi mạng/ClickHouse thoáng qua khi đọc `requirePartnerConfirm` sẽ làm kỳ đối soát kẹt vĩnh viễn ở `PENDING_APPROVAL` mà tin nhắn Telegram lại khiến OPS ngồi chờ.
  2. **Sai thứ tự kiểm tra:** `requirePartnerConfirm` + `alertConfirmFlagUnavailable` chạy **trước** khi kiểm tra `approvalNo` (`service.go:937`) và nhánh idempotent `PostApprovalStatuses` (`service.go:950`). Một callback retry muộn (kỳ đã `CONFIRMED`/`PARTNER_DISCREPANCY`) hoặc callback giả mạo sai `approvalNo` trên NATS bus khi `partner_configs` lỗi sẽ bắn alert giả `"Kỳ đối soát kẹt sau khi duyệt"` thay vì trả `nil` hoặc `ErrApprovalMismatch`.
- **Blast-radius:** `broker.go:396-408` (`onReconcilePeriodApprovedAction`) ↔ `approval-service/publish/act-on-step.appr.publish.go:191,282` (template `06RS_period_approved`).
- **Gợi ý sửa:** Kiểm tra nhanh `period.ApprovalNo` và `PostApprovalStatuses` trước khi đọc `requirePartnerConfirm`; thêm retry nội bộ ngắn có backoff cho `requirePartnerConfirm` (vd 3 lần) để vượt lỗi thoáng qua; sửa thông điệp `messages.json:141` nêu rõ `approval-service` không tự retry và cần gọi lại action/reconcile callback thủ công (hoặc bổ sung khả năng replay/retry cho template không có `changeId` bên `approval-service`).
- **Gate:** `laya dg3 = PASS` (`F02` & `F02b` đều `ACCEPT` trong `06_laya_summary_dg3_20261130T163712.json`) | Mode B `dg3review`: `messages.json` bị `REJECT_LOGIC`

### [S1] `B-LOG-10` / `F-SEC-05` — `recordDecisionLocked` thiếu rào `lease.Done()`, dùng `ctx` có thể đã huỷ cho `saveDecisionRowWithRetry`, và không kiểm tra lại khi `periods.Save` timeout
- **root_cause:** `decision-write-unprotected-against-lease-loss-and-cancelled-ctx`
- **REF:** [service.go:1131-1203](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go#L1131-L1203), [alerts.go:98-111](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/alerts.go#L98-L111), [jskv.go:194-222](file:///Users/trainguyen/Documents/work/auto-reconcile-service/pkgs/lock/jskv.go#L194-L222), [service.go:628-672](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go#L628-L672)
- **Quote:**
  ```go
  // service.go:1166-1179
  	if err := s.periods.Save(ctx, *fresh); err != nil {
  		return nil, err
  	}
  	if err := s.saveDecisionRowWithRetry(ctx, cmd, periodCode, decision, channel, statusBefore, statusAfter); err != nil {
  		s.alertDecisionHistoryLost(ctx, periodCode, statusAfter, decision, channel,
  			strings.TrimSpace(cmd.DecidedBy), strings.TrimSpace(cmd.Reason), err)
  		return nil, fmt.Errorf("kỳ %s đã chuyển sang %s nhưng không ghi được lịch sử quyết định: %w",
  			periodCode, statusAfter, err)
  	}
  	return decisionResult(periodCode, statusAfter, true), nil
  ```
- **Vì sao:**
  1. **Rủi ro hai dòng `applied = 1` lệch nhau khi mất lease (`B-LOG-10`):** `recordDecisionLocked` không kiểm tra `lease.Done()` trước `s.periods.Save` (sau lời gọi mạng `periodAcceptsPartnerResponse`) và trước `saveDecisionRowWithRetry`. Vì ClickHouse không kiểm `_ver` lúc `INSERT` và `reconcile_period_decisions` là bảng MergeTree append-only không có `_ver`, nếu lease hết hạn giữa lúc ghi và worker thứ 2 đã cướp khoá chốt quyết định khác (fence lớn hơn), worker 1 vẫn có thể nhận `Save == nil` rồi chèn thêm dòng `applied = 1` thứ hai. Khi đó `LatestAppliedDecision` (`ORDER BY created_at DESC`, `reconcile_period_repository.go:205`) có thể trả quyết định thua fence, mâu thuẫn trực tiếp với `reconcile_periods.status`.
  2. **Mất audit trail khi `ctx` vừa bị huỷ (`F-SEC-05`):** Sau khi `s.periods.Save` vừa đổi trạng thái kỳ thành công, `saveDecisionRowWithRetry` (`service.go:1173, 1188-1200`) vẫn chạy trên `ctx` của lock/caller thay vì `context.WithoutCancel(ctx)` có timeout riêng (trái với cách chính tác giả đã làm ở `submitApprovalLocked:665`): nếu `ctx` bị huỷ đúng khoảnh khắc sau `Save`, cả 3 lần retry fail ngay lập tức và mất vĩnh viễn dòng `applied = 1`.
  3. **Bỏ lọt trường hợp `Save` timeout nhưng INSERT đã landed:** Nếu `s.periods.Save` báo lỗi timeout mạng nhưng ClickHouse đã ghi dòng kỳ mới (đúng kịch bản `submitApprovalLocked:660-672`), dòng `1167` return lỗi ngay mà không đọc lại `GetByCode` kiểm tra — dẫn đến kỳ đã đổi trạng thái mà không ghi lịch sử lẫn không bắn `alertDecisionHistoryLost`. Đồng thời `alertDecisionHistoryLost` (`alerts.go:98-111`) bỏ sót `evidence` và `requestId` nên OPS không thể khôi phục đủ bản ghi lịch sử như comment mô tả.
- **Blast-radius:** Mọi kênh gọi `RecordDecision` (Merchant Portal hiện tại; Email/n8n/OPS/auto-confirm của GP2-5664 sau này) và `GetPeriodForMerchant` đọc `LatestAppliedDecision`.
- **Gợi ý sửa:** Kiểm tra `select { case <-lease.Done(): return nil, lock.ErrLeaseLost default: }` ngay trước `s.periods.Save` và trước `saveDecisionRowWithRetry`; chạy `saveDecisionRowWithRetry` với `context.WithTimeout(context.WithoutCancel(ctx), ...)` khi `lease.Done()` chưa đóng; nếu `s.periods.Save` lỗi, dùng context tách huỷ đọc lại `GetByCode` xem `fresh.Ver == lease.Fence()` (write đã landed) để vẫn ghi lịch sử/alert; bổ sung `evidence` và `requestId` vào `alertDecisionHistoryLost`.
- **Gate:** `laya dg3 = PASS` (`FLAG` đã resolve kèm `REF:` tuyệt đối trong `06_laya_summary_dg3_20261130T163712.json` & `04_decisions_*`) | Mode B `dg3review`: `alerts.go` bị `REJECT_LOGIC`

### [S1] `B-LOG-05` — Nil-interface panic trong `getReconcilePeriodForMerchantAction` khi `params == nil`
- **root_cause:** `nil-params-panic-in-getReconcilePeriodForMerchantAction`
- **REF:** [broker.go:469-486](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go#L469-L486), [broker.go:183-192](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go#L183-L192), [broker.go:895-908](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go#L895-L908)
- **Quote:**
  ```go
  func getReconcilePeriodForMerchantAction() moleculerlib.ActionHandler {
  	return func(ctx moleculerlib.Context, params moleculerlib.Payload) interface{} {
  		if reconcilePeriodApp == nil {
  			return rs.Failed("reconcile period not ready")
  		}
  		result, err := reconcilePeriodApp.Queries.GetPeriodForMerchantHandler.Handle(context.Background(),
  			reconcileperioddto.MerchantPeriodQuery{
  				PeriodCode:   payloadString(params, "periodCode"),
  				MerchantCode: merchantFromContext(ctx),
  				TxnAfterCode: payloadString(params, "txnAfterCode"),
  				TxnSize:      params.Get("txnSize").Int(),
  			})
  ```
- **Vì sao:** Dòng 476 và 478 dùng `payloadString(params, ...)` vốn kiểm tra `if params == nil { return "" }` (`broker.go:896`), nhưng dòng 479 lại gọi trực tiếp `params.Get("txnSize").Int()` trên interface `params`. Nếu caller trên NATS gửi request với `params == nil`, lời gọi này panic `invalid memory address or nil pointer dereference`, và `loggedAction` (`broker.go:187-191`) re-panic thay vì trả `rs.Failed`.
- **Blast-radius:** Action Moleculer `getReconcilePeriodForMerchant` (`broker.go:121`). (Lưu ý: các action cũ `listReconcilePeriodsAction:306`, `getReconcilePeriodDetailAction:324` có cùng mẫu nhưng nằm ngoài diff MR 56.)
- **Gợi ý sửa:** Tạo helper `payloadInt(params moleculerlib.Payload, key string) int` kiểm tra `params == nil` và `v == nil || !v.Exists()` rồi dùng tại `broker.go:479`; bổ sung unit test với `params == nil`.
- **Gate:** `laya dg3 = PASS` (`ACCEPT` trong `06_laya_summary_dg3_20261130T163712.json`)

### [S1] `B-SEC-07` / `B-SEC-16` — Không giới hạn kích thước/định dạng `reason`/`evidence` từ đối tác ngoài và nguy cơ flood `INSERT` `applied = 0` trên ClickHouse
- **root_cause:** `unbounded-external-input-and-unthrottled-applied0-inserts`
- **REF:** [broker.go:492-512](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go#L492-L512), [broker.go:196-201](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go#L196-L201), [service.go:1021-1041](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go#L1021-L1041), [service.go:1139-1144](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go#L1139-L1144)
- **Quote:**
  ```go
  // service.go:1139-1144
  		if slices.Contains(entities.PartnerDecidedStatuses, fresh.Status) {
  			if err := s.saveDecisionRow(ctx, cmd, periodCode, decision, channel, fresh.Status, fresh.Status, false); err != nil {
  				return nil, err
  			}
  			return decisionResult(periodCode, fresh.Status, false), nil
  		}
  ```
- **Vì sao:**
  1. (`B-SEC-07`): `reason` và `evidence` nhận trực tiếp từ đối tác ngoài nhưng không có trần độ dài tối đa hay kiểm tra định dạng (`evidence` không kiểm tra allow-list/object key hợp lệ). Payload vài MB sẽ vừa bị `loggedAction` (`broker.go:196,199`) in nguyên `params=%v` gây ngập log, vừa ghi thẳng vào `reconcile_periods.status_reason` và `reconcile_period_decisions.{reason, evidence}`.
  2. (`B-SEC-16`): Khi kỳ đã `CONFIRMED`/`PARTNER_DISCREPANCY`, Portal không gửi `RequestID` (`broker.go:498-506`), nên mỗi lần đối tác double-click hoặc gửi lặp request đều chèn thêm 1 dòng `applied = 0` mới (`service.go:1140`). Mỗi `INSERT` đơn lẻ trên ClickHouse MergeTree tạo 1 data part mới; spam lặp lại trên cùng kỳ có thể kích hoạt lỗi `Too many parts` làm gián đoạn ghi bảng `reconcile_period_decisions` cho toàn hệ thống.
- **Blast-radius:** `confirmReconcilePeriodByMerchant`, `reportReconcilePeriodDiscrepancy` (`broker.go:122-123`) và bảng ClickHouse `reconcile_period_decisions`.
- **Gợi ý sửa:** Đặt giới hạn độ dài hợp lý cho `reason` (vd ≤ 1000 runes), `evidence` (vd ≤ 512 ký tự và validate định dạng storage key/URL an toàn), `periodCode`/`requestId`; với nhánh `applied = 0`, hỗ trợ `requestId` từ gateway/Portal hoặc chặn ghi trùng nếu cùng `(period_code, channel, decision)` đã có bản ghi lịch sử (chỉ ghi tối đa 1 lần cho mỗi kênh đến sau hoặc rate-limit ở gateway/service).
- **Gate:** `laya dg3 = PASS` (`FLAG` đã resolve kèm `REF:` tuyệt đối trong `06_laya_summary_dg3_20261130T163712.json` & `04_decisions_*`)

### [S1] `B-CON-02` / `B-LOG-17` — Nhánh `mixedFlows` của `GetPeriodForMerchant` trả `settlementAmount: 0` gây hiểu nhầm tiền quyết toán, `transactions: null` thay vì `[]`, và cộng trừ tiền bằng `float64`
- **root_cause:** `mixed-flows-view-semantic-and-serialization-bugs`
- **REF:** [service.go:301-325](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go#L301-L325), [service.go:338-344](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go#L338-L344), [dto.go:37](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/domain/dto/reconcileperiod/dto.go#L37), [rows.go:91-123](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/rows.go#L91-L123)
- **Quote:**
  ```go
  // service.go:301-324
  	mixedFlows := len(ownRows) != len(rows)
  	if mixedFlows {
  		ownRowViews := rowViews(ownRows)
  		for i := range ownRowViews {
  			ownRowViews[i].DisplayOrder = uint32(i + 1)
  		}
  		ownTotals := sumRowTotals(ownRows)
  		view.Rows = append(ownRowViews, merchantTotalRowView(ownTotals, len(ownRowViews)+1))
  		view.TransactionCount = ownTotals.TransactionCount
  		view.TotalAmount = ownTotals.Amount.Float64()
  		view.TotalFeeAmount = ownTotals.FeeAmount.Float64()
  		view.TotalNetAmount = ownTotals.NetAmount.Float64()
  		view.SettlementAmount = 0
  	}

  	var txnCodes []string
  	nextCursor := ""
  	txnSize := clampListPageSize(q.TxnSize)
  	if !mixedFlows {
  		txnCodes, nextCursor, txnSize, err = s.listTransactionPage(ctx, periodCode, q.TxnAfterCode, q.TxnSize)
  ```
- **Vì sao:**
  1. `PeriodView.SettlementAmount` là `float64` (không phải `*float64`, không `omitempty` — `dto.go:37`). Gán `view.SettlementAmount = 0` khi `mixedFlows == true` khiến FE và đối tác **không phân biệt được** giữa số tiền GooPay thanh toán thật bằng `0 VND` với trạng thái "không áp dụng cho kỳ nhiều merchant_code", dễ gây tranh chấp khi UI hiện `totalNetAmount = 79,920,000` nhưng `settlementAmount = 0`.
  2. `var txnCodes []string` giữ giá trị `nil` khi `mixedFlows == true` (và cả khi DB trả 0 dòng), nên JSON serialize thành `"transactions": null` thay vì `"transactions": []` — rủi ro làm lỗi runtime phía FE (`TypeError` khi gọi `.map`/`.length`).
  3. `sumRowTotals` (`rows.go:91-107`) kế thừa `entities.Amount` (`type Amount float64`, `amount.go:16`) cộng/trừ số tiền và trả thẳng `.Float64()` ra JSON (`rows.go:119-121`, `service.go:310-312`) mà không qua làm tròn cố định 2 chữ số thập phân như `Amount.String()`, có thể phát sinh nhiễu dấu phẩy động IEEE-754 khi `Decimal(18, 2)` có phần lẻ thập phân.
- **Blast-radius:** `MerchantPeriodView` trả cho FE Merchant Portal (GP2-5653) với mọi đối tác `PARTNER` gom nhiều `merchant_code`.
- **Gợi ý sửa:** Dùng `*float64` (`omitempty`, `nil` khi `mixedFlows`) kèm cờ rõ ràng (vd `partialScope: true`) trên DTO đối tác thay vì gán `0`; khởi tạo `txnCodes := make([]string, 0)` để luôn serialize là `[]`; cộng/trừ trong `sumRowTotals` bằng `shopspring/decimal` (đã có sẵn trong `go.mod`) và làm tròn nhất quán 2 chữ số trước khi xuất.
- **Gate:** `laya dg3 = PASS` (`ACCEPT` trong `06_laya_summary_dg3_20261130T163712.json`)

### [S1] `B-DES-06` — Tiếp tục phình to 3 god-files (`service.go` 1931 LOC, `broker.go` 1166 LOC, `service_test.go` 2779 LOC)
- **root_cause:** `god-file-growth-in-reconcileperiod-and-moleculer`
- **REF:** [service.go:265-416](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go#L265-L416), [service.go:975-1247](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go#L975-L1247), [broker.go:424-513](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go#L424-L513), [service_test.go:2017-2779](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service_test.go#L2017-L2779)
- **Quote:**
  ```go
  // service.go (1931 LOC sau diff, +515/-24)
  func (s *service) RecordDecision(ctx context.Context, cmd reconcileperioddto.RecordDecisionCommand) (*reconcileperioddto.DecisionResult, error) {
  ```
- **Vì sao:** `scope_mr56.json` ghi nhận 3 god-files đều vượt xa ngưỡng 600 LOC (`service.go` 1931 LOC = 3.2× ngưỡng, `broker.go` 1166 LOC = 1.9× ngưỡng, `service_test.go` 2779 LOC = 4.6× ngưỡng). Toàn bộ khối tính năng mới của GP2-5651 là độc lập rõ rệt nhưng vẫn nhồi thẳng vào 3 file cũ thay vì tách file đơn trách nhiệm trong cùng package.
- **Blast-radius:** Khả năng đọc, bảo trì và xung đột merge cho các ticket kế tiếp trên `reconcileperiod` (GP2-5664 Email/OPS/auto-confirm).
- **Gợi ý sửa:** Tách code mới trong cùng package sang `internal/service/reconcileperiod/decision.go`, `merchant_portal.go`, `decision_test.go`, và tách nhóm action kỳ đối soát sang `internal/infrastructure/moleculer/reconcile_period_actions.go` (không đổi export/API).
- **Gate:** `laya dg1 = PASS` (`S-PATTERN-04` resolved trong `06_laya_summary_dg1_20261130T163714.json`; verified 0-token bằng `scope_mr56.json` và `wc -l`)

### [S2] `B-LOG-08` — Các action Moleculer mới truyền `context.Background()` không timeout vào tầng xử lý
- **root_cause:** `missing-request-timeout-context-on-new-moleculer-actions`
- **REF:** [broker.go:469-512](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go#L469-L512), [broker.go:39](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go#L39)
- **Quote:**
  ```go
  result, err := reconcilePeriodApp.Commands.RecordDecisionHandler.Handle(context.Background(),
  ```
- **Vì sao:** Dù `defaultRequestTimeout` của Moleculer là 30s (`broker.go:39`), `getReconcilePeriodForMerchantAction` và `merchantDecisionAction` truyền `context.Background()` trần không có deadline. Khi ClickHouse/NATS KV chậm, goroutine tiếp tục chạy vòng lặp chờ lock (`decisionLockAttempts`) và chốt trạng thái kỳ sau khi gateway/đối tác đã nhận lỗi timeout.
- **Blast-radius:** 3 action mới `getReconcilePeriodForMerchant`, `confirmReconcilePeriodByMerchant`, `reportReconcilePeriodDiscrepancy`.
- **Gợi ý sửa:** Bọc `ctx, cancel := context.WithTimeout(context.Background(), defaultRequestTimeout); defer cancel()` trước khi gọi `Handle` (tách biệt với `context.WithoutCancel` cho bước ghi lịch sử bù ở F3).
- **Gate:** `laya dg3 = PASS` (`ACCEPT` trong `06_laya_summary_dg3_20261130T163712.json`)

### [S2] `B-LOG-20` — Thiếu SQL dry-run & write-guard test cho 3 hàm repository mới và thiếu test trực tiếp cho 2 action handler Moleculer mới
- **root_cause:** `missing-repository-sql-and-broker-action-tests`
- **REF:** [reconcile_period_repository.go:167-214](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/repository/reconcile_period_repository.go#L167-L214), [reconcile_period_sql_test.go:1-385](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/repository/reconcile_period_sql_test.go#L1-L385), [ch_write_guard_test.go:24-144](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/repository/ch_write_guard_test.go#L24-L144), [broker_test.go:337-413](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker_test.go#L337-L413)
- **Quote:**
  ```go
  func (r *reconcilePeriodRepository) SaveDecision(ctx context.Context, decision entities.ReconcilePeriodDecision) error {
  ...
  func (r *reconcilePeriodRepository) DecisionByRequestID(ctx context.Context, periodCode, requestID string) (*entities.ReconcilePeriodDecision, error) {
  ...
  func (r *reconcilePeriodRepository) LatestAppliedDecision(ctx context.Context, periodCode string) (*entities.ReconcilePeriodDecision, error) {
  ```
- **Vì sao:** Toàn bộ test mới trong `service_test.go` chỉ chạy trên `fakePeriods` in-memory (`fakes_test.go:254-296`). Ba hàm truy vấn ClickHouse mới chưa có test dry-run SQL trong `reconcile_period_sql_test.go` (xác minh `ORDER BY`, `applied = 1`, `period_code`, `request_id`) và `ReconcilePeriodDecision` chưa có case trong `TestWritesAreInsertsNotMutations` (`ch_write_guard_test.go`). Tương tự, `broker_test.go` chưa gọi trực tiếp `getReconcilePeriodForMerchantAction`/`merchantDecisionAction` (nên không bắt được lỗi panic F4).
- **Blast-radius:** Regression SQL/GORM với ClickHouse driver và lỗi wiring handler tại `broker.go`.
- **Gợi ý sửa:** Bổ sung `ReconcilePeriodDecision` vào `ch_write_guard_test.go`, thêm dry-run SQL tests cho `SaveDecision`/`DecisionByRequestID`/`LatestAppliedDecision` trong `reconcile_period_sql_test.go`, và thêm test gọi trực tiếp 2 action handler mới (kể cả `params == nil`).
- **Gate:** verified bằng `grep` và `EV-20261130T161846-f515` (0 test cho `SaveDecision`/`DecisionByRequestID`/`LatestAppliedDecision` trong `reconcile_period_sql_test.go` và `ch_write_guard_test.go`)

### [S2] `B-CON-05` / `B-CON-18` — Lệch mô tả error envelope với `merchant-portal-gateway` (`VERIFIED`) và consumer cho 3 action mới chưa tồn tại trong local `merchant-portal-gateway` (`HYPOTHESIS`)
- **root_cause:** `cross-repo-merchant-portal-gateway-contract-alignment`
- **REF:** [broker.go:121-123](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go#L121-L123), [broker.go:449-467](file:///Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go#L449-L467), [response.helper.js:64-69](file:///Users/trainguyen/Documents/work/merchant-portal-gateway/node_modules/goopay-library/helpers/response.helper.js#L64-L69), [authenticate.middleware.ts:19-30](file:///Users/trainguyen/Documents/work/merchant-portal-gateway/middlewares/authenticate.middleware.ts#L19-L30)
- **Quote:**
  ```js
  // merchant-portal-gateway/node_modules/goopay-library/helpers/response.helper.js:64-69
  		res.statusCode = HTTP_STATUS_CODES.EXPECTATION_FAILED;
  		return {
  			code: dataService.code,
  			data: dataService.data,
  			message: dataService.message || "FAILED"
  		};
  ```
- **Vì sao:**
  - `VERIFIED`: `authenticate.middleware.ts:29` gắn `ctx.meta.user.merchantCode` và `auth-service/logics/auth.logic.js:1925` gắn `userName: userAuth.email` (khớp 100% với `merchantFromMeta`/`actorFromMeta`). `ResponseHelper.resGateway` đẩy `dataService.data` (`{"errorCode": "..."}`) và `dataService.message` ở top-level `message` (HTTP 417) chứ không phải `data.errorMessage` như comment tại `broker.go:453` mô tả — ngoài ra `failedFromPeriodError` (`broker.go:460`) vẫn đưa chuỗi `err.Error()` tiếng Việt/Anh kèm mã trạng thái nội bộ vào `message` trả cho đối tác.
  - `HYPOTHESIS`: Kiểm tra toàn bộ repo local `/Users/trainguyen/Documents/work/merchant-portal-gateway` hiện chưa có action/route nào gọi 3 action mới `getReconcilePeriodForMerchant`, `confirmReconcilePeriodByMerchant`, `reportReconcilePeriodDiscrepancy` — cần kiểm tra nhánh/MR tương ứng của `merchant-portal-gateway` và `merchant-portal` (GP2-5652/GP2-5653) để đối chiếu chính xác tên action, param (`txnAfterCode`, `txnSize`, `evidence`) và contract `data.errorCode`.
- **Blast-radius:** Tích hợp end-to-end giữa `merchant-portal` ↔ `merchant-portal-gateway` ↔ `auto-reconcile-service`.
- **Gợi ý sửa:** Cập nhật comment `broker.go:453` đúng với `resGateway`, rà soát message trả về của `failedFromPeriodError` không lộ tên enum trạng thái nội bộ, và đối chiếu tên action/param với MR phía `merchant-portal-gateway`.
- **Gate:** `laya dg3 = PASS` (`F10` `ACCEPT` trong `06_laya_summary_dg3_20261130T163712.json`, verified bằng code hai repo)

## 4. Blast-radius tổng hợp
| Chokepoint / Contract | Thay đổi trong diff | Callers/Consumers phải kiểm | Trạng thái |
| :--- | :--- | :--- | :---: |
| `approval-service` callback `06RS_period_approved` → `onReconcilePeriodApproved` | Đọc `requirePartnerConfirm` trước lock/check, trả lỗi nếu đọc thất bại, chuyển đích sang `WAITING_PARTNER_CONFIRM` hoặc `CONFIRMED` | [act-on-step.appr.publish.go:282](file:///Users/trainguyen/Documents/work/approval-service/publish/act-on-step.appr.publish.go#L282), [executor.go:52-112](file:///Users/trainguyen/Documents/work/approval-service/publish/executor.go#L52-L112), [execute.appr.publish.go:138-145](file:///Users/trainguyen/Documents/work/approval-service/publish/execute.appr.publish.go#L138-L145) | **RISK** (F2) |
| `merchant-portal-gateway` → 3 action Moleculer mới | Mở `getReconcilePeriodForMerchant`, `confirmReconcilePeriodByMerchant`, `reportReconcilePeriodDiscrepancy`; đọc `ctx.meta.user.{merchantCode,userName}`; trả `MerchantPeriodView` + `data.errorCode` | [authenticate.middleware.ts:19-30](file:///Users/trainguyen/Documents/work/merchant-portal-gateway/middlewares/authenticate.middleware.ts#L19-L30), [auth.logic.js:1925](file:///Users/trainguyen/Documents/work/auth-service/logics/auth.logic.js#L1925), [response.helper.js:64-69](file:///Users/trainguyen/Documents/work/merchant-portal-gateway/node_modules/goopay-library/helpers/response.helper.js#L64-L69); consumer routes chưa có ở local (`HYPOTHESIS`) | **RISK** (F1, F4, F6, F10) |
| `reconcileperiod.Service` internal (`readPeriodWithRows`, `CancelPeriod`, `RecreatePeriod`, `ActiveByGoopayCodes`) | Đổi chữ ký `readPeriodWithRows` (private, 3 callers cùng file `service.go:170,176,281`); thêm 3 trạng thái không-terminal (`WAITING_PARTNER_CONFIRM`, `CONFIRMED`, `PARTNER_DISCREPANCY`) | `service.go:170,176,281` (OK), `reconcile_period_repository.go:61,329` (`TerminalPeriodStatuses` vẫn giữ khoá giao dịch — OK); lưu ý `CancelPeriod` (`service.go:845`) vẫn cho phép huỷ kỳ `CONFIRMED` và `RecreatePeriod` (`service.go:760`) mới chỉ nhận `REJECTED` (chưa nhận `PARTNER_DISCREPANCY` — theo comment thuộc GP2-5664) | **OK** (lưu ý nghiệp vụ cho GP2-5664) |
| ClickHouse table `reconcile_period_decisions` (`020_reconcile_period_decisions.sql`) | Tạo bảng MergeTree append-only, thêm vào `TestOwnedTables`, thêm 3 hàm repo | `chmigrate.Rewrite` (`cluster_test.go:20-33, 74-75` — OK); `reconcile_period_repository.go:167-214` (thiếu dry-run/write-guard test; nguy cơ `Too many parts` ở nhánh `applied = 0`) | **RISK** (F3, F5, F9) |

## 5. Gate (R5)
- **Mode B `laya_gate.py review`:** [06_laya_summary_dg3review_20261130T162810.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-auto-reconcile-service-mr56-20261130/06_laya_summary_dg3review_20261130T162810.json) → `gate=BLOCK`, rounds `2/3` (`GATE_FALLBACK` từ `:8222` sang `:8200` do predict timeout > 3s; `messages.json`, `alerts.go`, `broker_test.go`, `fakes_test.go` bị đánh `REJECT_LOGIC`, `reconcile_period.go`, `cluster_test.go`, `service_test.go` bị đánh `REJECT_REDUNDANT`).
- **Mode A `laya_gate.py run --stage dg3`:** [06_laya_summary_dg3_20261130T163712.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-auto-reconcile-service-mr56-20261130/06_laya_summary_dg3_20261130T163712.json) (`claims_dg3_mr56_v2.json`, System2-adjudicate `:8200`) → **`gate=PASS`** (`trusted_rounds=["r3"]`; controls: `true=2`, `false=2`; `7 ACCEPT` + `2 FLAG` (`F03`, `F05`) đã resolve kèm `REF:` tuyệt đối vào [04_decisions_review-auto-reconcile-service-mr56-20261130.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-auto-reconcile-service-mr56-20261130/04_decisions_review-auto-reconcile-service-mr56-20261130.md)).
- **Mode A `laya_gate.py run --stage dg1` (Remediation Roadmap `09_tasks_solution_mr56.md`):** [06_laya_summary_dg1_20261130T163714.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-auto-reconcile-service-mr56-20261130/06_laya_summary_dg1_20261130T163714.json) (`claims_dg1_mr56.json`) → **`gate=PASS`** (`trusted_rounds=["r3"]`; controls: `true=2`, `false=2`; `1 ACCEPT` + `3 FLAG` đã resolve kèm `REF:` tuyệt đối vào [04_decisions_review-auto-reconcile-service-mr56-20261130.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-auto-reconcile-service-mr56-20261130/04_decisions_review-auto-reconcile-service-mr56-20261130.md)).
- **Dropped (BLOCK ở R5, REF sai sau 1 lần kiểm lại):** `none` (toàn bộ claims có `evidence_error: ""`).

## 6. Evidence
| EV | Kind | Lệnh | exit |
| :--- | :--- | :--- | :---: |
| `EV-20261130T161846-f515` | unit | `go test -race -count=1 ./...` (cwd: `/Users/trainguyen/Documents/work/auto-reconcile-service`) | `0` |

## 7. Không-finding đáng ghi (đã kiểm, OK)
- **`B-SEC-01` (Secrets):** Đã chạy quét 0-token toàn diff `b13a1cc4..2c16c3ea` — không có secret/credential/PII hardcode.
- **`B-SEC-05` (SQL Injection):** Ba truy vấn mới ở `reconcile_period_repository.go:167-214` dùng GORM parameterized query (`Where("period_code = ? AND request_id = ?", ...)`, `Create(&decision)`), không nối chuỗi input.
- **`B-SEC-10` / `B-SEC-11` (Cross-tenant IDOR giữa merchant A và B):** `merchantFromMeta` (`broker.go:1112-1128`) chỉ đọc `ctx.meta.user.merchantCode` (khớp `merchant-portal-gateway/middlewares/authenticate.middleware.ts:29`), bỏ qua `params`; `RecordDecision` chặn ngay `channel == PORTAL && merchantCode == ""` (`service.go:1048-1050`); `assertMerchantOwnsPeriod` (`service.go:386-398`) đối chiếu theo snapshot `reconcile_period_rows` thay vì config động và đòi sở hữu 100% dòng kỳ (chặn partial owner của kỳ nhiều merchant chốt thay phần chưa thấy).
- **`B-CON-11` / `B-DES-16` (Migration & Cluster Safety):** `020_reconcile_period_decisions.sql` dùng `CREATE TABLE IF NOT EXISTS`, `ENGINE = MergeTree` (tương thích `chmigrate.Rewrite` thành `ReplicatedMergeTree ON CLUSTER`), `LowCardinality(String)` thay cho `Enum8`, `UUID` khớp quy ước `entities/models.go:32` & `reconcile_history_repository.go`, đã đăng ký trong `TestOwnedTables` (`cluster_test.go:75`).
- **`F-LOG-05` (Giữ khoá giao dịch cho 3 trạng thái mới):** `TerminalPeriodStatuses` (`reconcile_period.go:75`) giữ nguyên `{REJECTED, SUPERSEDED, CANCELLED}`, nên `WAITING_PARTNER_CONFIRM`, `CONFIRMED`, `PARTNER_DISCREPANCY` mặc định vẫn khoá giao dịch trong `ActiveByGoopayCodes` (chống Reload làm sai số đã báo đối tác).
