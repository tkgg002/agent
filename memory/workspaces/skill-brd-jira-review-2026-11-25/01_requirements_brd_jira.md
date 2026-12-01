# 01. Requirements — `skill-brd-jira-review-2026-11-25`

tier: T1
- **suffix:** `brd_jira`
- **Ngày:** 2026-11-25 | **Agent:** Claude Sonnet 5.5

## Yêu cầu của User (nguyên văn)
"thêm skill review & audit & systematize brd từ jira"

## Phạm vi
- R1: Skill mới `agent/skills/brd-jira-review/SKILL.md` — 3 chế độ: **REVIEW** (chất lượng từng ticket), **AUDIT** (đối soát chéo ticket/changelog/comment), **SYSTEMATIZE** (hợp nhất thành BRD chuẩn có ID + traceability).
- R2: Tooling 0-LLM-token tại `agent/tooling/brd_review/`: `fetch_jira.py` (B0), `lint.py` (B1), `trace_check.py` (B4 kiểm BRD đã hệ thống hoá).
- R3: Luật `agent/rules/brd/base.md` + `lint_rules.json` (dữ liệu, không hardcode trong code — ADR-07).
- R4: Đăng ký `OPERATOR_MAP.md`, `workflows/README.md`.
- R5: Unit test `tooling/tests/test_brd_review.py` chạy offline (fixture JSON, không gọi mạng).

## Ràng buộc Thực thi
- Propose-Only: skill chỉ đọc Jira, KHÔNG ghi ngược (comment/transition) khi chưa có `APPROVE`.
- Rule #20: token chỉ từ env, không ghi vào file; mask secret/PII trong snapshot.
- Rule #17: script không ghi đè file đã có trong `memory/`.
- ADR-07: không hardcode tên dự án/field custom; field AC lấy từ `--ac-field` hoặc `.agent-project.json` khoá `brd`.
- L001: đã kiểm tên skill/thư mục chưa tồn tại.

## Definition of Done
- Test mới + test cũ của `tooling` pass qua `evidence_run.py` (EV-...).
- `verify_governance.py --workspace skill-brd-jira-review-2026-11-25` PASSED.
