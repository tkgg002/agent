# 09 Tasks Solution (Propose-Only Remediation Roadmap — Round 2) — MR !54 (`mr54_r2`)

> **Mode:** Propose-Only Diff Review (`tier: Audit`). Không sửa bất kỳ file source code nào.

## Các điểm cần hoàn thiện trước khi merge (`REQUEST_CHANGES` → `APPROVE`)
1. **Đóng nốt lỗ hổng huỷ bù (`S1`):** Trong `internal/infrastructure/approval/submitter.go:69-75`, nếu `submitApproval` lỗi sau khi `createApproval` thành công, gọi best-effort `s.CancelPeriodApproval(ctx, created.ApprovalId)`.
2. **An toàn deploy staging (`S1`):** Đổi số migration `018`/`019` sang `020`/`021` (hoặc xác nhận runbook dọn `schema_migrations` trước khi deploy).
3. **Vệ sinh Moleculer (`S1`):** Che raw `err.Error()` (500) và gắn `context.WithTimeout` cho 9 action `reconcileperiod` trong `internal/infrastructure/moleculer/broker.go`.
4. **Hậu kỳ / Nợ kỹ thuật (có thể tách MR follow-up nếu cần gấp):** Tách God-file `reconcileperiod/service.go` (1,430 LOC) & `broker.go` (1,046 LOC), normalize `vnZone` ở `recreateLocked`, thống nhất `decimal.Decimal` với `settlementconfig`, kiểm tra thứ tự deploy với `storage-gateway` (`getPresignedUploadUrlS3`) & `admin-portal-*` (`IN_PERIOD`).
