# Fintech Security Attack Audit Report — `<suffix>`

- **Repo:** `<repo>` | **Commit (`head_sha`):** `<head_sha>` | **Ngày:** `<YYYY-MM-DD>` | **Agent:** `<model>`
- **Chế độ:** Read-Only, Report-Only (Cấm sửa repo; cấm sinh mã khai thác thực thi, payload tấn công hay script chạy thử)
- **Handoff JSON:** `findings_<suffix>.json` | **Surface Scan (A0):** `surface_<suffix>.json`

---

## 1. Tóm tắt Rủi ro & Phân bổ Severity
| Critical | High | Medium | Low | Tổng `FINDING-ID` |
| :---: | :---: | :---: | :---: | :---: |
| `0` | `0` | `0` | `0` | `0` |

> 2–4 câu tóm tắt bề mặt rủi ro trọng yếu nhất (luồng tiền, đồng thời, ranh giới tin cậy, dữ liệu nhạy cảm) và nhóm lỗ hổng cần ưu tiên bàn giao sang `/review_security`.

---

## 2. Bản đồ Bề mặt & Chuỗi Kịch bản Tấn công (Attack Paths & Chaining)
| Attack Path | Điểm vào (Entrypoint) | Ranh giới tin cậy | Chuỗi `FINDING-ID` | Tài sản Fintech mục tiêu | Tác động tối đa |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `AP-01` | `<METHOD /path \| Webhook \| Consumer>` | `<External / Partner / Internal / Async>` | `FSEC-001` (hoặc `FSEC-002 → FSEC-001`) | `<Ví / Sổ cái / Hạn mức / PAN-PII>` | `<Chi tiêu kép / Giả mạo nạp tiền / Lộ bí mật>` |

---

## 3. Chi tiết Lỗ hổng & Kịch bản Tấn công theo `FINDING-ID`
> Nếu `findings: []` (không phát hiện lỗ hổng), ghi rõ: *"Không phát hiện lỗ hổng trong phạm vi đã rà soát"* và liệt kê các điểm chạm đã kiểm ở Mục 5.

### [`Critical` | `High` | `Medium` | `Low`] `FSEC-001` — `<Tiêu đề lỗ hổng>` (`VERIFIED` | `HYPOTHESIS`)
- **Nhóm rủi ro Fintech:** `transaction_integrity` | `authn_authz_boundary` | `sensitive_data_secrets` | **Rules:** `FSEC-...`, `F-...`, `B-...`
- **Vị trí (`REF`):** `<path>:<start>-<end>` (hoặc `<path>:<line>`)
- **Luồng gọi hàm (`call_flow`):** `<Entrypoint (file:line)>` → `<Service (file:line)>` → `<Repository/Sink (file:line)>`
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** `<attacker_profile>`
  - **Điểm vào:** `<entry_point>`
  - **Điều kiện tiên quyết:**
    - `<precondition 1>`
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** `<mô tả luồng nghiệp vụ, không sinh payload thực thi>`
    2. **Bước 2 (Điểm gãy trong code — `<file:line>`):** `<cách logic/kiểm tra bị vượt qua>`
    3. **Bước 3 (Khai thác trạng thái / tài nguyên — `<file:line>`):** `<hệ quả lên số dư, sổ cái, quyền truy cập hoặc dữ liệu>`
    4. **Bước 4 (Kết quả mục tiêu):** `<trạng thái đích attacker đạt được>`
  - **Chốt chặn bị thiếu/gãy:** `<broken_control>`
  - **Khả năng chuỗi hóa (`blast_chain`):** `<liên kết với finding/luồng khác hoặc 'none'>`
- **Tác động:**
  - **Tài chính:** `<financial impact>`
  - **Vận hành / Tuân thủ:** `<operational impact>`
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```text
  <đoạn code trích từ file:line trong repo>
  ```

---

## 4. Kiểm định Handoff & Decision Gate (A4 & A5)
- **Handoff Schema Check (`handoff_check.py validate-attack`):** `EV-...` (`pass: true/false`, `finding_count: n`)
- **Decision Gate (`laya_gate.py run --stage dg3`):** `06_laya_summary_dg3_<ts>.json` (`gate=<PASS|...>`)
- **Dropped (bị loại do thiếu REF / `BLOCK`):** `<ID — lý do>` hoặc `none`.

## 5. Bề mặt đã kiểm tra & Không phát hiện lỗ hổng (Coverage)
- `<Entrypoint / Webhook / Async Consumer / Money Sink>`: đã kiểm `<file:line>`, có chốt chặn `<mô tả>`.

## 6. Bàn giao sang `/review_security`
Chuyển tệp `findings_<suffix>.json` (commit `head_sha`: `<head_sha>`) cùng báo cáo này làm đầu vào trực tiếp cho skill `/review_security`.
