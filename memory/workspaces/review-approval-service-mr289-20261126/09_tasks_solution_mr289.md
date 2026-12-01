# Proposed Fixes (Propose-Only) — MR !289 (`approval-service`)

> **Chế độ:** Propose-Only (chỉ đề xuất hướng sửa cho tác giả MR !289, không chỉnh sửa source code trong repo).

1. **F1 (`rs06-sod-fail-open`, S1 — `publish/apprtype.06rs.go:132-151`):**
   - Đổi 3 nhánh lỗi trong `Handler06RS.BeforeDecision` sang **fail-closed**: trả `gperr.Store(...)` khi `stepsResult.IsErr() || decisionsResult.IsErr()`, trả `gperr.NoUndecidedStep(approval.ApprNo)` khi `!found`, và trả `resolveErr` khi `ResolveActor` lỗi (nhất quán với `Handler05BS.BeforeDecision` tại `publish/apprtype.05bs.go:192-195`).
2. **F2 (`rs06-cross-step-identity-mismatch`, S1 — `publish/apprtype.06rs.go:147-159`):**
   - Chuẩn hoá định danh actor khi so sánh `d.By` với người đang duyệt (kiểm tra đồng thời `EmpNo` và `EmpEmail` bằng `strings.EqualFold` qua `EmployeeStore`), tránh bypass Quy tắc 4 giữa bước nội bộ (`DIVISION` lưu `EmpNo`) và bước đối tác (`EXTERNAL` trả email).
3. **F3 (`rs06-callback-periodcode-unvalidated`, S1 — `migrations/adjust_005_register_06rs_callback.sql:12-14`):**
   - Validate `periodCode` non-empty trong `Handler06RS.ValidateInitialState` (`publish/apprtype.06rs.go:33-39`) hoặc xác nhận chính sách tương thích phiếu cũ; đồng thời kiểm tra contract 2 đầu trên `auto-recon-service` (`onReconcilePeriodApproved`, `onReconcilePeriodRejected`).
4. **F4–F6 (S2/S3):**
   - Bổ sung test case biên/lỗi trong `test/publish/offline/act_on_step_06rs_guards_case.go` và test migration trong `test/migrations/offline/register_06rs_case.go`; cập nhật comment cũ ở `publish/apprtype.06rs.go:41-42`; ghi nhận god-file `pkg/gperr/gperr.go` (804 LOC) để tách dần ở đợt sau.
