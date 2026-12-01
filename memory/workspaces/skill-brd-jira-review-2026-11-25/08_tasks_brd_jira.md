# 08. Tasks — `skill-brd-jira-review-2026-11-25` (suffix `brd_jira`)

| # | Task | Context | DoD | Trạng thái |
| :--- | :--- | :--- | :--- | :---: |
| 1 | `rules/brd/base.md` + `lint_rules.json` | khuôn `rules/review/base/*.md` | file tồn tại, mã `B-BRD-*` | ☐ |
| 2 | `tooling/brd_review/fetch_jira.py` (live + offline `--from-json`) | khuôn `tooling/diff_review/scope.py` | snapshot + `brd_source_*.md` có line range | ☐ |
| 3 | `tooling/brd_review/lint.py`, `trace_check.py`, templates | — | findings có `REF: path:l-l` | ☐ |
| 4 | `skills/brd-jira-review/SKILL.md` | khuôn `skills/diff-review/SKILL.md` | pipeline B0→B6 | ☐ |
| 5 | Đăng ký OPERATOR_MAP + workflows/README | — | có dòng mới | ☐ |
| 6 | `tests/test_brd_review.py` qua `evidence_run.py` | `tooling/tests/` | EV- exit 0 | ☐ |
