# 13. Analysis — Audit Case C7 (`mobile-service.genOtp` / `landing-page-gateway`)

## Direct Summary
Case **C7** (`mobile-service.genOtp` với `{"phone":"000****001","action":"mobile-signin"}` trả `Successful` trong 28ms) xảy ra do **`mobile-service.genOtp` đang được dùng chung không cần đăng nhập và không kiểm tra khách hàng tồn tại** cho cả luồng đăng ký mới lẫn đăng nhập thiết bị mới, đồng thời chỉ validate SĐT bằng regex `/^[0-9]{10}$/`. Không chỉ `landing-page-gateway`, hiện **`mobile-auth-gateway` (`POST /api/v1/genOtp`) cũng mở hở tương tự**.

---

## 1. Bản đồ Luồng Gọi (Callchain Trace)

| Gateway / Caller | Route / Action | Auth | Tham số gửi `mobile-service.genOtp` | Trạng thái verify |
|---|---|---|---|---|
| `mobile-auth-gateway` | `POST /api/v1/genOtp` ([start.ts:64](file:///Users/trainguyen/Documents/work/mobile-auth-gateway/integrate-services/v1/start.ts#L64)) | `authenticate: false`, `authorization: false` ([auth.genOtp.ts:6-9](file:///Users/trainguyen/Documents/work/mobile-auth-gateway/integrate-services/v1/auth/auth.genOtp.ts#L6-L9)) | `{ phone, action: "mobile-signin" }` | `VERIFIED` |
| `merchant-portal-gateway` | `POST /api/v1/genOtp` ([start.ts:169](file:///Users/trainguyen/Documents/work/merchant-portal-gateway/integrate-services/v1/start.ts#L169)) | `authenticate: true` ([auth.genOtp.ts:6-9](file:///Users/trainguyen/Documents/work/merchant-portal-gateway/integrate-services/v1/auth/auth.genOtp.ts#L6-L9)) | `{ phone, action: "merchant-link-wallet" }` | `VERIFIED` |
| `landing-page-gateway` | Manifest testing [landing-page-gateway.yaml:133-165](file:///Users/trainguyen/Documents/work/workload-sre-testing/goopay-testing/testing-application/onpremise-fpt/landing-page-gateway.yaml#L133-L165) có `MOBILE_SERVICE: mobile-service`, Ingress public không bật IP whitelist | Repo source chưa có trên máy local | Theo báo cáo thực tế: gọi thẳng `mobile-service.genOtp` với `action: "mobile-signin"` | `VERIFIED (K8s config)` / `HYPOTHESIS (source chưa clone)` |

Các luồng nghiệp vụ đang phụ thuộc `action: "mobile-signin"`:
- **Đăng ký tài khoản mới (`AuthRegister`):** ép `ctx.params.action = "mobile-signin"` để verify OTP tại [auth.register.ts:71-77](file:///Users/trainguyen/Documents/work/mobile-auth-gateway/integrate-services/v1/auth/auth.register.ts#L71-L77).
- **Tạo mật khẩu lần đầu (`AuthCreatePasswordFirstTime`):** verify `action: "mobile-signin"` tại [auth.createPasswordFirstTime.ts:22-25](file:///Users/trainguyen/Documents/work/mobile-auth-gateway/integrate-services/v1/auth/auth.createPasswordFirstTime.ts#L22-L25).
- **Đăng nhập thiết bị mới (`AuthLogic.signin`):** kiểm tra cache `OTP_NEW_DEVICE` tại [auth.logic.ts:100-129](file:///Users/trainguyen/Documents/work/mobile-service/logics/auth.logic.ts#L100-L129).

---

## 2. Danh sách Phát hiện (Findings `F1..F5`)

| ID | Mức độ | Xác thực | Phát hiện & Bằng chứng (`file:line`) |
|---|---|---|---|
| **F1** | `P0` | `VERIFIED` | **Validate SĐT quá lỏng:** `OtpPublish.genOtp` ([otp.publish.ts:41-43](file:///Users/trainguyen/Documents/work/mobile-service/publish/otp.publish.ts#L41-L43)) gọi `FunctionHelper.validPhoneNumber` ([function.helper.js:298-301](file:///Users/trainguyen/Documents/work/package/helpers/function.helper.js#L298-L301)) chỉ dùng regex `/^[0-9]{10}$/`. Mọi chuỗi 10 chữ số rác (`000****001`) đều pass. |
| **F2** | `P0` | `VERIFIED` | **Không kiểm tra khách hàng tồn tại trước khi tạo & gửi OTP:** [otp.publish.ts:110-121](file:///Users/trainguyen/Documents/work/mobile-service/publish/otp.publish.ts#L110-L121) lưu `otps`, `otp-histories` rồi gọi thẳng `this.otpLogic.sendOtp(phone, otp)` → `notification-service.sendOtpSms` ([otp.logic.ts:119-130](file:///Users/trainguyen/Documents/work/mobile-service/logics/otp.logic.ts#L119-L130)). |
| **F3** | `P0` | `VERIFIED` | **Cửa công khai không riêng `landing-page-gateway` mà có cả `mobile-auth-gateway`:** [auth.genOtp.ts:5-15](file:///Users/trainguyen/Documents/work/mobile-auth-gateway/integrate-services/v1/auth/auth.genOtp.ts#L5-L15) đặt `authenticate: false, authorization: false`, `cors.origin: "*"` ([start.ts:66-73](file:///Users/trainguyen/Documents/work/mobile-auth-gateway/start.ts#L66-L73)) và comment cả `routingSecurity.validRequest` ([routing.interceptor.ts:32-35](file:///Users/trainguyen/Documents/work/mobile-auth-gateway/interceptors/routing.interceptor.ts#L32-L35)). |
| **F4** | `P1` | `VERIFIED` | **Dùng chung `action: "mobile-signin"` cho cả đăng ký khách mới lẫn đăng nhập:** [auth.register.ts:71-77](file:///Users/trainguyen/Documents/work/mobile-auth-gateway/integrate-services/v1/auth/auth.register.ts#L71-L77) tái sử dụng `"mobile-signin"`, khiến `mobile-service` không phân tách được chính sách "bắt buộc là khách" vs "khách đăng ký mới". |
| **F5** | `P0` | `VERIFIED` | **Rate-limit chỉ theo `(action, phone)`, không có giới hạn theo IP / distinct phone:** [otp.logic.ts:65-70](file:///Users/trainguyen/Documents/work/mobile-service/logics/otp.logic.ts#L65-L70) chỉ lọc `{ action, phone, createdAt: { $gte: dateFr } }`. Attacker xoay dải số giả là bypass sạch `otp-rules`. Ngoài ra nhánh dở `origin/feat/add-request-id-genOtp` (commit `00c8022`) chưa merge vào `main` và có bug `if (requestId && requestId !== params.requestId)` (key Redis `null` vẫn cho qua). |

---

## 3. Kết quả Decision Gate `DG3` (`laya_gate.py`)

- **Summary file:** [06_laya_summary_dg3_20261126T233659.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/audit-genotp-c7-landing-2026-11-26/06_laya_summary_dg3_20261126T233659.json)
- **Engine:** `http://127.0.0.1:8222/v1/predict` (`mode=auto`), `trusted_rounds: ["r1", "r2"]`, **Gate: `PASS`**

| Claim | Finding | R1 | R2 | R3 | Verdict |
|---|---|---|---|---|---|
| `A-F1` | `F1` (`validPhoneNumber` regex `/^[0-9]{10}$/`) | CORRECT (0.5748) | CORRECT (0.6034) | YES (0.9357) | `ACCEPT` |
| `A-F2` | `F2` (`OtpPublish.genOtp` save + sendOtp + resOK) | INCORRECT (0.442) | CORRECT (0.5381) | YES (0.8849) | `ACCEPT` |
| `A-F3` | `F3` (`AuthGenOtp` no auth + `"mobile-signin"`) | CORRECT (0.4736) | CORRECT (0.7124) | YES (0.9402) | `ACCEPT` |
| `A-F4` | `F4` (`AuthRegister` gán `"mobile-signin"`) | CORRECT (0.6713) | CORRECT (0.6316) | YES (0.9355) | `ACCEPT` |
| `A-F5` | `F5` (`checkRuleGenOTP` chỉ lọc `action, phone, createdAt`) | CORRECT (0.5299) | CORRECT (0.6619) | YES (0.9352) | `ACCEPT` |
