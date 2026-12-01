MR !54 (Round 2) | UNAVAILABLE (candidate: feat/GP2-5647) → develop (target_source=user) | state=UNAVAILABLE | nguồn=git-only | head=4d9625a6 (delta: 32fd4e48..4d9625a6, +2 commits)

# Review Report — `mr54_r2` (`auto-reconcile-service`)

- **Repo:** `/Users/trainguyen/Documents/work/auto-reconcile-service` | **Range:** `5bd0ce92..origin/mr/54` (`5bd0ce92..4d9625a6`) | **Delta từ Round 1:** `32fd4e48..4d9625a6` (`3b54f0d`, `4d9625a`; 32 files, `+649/-92 LOC`)
- **Ngày:** `2026-11-27` | **Agent:** `Gemini 4 Neon` | **Mode:** Propose-Only (Read-Only Audit)
- **Rules nạp:** L1 base (4) | L2 packs: `fintech` | L3 profile: `none`
- **Scope file:** `scope_mr54_r2.json` (74 files, 6 god-files) | **MR file:** `mr_mr54_r2.json`
- **Trạng thái head:** fetch lúc `2026-11-27T09:14:57+07:00` | head `4d9625a6` *(lưu ý: `git ls-remote` tái kiểm lúc `09:17:06` bị timeout cổng 22 tới `gitlab.goopay.vn`; kết quả dựa trên snapshot vừa fetch lúc `09:14:57`)*.

---

## 0. Design Verdict (R3.0 — giữ nguyên so khuôn Round 1)
**`ON-PATTERN` (kèm S1 `B-DES-06` God-file)** — khuôn: `feeengine @ 938d240` & `settlementconfig @ e33a4f6` trên base `5bd0ce92`.
- `reconcileperiod/service.go` tăng lên **1,430 LOC** (+114) và `moleculer/broker.go` tăng lên **1,046 LOC** (+27).

---

## 1. Verdict

**`REQUEST_CHANGES`** (hạ từ `BLOCK` ở Round 1) — S0: `0` (verified code blocker) | S1: `7` | S2: `5` | S3: `0`

> Hai commit mới (`3b54f0d` + `4d9625a`) đã xử lý **rất sạch và triệt để 8 lỗi trọng yếu nhất của Round 1**: cập nhật `go.mod`/`go.sum` giúp `go test ./...` pass 100% (`EV-20261127T091513-cd4c`), bổ sung `includeSettled=true` cho `SettlementAmount`, nối `SubmitPeriodApproval` vào `RecreatePeriod` + thêm action `submitReconcilePeriodApproval`, bọc `unwrapURLError` chống lộ S3 presigned URL, sửa `actorFromContext(ctx)` cho CMS, sửa `settlementconfig` không nuốt lỗi DB thành 422, thêm `select ctx.Done()` cho 3 Moleculer clients + check `lease.Done()`, thêm `GetByCode` + `CancelPeriodApproval` huỷ bù khi `Save` lỗi, thêm re-aggregate `ErrAmountChanged` trong `withCommitLock`, và sửa `.In(vnZone)` trong `export/xlsx.go`. Không còn lỗi `S0` gãy build hay lộ secret ngay lập tức; tuy nhiên vẫn còn **1 lỗ hổng compensation nhỏ trong `approval/submitter.go`** (`submitApproval` lỗi sau `createApproval` không huỷ bù) cùng các mục `S1` còn mở từ Round 1 (trùng migration `018`/`019` trên staging, raw `err.Error()` trên 9 action Moleculer, `recreateLocked` chưa normalize `vnZone`, God-file).

---

## 2. Đối chiếu kết quả sửa từ Round 1 (`32fd4e48` → `4d9625a6`)

| Issue Round 1 | Trạng thái Round 2 | Bằng chứng (`REF` / `EV`) |
| :--- | :---: | :--- |
| S0 #1: Thiếu `excelize` trong `go.mod`/`go.sum` | **FIXED ✅** | `go.mod:24` (`v2.10.0`), `EV-20261127T091513-cd4c` (`go test ./...` exit=0) |
| S1 #2: Lệch `MATCHED+SETTLED` ở `SettlementAmount` | **FIXED ✅** | `reconcileperiod/service.go:1010`, `reconcile_period_repository.go:354-359`, `settlementconfig/resolve.go:127-135` |
| S1 #3: `RecreatePeriod` không gửi duyệt & thiếu action CMS | **FIXED ✅** | `reconcileperiod/service.go:587-614`, `moleculer/broker.go:181,374-386` |
| S0 #4: Gọi `SubmitPeriodApproval` trước `Save` không huỷ bù | **PARTIALLY FIXED ⚠️ → S1** | Đã thêm huỷ bù `CancelPeriodApproval` + `GetByCode` khi `Save` lỗi (`service.go:452-480`), **nhưng** `approval/submitter.go:69-75` chưa huỷ bù `created.ApprovalId` khi `submitApproval` lỗi sau `createApproval` |
| S0 #5: Race TOCTOU `dashboard.Reload` vs `CreatePeriod` | **MITIGATED ⚠️ → S1** | Đã thêm re-aggregate `ErrAmountChanged` trong `withCommitLock` (`service.go:1051-1064`); cửa sổ race thu hẹp từ giây xuống ms (`dashboard/reload.go` vẫn chưa giữ lock chung) |
| S0 #6: Rò rỉ S3 Presigned PUT URL ra log | **FIXED ✅** | `storage/client.go:197-245` (`unwrapURLError` ở cả `NewRequestWithContext` và `client.Do`) |
| S1 #8: Regression `settlementconfig` nuốt lỗi DB thành 422 | **FIXED ✅** | `settlementconfig/resolve.go:120-124` |
| S1 #9: Giả mạo `createdBy`/`cancelledBy` trên Moleculer | **FIXED ✅** | `moleculer/broker.go:334-360` (`actorFromContext(ctx)`) |
| S1 #11: 3 Moleculer clients bỏ qua `ctx.Done()` & thiếu check `lease.Done()` | **FIXED ✅** | `approval/client.go:130-156`, `merchant/client.go:65-86`, `storage/client.go:138-159`, `service.go:370-374,434-438` |
| S1 #12: `export/xlsx.go:formatTime` thiếu `.In(vnZone)` | **FIXED ✅** | `export/xlsx.go:28,168` *(riêng `recreateLocked` `ReconcileDate` chưa normalize `vnZone`)* |
| S1 #7: Trùng migration `018`/`019` trên staging | **STILL OPEN 🔴** | `018_reconcile_periods.sql:4-14` |
| S1 #14/#15: Raw `err.Error()` & `context.Background()` trên 9 action Moleculer | **STILL OPEN 🔴** | `moleculer/broker.go:270-386` |
| S1 #16: God-file `service.go` (1,430 LOC) & `broker.go` (1,046 LOC) | **STILL OPEN 🔴** | `reconcileperiod/service.go`, `moleculer/broker.go` |

---

## 3. Findings còn mở (Round 2)

### [S1] `B-LOG-14` / `F-LOG-02` — `approval/submitter.go` chưa huỷ bù `created.ApprovalId` khi `submitApproval` lỗi sau `createApproval`
- **root_cause:** `submitter_missing_cancel_compensation_on_submit_failure`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/approval/submitter.go:69-75`
- **Quote:**
  ```go
  	var submitted submitApprovalResult
  	if err := callApproval(ctx, s.broker, s.cfg, "submitApproval", map[string]any{
  		"approvalNo": created.ApprovalId,
  		"requester":  requestedBy,
  	}, &submitted); err != nil {
  		return "", fmt.Errorf("submitApproval(%s): %w", created.ApprovalId, err)
  	}
  ```
- **Vì sao:** `service.go:452-480` đã huỷ bù rất kỹ khi `periods.Save` lỗi, nhưng nếu `createApproval` thành công rồi `submitApproval` thất bại, `SubmitPeriodApproval` trả về `("", err)` mà không gọi `s.CancelPeriodApproval(ctx, created.ApprovalId)`, để lại bản ghi 06RS nháp mồ côi trên `approval-service`.
- **Gợi ý sửa:** Gọi best-effort `s.CancelPeriodApproval(ctx, created.ApprovalId)` (log nếu huỷ lỗi) ngay trong nhánh `if err != nil` của `submitApproval`.
- **Gate:** `laya dg3 = PASS (ACCEPT R2-F04)`

### [S1] `B-DES-16` / `B-CON-12` — Migration `018`/`019` trùng version rác trên staging `schema_migrations`
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/chmigrate/sql/018_reconcile_periods.sql:4-14`
- **Gợi ý sửa:** Đổi sang `020`/`021` hoặc xác nhận runbook dọn `schema_migrations` trước khi deploy staging.

### [S1] `B-SEC-04` / `B-LOG-08` — 9 action Moleculer mới (gồm `submitReconcilePeriodApproval`) vẫn trả raw `err.Error()` và dùng `context.Background()` không timeout
- **REF:** `/Users/trainguyen/Documents/work/auto-reconcile-service/internal/infrastructure/moleculer/broker.go:374-386`
- **Gợi ý sửa:** Che lỗi hạ tầng (500) giống `periodHTTPError` ở HTTP handler và gắn `context.WithTimeout`.
- **Gate:** `laya dg3 = PASS (resolved R2-F05)`

### [S1] Các mục S1 còn lại từ Round 1 (chưa chạm trong 2 commit mới)
- **`B-LOG-09` (TOCTOU đã giảm từ S0→S1):** `dashboard/reload.go:189-250` chưa re-check `periodHolder` ngay trước `refreshGoopayState` (cửa sổ race đã được thu hẹp mạnh nhờ `ErrAmountChanged` ở `service.go:1057-1064`).
- **`F-LOG-01` / `F-CON-01` (`entities.Amount` = `float64` & `InexactFloat64()`):** `service.go:1019`, `dto.go:29-37` (lệch kiểu JSON number vs string với `/settlement/config/.../preview`).
- **`B-LOG-16` (phần còn lại):** `recreateLocked` (`service.go:540-570`) chưa ép `vnZone` cho `ReconcileDate` đọc từ ClickHouse `Date`.
- **`B-DES-06` (God-file):** `reconcileperiod/service.go` (1,430 LOC) và `moleculer/broker.go` (1,046 LOC).
- *(Ghi nhận `HYPOTHESIS` môi trường/liên-repo: auth middleware `/v1/settlement/periods*` phụ thuộc K8s NetworkPolicy; `storage-gateway.getPresignedUploadUrlS3` và `admin-portal-*` xử lý `IN_PERIOD` cần đồng bộ thứ tự deploy.)*

---

## 4. Gate (R5) & Evidence
- **Evidence:** `EV-20261127T091513-cd4c` (`go test ./...`, **exit=0** — toàn bộ package kể cả `reconcileperiod` và `reconcileperiod/export` PASS 100%).
- **Laya Gate (Mode A):**
  - `dg3`: `06_laya_summary_dg3_20261127T091841.json` → `gate=PASS` (`2 ACCEPT` + `4 FLAG` resolved bằng `REF:` tuyệt đối; controls `2 true / 2 false`).
  - `dg1`: `06_laya_summary_dg1_20261127T091849.json` → `gate=PASS`.
