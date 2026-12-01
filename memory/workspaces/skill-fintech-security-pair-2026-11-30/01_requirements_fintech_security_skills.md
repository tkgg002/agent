# 01 — Requirements: Cặp Skill Fintech Security (`/attack_security` & `/review_security`)

tier: T2
suffix: fintech_security_skills
- **Ngày:** 2026-11-30 | **Agent:** Gemini 4 Neon (Brain — Propose-Only)
- **Workspace:** `skill-fintech-security-pair-2026-11-30`

## 1. Yêu cầu của User
Xây dựng 2 Antigravity Skills chuyên biệt cho kiểm toán & khắc phục bảo mật hệ thống Fintech trong `/Users/trainguyen/Documents/work/agent`, chuẩn hóa tên thành **`attack_security`** và **`review_security`**, liên kết chặt chẽ qua **Handoff Schema** dùng chung theo mã định danh **`FINDING-ID`** (`attack_security` xuất báo cáo tĩnh có dẫn chứng mã nguồn → `review_security` nhận đúng mã lỗi đó để thẩm định & thiết kế bản vá).

## 2. Phạm vi yêu cầu chức năng (Functional Requirements)
- **R1 — Skill `attack_security` (`agent/skills/attack_security/SKILL.md`):**
  - Đóng vai kiểm toán viên bảo mật mã nguồn theo góc nhìn đối kháng (Adversarial Static Security Audit) cho hệ thống Fintech.
  - **Hard Guardrails:**
    - Chỉ đọc & báo cáo (Read-Only, Report-Only): tuyệt đối không sửa file repo, không sinh mã khai thác thực thi, payload tấn công trực tiếp hay script chạy thử lên hệ thống.
    - Evidence-Driven: mọi lỗ hổng bắt buộc gắn `REF: <path>:<start>-<end>` và luồng gọi hàm (`call_flow`) thực tế trong repo; cấm báo cáo lý thuyết chung chung.
  - **Quy trình chuẩn:** (1) Khoanh vùng bề mặt & ranh giới tin cậy (API, webhook, worker/consumer, điểm ghi DB); (2) Truy vết luồng tiền & trạng thái (input validation → balance/limit calculation → DB transaction); (3) Đối chiếu 3 nhóm rủi ro Fintech: Toàn vẹn giao dịch & Xử lý đồng thời; Xác thực, Phân quyền & Ranh giới hệ thống; Bảo vệ dữ liệu nhạy cảm & Bí mật cấu hình.
  - **Output Schema (`FINDING-ID`):** Mức độ nghiêm trọng (`Critical` / `High` / `Medium` / `Low`), vị trí (`file:line`), luồng gọi hàm, mô tả kịch bản rủi ro ở mức luồng kiến trúc/nghiệp vụ, tác động tài chính/vận hành.

- **R2 — Skill `review_security` (`agent/skills/review_security/SKILL.md`):**
  - Đóng vai kỹ sư bảo mật hệ thống, nhận trực tiếp danh sách `FINDING-ID` từ `attack_security`.
  - **Hard Guardrails:**
    - Bám sát phạm vi: chỉ giải quyết các `FINDING-ID` được cung cấp hoặc bác bỏ dương tính giả có dẫn chứng; cấm refactor lan man ngoài phạm vi.
    - Minimal Impact: ưu tiên tương thích ngược API contract và DB schema; cảnh báo rõ thay đổi hành vi client hoặc hiệu năng.
    - Propose-Only (Rule #1A/#13): thiết kế & trình duyệt bản vá trước; chỉ bàn giao thực thi `S4` (`muscle-execute`) sau khi có `APPROVE` của User.
  - **Quy trình chuẩn:** (1) False-Positive Triage (kiểm tra bảo vệ sẵn có ở gateway, middleware, ràng buộc DB); (2) Chọn tầng khắc phục gốc rễ bền vững nhất (DB constraint/lock + idempotency, webhook signature middleware, centralized logger masking); (3) Đánh giá Blast Radius (deadlock, latency, tương thích background jobs/consumers).
  - **Output Schema (theo từng `FINDING-ID`):** Kết luận xác thực (`Confirmed` / `False Positive`), phương án gốc rễ + giảm thiểu tạm thời (nếu cần), bản vá tối giản (diff hoặc pseudocode), và **Verification Gate** (kịch bản unit/integration test chứng minh lỗ hổng đã bị chặn).

- **R3 — Shared Handoff Schema & Fintech Security Rules (`agent/rules/security/`):**
  - `rules/security/handoff_schema.md`: Chuẩn hợp đồng dữ liệu `findings_<suffix>.json` ↔ `remediation_<suffix>.json` theo `FINDING-ID` (`FSEC-001`, ...), phân định rõ vai trò không trùng lặp với `diff-review` và `security-agent`.
  - `rules/security/fintech_attack_checklist.md`: Checklist 3 trụ cột Fintech (`FSEC-TXN-*`, `FSEC-AUTH-*`, `FSEC-DATA-*`) kế thừa & mở rộng `rules/review/base/security.md` và `rules/review/packs/fintech.md` (không nhân bản luật).

- **R4 — 0-LLM-Token Tooling & Templates (`agent/tooling/security_audit/`):**
  - `surface_scan.py`: Quét tĩnh chỉ-đọc bề mặt repo mục tiêu (entry points, webhooks, workers/consumers, money-path files, config/secret touchpoints đã mask — 0 LLM token, stdlib-only, ADR-07).
  - `handoff_check.py`: Kiểm định tự động (0 LLM token) hợp đồng Handoff cho cả 2 chiều `validate-attack` (ID duy nhất, severity/category hợp lệ, `REF: path:line` khớp file thật, chặn secret/PII & chặn exploit script/payload, khớp Markdown) và `validate-review` (phủ 100% `FINDING-ID`, cấm bịa ID ngoài phạm vi, `False Positive` phải có `REF`, `Confirmed` phải có `fix_layer`/`blast_radius`/`minimal_patch`/`verification_gate`, mask secret, khớp Markdown).
  - `attack_report_template.md` & `review_report_template.md`: Mẫu báo cáo chuẩn hóa.

- **R5 — Đăng ký bề mặt `/agent` & Unit Tests:**
  - Cập nhật `OPERATOR_MAP.md` (bắt buộc để `harness2_engine.py validate-surface` nhận diện trigger token `attack_security` & `review_security`, giữ tổng `GEMINI.md + OPERATOR_MAP.md <= 24,000` UTF-8 bytes!) và `workflows/README.md`.
  - `tooling/tests/test_security_audit.py`: Bộ unit test offline (dùng `tempfile.TemporaryDirectory`, không mạng, không DB thật) phủ `surface_scan.py`, `handoff_check.py` (cả positive & negative cases) và `validate_agent_surface`.

## 3. Ràng buộc Thực thi (Technical Constraints từ `GEMINI.md` & `lessons/INDEX.md`)
- **TC-1 (L055 — Propose-Only):** Ở pha Brain (`S1–S3`), TUYỆT ĐỐI không tạo/sửa file trong `skills/`, `rules/`, `tooling/`, `OPERATOR_MAP.md`, `workflows/README.md` cho tới khi có `APPROVE` của User sau `DG1+DG2`.
- **TC-2 (L056 & ADR-07 — Pure Agnostic Core):** Không hardcode tên dự án, tên service, port hay cấu trúc repo cụ thể vào `SKILL.md`, `rules/security/*`, hay `tooling/security_audit/*`. Mọi override đặc thù đọc từ `<repo>/.agent-project.json` (khoá optional `security` / `review`).
- **TC-3 (Harness² Surface Budget — `harness2_engine.py:144-145,182-228`):**
  - Tên thư mục `skills/attack_security/SKILL.md` và `skills/review_security/SKILL.md` phải khớp chính xác frontmatter `name:` (`attack_security`, `review_security`).
  - `GEMINI.md + OPERATOR_MAP.md` hiện chiếm `22,033 / 24,000` UTF-8 bytes (dư `1,967` bytes) → 2 dòng mới thêm vào `OPERATOR_MAP.md` phải gọn (tổng cộng ≤ 700 bytes).
  - Mọi đường dẫn script Python được gọi trong `SKILL.md` phải tồn tại vật lý trên đĩa.
- **TC-4 (L058 — Single Responsibility):** Tách rõ `surface_scan.py` (quét bề mặt) và `handoff_check.py` (kiểm định hợp đồng bàn giao) + `common.py` (hằng số/masking/REF checker dùng chung); không dồn God-file.
- **TC-5 (Rule #20 — Secret/PII Guard):** Cả `surface_scan.py` và `handoff_check.py` đều phải mask và chặn mọi secret/PII thô, không in raw secret vào JSON hay report.
- **TC-6 (L029 — Code Demo Parity):** Code Demo trong `09_tasks_solution_fintech_security_skills.md` khớp 1-1 với thiết kế sẽ thực thi ở S4.
- **TC-7 (L061 — Pre-Plan Critique DG0):** Phản biện đầy đủ giả định về đặt tên (typo `sercurity` → `security`, dấu `_` vs `-`), cơ chế discovery `.agents/skills.json`, ngân sách `always_on_max`, và ranh giới với `diff-review` / `security-agent` qua `laya_gate.py run --stage dg0`.
- **TC-8 (L071 & L073 — Strict Scope & Honesty):** Không sửa các test fail có sẵn ngoài phạm vi (`test_harness2_engine.py`, `test_pentagi_bridge.py`), báo cáo trung thực kết quả lệnh chạy kèm `EV-...`.

## 4. Definition of Done (DoD)
- `S1–S3`: Đủ `01_requirements`, `05_progress`, `08_tasks`, `09_tasks_solution`, `DG0` PASS, `DG1+DG2` PASS, chờ `APPROVE`.
- `S4–S6` (sau `APPROVE`):
  1. Đủ các file mới: `skills/attack_security/SKILL.md`, `skills/review_security/SKILL.md`, `rules/security/{handoff_schema,fintech_attack_checklist}.md`, `tooling/security_audit/{common,surface_scan,handoff_check}.py`, `tooling/security_audit/{attack,review}_report_template.md`, `tooling/tests/test_security_audit.py`; cập nhật `OPERATOR_MAP.md` & `workflows/README.md`.
  2. `python3 tooling/evidence_run.py --workspace skill-fintech-security-pair-2026-11-30 --kind unit -- python3 -m unittest tooling/tests/test_security_audit.py -v` đạt exit 0 (`EV-...`).
  3. `python3 tooling/evidence_run.py --workspace skill-fintech-security-pair-2026-11-30 --kind runtime -- python3 tooling/orchestrator/harness2_engine.py validate-surface` đạt `VALIDATED` (`always_on_utf8_bytes <= 24000`, `errors: []`, `EV-...`).
  4. Smoke runtime thực tế chạy `surface_scan.py` + `handoff_check.py` (cả `validate-attack` & `validate-review`) bằng `evidence_run.py` (`EV-...`).
  5. `audit_report_fintech_security_skills.md` đủ 6 mục + `DG3` (`laya_gate.py run --stage dg3`) + `verify_governance.py --workspace skill-fintech-security-pair-2026-11-30 --suffix fintech_security_skills` PASSED 🟢.
