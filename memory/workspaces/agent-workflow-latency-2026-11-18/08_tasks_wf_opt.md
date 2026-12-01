# 08. Tasks — suffix `wf_opt`

| # | Task | Context | DoD | Trạng thái |
| :--- | :--- | :--- | :--- | :---: |
| 1 | `is_src` chỉ nhận file thuộc repo có manifest | `agy_guard.py:278-282`, `component_for` | test | ☑ |
| 2 | `src_edits` bỏ tool call thất bại; H6 tiêm 1 lần/turn | `agy_guard.py:309-314`, `handle_post_invocation` | test | ☑ |
| 3 | BOOT_MSG ≤1.5KB | `agy_guard.py:127-143`, H1 | đo bytes | ☑ |
| 4 | H7 1 lần chặn gom checklist, không chặn turn chỉ-đọc | `handle_stop` | test | ☑ |
| 5 | `tooling/close_task.py` | tooling/ | test + chạy thật | ☑ |
| 6 | H4 APPROVE trong turn hiện tại + 09/DG1 sau đó | `agy_guard.py:1380-1410`, `user_approved` | test | ☑ |
