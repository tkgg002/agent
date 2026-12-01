# 04 Decisions — `review-merchant-portal-gateway-mr66-2026-11-30`

> Ghi nhận giải trình các claim bị `FLAG` tại Decision Gate R5 Mode A (`06_laya_summary_dg3_20261130T163634.json`, `laya_gate.py resolve --stage dg3`) kèm `REF:` vật lý và biên lai `EV-...` (Rule #10).

## 1. Giải trình FLAG — `06_laya_summary_dg3_20261130T163634.json` → `gate=PASS`

- **`DG3-F3b` (FLAG → RESOLVED):**
  - **Claim:** `createRecaptchaAssessment()` ép `body?.riskAnalysis?.score` thiếu/không hữu hạn thành `0` thay vì throw `RECAPTCHA_INVALID_RESPONSE` khi `tokenProperties.valid === true`, khiến middleware trả `403 / 1120` thay vì `UNAVAILABLE`.
  - **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/helper/recaptcha.ts:58-70`
  - **Evidence:** `EV-20261130T163427-b807` (`caseB_missing_riskAnalysis_score_parsed=0`, `caseB_missing_riskAnalysis_rejected_403=true`).

- **`DG3-F4` (FLAG → RESOLVED):**
  - **Claim:** 4 route công khai nhóm `auth` (`validateSigninOTP`, `verifyResetPasswordToken`, `resetPassword`, `checkEmailApproved`) có `authenticate: false` và chưa gắn `setting.recaptcha` (gắn `HYPOTHESIS` về phạm vi GP2-5733 do MR `description=UNAVAILABLE`).
  - **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/integrate-services/v1/auth/2fa/auth.validateSigninOTP.ts:5-10`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/integrate-services/v1/start.ts:165-170,251`

- **`DG3-F5` (FLAG → RESOLVED):**
  - **Claim:** Nhánh `MISSING_TOKEN` trả nguyên header `x-recaptcha-platform` chưa qua allow-list `PLATFORMS`, cho phép log forging vào dòng log phân cách `|`.
  - **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/middlewares/recaptcha.middleware.ts:95-102`
  - **Evidence:** `EV-20261130T163343-0838` (`probe5_log_forging_missing_token`).

- **`DG3-DES` (FLAG → RESOLVED):**
  - **Claim:** `IntegrateServiceV1` đăng ký `recaptchaMiddleware` trong `hooks.before["*"]` khớp khuôn `requestSecureMiddleware` (`e94d533e` trên `base`).
  - **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/integrate-services/v1/start.ts:149-160`
