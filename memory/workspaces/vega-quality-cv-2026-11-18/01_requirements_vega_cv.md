tier: T2
# 01. Requirements — vega-quality-cv-2026-11-18 (suffix vega_cv)
- Ngày: 2026-11-18 | Agent: Claude Sonnet 5.5
## User APPROVE (nguyên văn tóm tắt, 2026-11-18)
1. Chạy CV tách theo claim TRƯỚC, rồi 2. bỏ replay trùng khi fit, 3. fit tăng dần.
4. So sánh Vega (~55%) với Laya trên gold (hai mô hình khác nhau, vẫn so).
5. Đọc lại cơ chế HUMAN_GATE: đang thu thập quá ít, có thực sự hoạt động không.
6. Tách Vega ra khỏi ai-orchestrator: orchestrator là khung, Vega là mô hình độc lập.
## Bằng chứng nền (VERIFIED)
- human_gate_feedback.jsonl 561 dòng: 448 CALIBRATION_GROUND_TRUTH_REPLAY, 49 CALIBRATION_GROUND_TRUTH, 34 HARD_NEGATIVE_RUNTIME_FAIL, 18+10 HUMAN_GATE_*_REPLAY, 2 HUMAN_GATE_S3_REVISE thật.
- 561 dòng = 471 state duy nhất, 391 claim duy nhất; 21/48 dòng gold có claim trùng train.
- fit 13/11 và 18/11: head verdict CV nội bộ 0.905 nhưng gold 0.5625 (engine 0.4583) -> REJECT (min_acc 0.75).
- fit 502 mẫu mất 2035s (34 phút).
## Ràng buộc
- Vega sidecar hiện nằm ở ai-orchestrator/sidecar/vegaml (khung) -> phải tách độc lập; ai-orchestrator chỉ gọi HTTP.
- Không git commit/push. Backup .bak trước khi sửa. Không ghi secret.
## DoD
- Có số CV tách theo claim vs CV ngẫu nhiên vs gold; số Laya vs Vega trên cùng 48 gold; fit không đọc lại state đã cache; báo cáo HUMAN_GATE; kế hoạch + thực thi tách Vega.
