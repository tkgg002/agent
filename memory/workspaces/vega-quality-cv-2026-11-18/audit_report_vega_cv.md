---
tier: T2
suffix: vega_cv
---
# Audit report — tách Vega, fit từ cache, guard mới (vega_cv)

## 1. Phản biện từng dòng (line-by-line / git diff)
- Dịch vụ mới `/Users/trainguyen/Documents/work/vegaml-service/` (không phải git repo nên không có git diff; đối chiếu với bản gốc còn nguyên trong `ai-orchestrator/sidecar/vegaml`, sidecar có `.bak_20261118T1530`).
- `vega_fit_policy.py:173-188` `guard_verdicts`: REJECT nếu `ttt < engine + 0.10` hoặc `ttt < majority gold`; thiếu `majority` thì chỉ xét engine+margin. Test mới `test_margin_and_majority_baseline`, `test_gold_majority`.
- `vega_systemone_sidecar.py:150` `_fit_heads_from_cache`: dùng `unique_examples` (loại trùng + nhãn mâu thuẫn), loại gold, tính feature chỉ cho state chưa có cache, head `PriorCorrectedHead` chia prior.
- Go: `vega_sidecar.go` bỏ `resolveOrchestratorRepoRoot` và script nội bộ, thêm `VEGA_START_CMD`; `vega_human_gate.go` ghi hàng đợi vào `.orchestrator/vega-outbox/pending.jsonl` thay vì ghi vào dữ liệu của Vega. Có `.bak_20261118T1500` cho 3 file.
- Hạn chế: `PriorCorrectedHead.predict` chia prior với sàn 1e-3; lớp UNSUPPORTED chỉ 8 mẫu nên recall vẫn có thể 0 (chưa chứng minh được là đã cải thiện).

## 2. Chống suy diễn smoke/mockup — trace runtime thật
- 27 test Python: `EV-20261118T132441-85c4` exit=0 (1 test live bị skip do chạy riêng).
- Health thật sau start từ dịch vụ mới: `EV-20261118T132723-43d9` exit=0 (`status: ok`).
- Runtime đo trực tiếp: startup fit lần đầu 382.8s (tính cache 29 state × 2 câu hỏi), restart sau đó ~1 phút; predict 8 lần liên tiếp 0.19–0.62s (trước 3–8s); footprint 3.7GB (trước 4.7GB rảnh / 9.1GB sau fit; đã thêm `empty_cache`).
- Guard trên gold 48: `verdict` engine 0.4583, TTT 0.7083 → KEEP (ngưỡng engine+0.10=0.5583; majority gold 0.4167). Số 0.7083 dùng hệ số prior 1.0 chọn và đo trên cùng gold nên **lạc quan**, sai số ±7 điểm; chưa có holdout mới.
- Go: `go test ./internal/agentgate ./internal/webui -run "Vega|vega|Neural"` pass; `go build ./...` OK.

## 3. Concurrency / timeout / data continuity
- Fit và warm-up chạy dưới `model_lock` (đã sửa ở workspace vega_fitfix); fit từ cache không chạm backbone cho state đã cache nên giữ lock ngắn hơn rất nhiều.
- Predict 3 workers đồng thời với timeout 3s của `laya_gate.py`: chưa đo lại ở đây; predict đơn lẻ 0.2s nên kỳ vọng ổn, **chưa kiểm chứng**.
- Continuity: feature cache khóa theo sha1(state|question|backbone) nên đổi backbone sẽ tự miss; `fit_state.json` ghi `last_fit_lines`.
- Rủi ro còn lại: hai nơi cùng ghi dữ liệu (bản cũ `.orchestrator/vega-data` và bản mới `data/`) — bản cũ không còn tiến trình ghi nhưng chưa xóa.

## 4. Suy diễn & báo cáo — trung thực
- DG3 lần 1 `BLOCK` do em ghi sai dải dòng (file 188 dòng); sửa và chạy lại → gate `PASS` nhưng **cả 4 claim `UNVALIDATED`**, `trusted_rounds=[]` (engine không phân biệt được). Em **không** coi đây là bằng chứng đúng; kết luận dựa trên test và runtime ở mục 2.
- Hai test Go toàn gói FAIL (`TestScanProductionFiles_UnboundedBatchTripwiresAndBootS0`: `LessonsIndexed:0`; `TestWebUIServer_PerTaskIsolationAndLifecycleAutopilot`: "expected >= 3 matched /agent lessons"). Đã chạy lại bản Go cũ cho test đầu tiên và kết quả vẫn lỗi lessons; cả hai đều nói về index lessons, không phải Vega. Chưa điều tra gốc rễ — cần xử lý riêng.
- Số liệu "đã cải thiện" cần holdout mới trước khi tuyên bố chắc chắn.

## 5. Self-Improvement Loop / lessons
- Lesson áp dụng: Build OK != Done (đã chạy runtime thật), No Overwrite memory, ground truth = code/runtime.
- Bài học mới cần ghi (chờ user xác nhận): "health 200 ≠ predict sống; cần timeout riêng cho predict"; "pin phiên bản thư viện khi dựng venv mới, vì `pip install` mới kéo vegaml 0.16.3 lệch bản đã đo 0.14.0".

## 6. DG3 / laya_gate
- `06_laya_summary_dg3_20261118T133125.json`: gate `PASS`, 4 claim `UNVALIDATED` (engine Vega :8222, `trusted_rounds=[]`).
- Lần trước đó `06_laya_summary_dg3_20261118T133103.json`: `BLOCK` do lỗi dải dòng của chính em.
- Không dùng kết quả này làm căn cứ chính; căn cứ là EV và test ở mục 2.
