# 09. Solution Proposal (Propose-Only) — Chặn Case C7 (`mobile-service.genOtp`)

> **Trạng thái:** Propose-Only (chưa chỉnh sửa bất kỳ file source code nào; chờ User `APPROVE` nếu muốn chuyển sang bước triển khai S4).

## Phương án Tối ưu Nhất: Phòng thủ Đa tầng (Defense-in-Depth) ánh xạ 1-1 `F1..F5`

1. **Bước 0 — Kiểm tra lại nhu cầu nghiệp vụ trên `landing-page-gateway` (Triệt gốc nếu không cần public non-customer):**
   - Không còn dùng → gỡ route `genOtp` trên `landing-page-gateway` hoặc chặn `403/404` tại Cloudflare WAF / Nginx Ingress.
   - Chỉ phục vụ khách đã có tài khoản → check `auth-service.getCustomerAuthByPhone` trước khi tạo OTP; không phải khách thì dừng, không sinh OTP và không gửi SMS.
   - Nếu là môi trường testing/nội bộ → bật lại `nginx.ingress.kubernetes.io/whitelist-source-range` trên Ingress hoặc Cloudflare Access.

2. **Lớp Edge & Gateway (`landing-page-gateway` + Cloudflare WAF) — giải quyết gọi thẳng API / SMS Pumping (`F3`, `F5`):**
   - Bắt buộc **Cloudflare Turnstile** (verify token one-time tại `landing-page-gateway` trước khi `ctx.call("mobile-service.genOtp")`). Không dựa vào `CORS`/`Origin`/`Referer`.
   - Bật **Rate-limit đa chiều** (Cloudflare + Redis):
     - Theo IP: `3–5 req / 5 phút`, `15–20 req / ngày` trên path `/genOtp`.
     - Theo số SĐT khác nhau/IP (distinct phone): tối đa `3` SĐT/IP/giờ (chặn quét `000****001..999`).
     - Global circuit breaker trên endpoint `/genOtp` (vượt ngưỡng tự kích Managed Challenge + cảnh báo Telegram).

3. **Lớp Core (`mobile-service.genOtp`) — vá chung cho mọi gateway (`F1`, `F2`, `F4`, `F5`):**
   - **Khắc phục `F1`:** Siết validate đầu số di động VN hợp lệ (`/^0(3[2-9]|5[25689]|7[06-9]|8[1-9]|9[0-9])[0-9]{7}$/`) ngay đầu `OtpPublish.genOtp`.
   - **Khắc phục `F2` + `F4`:** Allowlist các `action` hợp lệ và tách chính sách kiểm tra khách hàng:
     - `mobile-signin` / `forgot-password`: bắt buộc SĐT là khách hàng tồn tại (`auth-service.getCustomerAuthByPhone`) mới tạo OTP & gọi `sendOtpSms`.
     - `mobile-register` / `landing-register`: chỉ cho số chưa tồn tại + yêu cầu token chống bot đã verify ở gateway.
     - Kiểm soát `ctx.caller` không cho `landing-page-gateway` tùy ý gọi `action: "mobile-signin"`.
   - **Khắc phục `F5`:** Thêm cooldown Redis theo SĐT (`SET NX EX 60`) + xử lý an toàn khi `getRuleByAction(action)` trả `null`.

4. **Đồng bộ đóng lỗ hổng trên `mobile-auth-gateway` (`m-auth.goopay.vn`) (`F3`):**
   - Bật Cloudflare Rate Limit + Bot Management trên `m-auth.goopay.vn/api/v1/genOtp`.
   - Dài hạn cho Mobile App: kết hợp **App Attest (iOS) / Play Integrity (Android)** và nếu hoàn thiện cơ chế `requestId` từ nhánh `feat/add-request-id-genOtp` thì sửa điều kiện bắt buộc thành `if (!requestId || requestId !== params.requestId)` với TTL ngắn, dùng 1 lần.

## Kết quả Decision Gate `DG1` (`laya_gate.py`)
- **Summary:** [06_laya_summary_dg1_20261126T234044.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/audit-genotp-c7-landing-2026-11-26/06_laya_summary_dg1_20261126T234044.json)
- **Engine:** `http://127.0.0.1:8222/v1/predict` | `trusted_rounds: ["r1", "r2"]` | **Verdict:** `PASS` (`S-RC1`, `S-RC2`, `S-IMPACT1`, `S-PATTERN1` đều `ACCEPT`).
