# 01. Requirements — `agent-workflow-latency-2026-11-18`

tier: T2
- **suffix:** `wf_latency`
- **Ngày:** 2026-11-18 | **Agent:** Claude Opus 5.5

## Yêu cầu User
1. Điều tra vì sao 1 phiên làm việc theo core `/agent` (S0→S6) mất ~30 phút — tìm điểm nghẽn trong core workflow (hooks, tooling, quy trình).
2. APPROVE fix `active_ws()` trong `hooks/agy/agy_guard.py:407-415` (bắt nhầm tên workspace từ chuỗi lệnh `find -not -path '*/memory/workspaces/*'` → H7 chặn nhầm 3 lần).

## Ràng buộc Thực thi
- Không suy diễn: mọi kết luận dựa trên số đo thật (timestamp transcript, thời gian chạy hook/tool).
- Rule #19: restore-point `.bak` trước khi sửa `agy_guard.py`.
- Rule #13: phần (1) Propose-Only — chỉ đề xuất, chưa sửa ngoài `active_ws`.
- Test hook hiện có tại `hooks/agy/tests` phải pass.

## Definition of Done
- Bảng phân rã thời gian 1 phiên thật (LLM vs tool vs hook vs gate), chỉ ra top nguyên nhân kèm số đo + `file:line`.
- `active_ws` không còn nhận tên workspace không tồn tại; test pass (EV-).
