---
name: attack_security
description: >-
  Read-Only adversarial Fintech security audit skill (Report-Only). Maps attack surfaces
  and trust boundaries (HTTP, webhooks, Kafka/NATS/cron/SQL triggers, money sinks), traces
  money and state flows, audits Transaction Integrity, AuthN/AuthZ, and Sensitive Data/Secrets
  with mandatory file:line evidence, and outputs structured attack scenarios plus FINDING-ID
  handoff artifacts (findings_*.json + attack_report_*.md) without generating exploit code.
---

# Fintech Adversarial Security Audit Skill (`/attack_security` — Read-Only, Report-Only)

> **Quy tắc cốt lõi:** Rule #1A Propose-Only (`GEMINI.md:19`), ADR-07 Agnostic Core (`GEMINI.md:29`), Rule #17 (không ghi đè memory), Rule #20 (mask secret/PII), Decision Gate `DG3` (`GEMINI.md:80-83`), No Shadow Files.
> **Hợp đồng bàn giao:** `rules/security/handoff_schema.md` | **Checklist Fintech:** `rules/security/fintech_attack_checklist.md` (kế thừa `rules/review/base/security.md`, `rules/review/base/logic.md`, `rules/review/packs/fintech.md`).

---

## 1. Khi nào sử dụng
- Khi User yêu cầu đóng vai attacker rà soát mã nguồn Fintech, lập kịch bản tấn công / tìm điểm gãy luồng tiền, kiểm toán bảo mật toàn repo hoặc một phân hệ trước go-live/pentest (`/attack_security`).
- Tạo hoặc chọn workspace `sec-attack-<scope>-<YYYYMMDD>` với frontmatter `tier: T1`, `mode: read_only_report_only`, `skill: attack_security` trong `01_requirements_<suffix>.md` (khớp `verify_governance.py` vì không tạo `09_tasks_solution`/`audit_report`), luôn xuất file vật lý — **cấm trả lời chay trên chat**.

## 2. Rào chắn Vận hành Bắt buộc (Hard Guardrails)
1. **Chỉ đọc & Báo cáo (Read-Only, Report-Only):** Tuyệt đối KHÔNG sửa bất kỳ file nào trong repo mục tiêu; KHÔNG sinh mã khai thác thực thi, payload tấn công trực tiếp (SQLi/XSS/RCE sống), lệnh `curl`/`wget` bắn vào hệ thống, hay hướng dẫn chạy công cụ tấn công tự động.
2. **Chống suy diễn (Evidence-Driven):** Mọi `FINDING-ID` (`FSEC-001`, ...) bắt buộc có `REF: <path>:<line|start-end>` tồn tại thật trên đĩa, luồng gọi hàm (`call_flow`) thực tế và khối **`attack_scenario` có cấu trúc** ở mức luồng kiến trúc/nghiệp vụ. Không báo cáo lý thuyết chung chung nếu không chỉ ra điểm chạm trong code.
3. **Rule #20 Masking:** Mọi bí mật/PII thấy trong repo (API key, DB URI, PAN, OTP, token) phải mask (`***`, `****1234`) trước khi ghi vào JSON hoặc báo cáo.
4. **Neo commit (`head_sha`):** Luôn ghi `head_sha` từ `surface_scan.py` vào `findings_<suffix>.json` để `/review_security` đối chiếu chống lệch số dòng.
5. **Chống cắt cụt Subagent & Quét chéo Đa cổng (Lossless Synthesis & Cross-Gateway Parity):** Khi phân công nhiều subagent cho audit đa kho, mỗi subagent **bắt buộc ghi chi tiết findings vào `<ws>/subagent_<slice>.md` (hoặc `.json`)** và chỉ trả bảng chỉ mục + đường dẫn tệp (cấm dồn báo cáo lớn vào tin nhắn trả lời). Nếu phản hồi bị `<truncated>`, Coordinator bắt buộc đọc tệp hoặc gọi `send_message` lấy đủ 100% và đối soát `count` 1-1 — **cấm bỏ sót âm thầm** (mọi mục loại bỏ phải ghi minh bạch vào mục `Dropped`). Với mỗi action backend có lỗ hổng, bắt buộc quét chéo toàn bộ gateway/entrypoint trong phạm vi để phát hiện bề mặt phơi bày song song và đọc tới tầng model/crypto/DB sink trước khi chốt severity.

## 3. Input
| Tham số | Bắt buộc | Ghi chú |
| :--- | :---: | :--- |
| `--repo <path>` | ✔ | Đường dẫn repo hoặc phân hệ Fintech cần kiểm toán |
| `--manifest <repo>/.agent-project.json` | ✘ | Optional: đọc khoá `security` / `review` (`money_path_keywords`, `exclude_dirs`, `profile`) |
| Workspace `<ws>` + `<suffix>` | ✔ | Lưu `surface_<s>.json`, `findings_<s>.json`, `attack_report_<s>.md` |

## 4. Pipeline A0 → A6
`T=/Users/trainguyen/Documents/work/agent/tooling`

| Bước | Ai / Lệnh | Token | Việc cần làm | Đầu ra |
| :--- | :--- | :---: | :--- | :--- |
| **A0 SURFACE** | `python3 $T/security_audit/surface_scan.py --repo <r> --out <ws>/surface_<s>.json [--manifest <m>]` | 0 | Quét chỉ-đọc 5 nhóm bề mặt (HTTP, webhook, Kafka/NATS/RabbitMQ/cron/SQL trigger, money/DB sinks, config/log nhạy cảm đã mask) và chốt `head_sha`. | `surface_<s>.json` |
| **A1 BOUNDARY** | Brain (Read-Only) | model | Khoanh vùng ranh giới tin cậy (External API, Partner Webhook, Admin/Internal, Async Consumer, DB/Ledger Sinks) và xác định tài sản Fintech mục tiêu. | Bản đồ bề mặt (Mục 2 report) |
| **A2 FLOW TRACE** | Brain (Read-Only) | model | Truy vết luồng tiền & trạng thái từ đầu vào → validation → tính số dư/hạn mức/phí → giao dịch DB/sổ cái & event bất đồng bộ; đọc đầy đủ call-chain thực tế. | `call_flow[]` kèm `file:line` |
| **A3 3-PILLAR AUDIT** | Brain (Read-Only) | model | Đối chiếu `rules/security/fintech_attack_checklist.md` trên 3 nhóm trọng tâm: **(1)** Toàn vẹn giao dịch & đồng thời (`FSEC-TXN-*`), **(2)** Xác thực, phân quyền & ranh giới (`FSEC-AUTH-*`), **(3)** Dữ liệu nhạy cảm & bí mật (`FSEC-DATA-*`). Dựng **`attack_scenario`** từng bước + chuỗi hóa (`Attack Paths & Chaining`). | `findings_<s>.json` + `attack_report_<s>.md` (theo `attack_report_template.md`) |
| **A4 HANDOFF CHECK** | `python3 $T/security_audit/handoff_check.py validate-attack --findings <ws>/findings_<s>.json --report <ws>/attack_report_<s>.md --repo <r>` | 0 | Kiểm định `H0–H5`: `head_sha`, `FINDING-ID` duy nhất, `REF` dòng đơn/khoảng trên đĩa, cấu trúc `attack_scenario`, quét tách lớp H4 (secret trên trích dẫn, anti-weaponization trên prose), khớp Markdown. Hỗ trợ sạch `findings: []`. | JSON `pass: true` (`EV-...`) |
| **A5 GATE** | `python3 $T/laya_gate.py run --stage dg3 --workspace <ws> --claims <ws>/claims_dg3_<s>.json` | 0 | Kiểm chứng thực chứng cho mọi finding `Critical`/`High` (mỗi finding = 1 claim + `REF` + `≥2 control_false` + `≥1 control_true`). Finding bị `BLOCK` → rà lại REF 1 lần, sai thì loại vào mục `Dropped`. | `06_laya_summary_dg3_*.json` |
| **A6 HANDOFF** | Brain | model | Hoàn tất `attack_report_<s>.md` & `findings_<s>.json`; append `DONE attack_security findings=<n>` vào `05_progress_<s>.md`; bàn giao sang `/review_security`. | Bộ Handoff hoàn chỉnh |

## 5. Quy tắc Severity & Status
- **`Critical`:** Có thể dẫn trực tiếp tới mất tiền, chi tiêu kép, giả mạo nạp/chuyển tiền, truy cập chéo ví trái phép (IDOR), hoặc lộ secret/PAN/CVV thật. Bắt buộc `status: VERIFIED` (finding `HYPOTHESIS` **cấm** đặt `Critical`).
- **`High`:** Sai lệch trạng thái/đối soát, vượt bước MFA/OTP, thiếu idempotency trên nhánh phụ, lộ PII/stack trace nhạy cảm.
- **`Medium` / `Low`:** Rủi ro phòng thủ chiều sâu (hardening TLS/CORS, logging thiếu audit trail, dependency chưa pin).

## 6. Cấm tuyệt đối
- Sửa/tạo file trong repo mục tiêu; ghi đè file đã có trong `agent/memory/` (Rule #17); chạy `git push`.
- Sinh mã khai thác thực thi, payload tấn công trực tiếp, hay chạy thử tấn công lên môi trường thật/staging.
- Báo cáo lỗ hổng thiếu `REF` tồn tại trên đĩa hoặc thiếu khối `attack_scenario` có cấu trúc; xuất báo cáo khi `handoff_check.py` trả exit ≠ 0.
- Hardcode tên dự án/service vào rule hay tool (ADR-07).
