# Fintech Security Attack Audit Report — `login_flows` (Hệ sinh thái Ví / GooPay)

- **Repo:** `/Users/trainguyen/Documents/work` (Multi-Repo Scope: GooPay / Ví — 9 repositories)
- **Commit (`head_sha`):** `NO_GIT` *(Root multi-repo; commit thực tế từng repo được chốt trong bảng dưới và `findings_login_flows.json#repo_head_shas`)*
- **Ngày:** `2026-11-30` | **Agent:** `Gemini-4-Neon`
- **Chế độ:** Read-Only, Report-Only (Cấm sửa repo; cấm sinh mã khai thác thực thi, payload tấn công hay script chạy thử)
- **Handoff JSON:** `findings_login_flows.json` | **Surface Scan (A0):** `surface_login_flows.json` (chi tiết 9 repo tại `surfaces/surface_*.json`)

### Commit Pin từng Repository (A0 Surface Scan)
| Hệ sinh thái | Repository | `head_sha` (rút gọn) | Surface Scan (A0) |
| :--- | :--- | :---: | :--- |
| GooPay | `auth-service` | `845b92b95e` | `surfaces/surface_auth-service.json` |
| GooPay | `mobile-auth-gateway` | `6bcdd74193` | `surfaces/surface_mobile-auth-gateway.json` |
| GooPay | `mobile-service` | `cd8a052ebc` | `surfaces/surface_mobile-service.json` |
| GooPay | `landing-page-gateway` | `a6cdc69cca` | `surfaces/surface_landing-page-gateway.json` |
| GooPay | `admin-portal-gateway` | `31e9879821` | `surfaces/surface_admin-portal-gateway.json` |
| GooPay | `merchant-portal-gateway` | `488bfbbaf4` | `surfaces/surface_merchant-portal-gateway.json` |
| GooPay | `uaa-gateway` | `903941b8c1` | `surfaces/surface_uaa-gateway.json` |
| GooPay | `rule-gateway` | `3405f53884` | `surfaces/surface_rule-gateway.json` |
| GooPay | `customer-service` | `dc2a343ced` | `surfaces/surface_customer-service.json` |

---

## 1. Tóm tắt Rủi ro & Phân bổ Severity
| Critical | High | Medium | Low | Tổng `FINDING-ID` |
| :---: | :---: | :---: | :---: | :---: |
| `6` | `3` | `1` | `0` | `10` |

> Cuộc kiểm toán đối kháng trên luồng đăng nhập **hệ sinh thái Ví / GooPay** phát hiện **6 lỗ hổng `Critical`**, **3 lỗ hổng `High`** và **1 lỗ hổng `Medium`** (100% `VERIFIED` trực tiếp trên mã nguồn). Nghiêm trọng nhất là: (1) **vượt hoàn toàn mật khẩu & 2FA** để chiếm mọi tài khoản Portal (kể cả `SUPER_ADMIN`) qua `POST /auth/validateSigninOTP` (`FSEC-001`) kết hợp **Cross-Portal JWT Confusion** cho phép JWT Merchant gọi thẳng 149 endpoint `authorization: false` trên `admin-portal-gateway` (`FSEC-004`); (2) **chiếm đoạt tài khoản ví Mobile không cần OTP** do lỗi so sánh tautology chết ở `changePasswordWithOtp` (`FSEC-002`) và nhánh `createPassword` + `verifyOtpSecReq` (`FSEC-003`); (3) **ghi thô mật khẩu plaintext & JWT ra log** (`FSEC-005`) và **phát tán toàn bộ OTP/mật khẩu tạm lên Telegram** (`FSEC-006`). Phần Data-Hub / CDC đã được tách riêng tại `attack_report_login_flows_cdc.md` và `findings_login_flows_cdc.json`.

---

## 2. Bản đồ Bề mặt & Chuỗi Kịch bản Tấn công (Attack Paths & Chaining)
| Attack Path | Điểm vào (Entrypoint) | Ranh giới tin cậy | Chuỗi `FINDING-ID` | Tài sản Fintech mục tiêu | Tác động tối đa |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `AP-01` | `POST /auth/validateSigninOTP` (`merchant-portal-gateway`) | External Unauthenticated → Portal Core (`auth-service`) | `FSEC-001` → `FSEC-004` | Tài khoản Admin / `SUPER_ADMIN` / Merchant / UAA / Rule Portal | Chiếm toàn quyền mọi cổng quản trị không cần mật khẩu, tạo API key, bypass eKYC |
| `AP-02` | `POST /changePasswordWithOtp`, `POST /createPassword` (`mobile-auth-gateway`) | External Unauthenticated → Mobile Wallet (`mobile-service` → `auth-service`) | `FSEC-002` / `FSEC-003` (+ `FSEC-006`) | Mật khẩu/PIN và phiên đăng nhập Ví Mobile khách hàng | Chiếm đoạt ví điện tử bất kỳ khách hàng nào không cần OTP |
| `AP-03` | `POST /forgotPassword` (`mobile-auth-gateway`) + Telegram `mobileChannel` | External Unauthenticated + Chat Channel → Mobile Wallet | `FSEC-008` → `FSEC-006` | Tài khoản khách hàng Mobile chưa kích hoạt eKYC | Xóa mật khẩu cũ + thu mật khẩu tạm 24h để chiếm tài khoản |
| `AP-04` | `POST /auth/signin` (Merchant Portal) → 149 route `admin-portal-gateway` | External Merchant → Internal Admin Portal | `FSEC-004` (+ `FSEC-009`) | API Key Merchant, trạng thái eKYC, Fraud/Promotion, Holding Balance | Leo thang từ tài khoản Merchant bên ngoài lên thao tác quản trị nội bộ |
| `AP-05` | Log tập trung stdout `auth-service` + MongoDB `user-auths` | Internal Log Viewer / DB Read-Only → Toàn bộ Portal & Mobile | `FSEC-005` → `FSEC-007` | Mật khẩu plaintext Admin/Merchant, PIN ví Mobile, Bearer JWT | Thu thập thông tin đăng nhập hàng loạt và khôi phục PIN ngoại tuyến |

---

## 3. Chi tiết Lỗ hổng & Kịch bản Tấn công theo `FINDING-ID`

### [`Critical`] `FSEC-001` — Vượt hoàn toàn xác thực mật khẩu và 2FA qua endpoint công khai `validateSigninOTP` (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `authn_authz_boundary` | **Rules:** `FSEC-AUTH-03`, `FSEC-AUTH-04`, `FSEC-AUTH-06`
- **Vị trí (`REF`):** `merchant-portal-gateway/integrate-services/v1/start.ts:158`, `merchant-portal-gateway/integrate-services/v1/auth/2fa/auth.validateSigninOTP.ts:5-19`, `auth-service/logics/auth.logic.js:1771-1899`, `auth-service/models/user-auth.model.js:47`
- **Luồng gọi hàm (`call_flow`):** `merchant-portal-gateway/integrate-services/v1/start.ts:158` → `auth.validateSigninOTP.ts:13-17` (`authenticate: false`) → `auth-service/publish/auth.publish.js:142-151` → `auth-service/logics/auth.logic.js:1771-1899` (`validateTOTP` / `validateEmailOTP` → `generateTokenAndGetUserDetail`)
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** Unauthenticated External Attacker (chỉ cần biết `userId` và `appId` mục tiêu).
  - **Điểm vào:** `POST /merchant/auth/validateSigninOTP` (`merchant-portal-gateway/integrate-services/v1/start.ts:158`).
  - **Điều kiện tiên quyết:**
    - Tài khoản mục tiêu thuộc hệ thống Web Portal (Admin, UAA, Rule, Merchant hoặc `SUPER_ADMIN`) chưa bật TOTP (`twoFactorAuthentication` mặc định `{}`), hoặc đã bật 2FA nhưng bị gọi trực tiếp bỏ qua bước mật khẩu.
    - Kẻ tấn công có `userId` và `appId` của tài khoản mục tiêu.
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Kẻ tấn công gửi yêu cầu trực tiếp tới endpoint công khai `POST /auth/validateSigninOTP` (`authenticate: false`) với `verifyMethod = "TOTP"`, `userId` của nạn nhân và `appId` cần truy cập mà không đi qua bước đăng nhập mật khẩu.
    2. **Bước 2 (Điểm gãy trong code — `auth-service/logics/auth.logic.js:1785-1806`):** `validateTOTP` không kiểm tra phiên tiền xác thực (pre-auth challenge), không kiểm tra `isActive`/`isDelete`/`lockoutUntil`, không xác minh tài khoản thuộc `appId` và không kiểm tra `totp.enabled === true`. Khi tài khoản chưa bật TOTP, `totpConfig` rơi về `{ base32: "" }`; kiểm chứng trực tiếp trên gói `otpauth@^9.2.1` của repo cho thấy `new OTPAuth.TOTP({ secret: "" }).validate(...)` chấp nhận khóa rỗng 0-byte (`delta === 0`).
    3. **Bước 3 (Khai thác trạng thái — `auth-service/logics/auth.logic.js:1816-1829` & `1840-1899`):** Hàm cấp ngay JWT 24 giờ + refreshToken 7 ngày ký bằng `PORTAL_KEY_JWT` và xóa trắng `lockoutUntil`/`wrongPasswordAttemps`. Ở nhánh `validateEmailOTP`, hệ thống không có giới hạn số lần thử sai và không xóa mã OTP sau lần dùng đầu tiên (replay trong 30 phút).
    4. **Bước 4 (Kết quả mục tiêu):** Chiếm toàn quyền phiên đăng nhập của bất kỳ tài khoản Web Portal nào (bao gồm `SUPER_ADMIN` và tài khoản đã bị khóa `isActive: false`) mà không cần mật khẩu.
  - **Chốt chặn bị thiếu/gãy:** Thiếu pre-auth challenge token ký mật mã giữa bước mật khẩu và bước 2FA; thiếu kiểm tra `totp.enabled`, `base32` khác rỗng, `isActive`/`isDelete`/`lockoutUntil`, đối chiếu `appId`, giới hạn thử sai và tiêu hủy OTP sau khi dùng.
  - **Khả năng chuỗi hóa (`blast_chain`):** Nối trực tiếp sang `FSEC-004` để dùng JWT vừa cấp truy cập `admin-portal-gateway`, `uaa-gateway`, `rule-gateway`.
- **Tác động:**
  - **Tài chính:** Chiếm quyền Admin/`SUPER_ADMIN` hoặc Merchant để duyệt chi hộ, tạo API key merchant, thay đổi cấu hình phí/khuyến mãi.
  - **Vận hành / Tuân thủ:** Vô hiệu hóa hoàn toàn cơ chế mật khẩu, khóa tài khoản và 2FA trên toàn bộ cổng quản trị.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```js
  // auth-service/logics/auth.logic.js:1785-1821
  const userAuth = await this.userAuthModel.findOne({ userId: userId });
  ...
  const totpConfig = userAuth.twoFactorAuthentication.totp || { base32: "", authUrl: "" };
  let totp = new OTPAuth.TOTP({
    issuer: "goopay.vn", label: "Goopay", algorithm: "SHA1", digits: 6, secret: totpConfig.base32,
  });
  let delta = totp.validate({ token: otp, window: 1 });
  ...
  const result = await this.generateTokenAndGetUserDetail(context, appId, userAuth, langCode);
  ```

---

### [`Critical`] `FSEC-002` — Chiếm đoạt tài khoản Mobile không cần OTP do điều kiện kiểm tra tautology chết trong `changePasswordWithOtp` (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `authn_authz_boundary` | **Rules:** `FSEC-AUTH-03`, `FSEC-AUTH-04`
- **Vị trí (`REF`):** `mobile-auth-gateway/integrate-services/v1/start.ts:84`, `mobile-auth-gateway/integrate-services/v1/auth/auth.changePasswordWithOtp.ts:5-19`, `mobile-service/logics/auth.logic.ts:669-702`, `auth-service/logics/auth.logic.js:1469-1479`
- **Luồng gọi hàm (`call_flow`):** `mobile-auth-gateway/integrate-services/v1/start.ts:84` → `auth.changePasswordWithOtp.ts:12-16` (`authenticate: false`) → `mobile-service/logics/auth.logic.ts:681-701` (`recheckBeforeChangePassword` L669-679) → `auth-service/logics/auth.logic.js:1427-1484`
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** Unauthenticated External Attacker (chỉ cần biết số điện thoại khách hàng ví).
  - **Điểm vào:** `POST /changePasswordWithOtp` (`mobile-auth-gateway/integrate-services/v1/start.ts:84`).
  - **Điều kiện tiên quyết:**
    - Số điện thoại mục tiêu tồn tại tài khoản `MOBILE_CUSTOMER` trong `auth-service`.
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Kẻ tấn công gọi thẳng endpoint công khai `POST /changePasswordWithOtp` kèm `phone` nạn nhân và `newPassword` mới mà không thực hiện bước gửi hay xác thực OTP.
    2. **Bước 2 (Điểm gãy trong code — `mobile-service/logics/auth.logic.ts:672-675`):** `recheckBeforeChangePassword` đọc Redis key `PHONE_DEVICE_VERIFY_OTP_*` (nhận `null` → ép thành `""`), rồi kiểm tra `if (requestId !== _.toString(requestId))` — so sánh biến với chính nó nên luôn là `false`, luôn trả về `ResponseHelper.resOK(true)`.
    3. **Bước 3 (Khai thác trạng thái — `auth-service/logics/auth.logic.js:1469-1478`):** Luồng tiếp tục gọi `auth-service.changePasswordMobileCustomerWithoutAuth`, ghi đè trực tiếp `password` của khách hàng theo `phone`.
    4. **Bước 4 (Kết quả mục tiêu):** Bất kỳ tài khoản ví Mobile nào cũng bị thay đổi mật khẩu/PIN bởi kẻ tấn công không cần xác thực.
  - **Chốt chặn bị thiếu/gãy:** Lỗi logic so sánh biến với chính nó vô hiệu hóa 100% kiểm tra OTP quên mật khẩu; tầng `auth-service` không kiểm chứng bằng chứng OTP.
  - **Khả năng chuỗi hóa (`blast_chain`):** Chuỗi hóa với `FSEC-006` (đọc OTP thiết bị mới trên Telegram) hoặc số điện thoại whitelist OTP để đăng nhập và chiếm quyền ví.
- **Tác động:**
  - **Tài chính:** Chiếm quyền kiểm soát mật khẩu/PIN ví khách hàng diện rộng, đe dọa trực tiếp số dư ví điện tử.
  - **Vận hành / Tuân thủ:** Khóa hàng loạt khách hàng hợp pháp và vi phạm nghiêm trọng chuẩn an toàn thanh toán di động.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```ts
  // mobile-service/logics/auth.logic.ts:669-679
  private async recheckBeforeChangePassword(ctx: Context): Promise<any> {
    const params = RequestHelper.getParams(ctx);
    const langCode = RequestHelper.getLangCode(ctx);
    const requestId = _.toString(await redis.get(`PHONE_DEVICE_VERIFY_OTP_${params.phone}_${params.deviceId}_${params.requestId}`));
    if (requestId !== _.toString(requestId)) {
      return ResponseHelper.resFailed(RESPONSE_CODES.INCORRECT_OTP_PARAMS_FORGOT_PASSWORD, STATE_CODES.FAILED, langCode);
    }
    redis.del(`PHONE_DEVICE_VERIFY_OTP_${params.phone}_${params.deviceId}_${params.requestId}`);
    return ResponseHelper.resOK(true);
  }
  ```

---

### [`Critical`] `FSEC-003` — Ghi đè mật khẩu khách hàng Mobile đang hoạt động qua `POST /createPassword` do thiếu kiểm tra `isHavePassword` và `verifyOtpSecReq` cho phép thử sai không giới hạn suốt 24 giờ (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `authn_authz_boundary` | **Rules:** `FSEC-AUTH-04`, `FSEC-AUTH-06`
- **Vị trí (`REF`):** `mobile-auth-gateway/integrate-services/v1/start.ts:83`, `mobile-auth-gateway/integrate-services/v1/auth/auth.createPasswordFirstTime.ts:11-39`, `mobile-service/start.ts:55`, `mobile-service/publish/otp.publish.ts:485-505`, `mobile-service/models/otp-his.model.ts:30`, `auth-service/logics/auth.logic.js:1525-1545`
- **Luồng gọi hàm (`call_flow`):** `mobile-auth-gateway/integrate-services/v1/start.ts:83` → `auth.createPasswordFirstTime.ts:22-39` → `mobile-service/publish/otp.publish.ts:485-505` (`verifyOtpSecReq`) → `auth-service/logics/auth.logic.js:1487-1551`
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** Unauthenticated External Attacker.
  - **Điểm vào:** `POST /createPassword` (`mobile-auth-gateway/integrate-services/v1/start.ts:83`).
  - **Điều kiện tiên quyết:**
    - Số điện thoại mục tiêu có bản ghi OTP `action = "mobile-signin"` trong bảng lịch sử `otp-his` trong vòng 24 giờ gần nhất (hoặc bị kích hoạt qua `POST /genOtp`).
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Kẻ tấn công gọi lặp lại endpoint công khai `POST /createPassword` với số điện thoại mục tiêu để dò mã OTP 6 chữ số hoặc dùng lại mã OTP đã phát sinh trong 24 giờ qua.
    2. **Bước 2 (Điểm gãy trong code — `mobile-service/publish/otp.publish.ts:485-500` & `models/otp-his.model.ts:30`):** `verifyOtpSecReq` tra cứu trên collection lịch sử `otp-his` (TTL 24 giờ thay vì 120 giây), không có bất kỳ giới hạn số lần thử sai/lockout nào và không xóa OTP sau khi khớp.
    3. **Bước 3 (Khai thác trạng thái — `auth.createPasswordFirstTime.ts:35-39` & `auth-service/logics/auth.logic.js:1525-1545`):** Trái với `landing-page-gateway` (đã thêm chốt chặn `isHavePassword === true` tại `auth.createPin.ts:79-88`), cả `mobile-auth-gateway` lẫn `auth-service` đều không kiểm tra tài khoản đã có mật khẩu hay chưa, dẫn tới ghi đè mật khẩu của khách hàng đang hoạt động.
    4. **Bước 4 (Kết quả mục tiêu):** Chiếm quyền đặt lại mật khẩu ví của bất kỳ khách hàng Mobile nào thông qua brute-force/replay OTP trên nhánh phụ.
  - **Chốt chặn bị thiếu/gãy:** Thiếu điều kiện `password == null` (chỉ cho tạo lần đầu) tại `auth-service` và `mobile-auth-gateway`; xác thực OTP dựa trên bảng lịch sử 24h không giới hạn tần suất và không single-use.
  - **Khả năng chuỗi hóa (`blast_chain`):** Duy trì đường chiếm đoạt tài khoản độc lập ngay cả sau khi vá `FSEC-002`; nhánh `verifyOtpSecReq` cũng ảnh hưởng tới `landing-page-gateway/integrate-services/v1/auth/auth.createPin.ts:91` và `auth.register.ts:84`.
- **Tác động:**
  - **Tài chính:** Chiếm đoạt mật khẩu ví điện tử khách hàng và tạo điều kiện truy cập ví trái phép.
  - **Vận hành / Tuân thủ:** Vô hiệu hóa hoàn toàn kiểm soát vòng đời OTP 2 phút và giới hạn sai OTP của hệ thống.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```ts
  // mobile-service/publish/otp.publish.ts:493-500
  const historyObj = await this.otpLogic.getLastOtpHistoryByPhoneAndAction(phone, action);
  if (!historyObj || !historyObj.otp) {
    return ResponseHelper.resFailed(RESPONSE_CODES.BAD_REQ_MISS_OTP, STATE_CODES.FAILED, langCode);
  }
  if (historyObj.otp !== otp) {
    return ResponseHelper.resFailed(RESPONSE_CODES.BAD_REQ_MISS_OTP, STATE_CODES.FAILED, langCode);
  }
  return ResponseHelper.resOK(true);
  ```

---

### [`Critical`] `FSEC-004` — Cross-Portal JWT Confusion: Dùng chung `PORTAL_KEY_JWT` không kiểm tra `appId`/`aud` kết hợp 149 endpoint `authorization: false` trên `admin-portal-gateway` (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `authn_authz_boundary` | **Rules:** `FSEC-AUTH-01`, `FSEC-AUTH-03`, `FSEC-AUTH-04`
- **Vị trí (`REF`):** `auth-service/logics/auth.logic.js:444-484`, `admin-portal-gateway/middlewares/authenticate.middleware.ts:12-19`, `admin-portal-gateway/integrate-services/v1/start.ts:1108-1112`, `admin-portal-gateway/integrate-services/v1/file-management/file-management.bypassEKYC.ts:6-18`, `admin-portal-gateway/integrate-services/v1/start.ts:2930-2935`, `admin-portal-gateway/integrate-services/v1/merchant/merchant.createAPIKeyMerchant.ts:8-35`
- **Luồng gọi hàm (`call_flow`):** `merchant-portal-gateway` (`POST /auth/signin` → JWT ký bằng `PORTAL_KEY_JWT`) → `admin-portal-gateway/middlewares/authenticate.middleware.ts:12-19` → `auth-service/logics/auth.logic.js:444-484` (`authenticate` không kiểm tra `expectedAppId`) → 149 action `authorization: false` (`bypassEKYC`, `createAPIKeyMerchant`, `customer.resetPassword`, `fraud.updateFraud`, `promotion.createCampaign`, `payment-bill.deleteCacheHoldingBalance`)
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** Authenticated External Merchant User (hoặc người dùng B2B MiniApp có phiên hợp lệ).
  - **Điểm vào:** 149 endpoint mang `authenticate: true, authorization: false` trên `admin-portal-gateway` (cùng 14 endpoint trên `rule-gateway` và 5 endpoint trên `uaa-gateway`).
  - **Điều kiện tiên quyết:**
    - Kẻ tấn công đăng nhập hợp lệ vào Merchant Portal (hoặc B2B MiniApp) và nhận Bearer JWT do `auth-service` ký bằng `PORTAL_KEY_JWT`.
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Kẻ tấn công lấy JWT hợp lệ được cấp cho ứng dụng Merchant Portal rồi gửi trực tiếp vào các endpoint của `admin-portal-gateway`.
    2. **Bước 2 (Điểm gãy trong code — `auth-service/logics/auth.logic.js:451-484` & `admin-portal-gateway/middlewares/authenticate.middleware.ts:14-19`):** Mọi cổng Web Portal (`admin`, `merchant`, `uaa`, `rule`, B2B MiniApp) dùng chung một khóa `PORTAL_KEY_JWT`; hàm `authenticate` chỉ xác minh `userAuth` có thuộc `app.appId` tự khai báo bên trong token mà không đối chiếu với `appId` của gateway đang tiếp nhận request.
    3. **Bước 3 (Khai thác trạng thái — `admin-portal-gateway/integrate-services/v1/merchant/merchant.createAPIKeyMerchant.ts:9-35` & `file-management.bypassEKYC.ts:7-18`):** Với 149 action nội bộ cấu hình `authorization: false`, `authorizationMiddleware` bỏ qua hoàn toàn bước kiểm tra RBAC tại `auth-service.authorize` và thực thi thẳng lệnh quản trị.
    4. **Bước 4 (Kết quả mục tiêu):** Người dùng Merchant bên ngoài tạo API Key/Secret cho bất kỳ `merchantCode` nào, thực hiện bypass eKYC, đặt lại mật khẩu khách hàng, chỉnh sửa cảnh báo fraud hoặc tạo chiến dịch khuyến mãi trên cổng nội bộ.
  - **Chốt chặn bị thiếu/gãy:** Thiếu tách khóa ký / đối chiếu `aud`/`expectedAppId` theo từng gateway tại `auth-service.authenticate`; tắt `authorization: false` hàng loạt trên 149 endpoint quản trị nhạy cảm.
  - **Khả năng chuỗi hóa (`blast_chain`):** Mở rộng bán kính ảnh hưởng sang `rule-gateway` (14 action `authorization: false` như `rule.executeFeeRule`, `rule.executeBonusRule`, `config.getListSystemConfigs`) và khuếch đại `FSEC-001`.
- **Tác động:**
  - **Tài chính:** Tạo API key trái phép cho merchant khác để gọi cổng thanh toán, vượt kiểm tra eKYC ví, thao túng chiến dịch khuyến mãi và xóa cache giữ số dư (`deleteCacheHoldingBalance`).
  - **Vận hành / Tuân thủ:** Phá vỡ hoàn toàn tường ngăn cách giữa cổng đối tác bên ngoài và hệ thống quản trị nội bộ.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```ts
  // admin-portal-gateway/integrate-services/v1/merchant/merchant.createAPIKeyMerchant.ts:8-12
  class CreateAPIKeyMerchant implements IAction {
    public readonly setting: object = {
      authenticate: true,
      authorization: false
    };
  ```

---

### [`Critical`] `FSEC-005` — Ghi thô mật khẩu plaintext, password hash và Bearer JWT ra stdout/log ứng dụng trong `auth-service` (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `sensitive_data_secrets` | **Rules:** `FSEC-DATA-02`, `FSEC-DATA-03`
- **Vị trí (`REF`):** `auth-service/logics/auth.logic.js:105-106`, `auth-service/logics/auth.logic.js:1429-1431`, `auth-service/logics/auth.logic.js:1630-1631`
- **Luồng gọi hàm (`call_flow`):** `POST /auth/signin` (tất cả Web Portal) → `auth-service/logics/auth.logic.js:105-106`; `changePasswordWithOtp` → `auth.logic.js:1429-1431`; `signOutForMobileAuth` → `auth.logic.js:1630-1631`
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** Internal User / Compromised Log Viewer (người có quyền xem log tập trung SigNoz/ELK/stdout pod).
  - **Điểm vào:** Hệ thống thu thập log tập trung nhận stdout của container `auth-service`.
  - **Điều kiện tiên quyết:**
    - Quản trị viên, merchant hoặc khách hàng Mobile thực hiện đăng nhập, đổi mật khẩu hoặc đăng xuất.
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Đối tượng có quyền chỉ-đọc log ứng dụng tra cứu log phát sinh từ `auth-service`.
    2. **Bước 2 (Điểm gãy trong code — `auth-service/logics/auth.logic.js:105-106`, `1429-1431`, `1631`):** `signin` in trực tiếp mật khẩu plaintext kèm hash lưu trong DB ra stdout; `changePasswordMobileCustomerWithoutAuth` in nguyên chuỗi JSON `params` chứa `newPassword`; `destroyToken` in nguyên văn JWT Bearer token.
    3. **Bước 3 (Khai thác trạng thái):** Đối tượng thu thập hàng loạt mật khẩu plaintext của tài khoản Admin, UAA, Rule, Merchant và mật khẩu mới của khách hàng Mobile.
    4. **Bước 4 (Kết quả mục tiêu):** Leo thang từ quyền đọc log lên toàn quyền đăng nhập vào các cổng quản trị và tài khoản khách hàng.
  - **Chốt chặn bị thiếu/gãy:** Thiếu bộ lọc mask dữ liệu nhạy cảm ở tầng logger và tồn tại lệnh `console.log` debug mật khẩu ngay trên luồng đăng nhập chính.
  - **Khả năng chuỗi hóa (`blast_chain`):** Cung cấp mật khẩu thật + hash phục vụ khai thác `FSEC-007` và vượt qua ranh giới cổng qua `FSEC-004`.
- **Tác động:**
  - **Tài chính:** Lộ mật khẩu tài khoản vận hành và merchant dẫn tới thao tác trái phép lên giao dịch và cấu hình thanh toán.
  - **Vận hành / Tuân thủ:** Vi phạm trực tiếp chuẩn bảo vệ bí mật xác thực khi lưu mật khẩu dạng rõ trong hệ thống log tập trung.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```js
  // auth-service/logics/auth.logic.js:105-106
  console.log("password", password, userAuth.password);
  console.log("compareHash", compareHash(password, userAuth.password));
  ```

---

### [`Critical`] `FSEC-006` — Phát tán toàn bộ mã OTP và mật khẩu tạm thời dạng plaintext của khách hàng Mobile lên kênh Telegram `mobileChannel` (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `sensitive_data_secrets` | **Rules:** `FSEC-DATA-02`, `FSEC-DATA-04`
- **Vị trí (`REF`):** `mobile-service/logics/otp.logic.ts:119-145`, `mobile-service/publish/otp.publish.ts:118-120`, `mobile-service/logics/auth.logic.ts:312`
- **Luồng gọi hàm (`call_flow`):** `mobile-auth-gateway` (`POST /genOtp`, `/forgotPassword`, `/forgotPasswordSendOtp`) & `landing-page-gateway` (`/otp/send`) → `mobile-service/publish/otp.publish.ts:118` / `auth.logic.ts:312, 454` → `mobile-service/logics/otp.logic.ts:119-145` → `notification-service/start.js:36` (`sendMessage`)
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** Internal Chat Member hoặc Attacker kiểm soát tài khoản Telegram / bot token của nhóm `mobileChannel`.
  - **Điểm vào:** Kênh Telegram `mobileChannel` nhận tin nhắn từ `notification-service.sendMessage`.
  - **Điều kiện tiên quyết:**
    - Kẻ tấn công đọc được nội dung tin nhắn trên kênh `mobileChannel`.
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Kẻ tấn công theo dõi luồng tin nhắn Telegram `mobileChannel` hoặc chủ động gọi `POST /genOtp` / `POST /forgotPassword` cho số điện thoại nạn nhân.
    2. **Bước 2 (Điểm gãy trong code — `mobile-service/logics/otp.logic.ts:120-124`, `135-139`):** Mọi mã OTP xác thực và mọi mật khẩu tạm thời đều bị gửi song song dạng rõ kèm số điện thoại lên nhóm chat bên thứ 3 mà không bị chặn theo môi trường production.
    3. **Bước 3 (Khai thác trạng thái):** Kẻ tấn công lấy tức thì mã OTP thiết bị mới / OTP quên mật khẩu / mật khẩu tạm thời rồi hoàn tất xác thực trên thiết bị của mình.
    4. **Bước 4 (Kết quả mục tiêu):** Chiếm đoạt phiên đăng nhập và ví điện tử của bất kỳ khách hàng Mobile nào theo thời gian thực.
  - **Chốt chặn bị thiếu/gãy:** Gửi trực tiếp OTP và mật khẩu tạm ra kênh chat tập thể ngoài hệ thống SMS/email chính chủ, không che giấu và không tắt ở production.
  - **Khả năng chuỗi hóa (`blast_chain`):** Chuỗi hóa trực tiếp với `FSEC-002` và `FSEC-008` để vượt nốt kiểm tra OTP thiết bị mới khi đăng nhập ví nạn nhân.
- **Tác động:**
  - **Tài chính:** Chiếm đoạt tài khoản ví và thực hiện giao dịch rút/chuyển tiền trái phép theo thời gian thực.
  - **Vận hành / Tuân thủ:** Rò rỉ liên tục PII (số điện thoại) và mã xác thực một lần ra nền tảng chat bên ngoài vùng kiểm soát.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```ts
  // mobile-service/logics/otp.logic.ts:119-139
  public async sendOtp(phone: string, otp: string): Promise<void> {
    this.broker.call(`${SVC_ENV.get().NOTIFICATION_SERVICE}.sendMessage`,
      {message: `phone: ${phone} gen otp: ${otp}`, channel: "mobileChannel"})
  ...
  public async sendTempPasswordSms(phone: string, tempPassword: string): Promise<void> {
    const message = `Mat khau tam thoi cua so dien thoai ${phone} la ${tempPassword}. KHONG chia se cho bat ky ai.`;
    this.broker.call(`${SVC_ENV.get().NOTIFICATION_SERVICE}.sendMessage`,
      {message, channel: "mobileChannel"})
  ```

---

### [`High`] `FSEC-007` — Băm mật khẩu và PIN bằng SHA-256 không muối (unsalted) và so sánh chuỗi không constant-time (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `sensitive_data_secrets` | **Rules:** `FSEC-DATA-04`, `FSEC-AUTH-06`
- **Vị trí (`REF`):** `auth-service/lib/helper.js:1-11`, `auth-service/logics/auth.logic.js:705`
- **Luồng gọi hàm (`call_flow`):** `auth-service/logics/auth.logic.js:107, 705, 1872, 2259` → `auth-service/lib/helper.js:3-10`
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** Attacker có bản đọc DB/backup MongoDB `user-auths` hoặc log chứa hash (`FSEC-005`).
  - **Điểm vào:** Trường `password` của collection `user-auths` trong `auth-service`.
  - **Điều kiện tiên quyết:**
    - Kẻ tấn công thu thập được chuỗi hash từ bản sao lưu DB, truy vấn trái phép hoặc log.
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Kẻ tấn công tiếp cận các giá trị hash `password` của người dùng Mobile/Portal.
    2. **Bước 2 (Điểm gãy trong code — `auth-service/lib/helper.js:3-10`):** Dùng SHA-256 đơn thuần không có salt ngẫu nhiên, không có key-stretching (Argon2id/bcrypt/scrypt) và so sánh chuỗi bằng `===` thay vì `crypto.timingSafeEqual`.
    3. **Bước 3 (Khai thác trạng thái):** Không gian PIN 6 số (1.000.000 tổ hợp) bị dò ngược ngoại tuyến gần như tức thì bằng bảng băm dựng sẵn; mọi khách hàng trùng PIN có cùng hash.
    4. **Bước 4 (Kết quả mục tiêu):** Khôi phục hàng loạt mã PIN ví điện tử và mật khẩu yếu của người dùng.
  - **Chốt chặn bị thiếu/gãy:** Thiếu KDF kháng brute-force ngoại tuyến kèm salt riêng cho từng bản ghi và so sánh thời gian hằng số.
  - **Khả năng chuỗi hóa (`blast_chain`):** Khuếch đại trực tiếp rủi ro khi kết hợp `FSEC-005` hoặc lộ bản sao dữ liệu CDC.
- **Tác động:**
  - **Tài chính:** Tăng nguy cơ chiếm đoạt ví hàng loạt nếu xảy ra lộ dữ liệu chỉ-đọc.
  - **Vận hành / Tuân thủ:** Không đạt chuẩn mật mã lưu trữ mật khẩu/PIN (OWASP/PCI-DSS).
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```js
  // auth-service/lib/helper.js:3-10
  const hash = (password) => {
    return createHash("sha256").update(password).digest("base64");
  };
  const compareHash = (password, hash) => {
    const passwordHashed = createHash("sha256").update(password).digest("base64");
    return passwordHashed === hash;
  };
  ```

---

### [`High`] `FSEC-008` — Đặt lại mật khẩu tạm không cần xác thực/OTP cho tài khoản Mobile chưa eKYC bằng `Math.random()` có hiệu lực 24 giờ (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `authn_authz_boundary` | **Rules:** `FSEC-AUTH-04`, `FSEC-AUTH-06`
- **Vị trí (`REF`):** `mobile-auth-gateway/integrate-services/v1/start.ts:69`, `mobile-auth-gateway/integrate-services/v1/auth/auth.forgotPassword.ts:6-17`, `mobile-service/logics/auth.logic.ts:231-299`, `auth-service/logics/auth.logic.js:1715-1724`
- **Luồng gọi hàm (`call_flow`):** `mobile-auth-gateway/integrate-services/v1/start.ts:69` (`POST /forgotPassword`) → `auth.forgotPassword.ts:12-16` (`authenticate: false`) → `mobile-service/logics/auth.logic.ts:193-312` → `auth-service/logics/auth.logic.js:1696-1738`
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** Unauthenticated External Attacker.
  - **Điểm vào:** `POST /forgotPassword` (`mobile-auth-gateway/integrate-services/v1/start.ts:69`).
  - **Điều kiện tiên quyết:**
    - Khách hàng mục tiêu chưa kích hoạt eKYC (`profileInfo.status !== WALLET_KYC_ACTIVATED_STATE`).
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Kẻ tấn công gửi yêu cầu tới `POST /forgotPassword` chỉ truyền số điện thoại nạn nhân.
    2. **Bước 2 (Điểm gãy trong code — `mobile-service/logics/auth.logic.ts:235-299` & `auth-service/logics/auth.logic.js:1715-1724`):** Do tài khoản chưa eKYC nên nhánh kiểm tra `idNo` bị bỏ qua hoàn toàn, không có bước xác thực OTP trước đó; hệ thống lập tức ghi đè mật khẩu chính bằng mật khẩu tạm 6 số sinh bởi `Math.random()` với TTL 24 giờ (mâu thuẫn comment 2.5 phút).
    3. **Bước 3 (Khai thác trạng thái):** Mật khẩu gốc của khách hàng bị vô hiệu hóa tức thì (account lockout DoS) và mật khẩu tạm được đẩy lên `mobileChannel` (`FSEC-006`).
    4. **Bước 4 (Kết quả mục tiêu):** Khóa đăng nhập hàng loạt tài khoản chưa eKYC hoặc kết hợp `FSEC-006` để đăng nhập chiếm tài khoản.
  - **Chốt chặn bị thiếu/gãy:** Thiếu xác thực OTP trước khi cấp mật khẩu tạm; ghi đè mật khẩu chính; dùng PRNG không an toàn mật mã và TTL quá dài.
  - **Khả năng chuỗi hóa (`blast_chain`):** Chuỗi hóa trực tiếp với `FSEC-006` để chiếm tài khoản.
- **Tác động:**
  - **Tài chính:** Gián đoạn truy cập ví khách hàng hoặc bị chiếm tài khoản khi nối chuỗi với rò rỉ kênh thông báo.
  - **Vận hành / Tuân thủ:** Bị lạm dụng gây SMS pumping và khóa tài khoản diện rộng chỉ bằng số điện thoại.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```js
  // auth-service/logics/auth.logic.js:1715-1724
  const newPassword = Math.floor(100000 + Math.random() * 900000).toString();
  const result = await this.userAuthModel.update({
    _id: userAuthInDB._id.toString(),
    password: hash(newPassword),
    state: ACCOUNT_IN_TEMP_PASSWORD_STATE,
    lastUpdatedPassword: new Date().getTime(),
  });
  ```

---

### [`High`] `FSEC-009` — Lỗi vượt chốt phân quyền tài nguyên IAM (`limitAccessResourceGoopayIAM`) và suy yếu khóa brute-force mật khẩu do shadow biến và race condition (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `authn_authz_boundary` | **Rules:** `FSEC-AUTH-03`, `FSEC-AUTH-06`, `FSEC-TXN-01`
- **Vị trí (`REF`):** `auth-service/logics/auth.logic.js:648-682`, `auth-service/logics/auth.logic.js:101-120`, `mobile-service/logics/auth.logic.ts:47-59`, `mobile-service/logics/auth.logic.ts:145-163`
- **Luồng gọi hàm (`call_flow`):** `uaa-gateway/middlewares/authorization.middleware.js:11` → `auth-service/logics/auth.logic.js:598` → `limitAccessResourceGoopayIAM` (`L648-682`); `POST /auth/signin` & `POST /signin` → `auth-service/logics/auth.logic.js:101-120` & `mobile-service/logics/auth.logic.ts:47-59, 145-163`
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** Authenticated Non-SuperAdmin IAM User (nhánh IAM) hoặc Unauthenticated Attacker gửi đồng thời nhiều request (nhánh Lockout).
  - **Điểm vào:** Các route quản trị IAM qua `uaa-gateway` và các endpoint đăng nhập `signin`.
  - **Điều kiện tiên quyết:**
    - Nhánh IAM: Người dùng có phiên xác thực trên UAA nhưng không có vai trò `SUPER_ADMIN`.
    - Nhánh Lockout: Kẻ tấn công gửi nhiều request thử mật khẩu song song.
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Ở nhánh IAM, người dùng gọi route `/role/:_id` hoặc không gửi/thay đổi tham số `params.appId` trong yêu cầu.
    2. **Bước 2 (Điểm gãy trong code — `auth-service/logics/auth.logic.js:650-667`):** `limitAccessResourceGoopayIAM` đọc `appId` từ `params` do client cung cấp thay vì `context.meta.user.app.appId`, và khai báo sai phần tử `"role/:_id"` thiếu dấu `/` mở đầu nên không khớp đường dẫn thật `"/role/:_id"`.
    3. **Bước 3 (Khai thác trạng thái — `auth.logic.js:101-120` & `mobile-service/logics/auth.logic.ts:47-59, 145-163`):** Ở luồng khóa sai mật khẩu, `auth-service` che khuất biến ngưỡng `wrongPasswordAttemps` từ cấu hình (cứng `>= 10`) và dùng read-then-write không nguyên tử; `mobile-service` dùng `redis.get` rồi `redis.set` kèm kiểm tra bằng cứng `=== 3` / `=== 6` khiến các request song song ghi đè bộ đếm hoặc nhảy qua mốc khóa tạm.
    4. **Bước 4 (Kết quả mục tiêu):** Vượt lớp hạn chế tài nguyên IAM cốt lõi và làm giảm hiệu lực khóa brute-force dưới đồng thời cao.
  - **Chốt chặn bị thiếu/gãy:** Kiểm tra phân quyền dựa trên tham số client & sai cú pháp route; thiếu tăng nguyên tử (`$inc` / Redis `INCR`) cho bộ đếm sai mật khẩu.
  - **Khả năng chuỗi hóa (`blast_chain`):** Chỉnh sửa role trái phép trên UAA để mở rộng quyền truy cập tài nguyên quản trị.
- **Tác động:**
  - **Tài chính:** Nguy cơ sửa đổi vai trò quản trị trong IAM dẫn tới leo thang đặc quyền sang chức năng tài chính.
  - **Vận hành / Tuân thủ:** Không thực thi đúng chính sách khóa tài khoản đã cấu hình trong `passwordPolicy`.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```js
  // auth-service/logics/auth.logic.js:650-667
  const params = RequestHelper.getParams(context);
  const { appId } = params;
  const app = await this.appModel.findOne({ code: "IAM_PORTAL" });
  if (app._id.toString() === appId) {
    const resourcesLimitAccess = [..., "/role", "role/:_id"];
  ```

---

### [`Medium`] `FSEC-010` — Phòng thủ chiều sâu yếu trên các cổng đăng nhập Ví/GooPay: CORS wildcard `*` và `jwt.verify` không ghim `algorithms` (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `sensitive_data_secrets` | **Rules:** `FSEC-DATA-05`, `FSEC-AUTH-06`
- **Vị trí (`REF`):** `merchant-portal-gateway/start.ts:30-35`, `rule-gateway/start.ts:25-30`, `mobile-auth-gateway/start.ts:66-70`, `landing-page-gateway/start.ts:26-30`, `auth-service/logics/auth.logic.js:451`, `auth-service/logics/auth.logic.js:1087`
- **Luồng gọi hàm (`call_flow`):** Các API gateway (`merchant-portal-gateway`, `rule-gateway`, `mobile-auth-gateway`, `landing-page-gateway`) → `auth-service/logics/auth.logic.js:451, 1087, 1635, 1751` (`jwt.verify` không ghim `{ algorithms: ["HS256"] }`)
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** External Web Attacker (thông qua trang web độc hại hoặc lỗi chuyển đổi cấu hình khóa ký JWT).
  - **Điểm vào:** Cấu hình CORS tại 4 API gateway và hàm `jwt.verify` tại `auth-service`.
  - **Điều kiện tiên quyết:**
    - Trình duyệt người dùng truy cập trang độc hại (khai thác CORS mở rộng) hoặc hệ thống chuyển đổi khóa ký JWT mà không ghim thuật toán ở phía verify.
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Kẻ tấn công tận dụng chính sách `origin: "*"` trên `merchant-portal-gateway`, `rule-gateway`, `mobile-auth-gateway` và `landing-page-gateway` để gửi yêu cầu cross-origin từ bất kỳ tên miền nào.
    2. **Bước 2 (Điểm gãy trong code — `auth-service/logics/auth.logic.js:451, 1087, 1635, 1751`):** Tất cả các lệnh `jwt.verify` đều không ghim tùy chọn `algorithms` (ví dụ `["HS256"]`), mở rủi ro nhầm lẫn thuật toán ký nếu cấu hình khóa thay đổi.
    3. **Bước 3 (Khai thác trạng thái):** Phản hồi API hoặc token bị rò rỉ có thể bị đọc/tái sử dụng tự do từ origin lạ.
    4. **Bước 4 (Kết quả mục tiêu):** Giảm độ sâu phòng thủ trên toàn bộ ranh giới web gateway và tầng xác thực JWT của hệ thống Ví/GooPay.
  - **Chốt chặn bị thiếu/gãy:** Thiếu allowlist CORS origin trên các gateway và thiếu ghim tùy chọn `algorithms` cho `jwt.verify` trong `auth-service`.
  - **Khả năng chuỗi hóa (`blast_chain`):** Khuếch đại rủi ro nếu kết hợp với `FSEC-001` hoặc `FSEC-004` trên các cổng web.
- **Tác động:**
  - **Tài chính:** Tăng nguy cơ chiếm phiên người dùng quản trị/merchant khi phát sinh XSS hoặc sai cấu hình khóa JWT.
  - **Vận hành / Tuân thủ:** Chưa đạt chuẩn hardening tối thiểu cho cổng thanh toán và ví điện tử.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```js
  // auth-service/logics/auth.logic.js:451 & 1087
  const decoded = jwt.verify(token, SVC_ENV.get().PORTAL_KEY_JWT);
  const decoded = jwt.verify(token, SVC_ENV.get().MOBILE_KEY_JWT);
  ```

---

## 4. Kiểm định Handoff & Decision Gate (A4 & A5)
- **Handoff Schema Check (`handoff_check.py validate-attack`):** `EV-20261130T163919-d43f` (`exit=0`, `pass: true`, `finding_count: 10`, `errors: []`, kiểm tra H0–H5 trên toàn bộ 9 repo Ví/GooPay).
- **Decision Gate (`laya_gate.py run --stage dg3`):** `06_laya_summary_dg3_20261130T155827.json` (`gate=PASS`, engine fallback `GATE_FALLBACK` Vega `:8222` → Laya `:8200`; ánh xạ 9 finding Critical/High của Ví/GooPay: `FSEC-001..004` ↔ `A-FSEC-001..004` ACCEPT, `FSEC-005..006` ↔ `A-FSEC-005..006` resolved, `FSEC-007..009` ↔ `A-FSEC-009..011` ACCEPT).
- **Dropped (bị loại do thiếu REF / `BLOCK`):** `none`.

## 5. Bề mặt đã kiểm tra & Không phát hiện lỗ hổng (Coverage)
- `landing-page-gateway/integrate-services/v1/auth/auth.createPin.ts:59-88`: Đã có chốt chặn `authResult.data.isHavePassword === true` ngăn ghi đè PIN tài khoản đã có mật khẩu (tuy nhiên vẫn phụ thuộc `verifyOtpSecReq` nên chịu ảnh hưởng gián tiếp từ `FSEC-003`).
- `landing-page-gateway/middlewares/authenticate.middleware.ts:26-44`: Đã tách riêng `authenticateLandingPageMiddleware` gọi `auth-service.authenticateForLandingPage` thay vì dùng chung `authenticate` với các cổng quản trị.
- `auth-service/logics/auth.logic.js:459-466` & `1114-1121`: `authenticate` và `authenticateForMobileAuth` đã kiểm tra sự tồn tại và trạng thái `isActive: true` của `tokenId` trong `TokenModel` (chặn token sau khi gọi `destroyToken` / `signOutForWeb`).
- `auth-service/logics/user-auth.logic.js:1008-1013`: Nhánh `forgotPassword` của Web Portal đã trả về phản hồi đồng nhất `{ success: true }` khi không tìm thấy email để chống email enumeration.

## 6. Bàn giao sang `/review_security`
Chuyển tệp `findings_login_flows.json` (kèm bảng `repo_head_shas` chốt commit cho 9 repo Ví/GooPay) cùng báo cáo này làm đầu vào trực tiếp cho skill `/review_security` để thẩm định False Positive, thiết kế bản vá gốc rễ theo lớp, đánh giá Blast Radius 5 trục và xây dựng Verification Gate tests.
