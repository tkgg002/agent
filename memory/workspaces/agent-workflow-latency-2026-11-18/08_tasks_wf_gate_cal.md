# 08. Tasks — suffix `wf_gate_cal`

| # | Task | Context (`file:line`) | Logs / Test | DoD | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :---: |
| 1 | Chuẩn hóa & kiểm chứng `evidence` cho cả `control_*` claims trong `laya_gate.py`; System-1 (`Vega`) -> System-2 (`Laya`) adjudication; chặn `gate="UNVALIDATED"` (`exit=2`) khi `trusted_rounds == []` | `agent/tooling/laya_gate.py:359-367, 449-515` | `tests/test_vega_primary_flywheel.py`, `laya_gate.py run` thật | Control có `file+lines` được nạp đủ code; `trusted_rounds=[]` không trả `PASS` | ☑ |
| 2 | Tách chế độ suy luận theo vòng (`mode=GATE_MODE` cho `r1`, `mode="engine"` cho `r2/r3`) trong `ask_round_mode_a`, giữ nguyên khóa `"verdict"` tương thích ngược | `agent/tooling/laya_gate.py:277-289` | `tests/test_agent_core_f01_f08.py`, `tests/test_vega_primary_flywheel.py` | `r1` dùng TTT head `"verdict"`, `r2/r3` không bị nhiễu OOD head | ☑ |
| 3 | Chặn tự đầu độc tập train (`evidence_run.py`): không gửi hard-negative khi `--expect-fail`, shell exit `2`/`126`/`127`, `isolated_tmp` hoặc scratch dir; lọc 49 mẫu nhiễu khỏi `human_gate_feedback.jsonl` | `agent/tooling/evidence_run.py:74-139` | `tests/test_vega_primary_flywheel.py` | RED test & lỗi cú pháp shell không biến claim `ACCEPT` thành nhãn `INCORRECT` | ☑ |
| 4 | Phản ánh trạng thái bận `status="busy"` trên Vega `/health` & trả `503` tức thì trên `/v1/predict` khi `fit_in_progress` đang bật | `vegaml-service/vega_systemone_sidecar.py:56, 216-235, 407-437` | `vegaml-service/test_vega_sidecar.py` | Lúc đang fit nền không làm treo predict 3s | ☑ |
