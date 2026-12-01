# Handoff Schema — `/attack_security` ↔ `/review_security` (`FINDING-ID` v1.0)

> **Single Source of Truth** cho giao thức bàn giao giữa `skills/attack_security/SKILL.md` và `skills/review_security/SKILL.md`, kiểm định tự động 0-LLM-token bởi `tooling/security_audit/handoff_check.py`.
> **ADR-07:** 100% project-agnostic — không chứa tên dịch vụ, tên repo, hay đường dẫn cục bộ.

---

## 1. Phân định Vai trò & Ranh giới trong `/agent`
| Skill | Phạm vi | Đầu vào | Đầu ra chính | Khác biệt |
| :--- | :--- | :--- | :--- | :--- |
| `diff-review` | 1 PR / git diff | `--base..--head` / `--mr` | `review_report_*.md` | So khuôn & 4 lens trên phần diff thay đổi |
| `security-agent` | Chặng S5 sau khi sửa code | `git diff` + memory | Security Gate (Secret/PII, VCS, PentAGI) | Chốt chặn cuối trước khi đóng task |
| `attack_security` | Toàn repo / phân hệ Fintech | Codebase, config, schema | `findings_<suffix>.json` + `attack_report_<suffix>.md` | Kiểm toán tĩnh đối kháng & lập kịch bản tấn công mức luồng kiến trúc (Read-Only, Report-Only) |
| `review_security` | Đúng tập `FINDING-ID` đầu vào | `findings_<suffix>.json` + repo | `remediation_<suffix>.json` + `security_review_<suffix>.md` | Thẩm định False Positive, thiết kế bản vá gốc rễ + Blast Radius + Verification Gate (Propose-Only) |

---

## 2. Schema `findings_<suffix>.json` (Output của `/attack_security`)
```json
{
  "schema_version": "1.0",
  "suffix": "<suffix>",
  "repo": "/abs/path/to/repo",
  "head_sha": "<7..40-hex-git-sha | NO_GIT>",
  "mode": "read_only_report_only",
  "findings": [
    {
      "finding_id": "FSEC-001",
      "title": "<Tiêu đề ngắn gọn mô tả điểm gãy>",
      "severity": "Critical | High | Medium | Low",
      "category": "transaction_integrity | authn_authz_boundary | sensitive_data_secrets",
      "rule_refs": ["FSEC-TXN-01", "F-LOG-04", "B-LOG-09"],
      "status": "VERIFIED | HYPOTHESIS",
      "evidence": [
        {
          "ref": "<path>:<line> hoặc <path>:<start>-<end>",
          "symbol": "<Tên hàm/struct/route>",
          "excerpt": "<Trích dẫn mã nguồn đã mask secret/PII>"
        }
      ],
      "call_flow": [
        "<Entrypoint (file:line)>",
        "<Service/Domain (file:line)>",
        "<Repository/DB/External Sink (file:line)>"
      ],
      "attack_scenario": {
        "attacker_profile": "<Vai trò kẻ tấn công: Unauthenticated / Authenticated User / Compromised Partner / Internal>",
        "entry_point": "<API / Webhook / Queue / Cron + file:line>",
        "preconditions": ["<Điều kiện tiên quyết 1>"],
        "attack_steps": [
          "Bước 1 (Tiếp cận bề mặt): ...",
          "Bước 2 (Điểm gãy trong code — file:line): ...",
          "Bước 3 (Khai thác trạng thái / vượt chốt chặn): ...",
          "Bước 4 (Kết quả mục tiêu): ..."
        ],
        "broken_control": "<Chốt chặn bảo mật bị thiếu hoặc đặt sai tầng>",
        "blast_chain": "<Tùy chọn: khả năng nối chuỗi với finding/luồng khác>"
      },
      "impact": {
        "financial": "<Tác động tài chính: chi tiêu kép, lệch sổ cái, vượt hạn mức...>",
        "operational": "<Tác động vận hành/tuân thủ: lộ PII/PAN, tắc đối soát, gián đoạn...>"
      }
    }
  ]
}
```

### Quy tắc bắt buộc (`validate-attack`)
- **H0 (`head_sha` & mảng rỗng `[]`):** `head_sha` khớp `^([0-9a-f]{7,40}|NO_GIT)$`. `findings` là list — **cho phép mảng rỗng `[]`** khi phân hệ không phát hiện lỗ hổng.
- **H1 (`FINDING-ID`):** Duy nhất, khớp `^FSEC-\d{3,}$`.
- **H2 (Severity / Category / Status):** `severity ∈ {Critical, High, Medium, Low}`; `category ∈ {transaction_integrity, authn_authz_boundary, sensitive_data_secrets}`; `status ∈ {VERIFIED, HYPOTHESIS}`. Mục `status = HYPOTHESIS` **không được** đặt `severity = Critical`.
- **H3 (Evidence, Call Flow & Attack Scenario):**
  - `evidence[]` có `>= 1` phần tử; mỗi `ref` chấp nhận cả dòng đơn (`path:42`) và khoảng dòng (`path:42-68`), phải tồn tại trên đĩa với `1 <= start <= end <= total_lines`.
  - `call_flow[]` có `>= 1` bước không rỗng.
  - `attack_scenario` bắt buộc đủ: `attacker_profile`, `entry_point`, `preconditions` (`>= 1` mục), `attack_steps` (`>= 2` bước), `broken_control`.
  - `impact` bắt buộc có `financial` và `operational` không rỗng.
- **H4 (Tách phạm vi quét Anti-Weaponization & Rule #20):**
  - **Code trích từ repo** (`evidence[].excerpt` và code block trích dẫn trong Markdown): **CHỈ quét Rule #20 (secret/PII masking)** — không chạy regex anti-weaponization để tránh báo nhầm SQL hợp lệ (`UNION ALL SELECT`) hoặc lệnh có sẵn trong repo.
  - **Văn bản do agent sinh** (`title`, `attack_scenario.*`, `impact.*`, và văn bản phân tích Markdown ngoài code block trích dẫn): quét **CẢ Rule #20 lẫn `WEAPONIZATION_PATTERNS`** (chặn tên công cụ tấn công, lệnh HTTP attack sống, chuỗi phá ngữ cảnh SQLi `' ... UNION SELECT`, tên script exploit).
- **H5 (Report Parity):** Khi truyền `--report attack_report_<suffix>.md`, mọi `FINDING-ID` trong JSON phải xuất hiện trong báo cáo Markdown.

---

## 3. Schema `remediation_<suffix>.json` (Output của `/review_security`)
```json
{
  "schema_version": "1.0",
  "suffix": "<suffix>",
  "source_findings_file": "findings_<suffix>.json",
  "mode": "propose_only",
  "remediations": [
    {
      "finding_id": "FSEC-001",
      "triage": "Confirmed | False Positive",
      "triage_evidence": [
        { "ref": "<path>:<line> hoặc <path>:<start>-<end>", "note": "<Bằng chứng xác nhận hoặc bác bỏ>" }
      ],
      "fix_layer": "db_constraint | transaction_lock | db_constraint_and_transaction_lock | middleware | gateway | service_domain | logger_central | secret_store | async_consumer",
      "root_cause_fix": "<Phương án xử lý tận gốc ở tầng bền vững nhất>",
      "interim_mitigation": "<Giảm thiểu tạm thời nếu cần triển khai gấp hoặc 'none'>",
      "minimal_patch": {
        "format": "diff | pseudocode",
        "target_files": ["<path/to/file>"],
        "snippet": "<Bản vá tối giản dạng diff hoặc pseudocode>"
      },
      "blast_radius": {
        "backward_compatible": true,
        "client_behavior_change": "<Mô tả thay đổi hành vi client hoặc 'none'>",
        "deadlock_risk": "<Đánh giá nguy cơ deadlock & thứ tự khóa>",
        "latency_impact": "<Tác động độ trễ / contention truy vấn>",
        "background_jobs_impact": "<Ảnh hưởng tới worker/consumer/cron/recon chạy nền>"
      },
      "verification_gate": [
        {
          "type": "unit | integration",
          "name": "<Tên test case>",
          "assertion": "<Tiêu chí đầu ra chứng minh lỗ hổng đã bị chặn>"
        }
      ]
    }
  ]
}
```

### Quy tắc bắt buộc (`validate-review`)
- **R0 (Commit Pin `head_sha`):** Khi `--repo` là git repo và `findings_*.json` có `head_sha != "NO_GIT"`, `validate-review` so với `git -C <repo> rev-parse HEAD`; lệch commit → **FAIL** (chỉ bỏ qua nếu người vận hành truyền rõ `--allow-sha-drift`).
- **R1 (Strict 1-to-1 `FINDING-ID` Parity & Mảng rỗng `[]`):** Tập `finding_id` trong `remediation_*.json` phải **bằng tuyệt đối** tập `finding_id` trong `findings_*.json` (bao gồm trường hợp cả hai rỗng `[]` → PASS sạch). Thiếu ID → FAIL; tự thêm ID ngoài phạm vi hoặc trùng ID → FAIL.
- **R2 (`triage`):** Bắt buộc thuộc `{"Confirmed", "False Positive"}`.
- **R3 (`False Positive` & Luồng `HYPOTHESIS`):**
  - Nếu một mục (`VERIFIED` hoặc `HYPOTHESIS`) được kiểm chứng là an toàn ở bước review (đã có chốt chặn sẵn tại API gateway, middleware, auth guard, hoặc DB constraint), đặt `triage = "False Positive"`.
  - Bắt buộc `triage_evidence[]` có `>= 1` mục với `ref` (hỗ trợ cả `path:line` và `path:start-end`) tồn tại thật trên đĩa chứng minh lớp bảo vệ đó.
- **R4 (`Confirmed`):** Bắt buộc đủ:
  - `fix_layer` (không rỗng), `root_cause_fix` (không rỗng).
  - `minimal_patch`: `format ∈ {diff, pseudocode}`, `target_files` (list không rỗng), `snippet` (không rỗng).
  - `blast_radius`: bắt buộc đủ **đúng 5 key** (`backward_compatible` kiểu `bool`, và 4 chuỗi không rỗng: `client_behavior_change`, `deadlock_risk`, `latency_impact`, `background_jobs_impact`).
  - `verification_gate[]`: `>= 1` kịch bản có `type ∈ {unit, integration}`, `name`, `assertion` không rỗng.
- **R5 (Scoped H4 & Report Parity):** `triage_evidence` chỉ quét Rule #20; trường do agent sinh (`root_cause_fix`, `interim_mitigation`, `minimal_patch.snippet`, `blast_radius.*`, văn bản Markdown ngoài code block trích dẫn) quét cả Rule #20 lẫn `WEAPONIZATION_PATTERNS`. Mọi `FINDING-ID` phải khớp trong `security_review_<suffix>.md`.
