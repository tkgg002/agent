---
tier: T1
mode: read_only_report_only
skill: attack_security
suffix: login_flows
created_at: 2026-11-30T15:46:45+07:00
---

# 01 — Requirements: Adversarial Security Audit (`/attack_security`) — Các Luồng Đăng Nhập

## 1. Mục tiêu & Phạm vi
Thực hiện kiểm toán bảo mật tĩnh đối kháng (**Read-Only, Report-Only**) theo quy trình `/attack_security` (`A0 → A6`) trên toàn bộ các repository phục vụ luồng đăng nhập đã xác định trên máy:
1. **Hệ sinh thái GooPay (`/Users/trainguyen/Documents/work/`):**
   - Core Auth: `auth-service`
   - Mobile Login: `mobile-auth-gateway`, `mobile-service`
   - Landing Page Login: `landing-page-gateway`
   - Web Portal Gateways: `admin-portal-gateway`, `merchant-portal-gateway`, `uaa-gateway`, `rule-gateway`
   - Supporting Identity/Device/OTP Services: `customer-service`, `user-service`, `merchant-service`, `account-service`, `notification-service`, `config-service`, `profile-service`
   - Web Portal Frontends: `admin-portal-web`, `merchant-portal`, `uaa-portal`, `rule-portal`
2. **Hệ sinh thái Data-Hub / CDC (`/Users/trainguyen/Documents/work/data-hub/`):**
   - `cdc-auth-service`, `cdc-cms-service`, `cdc-cms-web`

## 2. Ràng buộc Kỹ thuật (Trích từ `GEMINI.md` & `lessons/INDEX.md`)
- **Read-Only, Report-Only (G2, Rule #1A, Rule #13):** Tuyệt đối KHÔNG sửa bất kỳ file nào trong repo mục tiêu; KHÔNG sinh mã khai thác thực thi, payload SQLi/XSS sống, lệnh `curl`/`wget` bắn mục tiêu, hay hướng dẫn chạy công cụ tấn công tự động.
- **Evidence-Driven (`FSEC-*`, L073):** Mọi `FINDING-ID` (`FSEC-001`...) bắt buộc có `REF: <path>:<line|start-end>` tồn tại thật trên đĩa, `call_flow[]` thật, và khối `attack_scenario` có cấu trúc ở mức luồng kiến trúc/nghiệp vụ. Finding `HYPOTHESIS` cấm đặt `Critical`.
- **Rule #20 Masking:** Mọi bí mật/PII thấy trong repo phải được mask (`***`, `****1234`) trước khi ghi vào JSON và báo cáo.
- **No Overwrite (G1, Rule #17):** Cấm ghi đè file memory; `05_progress_login_flows.md` là append-only.
- **Validation Gates (G3, A4, A5):** Bắt buộc chạy `surface_scan.py` (A0), `handoff_check.py validate-attack` (A4), `laya_gate.py run --stage dg3` (A5), và `verify_governance.py` (Rule #22).

## 3. Sản phẩm bàn giao (Deliverables)
- `surface_login_flows.json` (và/hoặc per-repo surface scans)
- `findings_login_flows.json` (chuẩn `handoff_schema.md` v1.0)
- `attack_report_login_flows.md` (chuẩn `attack_report_template.md`)
- `claims_dg3_login_flows.json` + kết quả `laya_gate.py` (`DG3`)
