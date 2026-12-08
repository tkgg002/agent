# Agent Lifecycle Hooks (Antigravity `.agents/hooks.json` & Claude Code `.claude/settings.json`)

Hệ thống cưỡng chế quy trình tự động gồm 7 cổng (`H1` – `H7`) + `pre-subagent` được thực thi bởi bộ điều phối duy nhất tại [`agy/agy_guard.py`](./agy/agy_guard.py), hỗ trợ chéo Claude Code qua [`claude/claude_hook_adapter.py`](./claude/claude_hook_adapter.py), và kiểm thử tự động bởi các bộ test trong [`agy/tests/`](./agy/tests/) & [`claude/tests/`](./claude/tests/):

| Hook | Sự kiện Antigravity | Chức năng cưỡng chế |
|------|---------------------|---------------------|
| **H1 boot** | `PreInvocation` | Bơm nhắc nhở Boot `S0`, kiểm tra trạng thái VegaML (`:8222/health`, primary) & Laya (`:8200`, fallback), Harness² Surface và lọc Lesson Tripwires khớp prompt. |
| **H2 memory_guard** | `PreToolUse` (6 write/edit tools) | Chặn cứng (`deny`) `Overwrite: true` hoặc bỏ trống `Target` lên file đã tồn tại trong `agent/memory/`; bảo vệ các file append-only (`05_progress`, `04_decisions`, `lessons.md`, `governance_metrics.md`) và chuẩn Global Lesson Hygiene (`H2b`). |
| **H3 secret_guard** | `PreToolUse` (6 write/edit tools) | Chặn cứng (`deny`) nếu ghi chuỗi giống Secret/Token/URI có mật khẩu vào `agent/memory/`; yêu cầu xác nhận (`force_ask`) nếu ghi vào source code. |
| **H4 change_gate** | `PreToolUse` (6 write/edit tools + `invoke_subagent`/`send_message`) | Gồm `H4t` (Lesson Tripwires trên doc/demo/code), `H4c` (Claim-Evidence Linter `EV-*`), `H4a` (S1-trước-S3, trần 800 dòng, Clean-Room Spec), `H4b` (chống mock pollution, workspace/05_progress/`DG0`/`DG1`, Clean-Room isolation, User `APPROVE`, vòng tự vá S5→S3→S4) và `pre-subagent` (`G-04` Clean-Room Leak Guard). |
| **H5 command_guard** | `PreToolUse` (`run_command`) | Chặn cứng (`deny`) `git push` (Rule #15), `git reset --hard`, `git clean -f` (Rule #19), `rm -rf` vào `memory`/`.git` (Rule #17); `force_ask` với lệnh ghi trực tiếp vào DB (Rule #12). |
| **H6 fast_feedback** | `PostInvocation` | Tự động tìm `.agent-project.json` gần nhất của file vừa sửa, chạy `checks` (khi `h6_auto_checks` bật), theo dõi vòng lặp fail (`>=3` kích hoạt Escalation Mentor) và tiêm giao thức Final Adversarial Audit. |
| **H7 done_gate** | `Stop` | Chặn kết thúc phiên (`decision: "continue"`) nếu thiếu `INDEX.md` sync, thiếu `DG0/DG1/DG2/DG3`, vi phạm No Shadow Files, thiếu `git diff`/`audit_report_*.md` (6 phần)/biên lai `EV-*` tươi cho `test` & `runtime_check`, rò rỉ Clean-Room, hoặc `verify_governance.py` báo lỗi (tối đa 3 lần chặn/lượt). |

Các script shell cũ dành cho Claude Code được lưu trữ tại [`_archive_claude/`](./_archive_claude/).
