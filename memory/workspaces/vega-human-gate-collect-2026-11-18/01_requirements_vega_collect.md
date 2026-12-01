---
tier: T2
suffix: vega_collect
---
# 01. Requirements — thu thập HUMAN_GATE tự động cho Vega (vega_collect)
- Ngày 2026-11-18 | Agent: Claude Sonnet 5.5
## Yêu cầu của User
- "Làm F5 (thu thập HUMAN_GATE tự động từ FLAG đã resolve, 04_decisions, audit) và dựng gold mới => lên cơ chế thu thập tự động."
- Ghi chú: User hỏi vì sao cần đổi `--workers` 3→1 khi đã có Vega + timeout 3s rồi sang Laya. Đo lại: không cần (xem 09).
## Bằng chứng nền (VERIFIED, đo 2026-11-18)
- human_gate_feedback.jsonl hiện 571 dòng; c_req_check/dg0_dg1_routing chỉ 29 mẫu train (19 false / 10 true); verdict 399 (UNSUPPORTED chỉ 8).
- 181 file claims có 536 dòng control_*: 397 đã có, 51 trong gold, 88 MỚI (28 true, 60 false).
- 1160 FLAG đã resolve (claim/target/solution) trong 06_laya_summary_*.json; 1508 mốc resolve trong 04_decisions_*.md.
- 242 workspace có 09_tasks_solution; 122 có dòng User APPROVE trong 05_progress; 11 có REQUEST_CHANGES.
- Audit verdict đọc được chỉ 11/166 audit_report -> quá ít, không dùng làm nguồn.
## Ràng buộc
- Chỉ đọc nguồn trong agent/memory; không sửa. Không ghi secret. Dry-run mặc định. Không git commit/push.
- Gold không được lẫn vào train (giữ theo state_key).
## DoD
- Collector dry-run in số mẫu mới theo nguồn; --apply gửi feedback + fit; job 12:15 chạy collect + fit; lấy mẫu kiểm tay nhãn FLAG-resolved trước khi tin.
