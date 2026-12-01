# 01. Requirements — `agent-workflow-latency-2026-11-18` (suffix `wf_gate_cal`)

tier: T2
- **suffix:** `wf_gate_cal`
- **Ngày:** 2026-11-18 | **Agent:** Gemini 4 Carbon
- **Chế độ hiện tại:** **Propose-Only (S1 → S3)** — điều tra gốc rễ & đề xuất 1 giải pháp tối ưu kèm Code Demo, chờ User `APPROVE`.

## Yêu cầu User
1. Làm rõ vì sao ở lượt trước (`wf_h5`, `wf_opt`) Decision Gate trả `trusted_rounds: []`, các claim `UNVALIDATED` trên cả VegaML (`:8222`) lẫn Laya (`:8200`) mà `gate` vẫn báo `PASS`.
2. Phản biện nhận định sai ở lượt trước ("đổ lỗi cho sức khỏe mô hình Vega/Laya") bằng bằng chứng vật lý `file:line` + log/raw JSON thật.
3. Đề xuất giải pháp triệt để (1 phương án duy nhất, Simplicity First, Minimal Impact).

## Ràng buộc Thực thi (từ Lessons)
- `L001` (Never Blame Decision Engines Before Auditing Sent Payloads): kiểm tra tải trọng thô trong `06_laya_raw_*.json` và dữ liệu huấn luyện `human_gate_feedback.jsonl` trước khi kết luận.
- `L014` (Strict Control Calibration): không cho phép tự động `PASS` khi mất hiệu chuẩn đối chứng (`trusted_rounds == []`).
- `G2` / Rule #13 (Propose-Only): tuyệt đối không sửa source code trước khi có `APPROVE` của User sau `09_tasks_solution_wf_gate_cal.md` + `DG1/DG2 PASS`.
- `ADR-07` (Agnostic Core): không hardcode tên dự án/port riêng lẻ vào `agent/tooling/`.

## Definition of Done (giai đoạn S3 Propose-Only)
- Ghi lesson chuẩn Global vào `lessons.md` + đồng bộ `INDEX.md` (Mid-Session Fix — Rule #5).
- Xác minh 100% nguyên nhân gốc bằng `file:line` và thực nghiệm read-only trên Laya/Vega.
- Lập `09_tasks_solution_wf_gate_cal.md` (1 phương án duy nhất ánh xạ 1-1 `F1..F4` + Code Demo), đạt `DG0` + `DG1/DG2 PASS` với `trusted_rounds` KHÔNG rỗng, trình User duyệt.
