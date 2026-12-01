# 08 — Tasks: diff_review_mr_input

| ID | Task | Context | Logs/Test | Definition of Done | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| T1 | Viết `tooling/diff_review/mr_resolve.py` | `scope.py:36-50` (die/git helper), `SKILL.md:58` (R0) | selftest + chạy thật MR 120 | JSON có source_branch, target_branch, head_sha, base_sha, title, description, state; exit code rõ | ✅ |
| T2 | Cập nhật `SKILL.md` (input, R0a, R3.0, R5, report) | `SKILL.md:22-29,58,72-76,83` | — | Mô tả đủ luồng `--mr` | ✅ |
| T3 | Mở rộng `selftest.sh` | `selftest.sh:51-69` | `bash selftest.sh` | Test parse URL + fallback git-only trên repo tạm, PASS không cần mạng | ✅ |
| T4 | Chạy thật trên MR 120 + evidence `EV-` | — | `evidence_run.py` | JSON thật hoặc báo rõ lý do UNAVAILABLE | ✅ |
