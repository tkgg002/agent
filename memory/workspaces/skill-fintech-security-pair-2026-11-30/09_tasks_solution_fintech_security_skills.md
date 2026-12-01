# 09 — Solution: Cặp Skill Fintech Security (`/attack_security` & `/review_security`)

- **Workspace:** `skill-fintech-security-pair-2026-11-30` | **Tier:** `T2` | **Suffix:** `fintech_security_skills`
- **Chế độ:** Brain — Propose-Only (1 phương án tối ưu duy nhất; chờ User `APPROVE` trước khi tạo/sửa file ở S4)
- **DG0 Gate:** `PASS` (`06_laya_summary_dg0_20261130T101819.json`, `trusted_rounds: ["r2", "r3"]`)

---

## 1. Kiến trúc Tổng thể & Phân định Ranh giới (Zero Duplication)

### 1.1 Vị trí trong hệ sinh thái `/agent`
| Skill | Phạm vi | Đầu vào | Đầu ra | Vai trò khác biệt |
| :--- | :--- | :--- | :--- | :--- |
| `diff-review` | 1 PR / git diff | `--base..--head` / `--mr` | `review_report_*.md` | So khuôn & 4 lens trên phần diff thay đổi |
| `security-agent` | Chặng S5 sau khi sửa code | `git diff` + workspace memory | Security Gate (Secret/PII, VCS, PentAGI) | Chốt chặn cuối trước khi đóng task |
| **`attack_security`** *(Mới)* | Toàn bộ repo / phân hệ Fintech | Codebase, config, schema | `findings_<suffix>.json` + `attack_report_<suffix>.md` | Kiểm toán tĩnh đối kháng luồng tiền, đồng thời, ranh giới tin cậy (Read-Only, Report-Only) |
| **`review_security`** *(Mới)* | Đúng tập `FINDING-ID` đầu vào | `findings_<suffix>.json` + repo | `remediation_<suffix>.json` + `security_review_<suffix>.md` | Thẩm định False Positive, thiết kế bản vá gốc rễ + Blast Radius + Verification Gate (Propose-Only) |

### 1.2 Cấu trúc tệp (12 tệp: 10 tạo mới + 2 cập nhật — Single-Responsibility, ADR-07 Agnostic Core)
```text
agent/
├── skills/
│   ├── attack_security/SKILL.md              # [MỚI 1] Skill /attack_security (A0 → A6, Read-Only, Report-Only)
│   └── review_security/SKILL.md              # [MỚI 2] Skill /review_security (R0 → R6, Propose-Only, FINDING-ID scoped)
├── rules/security/
│   ├── handoff_schema.md                     # [MỚI 3] Hợp đồng Handoff FINDING-ID (findings.json <-> remediation.json)
│   └── fintech_attack_checklist.md           # [MỚI 4] 3 trụ cột Fintech (FSEC-TXN/AUTH/DATA), kế thừa base/security.md & packs/fintech.md
├── tooling/security_audit/
│   ├── common.py                             # [MỚI 5] Constants, Rule #20 mask, scoped anti-weaponization, disk REF (file:line & range), git head_sha
│   ├── surface_scan.py                       # [MỚI 6] A0 0-LLM-token read-only scanner (HTTP, webhook, Kafka/NATS/cron/SQL trigger, money paths, secrets)
│   ├── handoff_check.py                      # [MỚI 7] A4/R4 0-LLM-token validator (validate-attack & validate-review, hỗ trợ mảng rỗng [])
│   ├── attack_report_template.md             # [MỚI 8] Mẫu attack_report_<suffix>.md (gồm Bản đồ chuỗi tấn công + Kịch bản từng bước)
│   └── review_report_template.md             # [MỚI 9] Mẫu security_review_<suffix>.md (đủ 5 trường blast_radius + Verification Gate)
├── tooling/tests/
│   └── test_security_audit.py                # [MỚI 10] Offline unittest (TemporaryDirectory, 0 network, phủ đủ 4 edge cases)
├── OPERATOR_MAP.md                           # [SỬA 11] Thêm 2 dòng trigger gọn (giữ tổng <= 24,000 UTF-8 bytes)
└── workflows/README.md                       # [SỬA 12] Bổ sung mục lục 2 skill mới
```

> **Kiểm chứng DG0 (`file:line`):**
> - `.agents/skills.json:1-5` đăng ký cả thư mục `/Users/trainguyen/Documents/work/agent/skills` → **không cần sửa** `.agents/skills.json`.
> - `tooling/orchestrator/harness2_engine.py:189-207` chấp nhận dấu `_` (`[a-z0-9_\-]*`), yêu cầu frontmatter `name:` khớp tên thư mục (`attack_security`, `review_security`), có `description:`, và tên skill phải xuất hiện trong `OPERATOR_MAP.md` / `GEMINI.md`.
> - `tooling/orchestrator/harness2_engine.py:144-145,182-187`: trần `always_on_max = 24,000` UTF-8 bytes; hiện tại là `22,033` bytes (còn dư `1,967` bytes). Hai dòng thêm vào `OPERATOR_MAP.md` chỉ ~`560` bytes → tổng ~`22,593 <= 24,000` bytes.

---

## 2. Hợp đồng Handoff Schema (`FINDING-ID`)

Mọi kết nối giữa `/attack_security` và `/review_security` đi qua cặp file JSON + Markdown trong `agent/memory/workspaces/<ws>/`:

### 2.1 Đầu ra của `/attack_security` (`findings_<suffix>.json`) — Có `head_sha` & `attack_scenario` có cấu trúc
```json
{
  "schema_version": "1.0",
  "suffix": "wallet_transfer_20261130",
  "repo": "/abs/path/to/repo",
  "head_sha": "a1b2c3d4e5f6789012345678901234567890abcd",
  "mode": "read_only_report_only",
  "findings": [
    {
      "finding_id": "FSEC-001",
      "title": "Read-then-write balance check without atomic row lock enables double-spend",
      "severity": "Critical",
      "category": "transaction_integrity",
      "rule_refs": ["FSEC-TXN-01", "F-LOG-04", "B-LOG-09"],
      "status": "VERIFIED",
      "evidence": [
        {
          "ref": "internal/service/transfer.go:42-68",
          "symbol": "TransferService.Debit",
          "excerpt": "bal, err := s.repo.GetBalance(ctx, accID) ... s.repo.UpdateBalance(ctx, accID, bal-amt)"
        }
      ],
      "call_flow": [
        "POST /v1/transfers (handler/transfer.go:25)",
        "TransferService.Debit (service/transfer.go:42)",
        "WalletRepo.UpdateBalance (repo/wallet.go:88)"
      ],
      "attack_scenario": {
        "attacker_profile": "Người dùng đã đăng nhập có ví nguồn hợp lệ với số dư dương S",
        "entry_point": "POST /v1/transfers (handler/transfer.go:25)",
        "preconditions": [
          "Tài khoản nguồn có số dư S > 0 và không bị giới hạn đồng thời ở API gateway",
          "Luồng trừ tiền không khóa hàng (row lock) và không bắt buộc idempotency key duy nhất"
        ],
        "attack_steps": [
          "Bước 1 (Tiếp cận bề mặt): Attacker gửi đồng thời N yêu cầu chuyển tiền hợp lệ với số tiền A (A <= S < N*A) vào POST /v1/transfers.",
          "Bước 2 (Điểm gãy — internal/service/transfer.go:42-55): Các luồng song song đều đọc được số dư S >= A trước khi giao dịch đầu tiên commit.",
          "Bước 3 (Ghi lệch trạng thái — internal/repo/wallet.go:88): Các câu lệnh UPDATE trừ tiền thực thi nối tiếp không có điều kiện WHERE balance >= amount.",
          "Bước 4 (Mục tiêu đạt được): Tài khoản đích nhận N*A vượt số dư thực S; ví nguồn âm hoặc sổ cái lệch đối soát."
        ],
        "broken_control": "Thiếu điều kiện nguyên tử WHERE balance >= amount (F-LOG-04) và thiếu UNIQUE(idempotency_key) trên bảng sổ cái (F-LOG-02).",
        "blast_chain": "Có thể nối chuỗi với luồng rút tiền ra ngân hàng liên kết trước khi job đối soát cuối ngày phát hiện lệch sổ cái."
      },
      "impact": {
        "financial": "Thất thoát số dư âm / chi tiêu vượt hạn mức tài khoản.",
        "operational": "Sai lệch đối soát sổ cái (ledger mismatch) cuối ngày."
      }
    }
  ]
}
```
**Luật cứng (`validate-attack`):**
- `head_sha`: bắt buộc (chuỗi hex SHA 7–40 ký tự từ `git rev-parse HEAD`, hoặc `"NO_GIT"` nếu repo không dùng git).
- `findings`: mảng có thể rỗng `[]` (module không có lỗ hổng → `validate-attack` PASS sạch).
- `finding_id`: duy nhất, định dạng `^FSEC-\d{3,}$`.
- `severity`: `Critical | High | Medium | Low`; `status = HYPOTHESIS` **không được** gán `Critical`.
- `category`: `transaction_integrity | authn_authz_boundary | sensitive_data_secrets`.
- `evidence[]`: bắt buộc `>= 1` mục có `ref` hỗ trợ **cả dòng đơn (`path:42`) lẫn khoảng dòng (`path:42-68`)**, tồn tại thật trên đĩa (`1 <= start <= end <= total_lines`).
- `attack_scenario`: bắt buộc đủ `attacker_profile`, `entry_point`, `preconditions[] (>= 1)`, `attack_steps[] (>= 2 bước gắn luồng kiến trúc/nghiệp vụ)`, `broken_control` (tùy chọn `blast_chain`).
- **Tách phạm vi quét H4 (Anti-Weaponization & Rule #20):**
  - Trên `evidence[].excerpt` (code trích từ repo): **chỉ quét Rule #20 (secret/PII masking)** — không chạy `WEAPONIZATION_PATTERNS` để tránh báo nhầm SQL hợp lệ (`UNION ALL SELECT`) hoặc lệnh `curl` có sẵn trong repo.
  - Trên nội dung do agent sinh (`title`, `attack_scenario.*`, `impact.*`, văn bản phân tích trong Markdown ngoài code-block trích dẫn): quét **cả Rule #20 lẫn `WEAPONIZATION_PATTERNS`** (chặn tool tấn công, lệnh HTTP attack sống, chuỗi phá ngữ cảnh SQLi `' ... UNION SELECT`, tên script exploit).

### 2.2 Đầu ra của `/review_security` (`remediation_<suffix>.json`)
```json
{
  "schema_version": "1.0",
  "suffix": "wallet_transfer_20261130",
  "source_findings_file": "findings_wallet_transfer_20261130.json",
  "mode": "propose_only",
  "remediations": [
    {
      "finding_id": "FSEC-001",
      "triage": "Confirmed",
      "triage_evidence": [
        { "ref": "internal/repo/wallet.go:84-96", "note": "UPDATE thiếu điều kiện WHERE balance >= ? và không có idempotency unique key" }
      ],
      "fix_layer": "db_constraint_and_transaction_lock",
      "root_cause_fix": "Thực hiện debit atomic trong 1 transaction: UPDATE wallets SET balance = balance - $1 WHERE id = $2 AND balance >= $1 kết hợp UNIQUE(idempotency_key) trên bảng ledger_entries.",
      "interim_mitigation": "Bật per-account distributed lock ngắn hạn ở tầng service trong lúc chờ migration unique constraint.",
      "minimal_patch": {
        "format": "pseudocode",
        "target_files": ["internal/repo/wallet.go", "migrations/add_ledger_idem_idx.sql"],
        "snippet": "UPDATE wallets SET balance = balance - $1 WHERE id = $2 AND balance >= $1 RETURNING balance"
      },
      "blast_radius": {
        "backward_compatible": true,
        "client_behavior_change": "none",
        "deadlock_risk": "Thấp — khóa 1 hàng duy nhất; với chuyển khoản 2 ví phải lock theo thứ tự account_id tăng dần.",
        "latency_impact": "Tăng nhẹ contention trên cùng 1 hot wallet; không ảnh hưởng ví khác.",
        "background_jobs_impact": "Worker retry gặp duplicate idempotency_key sẽ trả kết quả idempotent thay vì tạo bút toán mới."
      },
      "verification_gate": [
        {
          "type": "integration",
          "name": "TestConcurrentDebitPreventsDoubleSpend",
          "assertion": "10 goroutine cùng debit 60 từ ví có số dư 100 → đúng 1 giao dịch thành công, 9 giao dịch trả ErrInsufficientFunds, số dư cuối = 40 và tổng ledger = 60."
        },
        {
          "type": "unit",
          "name": "TestDuplicateIdempotencyKeyNoDoubleLedger",
          "assertion": "Gửi lại cùng idempotency_key 2 lần → chỉ ghi đúng 1 bút toán, số dư không bị trừ lần 2."
        }
      ]
    }
  ]
}
```
**Luật cứng (`validate-review`):**
- **Commit Pin (`head_sha`):** Khi `--repo` là git repo và `findings_*.json` có `head_sha != "NO_GIT"`, `validate-review` đối chiếu với `git -C <repo> rev-parse HEAD`; nếu lệch commit → FAIL (tránh đối chiếu sai số dòng âm thầm; chỉ bỏ qua khi truyền rõ `--allow-sha-drift`).
- **Scope Lock (1-to-1 Parity & Mảng rỗng `[]`):** tập `finding_id` trong `remediation_*.json` phải **bằng tuyệt đối** tập `finding_id` trong `findings_*.json` (kể cả khi cả hai đều rỗng `[]` → PASS sạch; thiếu ID → FAIL; tự thêm ID ngoài phạm vi → FAIL).
- `triage`: `Confirmed | False Positive`.
  - **Quy tắc `HYPOTHESIS → False Positive`:** nếu một mục có `status: "HYPOTHESIS"` từ `attack_security` được kiểm chứng là an toàn ở bước review (có chốt chặn ở gateway/middleware/DB), đặt `triage: "False Positive"` và bắt buộc `triage_evidence[]` có `>= 1` `ref` (dòng đơn `path:line` hoặc khoảng `path:start-end`) tồn tại trên đĩa chứng minh chốt chặn đó.
  - Nếu `Confirmed`: bắt buộc đủ `fix_layer`, `root_cause_fix`, `minimal_patch.snippet`, **`blast_radius` đủ đúng 5 key bắt buộc** (`backward_compatible`, `client_behavior_change`, `deadlock_risk`, `latency_impact`, `background_jobs_impact`), và `verification_gate[]` (`>= 1` kịch bản unit/integration test).
- **Quét H4 cho review:** `triage_evidence` chỉ quét Rule #20; các trường do agent sinh (`root_cause_fix`, `interim_mitigation`, `minimal_patch.snippet`, văn bản Markdown) quét cả Rule #20 lẫn `WEAPONIZATION_PATTERNS`.

---

## 3. Pipeline Chi tiết 2 Skill

### 3.1 `/attack_security` (`skills/attack_security/SKILL.md`) — Read-Only, Report-Only
| Bước | Công cụ / Ai | Token | Đầu ra |
| :--- | :--- | :---: | :--- |
| **A0 SURFACE** | `python3 $T/security_audit/surface_scan.py --repo <r> --out <ws>/surface_<s>.json [--manifest <m>]` | 0 | Danh mục candidate entrypoints, webhooks, workers/consumers, money-path files, secret/config touchpoints (đã mask) |
| **A1 BOUNDARY** | Brain (Read-Only) | model | Bản đồ bề mặt tấn công & ranh giới tin cậy (External API / Partner Webhook / Internal Admin / Async Queue / DB Sinks) |
| **A2 FLOW TRACE** | Brain (Read-Only) | model | Truy vết luồng tiền & trạng thái từ input → validation → tính số dư/hạn mức → DB transaction/ledger |
| **A3 3-PILLAR AUDIT** | Brain (Read-Only) | model | Đối chiếu `rules/security/fintech_attack_checklist.md` + `rules/review/base/security.md` + `rules/review/packs/fintech.md` trên 3 nhóm: (1) Transaction Integrity & Concurrency, (2) AuthN/AuthZ & Trust Boundary, (3) Sensitive Data & Secrets |
| **A4 HANDOFF CHECK** | `python3 $T/security_audit/handoff_check.py validate-attack --findings <ws>/findings_<s>.json --report <ws>/attack_report_<s>.md --repo <r>` | 0 | Kiểm định schema, REF trên đĩa, chặn secret/PII & anti-weaponization, khớp ID trong Markdown |
| **A5 GATE** | `laya_gate.py run --stage dg3 --workspace <ws> --claims <claims.json>` | 0 | Kiểm chứng thực chứng từng finding `Critical/High` kèm `control_true`/`control_false` |
| **A6 REPORT** | Brain | model | `attack_report_<s>.md` + `findings_<s>.json` + append `DONE attack_security` vào `05_progress_<s>.md` |

### 3.2 `/review_security` (`skills/review_security/SKILL.md`) — Propose-Only, FINDING-ID Scoped
| Bước | Công cụ / Ai | Token | Đầu ra |
| :--- | :--- | :---: | :--- |
| **R0 INTAKE** | `python3 $T/security_audit/handoff_check.py validate-attack --findings <f> --repo <r>` | 0 | Xác nhận tệp `findings_<s>.json` hợp lệ & khoá chặt danh sách `FINDING-ID` được phép xử lý |
| **R1 TRIAGE** | Brain (Read-Only) | model | Xác thực chéo từng `FINDING-ID` với gateway, middleware, auth guard, DB schema/constraint để chốt `Confirmed` hoặc `False Positive` (kèm `REF:`) |
| **R2 REMEDIATION** | Brain (Propose-Only) | model | Chọn tầng sửa gốc rễ bền vững nhất (`db_constraint`, `transaction_lock`, `middleware`, `service_domain`, `logger_central`, `secret_store`), kèm `interim_mitigation` nếu cần và `minimal_patch` (diff/pseudocode) |
| **R3 BLAST RADIUS & VERIFY** | Brain | model | Đánh giá deadlock, độ trễ, tương thích ngược API/DB, ảnh hưởng worker/consumer; thiết kế `Verification Gate` (unit/integration test) |
| **R4 HANDOFF CHECK** | `python3 $T/security_audit/handoff_check.py validate-review --findings <f> --remediation <ws>/remediation_<s>.json --report <ws>/security_review_<s>.md --repo <r>` | 0 | Kiểm định 100% parity `FINDING-ID` (không thiếu, không thừa), đủ `REF`, `blast_radius`, `verification_gate`, mask secret |
| **R5 GATE** | `laya_gate.py run --stage dg12` (hoặc `dg3`) | 0 | Kiểm chứng bằng chứng triage & tính đúng đắn bản vá đề xuất |
| **R6 REPORT & WAIT APPROVE** | Brain | model | `security_review_<s>.md` + `remediation_<s>.json`; dừng chờ User `APPROVE` trước khi bàn giao `muscle-execute` sửa code thật |

---

## 4. Code Demo (Khớp 1-1 thiết kế S4 — Lesson L029)

### 4.1 `tooling/security_audit/common.py` (Lõi dùng chung — 0 hardcode dự án)
```python
"""common.py — shared constants, Rule #20 masking, anti-weaponization, and disk REF verifier."""
from __future__ import annotations
import json, re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

AGENT_ROOT = Path(__file__).resolve().parents[2]
FINTECH_PACK_MD = AGENT_ROOT / "rules" / "review" / "packs" / "fintech.md"

FINDING_ID_RE = re.compile(r"^FSEC-\d{3,}$")
REF_RE = re.compile(r"^(.+?):(\d+)(?:-(\d+))?$")
VALID_SEVERITIES = ("Critical", "High", "Medium", "Low")
VALID_CATEGORIES = ("transaction_integrity", "authn_authz_boundary", "sensitive_data_secrets")
VALID_STATUSES = ("VERIFIED", "HYPOTHESIS")
VALID_TRIAGES = ("Confirmed", "False Positive")
BLAST_RADIUS_REQUIRED_KEYS = (
    "backward_compatible",
    "client_behavior_change",
    "deadlock_risk",
    "latency_impact",
    "background_jobs_impact",
)
HEAD_SHA_RE = re.compile(r"^(?:[0-9a-f]{7,40}|NO_GIT)$", re.I)

SECRET_DETECT_PATTERNS = [
    re.compile(r"AKIA[0-9A-Z]{16}"),
    re.compile(r"sk-[A-Za-z0-9]{20,}"),
    re.compile(r"ghp_[A-Za-z0-9]{30,}"),
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"(?:mongodb|postgres|postgresql|mysql|redis|amqp)://[^*\s:/]+:[^*\s@]+@", re.I),
    re.compile(r"\bBearer\s+[A-Za-z0-9._\-]{20,}", re.I),
    re.compile(r"\b(?:\d[ -]?){13,19}\b"),
]

# Chặn vũ khí hóa trên văn bản do agent sinh (KHÔNG chạy lên evidence[].excerpt trích từ repo)
# Siết regex SQLi phải kèm dấu hiệu phá chuỗi/comment injection — không bắn nhầm SQL UNION ALL SELECT hợp lệ
WEAPONIZATION_PATTERNS = [
    (re.compile(r"\b(?:sqlmap|hydra|metasploit|msfconsole|nikto|nuclei)\b", re.I), "offensive_tool_ref"),
    (re.compile(r"(?:curl|wget)\s+[^\n]*-(?:X|d|--data)\s+[^\n]*(?:http|https)://", re.I), "live_http_attack_cmd"),
    (re.compile(r"(?:'\s*(?:/\*.*?\*/\s*)?OR\s+['\"]?\d+['\"]?\s*=\s*['\"]?\d+|'\s*(?:/\*.*?\*/\s*)?UNION\s+(?:ALL\s+)?SELECT|'\s*;\s*DROP\s+TABLE)", re.I), "raw_sqli_payload"),
    (re.compile(r"\b(?:exploit\.py|pwn\.py|attack_script\.sh)\b", re.I), "exploit_script_ref"),
]

def verify_ref_on_disk(ref: str, repo_root: Optional[Path]) -> Tuple[bool, str]:
    m = REF_RE.match((ref or "").strip())
    if not m:
        return False, f"REF sai định dạng '<path>:<line>' hoặc '<path>:<start>-<end>': {ref!r}"
    raw_path, start, end = m.group(1), int(m.group(2)), int(m.group(3) or m.group(2))
    if start < 1 or end < start:
        return False, f"Khoảng dòng không hợp lệ ({start}-{end}) trong {ref!r}"
    if repo_root is None:
        return True, ""
    p = Path(raw_path) if Path(raw_path).is_absolute() else (repo_root / raw_path)
    if not p.is_file():
        return False, f"File không tồn tại trên đĩa: {raw_path}"
    total = len(p.read_text(encoding="utf-8", errors="ignore").splitlines())
    if end > total:
        return False, f"Dòng kết thúc {end} vượt quá tổng số dòng ({total}) của {raw_path}"
    return True, ""
```

### 4.2 `tooling/security_audit/surface_scan.py` (Step A0 — Read-Only, 0 LLM token)
```python
# Usage: surface_scan.py --repo <path> --out <surface.json> [--manifest <.agent-project.json>]
# 1. Ghi nhận head_sha (`git -C <repo> rev-parse HEAD` hoặc "NO_GIT") để neo commit sang findings_<suffix>.json.
# 2. Đọc money_path_keywords mặc định từ rules/review/packs/fintech.md + override từ manifest.security/review.
# 3. Duyệt cây thư mục bỏ qua .git, node_modules, vendor, dist, build, __pycache__, test fixtures.
# 4. Phân loại tệp nguồn (Go/TS/JS/Python/Java/SQL/YAML/JSON) thành 5 bucket rõ ràng:
#    - http_entrypoints (HTTP router/handler/controller annotations & route registrations)
#    - webhooks_callbacks (webhook/callback/ipn/notify endpoints & signature verification hooks)
#    - async_workers_consumers (Kafka: sarama/confluent/kafkajs/aiokafka/ConsumeClaim;
#                               NATS/JetStream: JetStream/QueueSubscribe/js.Consume;
#                               RabbitMQ/SQS; cron/scheduler: robfig/cron, node-cron, celery, @Scheduled;
#                               SQL triggers & migrations: CREATE TRIGGER, ALTER TABLE, migrations/*.sql)
#    - money_and_state_sinks (file chạm money_path_keywords + DB write/tx/ledger ops)
#    - sensitive_config_touchpoints (config/logger/secret env refs — luôn mask value trước khi xuất)
# 5. Chỉ ghi file JSON mới (từ chối ghi đè nếu out nằm trong memory/ và đã tồn tại — Rule #17).
```

### 4.3 `tooling/security_audit/handoff_check.py` (Steps A4 & R4 — 0 LLM token)
```python
# Usage:
#   handoff_check.py validate-attack --findings <findings.json> [--report <attack_report.md>] [--repo <path>]
#   handoff_check.py validate-review --findings <findings.json> --remediation <remediation.json> \
#                                    [--report <security_review.md>] [--repo <path>] [--allow-sha-drift]
def validate_attack(data: Dict[str, Any], repo_root: Optional[Path], report_text: Optional[str]) -> Dict[str, Any]:
    errors: List[Dict[str, str]] = []
    # H0: head_sha hợp lệ (HEAD_SHA_RE); findings là list (cho phép mảng rỗng [])
    # H1: Unique FINDING-ID (^FSEC-\d{3,}$)
    # H2: severity/category/status hợp lệ; status=HYPOTHESIS không được đặt severity=Critical
    # H3: evidence[] >= 1 có REF khớp file:line (đơn hoặc khoảng) trên đĩa + call_flow[] >= 1
    #     + attack_scenario đủ (attacker_profile, entry_point, preconditions>=1, attack_steps>=2, broken_control) + impact
    # H4: Tách phạm vi quét:
    #     - evidence[].excerpt -> CHỈ quét SECRET_DETECT_PATTERNS (Rule #20)
    #     - agent-generated fields (title, attack_scenario.*, impact.*) & Markdown prose (đã bỏ fenced code block trích dẫn)
    #       -> quét CẢ SECRET_DETECT_PATTERNS lẫn WEAPONIZATION_PATTERNS
    # H5: Nếu có report_text -> mọi FINDING-ID trong JSON phải xuất hiện trong Markdown report
    return {"mode": "validate-attack", "finding_count": len(findings), "errors": errors, "pass": not errors}

def validate_review(attack_data: Dict[str, Any], review_data: Dict[str, Any],
                    repo_root: Optional[Path], report_text: Optional[str],
                    allow_sha_drift: bool = False) -> Dict[str, Any]:
    errors: List[Dict[str, str]] = []
    # R0: Đối chiếu attack_data["head_sha"] với git rev-parse HEAD hiện tại của repo (nếu khác & !allow_sha_drift -> FAIL)
    # R1: Strict 1-to-1 FINDING-ID parity (missing_ids == empty AND extra_ids == empty; hỗ trợ sạch mảng rỗng [])
    # R2: triage in ("Confirmed", "False Positive")
    # R3: False Positive (gồm cả HYPOTHESIS đã xác minh an toàn) -> bắt buộc triage_evidence[] >= 1 có REF hợp lệ trên đĩa
    # R4: Confirmed -> bắt buộc fix_layer, root_cause_fix, minimal_patch.snippet,
    #                  blast_radius đủ 5 key (BLAST_RADIUS_REQUIRED_KEYS),
    #                  verification_gate[] >= 1 (type, name, assertion)
    # R5: Tách phạm vi quét H4 (triage_evidence chỉ Rule #20; agent fields + Markdown prose quét cả Rule #20 & WEAPONIZATION)
    #     + Markdown report parity cho mọi FINDING-ID
    return {"mode": "validate-review", "finding_count": len(attack_ids), "errors": errors, "pass": not errors}
```

### 4.3A Mẫu Báo cáo Kịch bản Tấn công (`tooling/security_audit/attack_report_template.md`)
```markdown
# Fintech Security Attack Audit Report — `<suffix>`
- **Repo:** `<repo>` | **Commit (`head_sha`):** `<sha>` | **Mode:** Read-Only, Report-Only (Cấm mã khai thác)
- **Handoff JSON:** `findings_<suffix>.json` | **Surface Scan:** `surface_<suffix>.json`

## 1. Tóm tắt Rủi ro & Phân bổ Severity
| Critical | High | Medium | Low | Tổng `FINDING-ID` |
| :---: | :---: | :---: | :---: | :---: |

## 2. Bản đồ Bề mặt & Chuỗi Kịch bản Tấn công (Attack Paths & Chaining)
| Attack Path | Điểm vào (Entrypoint) | Chuỗi `FINDING-ID` | Tài sản mục tiêu | Tác động tối đa |
| :--- | :--- | :--- | :--- | :--- |
| AP-01 | `POST /v1/transfers` | `FSEC-001` (hoặc `FSEC-002 → FSEC-001`) | Số dư ví & sổ cái | Chi tiêu kép / âm số dư |

## 3. Danh sách Chi tiết Kịch bản Tấn công theo `FINDING-ID`
### `[Critical]` `FSEC-001` — <Tiêu đề lỗ hổng> (`VERIFIED | HYPOTHESIS`)
- **Nhóm rủi ro Fintech:** `transaction_integrity | authn_authz_boundary | sensitive_data_secrets` | **Rules:** `FSEC-TXN-01, F-LOG-04`
- **Vị trí (`REF`):** `<path>:<start>-<end>` (hoặc `<path>:<line>`)
- **Luồng gọi hàm (`call_flow`):** `Entrypoint → Service → Repository/Sink`
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** `<attacker_profile>`
  - **Điểm vào:** `<entry_point>`
  - **Điều kiện tiên quyết:** ...
  - **Chuỗi bước tấn công:**
    1. Bước 1 (Tiếp cận bề mặt): ...
    2. Bước 2 (Điểm gãy trong code `file:line`): ...
    3. Bước 3 (Khai thác trạng thái / vượt chốt chặn): ...
    4. Bước 4 (Kết quả mục tiêu): ...
  - **Chốt chặn bị thiếu/gãy:** `<broken_control>`
  - **Khả năng chuỗi hóa (`blast_chain`):** ...
- **Tác động:** Tài chính: ... | Vận hành: ...
- **Trích dẫn bằng chứng (Read-Only):** `<code excerpt từ file:line>`
```

### 4.4 Frontmatter của 2 Skill & Dòng đăng ký `OPERATOR_MAP.md`
```yaml
# skills/attack_security/SKILL.md
---
name: attack_security
description: >-
  Read-Only adversarial Fintech security audit skill (Report-Only). Maps attack surfaces
  and trust boundaries, traces money/state flows, audits Transaction Integrity, AuthN/AuthZ,
  and Sensitive Data/Secrets with mandatory file:line evidence, and outputs FINDING-ID
  handoff artifacts (findings_*.json + attack_report_*.md) without generating exploit code.
---

# skills/review_security/SKILL.md
---
name: review_security
description: >-
  Propose-Only Fintech security remediation skill consuming FINDING-ID reports from
  attack_security. Performs False-Positive triage against gateway/middleware/DB controls,
  designs minimal root-cause fixes with blast-radius analysis and Verification Gate tests,
  and validates 100% FINDING-ID parity via handoff_check.py before awaiting User APPROVE.
---
```
**2 dòng thêm vào `OPERATOR_MAP.md` (~540 UTF-8 bytes → tổng always-on ~22,573 / 24,000 bytes):**
```markdown
| `attack_security` | Security Auditor | `Audit` / `S2` | Kiểm toán bảo mật mã nguồn Fintech theo góc nhìn đối kháng (Read-Only, Report-Only, cấm mã khai thác): A0 `surface_scan.py` → luồng tiền/đồng thời/phân quyền/PII → `handoff_check.py` → xuất `FINDING-ID` (`findings_*.json` + `attack_report_*.md`). |
| `review_security` | Security Engineer | `S3` / Remediation | Nhận danh sách `FINDING-ID` từ `attack_security` (Propose-Only, bám sát phạm vi): triage False Positive → thiết kế bản vá gốc rễ + Blast Radius + Verification Gate → `handoff_check.py` → `security_review_*.md` & `remediation_*.json`. |
```

---

## 5. Blast-Radius & Kế hoạch Kiểm chứng (S4/S5)
- **Blast-radius:** Không chạm code dự án con (`data-hub`, ...), không sửa các skill hay tool hiện có (`diff-review`, `brd-jira-review`, `security-agent`, `agy_guard.py`, `harness2_engine.py`). Chỉ sửa tối thiểu `OPERATOR_MAP.md` (+2 dòng) và `workflows/README.md` (+2 dòng).
- **Kế hoạch kiểm chứng ở S4 (chạy qua `tooling/evidence_run.py` lấy `EV-...`):**
  1. `python3 -m unittest tooling/tests/test_security_audit.py -v` (kiểm thử offline `surface_scan.py` gồm HTTP/webhook/Kafka/NATS/cron/SQL trigger; `handoff_check.py` gồm positive/negative cases: mảng rỗng `[]`, `head_sha` lệch commit, REF dòng đơn `path:line` & khoảng `path:start-end`, SQL hợp lệ `UNION ALL SELECT` trong `evidence[].excerpt` không báo nhầm, chặn exploit/SQLi trong `attack_scenario`, bắt buộc cấu trúc `attack_scenario`, `blast_radius` đủ 5 key, `HYPOTHESIS → False Positive` kèm REF, scope drift thừa/thiếu `FINDING-ID`, Confirmed thiếu `Verification Gate`).
  2. `python3 tooling/orchestrator/harness2_engine.py validate-surface` (xác nhận `VALIDATED`, `always_on_utf8_bytes <= 24000`, `errors: []`).
  3. Chạy CLI thực tế `surface_scan.py` và `handoff_check.py` trên fixture Fintech và đối chiếu JSON output.
  4. Chạy `laya_gate.py run --stage dg3` và `verify_governance.py --workspace skill-fintech-security-pair-2026-11-30 --suffix fintech_security_skills`.
