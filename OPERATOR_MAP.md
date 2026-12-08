# Operator Map — Antigravity Skills (`agent/skills/`)

Bản đồ điều phối **15 Skills** (`.agents/skills.json`) theo **Master Workflow `S0 → S6`**.

## 1. Bảng Điều phối 15 Skills (`agent/skills/<name>/SKILL.md`)

| Skill | Role | Chặng | Chức năng cốt lõi |
| :--- | :--- | :---: | :--- |
| `brain-delegate` | Brain | `S0–S3` | Tier `T0–T3`, workspace, `09_tasks_solution`, `DG0–DG2`, chờ `APPROVE`. |
| `muscle-execute` | Muscle | `S4–S5` | Code sau `APPROVE`, `evidence_run.py`, đạt `DoD G1–G8`. |
| `laya-router` | QA/Brain | `S2,S3,S5` | Vận hành `tooling/laya_gate.py` (Mode A/B + controls) tại `DG0–DG3`. |
| `audit-propose-only` | Brain/QA | `S2,S5` | Audit Read-Only/Propose-Only kèm `REF: path:line` + `DG3`. |
| `debug-agent` | Debugger | `S2,S4` | Root Cause thực chứng (`Red → Green`), đối chứng `laya_gate.py`. |
| `qa-agent` | QA | `S5` | Adversarial Review, `DoD G1–G8`, `mutation_gate.py`, `audit_report`, `DG3`. |
| `security-agent` | Security | `S3,S5` | Quét Secret/PII, API/DB/Auth, PentAGI bridge trước khi đóng task. |
| `workspace-docs` | Core | `S1–S6` | Mandatory Doc Registry `00–14` theo `T0–T3`, bảo vệ append-only. |
| `context-manager` | Context | `S0,S6` | Chuẩn hóa bài học vào `lessons.md` + `tooling/build_lessons_index.py`. |
| `session-wrapup` | Core | `S6` | Hoàn tất báo cáo, `DONE` vào `05_progress`, `tooling/verify_governance.py`. |
| `diff-review` | QA/Brain | `S5`/Audit | Review `git diff` 4 lens, luật 3 lớp, 0-token (`scope.py`/`chunker.py`/`coverage_check.py`), `DG3`. |
| `brd-jira-review` | BA/QA | `S1–S3`/Audit | Audit & hệ thống hoá BRD Jira Read-Only (`fetch_jira.py` → `lint.py` → `trace_check.py` → `DG3`). |
| `reverse-engineer-anything` | REA | `S2` | Chỉ cho artifact không có source (binary/APK/bundle) tạo `REF:` cho Clean-Room Spec. |
| `attack_security` | Sec Audit | Audit/`S2` | Kiểm toán Fintech đối kháng Read-Only (`surface_scan.py` → `handoff_check.py` → `FINDING-ID`). |
| `review_security` | Sec Fix | `S3`/Fix | Triage FP + bản vá + 5 trục Blast Radius từ `FINDING-ID` (`handoff_check.py`, Propose-Only). |

## 2. Hạ tầng Kiểm soát Tự động (Hooks & Tooling)

| Thành phần | Đường dẫn | Vai trò |
| :--- | :--- | :--- |
| **Lifecycle Hooks** | `hooks/agy/agy_guard.py`, `hooks/claude/claude_hook_adapter.py` | 7 chốt chặn `H1–H7` trên Antigravity & Claude Code. |
| **Decision Gate** | `tooling/laya_gate.py` | VegaML `:8222` (primary) / Laya `:8200` (fallback) có controls. |
| **Evidence & Mutant** | `tooling/evidence_run.py`, `tooling/mutation_gate.py`, `tooling/close_task.py` | Biên lai `EV-*` (SHA-256), 3-Mutant Gate, đóng phiên S5/S6. |
| **Lessons & Linter** | `tooling/build_lessons_index.py`, `tooling/verify_governance.py` | Chỉ mục 3 tầng + `tripwires.json`, kiểm định quy trình `T0–T3`. |
| **Harness² Engine** | `tooling/orchestrator/harness2_engine.py` | `validate-surface`, Clean-Room preflight, đệ quy `Propose–Probe–Compose`. |
| **Project Manifest** | `<project-root>/.agent-project.json` | Khai báo `checks`/`test`/`runtime_check`/`review` (ADR-07). |

> 96 workflow phẳng cũ lưu tại `agent/workflows/_archive/`.
