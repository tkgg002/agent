# 01. Requirements — `agent-workflow-latency-2026-11-18` (suffix `wf_opt`)

tier: T2
- **suffix:** `wf_opt`
- **Ngày:** 2026-11-18 | **Agent:** Claude Opus 5.5
- **Nguồn:** User `approve` (2026-11-18 13:52) cho đề xuất tối ưu 1–6 (audit_report_wf_latency.md mục D + trả lời chat).

## Yêu cầu (APPROVED)
1. H4/H6 chỉ coi là source các file nằm trong repo có `.agent-project.json` (bỏ ép gate cho script scratch ngoài repo).
2. H6 FINAL_AUDIT chỉ tiêm khi write source thành công, tối đa 1 lần/turn.
3. H1 BOOT rút gọn ≤ 1.5KB.
4. H7 gom mọi thiếu sót trong 1 lần chặn kèm checklist lệnh; không chặn turn chỉ-đọc.
5. Tooling `close_task.py` gộp evidence → DG3 → verify_governance → append DONE.
6. H4 chấp nhận APPROVE nằm trong user turn hiện tại khi 09 + DG1 PASS được tạo sau đó trong cùng turn (vẫn chặn khi chưa DG1 PASS).

## Ràng buộc Thực thi
- Giữ nguyên mọi cổng an toàn: H2 memory, H3 secret, H5 command guard, DG1 PASS trước sửa source, EV- receipts, DG3, audit_report.
- Rule #19: `.bak` trước khi sửa `agy_guard.py`. Simplicity First: sửa đúng hàm hiện có.
- Toàn bộ test `hooks/agy/tests` + `tests/` phải pass; thêm test cho từng điểm.
- ADR-07: không hardcode tên dự án/port vào core.
- Phát hiện thêm (S1): H5 chặn nhầm lệnh `cat > file <<EOF` khi nội dung heredoc chứa cụm từ lệnh bị cấm — ghi nhận, ngoài phạm vi 1–6.

## Definition of Done
- 6 điểm có code + test RED→GREEN (EV-), DG0/DG1/DG3 PASS, verify_governance PASSED.
- Đo lại kích thước text tiêm (H1) và hành vi H7/H4 bằng runtime thật.
