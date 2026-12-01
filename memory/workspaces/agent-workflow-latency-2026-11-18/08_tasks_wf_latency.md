# 08. Tasks — `agent-workflow-latency-2026-11-18` (suffix `wf_latency`)

| # | Task | Context | DoD | Trạng thái |
| :--- | :--- | :--- | :--- | :---: |
| 1 | Phân rã thời gian các phiên thật từ transcript.jsonl | `~/.gemini/antigravity/brain/*/.system_generated/logs` | bảng số đo | ☑ |
| 2 | Đo thời gian chạy hook `agy_guard.py` / `laya_gate.py` / `verify_governance.py` | `hooks/agy/agy_guard.py`, `tooling/` | số đo thật | ☑ |
| 3 | Fix `active_ws` (regex + kiểm tồn tại) + test | `agy_guard.py:407-415` | EV- pass | ☑ |
| 4 | Báo cáo + đề xuất tối ưu vào audit_report | workspace | audit_report_wf_latency.md | ☑ |
