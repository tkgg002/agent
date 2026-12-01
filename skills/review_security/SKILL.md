---
name: review_security
description: >-
  Propose-Only Fintech security remediation skill consuming FINDING-ID handoff reports
  from attack_security. Performs False-Positive triage against gateway, middleware, and
  DB controls, designs minimal backward-compatible root-cause fixes with 5-axis blast-radius
  analysis and Verification Gate tests, validates 100% FINDING-ID parity and head_sha via
  handoff_check.py, and awaits User APPROVE before handing off to muscle-execute.
---

# Fintech Security Remediation & Verification Skill (`/review_security` — Propose-Only)

> **Quy tắc cốt lõi:** Rule #1A & #13 Propose-Only (`GEMINI.md:19,93`), ADR-07 Agnostic Core (`GEMINI.md:29`), Rule #17 (không ghi đè memory), Rule #20 (mask secret/PII), Decision Gate (`DG1+DG2` / `DG3`), No Shadow Files.
> **Hợp đồng bàn giao:** `rules/security/handoff_schema.md` | **Mẫu báo cáo:** `tooling/security_audit/review_report_template.md`.

---

## 1. Khi nào sử dụng
- Khi đã có báo cáo `findings_<suffix>.json` (và `attack_report_<suffix>.md`) từ `/attack_security` và User yêu cầu thẩm định lỗi, thiết kế phương án đóng lỗ hổng & bộ test xác nhận (`/review_security`).
- Làm việc trên cùng workspace với `/attack_security` (hoặc tạo workspace mới `sec-review-<scope>-<YYYYMMDD>`, `tier: T2`).

## 2. Rào chắn Vận hành Bắt buộc (Hard Guardrails)
1. **Bám sát phạm vi 100% (`FINDING-ID` Parity):** Chỉ xử lý đúng tập `FINDING-ID` có trong `findings_<suffix>.json` (xác nhận `Confirmed` hoặc bác bỏ `False Positive` có dẫn chứng). Tuyệt đối KHÔNG tự ý refactor ngoài phạm vi, KHÔNG bỏ sót và KHÔNG tự phát sinh `FINDING-ID` mới ngoài danh sách đầu vào.
2. **An toàn Hệ thống (Minimal Impact & Backward Compatibility):** Ưu tiên giữ nguyên hợp đồng API và schema DB đang chạy. Nếu bản vá buộc phải đổi hành vi client hoặc ảnh hưởng hiệu năng → bắt buộc đặt `backward_compatible: false` và cảnh báo nổi bật ở đầu báo cáo.
3. **Propose-Only đến khi User `APPROVE`:** Skill này chỉ thẩm định, thiết kế bản vá đề xuất (`diff` / `pseudocode`) và `Verification Gate`. Chỉ sau khi User xác nhận `APPROVE` mới chuyển sang `muscle-execute` (`S4`) để áp dụng sửa đổi vào repo.
4. **Chống lệch commit (`head_sha`):** Đối chiếu `head_sha` trong `findings_<suffix>.json` với `HEAD` hiện tại của repo trước khi kết luận; lệch commit → báo User xác nhận hoặc quét lại `/attack_security`.

## 3. Input
| Tham số | Bắt buộc | Ghi chú |
| :--- | :---: | :--- |
| `--findings <ws>/findings_<s>.json` | ✔ | Đầu ra đã pass `validate-attack` của `/attack_security` |
| `--repo <path>` | ✔ | Repo mục tiêu (ở đúng commit `head_sha` của báo cáo tấn công) |
| Workspace `<ws>` + `<suffix>` | ✔ | Lưu `remediation_<s>.json`, `security_review_<s>.md`, biên lai `EV-...` |

## 4. Pipeline R0 → R6
`T=/Users/trainguyen/Documents/work/agent/tooling`

| Bước | Ai / Lệnh | Token | Việc cần làm | Đầu ra |
| :--- | :--- | :---: | :--- | :--- |
| **R0 INTAKE** | `python3 $T/security_audit/handoff_check.py validate-attack --findings <f> --repo <r>` | 0 | Xác nhận tệp `findings_<s>.json` đầu vào hợp lệ, chốt tập `FINDING-ID` được phép xử lý (hỗ trợ sạch mảng rỗng `[]`) và đối chiếu `head_sha`. | Danh sách `FINDING-ID` đã khoá |
| **R1 TRIAGE** | Brain (Read-Only) | model | **False-Positive Triage:** kiểm tra chéo từng `FINDING-ID` qua API gateway, auth/signature middleware, interceptor, ràng buộc DB (`UNIQUE`, `CHECK`, row lock, trigger). Nếu mục `VERIFIED` hoặc `HYPOTHESIS` đã được bảo vệ an toàn → chốt `False Positive` kèm `triage_evidence[].ref` (dòng đơn `path:line` hoặc khoảng `path:start-end`) trên đĩa. | Kết luận `Confirmed` / `False Positive` + `REF` |
| **R2 REMEDIATION** | Brain (Propose-Only) | model | Với từng `Confirmed`, chọn **tầng khắc phục gốc rễ bền vững nhất** (khóa bản ghi / `UPDATE ... WHERE balance >= ?` + `UNIQUE(idempotency_key)` ở DB; middleware verify chữ ký + timestamp + nonce cho webhook; masking tập trung tại logger/serializer; nạp secret từ secret store). Bổ sung `interim_mitigation` nếu cần triển khai gấp và `minimal_patch` (`diff` hoặc `pseudocode`). | Phương án sửa tối giản 1-1 theo `FINDING-ID` |
| **R3 BLAST RADIUS & VERIFY** | Brain | model | Đánh giá đủ **5 trường `blast_radius`**: `backward_compatible`, `client_behavior_change`, `deadlock_risk` (thứ tự lock 2 ví), `latency_impact`, `background_jobs_impact` (worker/consumer/cron/recon). Thiết kế **`verification_gate`** (`≥1` kịch bản unit/integration test chứng minh lỗ hổng đã bị chặn). | `remediation_<s>.json` + `security_review_<s>.md` (theo `review_report_template.md`) |
| **R4 HANDOFF CHECK** | `python3 $T/security_audit/handoff_check.py validate-review --findings <f> --remediation <ws>/remediation_<s>.json --report <ws>/security_review_<s>.md --repo <r>` | 0 | Kiểm định `R0–R5`: `head_sha` khớp `HEAD`, 100% parity `FINDING-ID` (không thiếu, không thừa), `False Positive` có REF, `Confirmed` đủ 5 key `blast_radius` + `minimal_patch` + `verification_gate`, mask secret & anti-weaponization, khớp Markdown. | JSON `pass: true` (`EV-...`) |
| **R5 GATE** | `python3 $T/laya_gate.py run --stage dg12 --workspace <ws> --claims <ws>/claims_dg12_<s>.json` | 0 | Kiểm chứng thực chứng các kết luận triage & bản vá đề xuất kèm `≥2 control_false` + `≥1 control_true`. | `06_laya_summary_dg1_*.json` & `dg2` |
| **R6 REPORT & WAIT APPROVE** | Brain | model | Lưu hoàn chỉnh `security_review_<s>.md` & `remediation_<s>.json`; append `DONE review_security` vào `05_progress_<s>.md`; trình bày bản vá đề xuất + cảnh báo Blast Radius và **DỪNG CHỜ USER `APPROVE`** trước khi bàn giao `muscle-execute`. | Đề xuất sẵn sàng duyệt |

## 5. Nguyên tắc Chọn Tầng Khắc phục Gốc rễ (Fintech Priority)
1. **Toàn vẹn tiền & đồng thời:** Ưu tiên tầng DB/Transaction (`UPDATE ... WHERE balance >= ?`, `SELECT ... FOR UPDATE` theo thứ tự ID tăng dần chống deadlock, `UNIQUE(idempotency_key)` trên sổ cái, transactional outbox). Không dùng kiểm tra in-memory đơn lẻ làm chốt duy nhất.
2. **Webhook & Phân quyền:** Ưu tiên tầng Middleware/Guard tập trung (constant-time HMAC/RSA verify + kiểm tra cửa sổ timestamp + lưu nonce/event_id chống replay; ép điều kiện `owner_id`/`tenant_id` ngay tại tầng repository/query).
3. **Dữ liệu nhạy cảm & Bí mật:** Ưu tiên tầng Logger/Serializer tập trung (redaction hook cho PAN/CVV/OTP/token) và Secret Store/Env rotation; cấm vá chắp vá từng câu `log.Printf`.

## 6. Cấm tuyệt đối
- Tự ý sửa file source trong repo mục tiêu khi chưa có lệnh `APPROVE` rõ ràng từ User.
- Bỏ sót `FINDING-ID`, tự thêm `FINDING-ID` ngoài `findings_<suffix>.json`, hoặc đánh dấu `False Positive` mà không chỉ ra `REF: path:line` của lớp bảo vệ thật.
- Xuất báo cáo khi `handoff_check.py validate-review` trả exit ≠ 0 hoặc thiếu 1 trong 5 trường `blast_radius` / thiếu `verification_gate`.
- Ghi secret/PII thô vào bất kỳ file nào (Rule #20); chạy `git push`.
