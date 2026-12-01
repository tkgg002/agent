# Audit Report — `agent-workflow-latency-2026-11-18` (suffix `wf_gate_cal`)

tier: T2 | Agent: Gemini 4 Carbon | 2026-11-18 | Nguồn: User `APPROVE` giải pháp `S1–S4`

## A. Tổng Hợp Thay Đổi & Biên Lai Thực Thi

| Hạng mục | File thay đổi | Thay đổi vật lý | Biên lai |
| :--- | :--- | :--- | :--- |
| `S1` + `S2` | `agent/tooling/laya_gate.py` | Chuẩn hóa `_normalize_evidence_str` cho mọi câu `control_*` (chặn `exit=3` nếu rỗng/sai `REF:`); chặn `gate="UNVALIDATED"` (`exit=2`) khi mất hiệu chuẩn; truyền `mode="engine"` cho `r2, r3` giữ nguyên khóa `"verdict"`; điều phối phân tầng System-1 (`Vega :8222`) sang System-2 (`Laya :8200`) khi mất hiệu chuẩn hoặc có cảnh báo `BLOCK`; `_health_ok` kiểm tra `status != "busy"/"loading"` | EV-20261118T154054-3025 |
| `S3` | `agent/tooling/evidence_run.py` + `vegaml-service/data/human_gate_feedback.jsonl` | Thêm `--expect-fail`, `SHELL_MISUSE_CODES = {2, 126, 127}`, `_is_ephemeral_tmp`, `_is_scratch_dir`; dọn các dòng `HARD_NEGATIVE_RUNTIME_FAIL` nhiễm nhiễu từ lỗi cú pháp shell & RED test `.bak` | EV-20261118T154054-3025 |
| `S4` | `vegaml-service/vega_systemone_sidecar.py` | Cờ `fit_in_progress` báo `"status": "busy"` trên `/health` và trả `HTTP 503` tức thì trên `/v1/predict` khi đang chạy `run_ttt_fit_sync` nền | EV-20261118T154003-500d |
| Test mới | `agent/tests/test_vega_primary_flywheel.py`, `vegaml-service/test_vega_sidecar.py` | Bổ sung bộ test kiểm chứng hiệu chuẩn control shorthand, chặn `UNVALIDATED`, thẩm định System-1 sang System-2 (cả claim đúng lẫn claim sai thật), chống tự đầu độc feedback và trạng thái `busy` | EV-20261118T153947-d298, EV-20261118T154003-500d |

Tổng diff trong repo `agent` (EV-20261118T154054-3025): `3 files changed, 322 insertions(+), 21 deletions(-)`. Restore-point đầy đủ: `.bak_20261118T1523` cho cả 4 tệp.

---

## B. 6 Mục Audit Phản Biện Bắt Buộc

### 1. Phản biện từng dòng (`line-by-line` / `git diff`)
- `laya_gate.py:202-216` (`_health_ok`): đọc JSON trả về của `/health`; nếu response là `{}` (như mock server cũ) thì `data.get("status")` là `None` nên vẫn coi là healthy; nếu `status` là `"loading"` hoặc `"busy"` thì trả `False` để chuyển sang Laya ngay lập tức (EV-20261118T153947-d298).
- `laya_gate.py:277-289` (`ask_round_mode_a` — **Self-heal #1 trong S4**): ban đầu đổi tên khóa câu hỏi sang `verdict_r2/r3` làm gãy mock server của `test_f07` vốn đọc cứng `body["questions"]["verdict"]`. Đã giữ nguyên khóa `"verdict"` và truyền `round_mode = "engine"` cho `r2, r3` khi `GATE_MODE == "auto"`, vừa ngăn VegaML áp nhầm `TTTHead("verdict")` của `r1` lên `r2/r3`, vừa giữ tương thích ngược tuyệt đối với bộ test cũ (EV-20261118T153947-d298).
- `laya_gate.py:359-367` (`compute_gate`): thêm nhánh `if "UNVALIDATED" in decisions: return "UNVALIDATED"` trước `"PASS"` để đóng lỗ hổng đóng dấu cao su khi `trusted_rounds` rỗng (EV-20261118T154054-3025).
- `laya_gate.py:449-520` (`cmd_run` — **Self-heal #2 trong S5**): chuẩn hóa `_normalize_evidence_str` cho cả `control_*`; bổ sung `time.monotonic() >= _vega_skip_until` để không gọi lặp batch lần hai nếu `post_laya` đã tự fallback giữa chừng; bổ sung thẩm định cấp 2 trên Laya khi Vega (`0.8B` linear head) phát cảnh báo `BLOCK` mà không truyền `--url`, đồng thời kiểm chứng bằng test rằng claim sai thật vẫn bị Laya chốt `BLOCK` (EV-20261118T153947-d298).
- `evidence_run.py:74-139`: xét `isolated_tmp = _is_ephemeral_tmp(cwd) and not _is_ephemeral_tmp(ws_dir)` để bài test đơn vị hợp lệ chạy chung trong một thư mục tạm (`test_evidence_run_attaches_hard_negatives_on_fail_only`) vẫn hoạt động đúng, trong khi các lần copy `.bak` ra `/tmp` để chạy RED test không bao giờ bắn nhầm nhãn `INCORRECT` vào tập train (EV-20261118T153947-d298).
- `vega_systemone_sidecar.py:216-235, 407-437`: bọc `fit_in_progress = True` trong `try ... finally: fit_in_progress = False` đảm bảo ngoại lệ trong lúc fit không bao giờ làm kẹt cờ `busy` vĩnh viễn (EV-20261118T154003-500d).

### 2. Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật
- **RED trên bản `.bak_20261118T1523`:** chạy với cờ `--expect-fail` mới, `Ran 3 tests ... FAILED (failures=3)`, `exit=1` như kỳ vọng và xác nhận số dòng `human_gate_feedback.jsonl` trước/sau giữ nguyên không tăng thêm dòng nhiễu nào (EV-20261118T154130-6e41).
- **GREEN toàn bộ các bộ test:**
  - Core tooling tests (`agent/tests`): `Ran 27 tests ... OK` (EV-20261118T153947-d298).
  - Lifecycle hook tests (`hooks/agy/tests`): `Ran 73 tests ... OK` (EV-20261118T154003-2899).
  - VegaML sidecar & fit policy tests (gồm cả `test_live_sidecar_health_and_decide_read_only` gọi trực tiếp vào sidecar thật đang chạy trên `:8222`): `Ran 21 tests ... OK` (EV-20261118T154003-500d).
  - Runtime check của component `tooling` (`validate-surface`): `errors: []` (EV-20261118T154020-98e8).
- **Trace runtime thật sau khi làm sạch feedback & khởi động lại `:8222`:** Vega `:8222` tự nạp đủ code (`591B`, `567B`, `218B`) từ `file + lines` cho `CF-1, CF-2, CT-1` và đạt `trusted_rounds= ['r1', 'r2']` với `CF-1: INCORRECT 0.9`, `CF-2: INCORRECT 0.98`, `CT-1: CORRECT 0.71` (EV-20261118T154304-fb51), chấm dứt hoàn toàn lỗi `evidence = ""` 0 byte trước đây.

### 3. Kiểm tra Concurrency / Multi-worker / Timeout-Heartbeat / Data Continuity
- **Concurrency & Lock Contention:** `laya_gate.py` dùng `ThreadPoolExecutor(max_workers=3)` gọi song song vào `:8222` vốn tuần tự hóa qua `model_lock` trên MPS. Khi tải MPS tăng làm tổng thời gian chờ của 3 worker vượt ngưỡng fail-fast `VEGA_TIMEOUT = 3.0s`, cơ chế fail-fast + `_vega_skip_until` chuyển mượt sang Laya `:8200` mà không làm gãy tiến trình, đồng thời trong lúc đang `run_ttt_fit_sync` nền thì cờ `fit_in_progress` trả `503`/`busy` ngay lập tức mà không xếp hàng chờ khóa (EV-20261118T154003-500d).
- **Data Continuity:** Tệp `human_gate_feedback.jsonl` được sao lưu nguyên vẹn tại `.bak_20261118T1523` trước khi lọc các dòng nhiễm nhiễu dựa trên biên lai `EV-*.json` thật; `FeatureCache` định danh theo khóa băm nội dung nên tái sử dụng tức thì không mất mát dữ liệu học hợp lệ.

### 4. Kiểm tra suy diễn & báo cáo láo (`Honesty Check`)
- Báo cáo trung thực điểm giới hạn vật lý hiện tại của `TTTHead("verdict")` trên VegaML `0.8B`: dù đã dọn 49 dòng nhiễu và hiệu chuẩn qua được `CF-1, CF-2, CT-1` (`trusted_rounds= ['r1', 'r2']` — EV-20261118T154304-fb51), độ chính xác trên tập `gold_set` 48 mẫu của linear head hiện ở mức `0.625`, nên trên lô nhiều mệnh đề vẫn có thể phát sinh cảnh báo giả `BLOCK` ở tầng 1 và cần tầng 2 (`Laya :8200`) thẩm định lại. Nhờ cơ chế phân tầng System-1 -> System-2 vừa cài đặt, luồng chạy tự động hoàn toàn không cần gõ `--url` thủ công và không còn trường hợp `UNVALIDATED` lọt `PASS` (EV-20261118T154054-3025).

### 5. Vòng lặp Phản tỉnh & Khắc phục (`Self-Improvement Loop` / `lessons`)
- Đã ghi bài học chuẩn Global `L001` (*Never Blame Decision Engines Before Auditing Sent Payloads & Noisy Feedback Labels*) vào `memory/global/lessons.md` và đồng bộ `lessons/INDEX.md` trước khi bước vào thực thi. Không vi phạm bất kỳ lesson nào trong phiên.

### 6. Kết quả QC & nhận xét từ `/laya_router` (`DG3`)
- Đã chạy `laya_gate.py run --stage dg3` sau lần sửa code cuối thông qua `close_task.py check` (không truyền `--url` thủ công): đạt `gate= PASS`, `trusted_rounds= ['r3']`, toàn bộ 5 mệnh đề kiểm toán `A-1..A-5` đều đạt `ACCEPT` tại `06_laya_summary_dg3_20261118T154003.json` (EV-20261118T154054-3025).

### Security Gate
- Toàn bộ diff không chứa secret, token, mật khẩu hay PII; không mở port mới; không gọi mạng ra ngoài `127.0.0.1`; tuân thủ nghiêm Rule #15 (không chạy lệnh đẩy nhánh từ xa).
