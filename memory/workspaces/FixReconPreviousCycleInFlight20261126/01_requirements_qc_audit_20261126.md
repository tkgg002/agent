---
tier: T2
project: data-hub
suffix: qc_audit_20261126
parent_suffix: recon_in_flight
created_at: 2026-11-26T13:51:00+07:00
status: APPROVED
---

# 01. Requirements — QC Audit gắt gao & Đề xuất khắc phục bổ sung (`qc_audit_20261126`)

## 1. Yêu cầu gốc từ User
> Audit lại "quá trình" vừa thực hiện, sử dụng tư duy phản biện cho các task đã làm, các file đã update, từng dòng update.
> Kiểm tra xem có sai & thiếu gì so với logic tài liệu ở plan vừa thực hiện. Luôn tuân theo architecture, core systems và design pattern của hệ thống.
> Kiểm tra xem có suy diễn, báo cáo láo không.
> Áp dụng Vòng Lặp Phản Tỉnh & Khắc Phục (Self-Improvement Loop).
> Chạy 1 tiến trình QC gắt gao.
> Lưu toàn bộ vào file `audit_report_*.md` trong workspace của task.

## 2. Phạm vi & Ràng buộc (Propose-Only)
- 100% Read-Only đối với source code (`L035`, `G2`): không sửa mã nguồn trước khi User `APPROVE`.
- Đối chiếu từng dòng diff với `09_tasks_solution_recon_in_flight.md`, kiến trúc `CP-5`, `INV-1`, `INV-2`, và các bài học `L022`, `L028`, `L051`, `L067`, `L069`, `L073`, `L074`, `L075`, `L077`.
- Kiểm toán trung thực chống suy diễn/báo cáo quá mức trên `audit_report_recon_in_flight.md` và phản hồi trước.
- Xác minh các phát hiện qua `laya_gate.py run --stage dg3` và lưu toàn bộ vào `audit_report_qc_audit_20261126.md` kèm đề xuất sửa trong `09_tasks_solution_qc_audit_20261126.md`.
