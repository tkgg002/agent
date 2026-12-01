# 01. Requirements — `agent-workflow-latency-2026-11-18` (suffix `wf_h5`)

tier: T2
- **suffix:** `wf_h5`
- **Ngày:** 2026-11-18 | **Agent:** Claude Opus 5.5
- **Nguồn:** User `APPROVE fix H5` (2026-11-18 14:24).

## Yêu cầu
H5 (`handle_pre_command`) không được chặn nhầm khi lệnh bị cấm chỉ nằm trong THÂN heredoc được ghi ra file (`cat > f <<EOF`, `cat >> f`, `tee f`). Vẫn phải chặn: lệnh cấm ngoài heredoc, heredoc chảy vào trình thông dịch (`bash <<EOF`, `| sh`, `$(...)`, `>(...)`).

## Ràng buộc Thực thi
- Không nới cổng an toàn Rule #15/#17/#19 — mọi trường hợp nghi ngờ giữ hành vi chặn.
- Rule #19 `.bak` trước khi sửa `agy_guard.py`; test RED trên bản cũ trước khi sửa.
- Lesson áp dụng: "Hook suy ra ngữ cảnh từ chuỗi tự do phải xác minh" (2026-11-18).

## Definition of Done
- 5 ca trong bảng đề xuất có test, RED→GREEN (EV-), suite cũ xanh, DG0/DG1/DG3 PASS, verify_governance PASSED.
