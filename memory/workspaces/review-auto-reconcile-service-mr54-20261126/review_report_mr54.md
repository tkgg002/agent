MR !54 | UNAVAILABLE (candidate: feat/GP2-5647) → develop (target_source=user) | state=UNAVAILABLE | nguồn=git-only (unavailable: title, description, state, source_branch, target_branch) | head=32fd4e48

# Review Report — `mr54` (`auto-reconcile-service`)

- **Repo:** `/Users/trainguyen/Documents/work/auto-reconcile-service` | **Range:** `5bd0ce92..origin/mr/54` (`5bd0ce92..32fd4e48`)
- **Ngày:** `2026-11-26` | **Agent:** `Gemini 4 Neon` | **Mode:** Propose-Only (Read-Only Audit)
- **Rules nạp:** L1 base (4: Security, Logic, Design, Contract) | L2 packs: `fintech` | L3 profile: `none`
- **Scope file:** `scope_mr54.json` (R0, 0 token) | **MR file:** `mr_mr54.json` (R0a, `source=git-only`, `target_source=user`, `base_assumed=false`)
- **Trạng thái head:** fetch lúc `2026-11-26T15:35:20+07:00`, tái kiểm trước R6 lúc `2026-11-26T15:46:10+07:00` | head `32fd4e489079263f4923758a0958cd802bbf6458` | **còn mới, chưa merge vào `origin/develop`**.

> [!NOTE]
> R0a chạy ở chế độ `git-only` (chưa cấu hình `glab` / `GITLAB_TOKEN` nên `title`/`description`/`state` của MR là `UNAVAILABLE`). Nhánh đích `develop` đã được User xác nhận tường minh (`target_source=user`, `base_assumed=false`). Các finding phụ thuộc bên ngoài repo được đánh dấu rõ `HYPOTHESIS`.

---

## 0. Design Verdict (R3.0 — Template-first)

**`ON-PATTERN` (kèm vi phạm S1 `B-DES-06` God-file & `B-DES-16` Migration collision)** — khuôn: `feeengine @ 938d240` & `settlementconfig @ e33a4f6` trên base `5bd0ce92`
*(tìm bằng: `git log -n 10 --oneline 5bd0ce92 -- internal/router/router.go internal/handler/handler.go internal/init_serv_mode.go`)*

| Lớp | Khuôn dùng (`938d240` / `e33a4f6`) | Diff dùng (`reconcileperiod`) | Lệch? | REF khuôn / REF diff |
| :--- | :--- | :--- | :---: | :--- |
| Nguồn dữ liệu / External Clients | `masterdata/client.go` (200 LOC, `wire.NewSet`, nil-broker guard, `decodeEnvelope`) | `approval/submitter.go` (92), `storage/client.go` (203), `merchant/client.go` (93) | ✔ | `internal/infrastructure/masterdata/client.go:1-200` / `internal/infrastructure/storage/client.go:36-168` |
| Truy vấn / Repository | `fee_row_repository.go` (`chFinal`, GORM scopes, `ch_write_guard_test.go`) | `reconcile_period_repository.go` (506 LOC, `chFinal`, `ch_write_guard_test.go`) | ✔ | `internal/infrastructure/repository/fee_row_repository.go:1-121` / `internal/infrastructure/repository/reconcile_period_repository.go:30-161` |
| Service / Nghiệp vụ | `service/feeengine/` tách 10 file (max 426 LOC; `service.go` 281 LOC) | `service/reconcileperiod/service.go` **1,316 LOC** (gộp 6 trách nhiệm, 10 dependencies) | ✘ (`B-DES-06`) | `internal/service/feeengine/service.go:1-281` / `internal/service/reconcileperiod/service.go:1-1316` |
| App (CQRS) / Handler / Router | `app/feeengine/application.go` + `handler/feeengine` + `router/feeengine` | `app/reconcileperiod/application.go` (97) + `handler/reconcileperiod` (158) + `router/reconcileperiod` (29) | ✔ | `internal/app/feeengine/application.go:1-44` / `internal/app/reconcileperiod/application.go:1-97` |
| Moleculer Broker | `moleculer/broker.go` (`Register*Actions`) | Nhồi thêm +171 LOC (8 actions) vào `broker.go` → **1,019 LOC**, import ngược `handler/reconcileperiod` | ✘ (`B-DES-06`, `B-DES-02`) | `internal/infrastructure/moleculer/broker.go:11-25` / `internal/infrastructure/moleculer/broker.go:111-391` |
| Xuất file (Export) | `service/export/` (CSV/SFTP đối soát merchant) | `service/reconcileperiod/export/xlsx.go` (184 LOC, `.xlsx` có mật khẩu cho 06RS) — bài toán tách biệt, không trùng stack | ✔ (`B-DES-18` PASS) | `internal/service/export/service.go:1-60` / `internal/service/reconcileperiod/export/xlsx.go:44-143` |
| Migration / Schema | `012_fee_rows.sql` (`ReplacingMergeTree(_ver)`, single-node DDL) | `018_reconcile_periods.sql` + `019_reconcile_period_approval.sql` — dùng lại số version `018`/`019` trùng bản ghi rác trên staging | ✘ (`B-DES-16`) | `internal/infrastructure/chmigrate/sql/012_fee_rows.sql:1-47` / `internal/infrastructure/chmigrate/sql/018_reconcile_periods.sql:4-15` |
| Đăng ký / DI / Test | `wire_gen.go`, `server.go`, `init_serv_mode.go`, unit + SQL tests, không `*Fn` | Wiring đầy đủ (`B-DES-11` PASS), không `*Fn` (`B-DES-09` PASS); nhưng **thiếu `excelize` trong `go.mod` làm gãy build** | ✘ (Build fail) | `internal/wire_gen.go` / `go.mod:5-25` & `internal/service/reconcileperiod/export/xlsx.go:17` |

- **Số đo:** file thêm mới `30` (tổng chạm `70`) vs khuôn `938d240` (`47` files) | LOC `+7,970/-196` vs khuôn `+3,611/-59` (`2.21×`, do MR gộp 2 story `GP2-5647` + `GP2-5648` kèm `3,167` LOC test) | điểm mở rộng có sẵn bị bỏ qua: `none` (`B-DES-18` PASS; kiến trúc đi đúng khuôn CQRS/Echo/Moleculer/Wire nhưng cần tách God-file và xử lý các lỗi S0/S1 bên dưới).

---

## 1. Verdict

**`BLOCK`** — S0: `6` | S1: `11` | S2: `5` | S3: `0`

> MR !54 **không thể merge** vì 6 lỗi `S0 BLOCK`: (1) thiếu `github.com/xuri/excelize/v2` trong `go.mod`/`go.sum` khiến toàn bộ `go test ./...` và build gãy biên dịch (`EV-20261126T153855-f0b0`); (2) dùng `float64` & `InexactFloat64()` trên money-path của Kỳ đối soát và lệch kiểu JSON với `/settlement/config/.../preview`; (3) gọi external `storage.Upload` + `approval.SubmitPeriodApproval` trước `periods.Save` không có idempotency key/compensation gây rủi ro sinh 2 yêu cầu duyệt 06RS; (4) race condition TOCTOU giữa khoá giao dịch Dashboard (`Reload`/`Update`) và `CreatePeriod`; (5) rò rỉ S3 presigned PUT URL (chứa AWS signature) ra log lỗi; (6) 3 endpoint HTTP production mới không có auth middleware và đứng sau CORS `*`. Ngoài ra còn 11 lỗi `S1` (lệch bộ lọc `SETTLED` giữa Bảng kê và `SettlementAmount`, trùng migration `018`/`019` trên staging, `RecreatePeriod` không gửi duyệt 06RS, giả mạo `createdBy`/`cancelledBy`, God-file 1,316 LOC…).

---

## 2. Scope (từ `scope_mr54.json`)

| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `70 / 30 / 0` |
| LOC +/- | `+7,970 / -196` |
| Layers touched | `config`, `app`, `domain/dto`, `domain/entities`, `handler`, `router`, `service`, `infrastructure/{approval,chmigrate,merchant,moleculer,repository,storage,telegram}`, `pkgs/lock`, `wire_gen` |
| `chokepoints_touched` | `none` (chưa có `.agent-project.json`) |
| `god_files` (> 600 LOC) | `internal/service/reconcileperiod/service.go (1316)`, `internal/service/reconcileperiod/service_test.go (1847)`, `internal/infrastructure/moleculer/broker.go (1019)`, `config/config.go (648)`, `internal/service/feeengine/alerts_test.go (656)`, `internal/service/dashboard/reload_test.go (636)` |
| `money_path` files | `reconcileperiod/{service,rows,export/xlsx}.go`, `reconcile_period_repository.go`, `fee_row_repository.go`, `settlementconfig/resolve.go`, `dashboard/{reload,service,batch,job}.go` |
| `layer_violations` | `1` (xác nhận thủ công: `infrastructure/moleculer/broker.go` → `handler/reconcileperiod`) |

---

## 3. Findings (đã khử trùng theo `root_cause`, xếp theo severity)

### [S0] `B-SEC-17` (Build Failure) — Thiếu `github.com/xuri/excelize/v2` trong `go.mod` / `go.sum`, toàn bộ MR không biên dịch được
- **root_cause:** `missing_excelize_dep_in_go_mod`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/export/xlsx.go:14-18` (và `go.mod:5-25`)
- **Quote:**
  ```go
  	reconcileperioddto "auto-recon-service/internal/domain/dto/reconcileperiod"
  	"auto-recon-service/internal/domain/entities"

  	"github.com/xuri/excelize/v2"
  )
  ```
- **Vì sao:** `export/xlsx.go` import `github.com/xuri/excelize/v2` nhưng `go.mod` và `go.sum` không có trong diff của MR !54. Chạy `go test ./...` thất bại ngay ở bước compile (`exit=1`).
- **Blast-radius:** Gãy build toàn bộ các package phụ thuộc: `reconcileperiod/export`, `reconcileperiod`, `app/reconcileperiod`, `handler/reconcileperiod`, `handler`, `router`, `moleculer`, và binary chính.
- **Gợi ý sửa:** Chạy `go get github.com/xuri/excelize/v2 && go mod tidy` và commit `go.mod` + `go.sum` vào MR.
- **Gate:** `laya dg3 = PASS (resolved F01)` | `EV-20261126T153855-f0b0` (`go test ./...` exit=1)

---

### [S0] `F-LOG-01` / `F-CON-01` / `F-DES-02` — Dùng `float64` & `.InexactFloat64()` trên money-path của Kỳ đối soát, lệch kiểu JSON với `/settlement/config/.../preview` và thiếu `currency`
- **root_cause:** `float64_money_path_and_dto_mismatch`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go:938-941` (kèm `rows.go:37-63`, `dto/reconcileperiod/dto.go:29-37,122-125`, `service/settlementconfig/resolve.go:31`)
- **Quote:**
  ```go
  	period.Status, period.StatusReason = entities.PeriodStatusCreated, nil
  	period.TransactionCount = totals.TransactionCount
  	period.TotalAmount, period.TotalFeeAmount, period.TotalNetAmount = totals.Amount, totals.FeeAmount, totals.NetAmount
  	period.SettlementAmount = entities.Amount(preview.SettlementAmount.InexactFloat64())
  ```
- **Vì sao:** ClickHouse lưu `Decimal(18, 2)` (`018_reconcile_periods.sql:74-80`), nhưng `buildRows` cộng/trừ trên `entities.Amount` (`type Amount float64`) và `createLocked` hạ cấp `decimal.Decimal` bằng `.InexactFloat64()`. Đồng thời `PeriodView.SettlementAmount` xuất JSON `float64` (number), mâu thuẫn với `settlementconfig.PreviewOutput.SettlementAmount` (`decimal.Decimal`, JSON string) trong cùng service, và thiếu trường `currency`.
- **Blast-radius:** Toàn bộ consumer đọc `PeriodView`/`PeriodRowView` (HTTP `/v1/settlement/periods*`, Moleculer `getReconcilePeriod*`, `listReconcilePeriods`, file `.xlsx` Bảng kê).
- **Gợi ý sửa:** Dùng `decimal.Decimal` (đã có trong `go.mod`) xuyên suốt `PeriodRowAggregate`, `buildRows`, `ReconcilePeriod`, `PeriodView`/`PeriodRowView` để giữ độ chính xác `Decimal(18, 2)` và nhất quán với `settlementconfig`, kèm trường `currency`.
- **Gate:** `laya dg3 = PASS (resolved F02)`

---

### [S0] `B-LOG-14` / `F-LOG-02` — Gọi external (`storage.Upload`, `approval.SubmitPeriodApproval`) trước `periods.Save` không có idempotency key hay compensation
- **root_cause:** `non_idempotent_external_approval_before_db_save`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go:418-432` (kèm `internal/infrastructure/approval/submitter.go:45-70`)
- **Quote:**
  ```go
  	approvalNo, err := s.approvals.SubmitPeriodApproval(ctx, entities.SubmitPeriodApprovalRequest{
  		PartnerCode: period.PartnerCode, PeriodCode: periodCode, Documents: []string{storedFilename},
  	})
  	if err != nil {
  		return nil, fmt.Errorf("submit 06RS approval: %w", err)
  	}

  	period.Status = entities.PeriodStatusPending
  	period.ApprovalNo = &approvalNo
  	period.Ver = lease.Fence()
  	if err := s.periods.Save(ctx, *period); err != nil {
  		gplog.Errorf("[reconcile-period] %s: approval %s tạo thành công nhưng ghi lại kỳ thất bại: %v",
  			periodCode, approvalNo, err)
  		return nil, fmt.Errorf("save period after raising approval %s: %w", approvalNo, err)
  	}
  ```
- **Vì sao:** `SubmitPeriodApproval` chạy 2 RPC tuần tự (`createApproval` → `submitApproval`) rồi mới `periods.Save`. Nếu `submitApproval` lỗi sau `createApproval`, hoặc `periods.Save` lỗi / pod crash sau `SubmitPeriodApproval`, không có idempotency key hay compensation `cancelApproval`: lần retry tiếp theo thấy `period.ApprovalNo == nil` và tạo **yêu cầu duyệt 06RS thứ hai** cho cùng kỳ (vi phạm Quy tắc 1).
- **Blast-radius:** `POST /v1/settlement/periods/:periodCode/submit-approval` (n8n retry) và `approval-service` (06RS mồ côi / duyệt song song).
- **Gợi ý sửa:** Truyền idempotency key (`periodCode`) vào `approval-service.createApproval` (hoặc tra cứu approval hiện có theo `periodCode` trước khi tạo mới); hoặc lưu trạng thái/compensation `cancelApproval` khi `submitApproval` hoặc `periods.Save` thất bại.
- **Gate:** `laya dg3 = PASS (resolved F03)`

---

### [S0] `B-LOG-09` — Race condition (check-then-act / TOCTOU) giữa khoá giao dịch Dashboard (`Reload`, `UpdateMerchant`, `JobService.apply`) và `CreatePeriod`
- **root_cause:** `toctou_race_dashboard_lock_vs_create_period`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/dashboard/reload.go:189-195` (kèm `reload.go:248`, `dashboard/service.go:156-165`, `dashboard/job.go:350-364`, `reconcileperiod/service.go:949-983`)
- **Quote:**
  ```go
  	holder, err := periodHolder(ctx, s.periods, scope, goopayCode)
  	if err != nil {
  		return nil, err
  	}
  	if holder != "" {
  		return nil, fmt.Errorf("%w: %s (kỳ %s)", ErrReloadBlocked, dashboarddto.ReloadBlockInPeriod, holder)
  	}
  ```
- **Vì sao:** Các đường ghi Dashboard kiểm `periodHolder` **ngoài mọi khoá chung** với `CreatePeriod`. Riêng `Reload` thực hiện 2 RPC mạng (`approval-service` + `accountant-service`) giữa `periodHolder` (line 189) và `refreshGoopayState` (line 248) — tạo cửa sổ rộng để `Reload` ghi đè `amount` và `goopay_status` lên giao dịch đã được `CreatePeriod` chụp số; còn `createLocked:953` chỉ re-check `CountNotClosed` nên không phát hiện `amount` bị đổi.
- **Blast-radius:** Sai lệch số tiền giữa bảng `merchant_reconcile_results` và bản chụp `reconcile_periods` / `reconcile_period_rows`.
- **Gợi ý sửa:** Đồng bộ khoá theo ngày (`PeriodCommitKey` hoặc reader/writer lock) cho đường ghi Dashboard, hoặc tối thiểu re-check `periodHolder` trong khoá ngay trước khi ghi ClickHouse và kiểm tra checksum/sum trong `withCommitLock`.
- **Gate:** `VERIFIED (code-proven)`

---

### [S0] `B-SEC-02` / `B-SEC-03` — Rò rỉ S3 Presigned PUT URL (chứa AWS signature/token) ra error chain & log plaintext
- **root_cause:** `s3_presigned_url_leaked_in_error_log`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/storage/client.go:188-191` (kèm `client.go:174-177`, `handler/reconcileperiod/handler.go:102-104`)
- **Quote:**
  ```go
  	resp, err := u.client.Do(req)
  	if err != nil {
  		return true, fmt.Errorf("storage-gateway: PUT failed: %w", err)
  	}
  ```
- **Vì sao:** `u.client.Do(req)` trả `*url.Error` chứa nguyên văn `target.URL` (presigned S3 URL mang `X-Amz-Signature`, `X-Amz-Credential`, `X-Amz-Security-Token`). Chuỗi lỗi này được `periodHTTPError` log plaintext (`gplog.Errorf`). Bất kỳ ai đọc log tập trung đều có thể ghi đè file `.xlsx` Bảng kê trên S3 trong thời gian URL còn hạn. Ngoài ra `http.Client` chưa tắt redirect trên PUT.
- **Blast-radius:** Toàn bộ lượt upload lỗi/retry trong `SubmitPeriodApproval`.
- **Gợi ý sửa:** Unwrap `*url.Error` (chỉ giữ `ue.Err` + `target.Key`, loại bỏ `ue.URL`) trước khi trả lỗi ở `storage/client.go:176,190`, và đặt `CheckRedirect` chặn redirect trên `http.Client`.
- **Gate:** `laya dg3 = PASS (resolved F04)`

---

### [S0] `B-SEC-10` / `F-SEC-03` — Ba HTTP endpoint production mới (`/v1/settlement/periods*`) không có auth middleware và chạy sau CORS `*`
- **root_cause:** `unauthenticated_production_settlement_http_endpoints`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/router/reconcileperiod/router.go:25-29` (kèm `internal/init_serv_mode.go:49-54,93,107`)
- **Quote:**
  ```go
  func (r *reconcilePeriodRouter) Init(group *echo.Group) {
  	group.POST("/settlement/periods", r.handler.CreatePeriod)
  	group.GET("/settlement/periods/:periodCode", r.handler.GetPeriod)
  	group.POST("/settlement/periods/:periodCode/submit-approval", r.handler.SubmitPeriodApproval)
  }
  ```
- **Vì sao:** `VERIFIED` ở tầng service: 3 route gắn thẳng lên `/v1` không có middleware xác thực (trong khi repo đã có `pkgs/middleware/hmac`), đứng sau CORS `AllowOrigins: [..., "*"]`. `POST .../submit-approval` kích hoạt xuất `.xlsx` + upload S3 + tạo yêu cầu 06RS thật; `GET` trả về `approvalNo` (giá trị duy nhất dùng xác thực callback duyệt). *(Mức độ lộ ra ngoài cụm phụ thuộc Ingress/NetworkPolicy nằm ngoài repo — `HYPOTHESIS` cho biên mạng.)*
- **Blast-radius:** Mọi workload chạm được HTTP port của service có thể tạo kỳ, gửi duyệt 06RS và đọc `approvalNo`.
- **Gợi ý sửa:** Gắn `hmacmiddleware` (hoặc service-to-service auth chuẩn) cho `/v1/settlement/periods*`, siết CORS và xác nhận NetworkPolicy/Ingress chỉ mở cho n8n/OPS nội bộ.
- **Gate:** `laya dg3 = PASS (ACCEPT F05)`

---

### [S1] `F-LOG-09` — Lệch bộ lọc trạng thái giữa Bảng kê (`MATCHED` + `SETTLED`) và `SettlementAmount` (`MATCHED` only)
- **root_cause:** `status_filter_mismatch_settled_excluded_from_settlement_amount`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/repository/reconcile_period_repository.go:345-358` (kèm `fee_row_repository.go:178-184`, `service/reconcileperiod/service.go:921-941`)
- **Quote:**
  ```go
  var periodTransactionStatuses = []string{
  	dashboarddto.StatusMatched,
  	dashboarddto.StatusSettled,
  }
  func periodTransactions(db *gorm.DB, from, to time.Time, merchantCodes []string) *gorm.DB {
  	return latestMerchantTransactions(db, from, to, merchantCodes).
  		Where("m.reconcile_status IN ?", periodTransactionStatuses)
  }
  ```
- **Vì sao:** Bảng kê chụp cả `MATCHED` và `SETTLED` (phục vụ lập lại kỳ sau `REJECTED`/`CANCELLED`), nhưng `s.settlement.Preview(...)` tính `SettlementAmount` qua `monthlyFeeTransactions` vốn **chỉ lọc `m.reconcile_status = 'MATCHED'`**. Khi giao dịch đã sang `SETTLED`, trên cùng một kỳ, `TotalAmount`/`TotalNetAmount` gồm `SETTLED` còn `SettlementAmount` loại bỏ hoàn toàn chúng (có thể ra `0`).
- **Blast-radius:** Mọi lần `CreatePeriod`/`RecreatePeriod` trên ngày có giao dịch `SETTLED`.
- **Gợi ý sửa:** Tính `MetricValues` cho `settlementformula.Evaluate` từ cùng tập `periodTransactions` (hoặc trực tiếp từ tổng ADD/DEDUCT & fee đã tính trong `createLocked`).
- **Gate:** `laya dg3 = PASS (ACCEPT F06)`

---

### [S1] `B-DES-16` / `B-CON-12` / `F-CON-04` — Migration `018`/`019` trùng version rác đang có trên staging `schema_migrations`
- **root_cause:** `migration_version_018_019_collision_on_staging`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/chmigrate/sql/018_reconcile_periods.sql:4-14`
- **Quote:**
  ```sql
  -- !! TRƯỚC KHI DEPLOY STAGING: phải xoá hai bản ghi 018/019 trong
  -- schema_migrations của staging.
  ...
  --   1. file này bị bỏ qua lặng lẽ -- ba bảng không được tạo;
  --   2. VerifyAgainst báo "018 checksum mismatch" -> service chết lúc boot.
  ```
- **Vì sao:** Deploy tự động lên staging mà quên chạy `ALTER TABLE ... DELETE WHERE version IN ('018','019')` thủ công sẽ khiến service crash lúc boot (`checksum mismatch`) hoặc âm thầm bỏ qua không tạo 3 bảng mới.
- **Blast-radius:** Quá trình deploy staging/CI-CD của `auto-reconcile-service`.
- **Gợi ý sửa:** Đổi số migration sang version chưa từng tồn tại trên staging (`020`/`021`), hoặc gộp cột `approval_no` vào cùng một file migration mới.
- **Gate:** `laya dg3 = PASS (resolved F07)`

---

### [S1] `F-LOG-05` — `RecreatePeriod` không gửi duyệt 06RS như contract doc khai báo và CMS thiếu action Moleculer gửi duyệt
- **root_cause:** `recreate_period_missing_approval_submit_and_moleculer_action`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go:518-532` (kèm `service.go:93-95`, `broker.go:111-118`)
- **Quote:**
  ```go
  	recreated, err := s.createLocked(ctx, lease, cmdForCreate, settlementCfg, schedule, codes, key, dateText)
  	if err != nil {
  		return nil, err
  	}
  	rejected.Status = entities.PeriodStatusSuperseded
  	rejected.Ver = lease.Fence()
  	if err := s.periods.Save(ctx, *rejected); err != nil {
  		return nil, fmt.Errorf("supersede %s: %w", periodCode, err)
  	}
  	return recreated, nil
  ```
- **Vì sao:** Doc `Service.RecreatePeriod` ghi *"chụp lại số thành v{n+1} và gửi một yêu cầu duyệt 06RS mới"*, nhưng `recreateLocked` không gọi `submitApprovalLocked` (và vẫn supersede `v{n}` ngay cả khi `v{n+1}` rơi vào `DRAFT`). Trên Moleculer cũng không có action `submitReconcilePeriodApproval`, khiến kỳ lập lại từ CMS kẹt ở `CREATED`.
- **Blast-radius:** Luồng OPS "Lập lại" kỳ đối soát trên CMS (`admin-portal-gateway` → `recreateReconcilePeriod`).
- **Gợi ý sửa:** Gọi `submitApprovalLocked` khi `recreated.Status == CREATED` (hoặc bổ sung action Moleculer `submitReconcilePeriodApproval` và đồng bộ doc); không supersede `v{n}` nếu `v{n+1}` thất bại hoặc chỉ là `DRAFT` (tuỳ chốt nghiệp vụ).
- **Gate:** `laya dg3 = PASS (ACCEPT F10)`

---

### [S1] `B-LOG-03` / `B-LOG-06` — `settlementconfig.resolveMetrics` nuốt lỗi hạ tầng DB của `ResolveMerchantCodes` thành `ConfigError` (HTTP 422)
- **root_cause:** `settlementconfig_swallows_db_error_as_config_error_422`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/settlementconfig/resolve.go:102-108`
- **Quote:**
  ```go
  	codes, err := s.partners.ResolveMerchantCodes(ctx, cfg.PartnerCode, cfg.PartnerType)
  	if err != nil {
  		return out, invalidConfig(cfg.ConfigSettlementID,
  			"không gom được mã merchant của đối tác %s: %v", cfg.PartnerCode, err)
  	}
  ```
- **Vì sao:** Regression cho caller hiện hữu `handler/settlementconfig/handler.go:95`: trước MR !54 lỗi DB `ListFlows` trả HTTP 500 (retryable), nay bị bọc bằng `%v` thành `*ConfigError` (HTTP 422, mất error chain và lộ raw error ClickHouse ra response).
- **Blast-radius:** `handler/settlementconfig/handler.go:95` và `reconcileperiod/service.go:921`.
- **Gợi ý sửa:** Chỉ chuyển sang `invalidConfig` khi `errors.Is(err, partnerconfig.ErrNotFound) || errors.Is(err, partnerconfig.ErrValidation)`; lỗi hạ tầng khác wrap `%w` để trả 500.
- **Gate:** `VERIFIED (code-proven)`

---

### [S1] `B-LOG-15` / `B-LOG-10` / `B-LOG-08` — Giữ distributed lock qua I/O nặng không kiểm `lease.Done()`, Moleculer client block cứng bỏ qua `ctx.Done()`, 8 Moleculer actions dùng `context.Background()`
- **root_cause:** `lock_held_across_io_without_lease_or_ctx_cancellation`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/approval/client.go:123-129` (kèm `service/reconcileperiod/service.go:404-432`, `merchant/client.go:57-64`, `storage/client.go:127-138`, `moleculer/broker.go:255-391`)
- **Quote:**
  ```go
  	select {
  	case <-ctx.Done():
  		return ctx.Err()
  	default:
  	}

  	res := <-brk.Call(full, params)
  ```
- **Vì sao:** Cả 3 Moleculer client đều block vô điều kiện trên `<-brk.Call(...)` mà không `select` với `ctx.Done()`. Trong `submitApprovalLocked`, lock `PeriodKey` giữ qua toàn bộ build `.xlsx` + S3 PUT (3×30s) + 2 RPC approval nhưng không kiểm `lease.Done()` trước `SubmitPeriodApproval`/`Save`. Cả 8 action Moleculer mới truyền `context.Background()` không deadline.
- **Blast-radius:** Mất lease giữa chừng có thể dẫn đến 2 instance cùng gửi duyệt 06RS; goroutine/connection treo khi upstream chậm.
- **Gợi ý sửa:** Đổi `<-brk.Call(...)` sang `select { case <-ctx.Done(): ... case res := <-ch: ... }`; kiểm `lease.Done()` ngay trước `SubmitPeriodApproval` và `Save`; gắn `context.WithTimeout` tại các action Moleculer.
- **Gate:** `VERIFIED (code-proven)`

---

### [S1] `B-LOG-16` / `F-LOG-08` — Thiếu normalize `vnZone` trên `ReconcileDate` đọc từ ClickHouse (`recreateLocked`/`submitApprovalLocked`) và `formatTime` trong `export/xlsx.go`
- **root_cause:** `missing_vnzone_normalization_on_readback_and_xlsx`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/export/xlsx.go:159-164` (kèm `service/reconcileperiod/service.go:387,487-518`)
- **Quote:**
  ```go
  func formatTime(t *time.Time) string {
  	if t == nil {
  		return ""
  	}
  	return t.Format("2006-01-02 15:04:05")
  }
  ```
- **Vì sao:** `formatTime` in `txn.CreatedAt` không `.In(vnZone)` (trái với `service.go:181,1286`), khiến sheet `Data` của Bảng kê `.xlsx` in giờ UTC thay vì giờ VN (+07) nếu `CreatedAt` ở UTC. Đồng thời `recreateLocked` dùng trực tiếp `rejected.ReconcileDate` từ ClickHouse `Date` (thường scan ra UTC) mà không ép về `00:00 +07:00` trước khi gọi `resolveSchedule`/`withinEffectivity` và `settlement.Preview`.
- **Blast-radius:** Thời gian hiển thị trên Bảng kê `.xlsx` và biên hiệu lực biểu phí (`withinEffectivity`) khi chạy `RecreatePeriod`.
- **Gợi ý sửa:** Dùng `t.In(vnZone).Format("2006-01-02 15:04:05")` ở `export/xlsx.go:163`, và tái tạo `time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, vnZone)` cho `ReconcileDate` đọc từ DB ở `recreateLocked`/`submitApprovalLocked`.
- **Gate:** `VERIFIED (code-proven)`

---

### [S1] `F-SEC-05` — Action Moleculer CMS-facing (`recreateReconcilePeriod`, `cancelReconcilePeriod`) tin `createdBy`/`cancelledBy` từ `params` thay vì `actorFromContext(ctx)`
- **root_cause:** `spoofable_actor_identity_in_moleculer_params`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go:328-336` (kèm `broker.go:344-358,962-981`, `handler/reconcileperiod/handler.go:37-57`)
- **Quote:**
  ```go
  func recreateReconcilePeriodAction() moleculerlib.ActionHandler {
  	return func(_ moleculerlib.Context, params moleculerlib.Payload) interface{} {
  		if reconcilePeriodApp == nil {
  			return rs.Failed("reconcile period not ready")
  		}
  		result, err := reconcilePeriodApp.Commands.RecreatePeriodHandler.Handle(context.Background(), reconcileperioddto.RecreatePeriodCommand{
  			PeriodCode: payloadString(params, "periodCode"),
  			CreatedBy:  payloadString(params, "createdBy"),
  		})
  ```
- **Vì sao:** Chính `broker.go:962-965` đã có `actorFromContext(ctx)` (lấy `ctx.meta.user.userName`) với ghi chú cấm nhận actor từ `params`, nhưng 2 action CMS-facing mới lại bỏ qua `ctx` và đọc thẳng từ `params`, cho phép giả mạo dấu vết audit tài chính (`created_by`, `status_reason`).
- **Blast-radius:** Tính toàn vẹn audit trail của `reconcile_periods` khi thao tác từ CMS.
- **Gợi ý sửa:** Đọc actor từ `actorFromContext(ctx)` giống `updatePartnerReportConfigAction` (`broker.go:984-993`).
- **Gate:** `laya dg3 = PASS (resolved F08)`

---

### [S1] `F-SEC-02` — Callback `onReconcilePeriodApproved` / `onReconcilePeriodRejected` không xác thực caller/trạng thái thật từ `approval-service`
- **root_cause:** `unverified_approval_callback_relying_on_readable_approval_no`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go:640-647` (kèm `broker.go:365-391`)
- **Quote:**
  ```go
  			if fresh.ApprovalNo == nil || *fresh.ApprovalNo != approvalNo {
  				stored := "<nil>"
  				if fresh.ApprovalNo != nil {
  					stored = *fresh.ApprovalNo
  				}
  				return fmt.Errorf("%w: kỳ %s thuộc yêu cầu %s, callback nói %s",
  					ErrApprovalMismatch, periodCode, stored, approvalNo)
  			}
  ```
- **Vì sao:** Hai action callback trên NATS bus không kiểm caller/chữ ký, chỉ so khớp `approvalNo` — trong khi `approvalNo` được trả công khai qua `GET /v1/settlement/periods/:periodCode` (không auth) và `listReconcilePeriods`. Bất kỳ node nào trên cùng NATS namespace đều có thể giả callback `APPROVED` hoặc `REJECTED` (nhả khoá giao dịch).
- **Blast-radius:** Trạng thái cuối (`APPROVED`/`REJECTED`) và khoá giao dịch của mọi kỳ đối soát.
- **Gợi ý sửa:** Verify lại trạng thái thật của `approvalNo` bằng `approval-service.getApprovalDetail` (đã có sẵn trong `internal/infrastructure/approval/client.go:84`) trước khi chuyển trạng thái kỳ.
- **Gate:** `VERIFIED (code-proven; mức cô lập NATS ACL là HYPOTHESIS)`

---

### [S1] `B-SEC-04` / `B-CON-14` — Toàn bộ 8 action Moleculer mới trả raw `err.Error()` (lộ lỗi ClickHouse/SQL); HTTP handler thiếu `errorCode` máy đọc được
- **root_cause:** `raw_internal_error_leak_in_moleculer_and_inconsistent_http_envelope`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go:304-306` (kèm `broker.go:270-388`, `handler/reconcileperiod/handler.go:100-107`, `handler/settlementconfig/handler.go:111-121`)
- **Quote:**
  ```go
  		if err != nil {
  			return rs.Failed(err.Error())
  		}
  ```
- **Vì sao:** HTTP handler (`periodHTTPError`) đã cố tình che lỗi 500 để không lộ tên bảng/SQL ClickHouse, nhưng cả 8 action Moleculer (gồm 4 action CMS-facing) đều trả nguyên văn `rs.Failed(err.Error())`. Đồng thời HTTP handler chỉ trả `{"message": "..."}` không có `errorCode` như `settlementconfig/handler.go` (`{"errorCode", "message"}`), buộc n8n/OPS parse text tiếng Việt để phân nhánh retry.
- **Blast-radius:** 4 action CMS-facing đi qua `admin-portal-gateway` ra UI và caller HTTP n8n/OPS.
- **Gợi ý sửa:** Áp dụng cùng bộ phân loại business error vs infra error cho Moleculer (che lỗi 500); cân nhắc bổ sung `errorCode` vào HTTP error envelope thống nhất với `settlementconfig`.
- **Gate:** `VERIFIED (code-proven)`

---

### [S1] `B-DES-06` / `B-DES-08` — God-file `reconcileperiod/service.go` (1,316 LOC) và `moleculer/broker.go` (1,019 LOC)
- **root_cause:** `god_file_reconcileperiod_service_and_moleculer_broker`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go:111-123` (kèm `internal/infrastructure/moleculer/broker.go:111-118`)
- **Quote:**
  ```go
  type service struct {
  	periods    entities.ReconcilePeriodRepository
  	source     entities.ReconcilePeriodSource
  	fees       feeengine.Loader
  	partners   partnerconfig.Service
  	settlement settlementconfig.Service
  	locker     lock.Locker
  	notifier   telegram.Notifier
  	approvals  entities.PeriodApprovalSubmitter
  	uploader   entities.FileUploader
  	merchants  entities.MerchantTaxCodeReader
  }
  ```
- **Vì sao:** `reconcileperiod/service.go` dài 1,316 dòng (>2× ngưỡng 600 LOC; 4.7× `feeengine/service.go`), ôm 6 nhóm trách nhiệm; `moleculer/broker.go` bị nhồi thêm +171 dòng lên 1,019 dòng.
- **Blast-radius:** Khó bảo trì, dễ conflict và tăng rủi ro regression khi tiếp tục triển khai các story tiếp theo của epic `GP2-5635`.
- **Gợi ý sửa:** Tách `reconcileperiod/service.go` theo khuôn `feeengine` (`service.go`, `query.go`, `create.go`, `approval.go`, `lifecycle.go`, `schedule.go`), và tách 8 action mới sang `internal/infrastructure/moleculer/reconcile_period_actions.go`.
- **Gate:** `laya dg3 = PASS (resolved F09)`

---

### [S1] `B-SEC-07` — Thiếu giới hạn độ dài chuỗi đầu vào (`reason`, `createdBy`, `cancelledBy`) và thiếu `BodyLimit` HTTP
- **root_cause:** `unbounded_input_length_and_http_body_size`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/service/reconcileperiod/service.go:542-545` (kèm `service.go:573-577`, `init_serv_mode.go:48-80`)
- **Quote:**
  ```go
  	reason := strings.TrimSpace(cmd.Reason)
  	if reason == "" {
  		return nil, fmt.Errorf("%w: reason is required", ErrInvalidRequest)
  	}
  ```
- **Vì sao:** Không có `echoMiddleware.BodyLimit` và không giới hạn độ dài `reason`/`createdBy`/`cancelledBy` trước khi ghi thẳng vào ClickHouse `reconcile_periods`.
- **Blast-radius:** `CancelPeriod`, `RecordApprovalDecision`, `CreatePeriod`, `RecreatePeriod`.
- **Gợi ý sửa:** Gắn `echoMiddleware.BodyLimit("1M")` trong `init_serv_mode.go` và kiểm trần độ dài chuỗi (VD `reason <= 1000`, `actor/code <= 128`).
- **Gate:** `VERIFIED (code-proven)`

---

### [S1 — HYPOTHESIS] `B-CON-03` / `B-CON-05` / `B-CON-18` — Hợp đồng liên-repo chưa xác minh được phía `storage-gateway` và `admin-portal-*`
- **root_cause:** `cross_repo_contract_unverified_storage_and_cms`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/storage/client.go:133-138` (kèm `dto/dashboard/batch.go:21-25`, `dto/dashboard/reload.go:7-12`)
- **Quote:**
  ```go
  	action := u.serviceName() + ".getPresignedUploadUrlS3"
  	res := <-u.broker.Call(action, map[string]any{
  		"filename":  filename,
  		"mimetype":  xlsxContentType,
  		"keyPrefix": u.keyPrefix(),
  	})
  ```
- **Vì sao:** Đã kiểm bản local `/Users/trainguyen/Documents/work/storage-gateway` (cả `main` và `origin/develop`) chưa có `getPresignedUploadUrlS3`; bản local `admin-portal-gateway` và `admin-portal-web` chưa có tham chiếu tới enum mới `"IN_PERIOD"` hay 6 action Moleculer mới.
- **Blast-radius:** Nếu triển khai lệch thứ tự với `storage-gateway`, toàn bộ `SubmitPeriodApproval` sẽ lỗi runtime; UI có thể hiển thị mã thô `"IN_PERIOD"`.
- **Gợi ý sửa:** `HYPOTHESIS: cần kiểm storage-gateway (remote/staging), admin-portal-gateway, admin-portal-web` để xác nhận contract & thứ tự deploy trước khi release.
- **Gate:** `HYPOTHESIS (cross-repo local chưa có nhánh tương ứng)`

---

### [S2] Các cải tiến nên xử lý (5 findings)
1. **`B-DES-17` (ClickHouse `ORDER BY` mismatch):** `reconcile_period_transactions` có `ORDER BY (goopay_code, period_code)` nhưng `ListTransactions` (`reconcile_period_repository.go:99-110`) lọc `WHERE period_code = ?` → full-table `FINAL` scan mỗi trang 1,000 dòng trong `SubmitPeriodApproval`. *Gợi ý:* thêm `INDEX idx_period_code period_code TYPE bloom_filter GRANULARITY 1`.
2. **`B-DES-02` (Import ngược tầng):** `internal/infrastructure/moleculer/broker.go:22-25` import `internal/handler/reconcileperiod` để dùng `ParseReconcileDate`. *Gợi ý:* dời `ParseReconcileDate` về `internal/domain/dto/reconcileperiod`.
3. **`B-DES-10` (Mutable package globals):** `exportTxnPageSize`, `commitLockBackoff` (`service.go:71-76`) bị mutate trong test (race nếu `t.Parallel()`); `reconcilePeriodApp` global trong `broker.go:44-64`. *Gợi ý:* chuyển thành field trên struct `service`.
4. **`B-SEC-07` (Excel Formula Injection — defense-in-depth):** `export/xlsx.go:80-89,129-137` ghi thẳng `MerchantTransID`, `UserWalletName`, `Note`, `Label` không sanitize tiền tố `=`, `+`, `-`, `@`. *Gợi ý:* thêm helper prefix `'` khi gặp ký tự công thức.
5. **`B-CON-16` + `B-DES-06` (Config `BindEnv` & 648 LOC):** `config/config.go:83-100,318-349` thêm 4 config key mới (`storageGateway.*`, `merchant.serviceName`, `moleculer.requestTimeout`) có default an toàn nhưng thiếu `v.BindEnv` khi deploy YAML cũ + override bằng env var.

---

## 4. Blast-radius tổng hợp

| Contract / Component | Thay đổi trong diff | Callers / Consumers phải kiểm | Trạng thái |
| :--- | :--- | :--- | :---: |
| `go.mod` / `export/xlsx.go` | Import `github.com/xuri/excelize/v2` chưa khai báo | Toàn bộ binary & `go test ./...` | **RISK (S0)** |
| `settlementconfig.Preview` / `SumFeeForPeriod` | Thêm `feeDirection`; `resolveMetrics` bọc lỗi `ResolveMerchantCodes` thành `ConfigError` | `handler/settlementconfig/handler.go:95`, `reconcileperiod/service.go:921` | **RISK (S1)** |
| `dashboard` (`Reload`, `UpdateMerchant`, `Job`) | Thêm chặn `IN_PERIOD` không giữ lock chung với `CreatePeriod` | `admin-portal-gateway`, `admin-portal-web` (`IN_PERIOD`), `reconcileperiod` | **RISK (S0/S1)** |
| `approval-service` (`createApproval`, `submitApproval`, `cancelApproval`, callbacks `06RS`) | Gọi trước `periods.Save`; callback chỉ check `approvalNo` | `approval-service/publish/{create,submit,cancel}.appr.publish.go` & `adjust_005_register_06rs_callback.sql` (schema khớp 100%) | **RISK (S0/S1)** |
| `storage-gateway.getPresignedUploadUrlS3` | Gọi Moleculer + PUT presigned URL | `storage-gateway` (chưa có ở bản local) | **HYPOTHESIS (S1)** |
| `merchant-service.getDetailMerchantByCode` | Lấy `taxCode` làm mật khẩu `.xlsx` | `merchant-service/start.ts:132-133`, `logics/merchant.logic.ts:712-733` | **OK** |
| ClickHouse `018`/`019` migrations | Tạo 3 bảng `reconcile_period*` + cột `approval_no` | Staging `auto_reconcile_db.schema_migrations` (đang có 018/019 cũ) | **RISK (S1)** |

---

## 5. Gate (R5 — `laya_gate.py`)

- **Mode B (`laya_gate.py review --max-rounds 3`):** `06_laya_summary_dg3review_20261126T154436.json` → `gate=BLOCK` (`70` files: `44 ACCEPT`, `26 BLOCK`; engine fallback `:8200` do `:8222` timeout trên diff 70 file).
- **Mode A (`laya_gate.py run --stage dg3`):** `06_laya_summary_dg3_20261126T154807.json` → `gate=PASS` (10 claims: `3 ACCEPT` + `7 FLAG` đã resolve bằng `REF:` tuyệt đối vào `04_decisions_*`; controls: `control_true=2`, `control_false=2`).
- **Dropped:** `none` (lần chạy 1 `F08` bị `BLOCK` do quote rút gọn `...`, đã sửa về quote nguyên văn `broker.go:328-336` và re-run sạch).

---

## 6. Evidence

| EV | Kind | Lệnh | Exit | Kết quả |
| :--- | :--- | :--- | :---: | :--- |
| `EV-20261126T153855-f0b0` | `unit` | `go test ./...` | `1` | FAIL compile: `internal/service/reconcileperiod/export/xlsx.go:17:2: no required module provides package github.com/xuri/excelize/v2` |
| `EV-20261126T154109-2223` | `unit` | `go test ./internal/infrastructure/{approval,merchant,storage,repository,chmigrate}/... ./internal/service/{dashboard,settlementconfig,partnerconfig,feeengine}/... ./pkgs/...` | `0` | PASS toàn bộ package không phụ thuộc `reconcileperiod/export` |

---

## 7. Không-finding đáng ghi (đã kiểm, OK)

- `B-SEC-05` / `B-SEC-06` (SQL Injection): Toàn bộ query trong `reconcile_period_repository.go` và `fee_row_repository.go` dùng parameterized `?`, tên bảng là hằng số nội bộ.
- `B-SEC-01` / `F-SEC-04` (Hardcoded Secrets): 0 secret/token hardcode trong diff; `taxCode`/mật khẩu `.xlsx` không bị log.
- `B-CON-11` (Schema ↔ Struct): `018`/`019` khớp 100% cột/kiểu/nullable với `ReconcilePeriod` (24/24), `ReconcilePeriodTransaction` (6/6), `ReconcilePeriodRow` (16/16).
- `B-CON-18` (`approval-service` & `merchant-service`): Đã mở 2 repo đối ứng xác nhận khớp 100% tên action, tham số và envelope.
- `B-DES-09` (No production test hooks): Không gắn `*Fn`/fake closure vào struct production.
- `B-DES-11` (DI/Wire): Toàn bộ providers và `broker == nil` guard đã nối đủ trong `wire_gen.go`, `server.go`, `init_serv_mode.go`.
- `B-LOG-20` (No skipped tests): 0 `t.Skip` trong diff.
