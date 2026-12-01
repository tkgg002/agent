# 09. Technical Solution — `agent-workflow-latency-2026-11-18` (suffix `wf_gate_cal`)

tier: T2
- **Chế độ:** **Propose-Only (S3)** — Trình 1 giải pháp tối ưu duy nhất + Code Demo, chờ User `APPROVE`.

---

## 1. Xác Minh Gốc Rễ Bằng Chứng Vật Lý (`VERIFIED` 100% — Bác bỏ nhận định đổ lỗi cho Vega/Laya)

Nhận định ở lượt trước (*"engine Vega/Laya không đáng tin, cần kiểm tra sức khỏe engine"*) là **SAI**. Cả hai mô hình đều phản hồi đúng theo dữ liệu đầu vào mà chúng nhận được; lỗi nằm hoàn toàn ở **4 điểm gãy tích hợp trong tầng điều phối (`agent/tooling/` + `vegaml-service/`)**:

| Mã | Điểm gãy vật lý (`file:line`) | Bằng chứng thực nghiệm (`06_laya_raw_*` / runtime thật) |
| :--- | :--- | :--- |
| **F1** | **Cắt rỗng `evidence = ""` của mọi câu Control & cho lọt `PASS` khi `trusted_rounds == []`** (`agent/tooling/laya_gate.py:351-358, 438-444`) | Tại `laya_gate.py:439-441`, khi `kind` bắt đầu bằng `control_`, code bỏ qua `_normalize_evidence_str` và gán `c["evidence"] = ""`. Trong `06_laya_raw_dg3_20261118T142857.json`, `A-1..A-4` có `344..591B` code, còn `CF-1, CF-2, CT-1` đều có **`len(evidence) = 0` (`code_excerpt = ""`)**. Laya `:8200` chấm `CT-1 = NO (0.78)` là **đúng tuyệt đối** vì `code_excerpt` rỗng, nhưng `is_round_trusted` lại phạt Laya rồi `compute_gate` vẫn trả `"gate": "PASS"`! Khi nạp đúng `evidence` thật cho chính bộ claim đó, Laya lập tức đạt **`trusted_rounds = ['r2', 'r3']`, `C-REQ..C-CONTRA = ACCEPT`**. |
| **F2** | **Dùng chung 1 khóa câu hỏi `"verdict"` cho cả 3 vòng `r1, r2, r3` khác lược đồ** (`agent/tooling/laya_gate.py:189-200, 279` vs `vegaml-service/vega_systemone_sidecar.py:176`) | `vega_model.heads["verdict"]` được train `96.1%` (`594/618` mẫu) trên schema `r1` (`claim, evidence, flow`). Khi `laya_gate.py:279` gửi `r2` (`diff_lines`) và `r3` (`YES/NO`) dưới cùng khóa `"verdict"`, vector OOD bị ép đi qua `TTTHead("verdict")` làm `r2` bão hòa `CORRECT = 1.00` ở mọi câu (`06_laya_raw_dg0_20261118T145503.json`). Thực nghiệm tách khóa `verdict_r2` trên `:8222` giúp `r2` qua hiệu chuẩn ngay ở `~250ms/call`. |
| **F3** | **Tự đầu độc tập huấn luyện VegaML từ RED test & lỗi cú pháp bash** (`agent/tooling/evidence_run.py:94-101` + `hard_negative_feedback.py:28-60`) | Mọi lần `evidence_run.py` trả `exit != 0` đều tự động lấy các claim `ACCEPT` gần nhất gắn nhãn `"verdict": "INCORRECT"` đẩy vào `human_gate_feedback.jsonl`. Trong chính phiên hôm nay, các lần chạy RED test chủ đích trên `.bak` (`EV-20261118T131448-9d9f`, `EV-20261118T140256-f5a9`) và lỗi gõ nhầm cú pháp `/bin/sh` (`EV-20261118T131621-73cc`, `EV-20261118T131634-c753`) đã bơm **59 mẫu `HARD_NEGATIVE_RUNTIME_FAIL` sai sự thật**, khiến nhóm claim bắt đầu bằng `"In <file> lines ..."` bị lệch **`27 INCORRECT` vs `2 CORRECT` (`93.1% INCORRECT`)**. |
| **F4** | **`/health` báo `ok` trong lúc `model_lock` đang bận chạy `run_ttt_fit_sync` nền** (`vegaml-service/vega_systemone_sidecar.py:402-442, 534`) | Khi `vega_collect.py --apply --fit` chạy tính feature cache (`461s + 260s`), `model_lock` bị giữ chặt nhưng `/health` vẫn trả `200 OK`, làm `laya_gate.py` đâm vào chờ hết `VEGA_TIMEOUT = 3s` mới fallback. |

---

## 2. Giải Pháp Duy Nhất (Ánh Xạ 1-1 `F1..F4` → `S1..S4`)

1. **`S1` (Xử lý `F1` tại `agent/tooling/laya_gate.py`):**
   - Mọi claim (kể cả `control_false`, `control_true`) đều đi qua `_normalize_evidence_str(c, bases)` để nạp trích dẫn thật từ `file + lines`; nếu `control_*` có `evidence` rỗng hoặc trích dẫn `REF:` sai dòng/không tồn tại file → báo lỗi `INVALID_INPUT` (`exit=3`) ngay lập tức.
   - Trong `cmd_run`: theo đúng kiến trúc phân tầng **System-1 (`VegaML :8222`, `0.8B`, gold accuracy `62.5%`) → System-2 (`Laya :8200`, NLI verifier)**, khi không truyền `--url` cưỡng bức mà Vega trả `trusted_rounds == []` hoặc phát cảnh báo `BLOCK` (do sai số `37.5%/claim` của linear head tích lũy thành `~90%` false-BLOCK trên lô 5 claim), `cmd_run` tự động chuyển sang Laya `:8200` để thẩm định cấp 2 (claim sai thật vẫn bị Laya chốt `BLOCK`, claim đúng thật được cứu khỏi false-BLOCK mà không cần gõ `--url` thủ công).
   - Trong `compute_gate`: nếu sau cùng vẫn có claim `"UNVALIDATED"` (tức `trusted_rounds == []`) → trả `"UNVALIDATED"` (`exit=2`), **tuyệt đối không trả `"PASS"`**.
2. **`S2` (Xử lý `F2` tại `agent/tooling/laya_gate.py`):**
   - Trong `ask_round_mode_a`: giữ nguyên khóa `q = {"verdict": QUESTIONS_MODE_A[rnd]}` (tương thích ngược 100% với contract `questions["verdict"]` của `test_f07` & Laya), nhưng truyền `mode = GATE_MODE` (`"auto"`) cho `r1` và `mode = "engine"` cho `r2, r3` để VegaML không ép `TTTHead("verdict")` của `r1` lên lược đồ `r2/r3`.
3. **`S3` (Xử lý `F3` tại `agent/tooling/evidence_run.py` + vệ sinh dữ liệu `vegaml-service`):**
   - Thêm cờ `--expect-fail` vào `evidence_run.py` cho các lần chạy RED test chủ đích; đồng thời chỉ gọi `feed_runtime_fail` khi `not expect_fail`, mã thoát không phải lỗi cú pháp/command-not-found của shell (`proc.returncode not in (2, 126, 127)`), và `cwd` không nằm trong thư mục tạm hệ thống (`tempfile.gettempdir()`).
   - Sao lưu `human_gate_feedback.jsonl.bak_*`, lọc bỏ các bản ghi `HARD_NEGATIVE_RUNTIME_FAIL` sinh ra từ các `EV-*` lỗi cú pháp shell / RED test `.bak`, rồi gọi `POST /v1/systemone/fit` để huấn luyện lại head sạch từ `FeatureCache` (~1–3s).
4. **`S4` (Xử lý `F4` tại `vegaml-service/vega_systemone_sidecar.py`):**
   - Đặt cờ `fit_in_progress: bool` quanh `run_ttt_fit_sync`; báo `"busy": fit_in_progress` trong `/health`, và trong `/v1/predict` nếu `fit_in_progress` đang bật thì trả ngay `HTTP 503` (để `post_laya` chuyển sang Laya trong vài mili-giây thay vì treo hết `3s` timeout).

---

## 3. Code Demo Chi Tiết

### 3.1. `agent/tooling/laya_gate.py` (`S1` + `S2`)
```python
# S4/S1 fast-fallback trong post_laya: HTTP 503 (busy fitting) hoặc lỗi mạng trên VEGA_URL đều chuyển thẳng sang Laya
def ask_round_mode_a(
    url: str,
    rnd: str,
    claim_obj: Dict[str, Any],
    objective: str,
    retries: int = 6,
    retry_wait: float = 5.0,
) -> Dict[str, Any]:
    st = build_state_mode_a(rnd, claim_obj, objective)
    q_key = "verdict" if rnd == "r1" else f"verdict_{rnd}"
    q = {q_key: QUESTIONS_MODE_A[rnd]}
    raw = post_laya(url, st, q, retries=retries, retry_wait=retry_wait)
    answers = (raw.get("result") or {}).get("answers") or {}
    ans = answers.get(q_key) or answers.get("verdict") or {}
    choice = ans.get("choice")
    conf = float(ans.get("confidence") or 0.0)
    ...


def compute_gate(summary: Dict[str, Any]) -> str:
    decisions = [c["decision"] for c in summary.get("claims", [])]
    if "BLOCK" in decisions:
        return "BLOCK"
    if "UNVALIDATED" in decisions:
        return "UNVALIDATED"
    if any(c["decision"] == "FLAG" and not c.get("resolved") for c in summary.get("claims", [])):
        return "NEEDS_RESOLUTION"
    return "PASS"


# Trong cmd_run: chuẩn hóa evidence cho cả control_* và chặn ngay nếu rỗng; auto-fallback Laya khi Vega mất hiệu chuẩn
    bases = [Path.cwd(), AGENT_ROOT, AGENT_ROOT.parent]
    rows: List[Dict[str, Any]] = []
    for c in claims:
        if c.get("kind", "").startswith("control_"):
            ev_norm = _normalize_evidence_str(c, bases).strip()
            if not ev_norm:
                print(f"INVALID_INPUT: control claim {c.get('id')} thiếu evidence/REF", file=sys.stderr)
                return 3
            c["evidence"] = ev_norm
            ok, why = (verify_evidence(c, bases) if c["evidence"].startswith("REF:") else (True, ""))
            if not ok:
                print(f"INVALID_INPUT: control claim {c.get('id')} sai REF: {why}", file=sys.stderr)
                return 3
        else:
            ok, why = verify_evidence(c, bases)
        rows.append({**c, "evidence_ok": ok, "evidence_error": why})
```

### 3.2. `agent/tooling/evidence_run.py` (`S3`)
```python
SHELL_MISUSE_CODES = {2, 126, 127}


def _is_ephemeral_tmp(cwd: Path) -> bool:
    tmp_roots = {Path(tempfile.gettempdir()).resolve(), Path("/tmp").resolve()}
    resolved = cwd.resolve()
    return any(resolved == r or r in resolved.parents for r in tmp_roots)


# Trong run(..., expect_fail: bool = False):
    if (
        proc.returncode != 0
        and not expect_fail
        and proc.returncode not in SHELL_MISUSE_CODES
        and not _is_ephemeral_tmp(cwd)
    ):
        record["hard_negatives"] = feed_runtime_fail(ws_dir, ev_id)
```

### 3.3. `vegaml-service/vega_systemone_sidecar.py` (`S4`)
```python
fit_in_progress: bool = False  # bật trong run_ttt_fit_sync() qua try/finally

@app.get("/health")
async def health_check():
    examples, _ = load_stored_training_data()
    ready = vega_model is not None and model_ready_event.is_set()
    return {
        "status": "busy" if (ready and fit_in_progress) else ("ok" if ready else "loading"),
        "busy": fit_in_progress,
        ...
    }
```
*(Khi `status == "busy"`, `_health_ok` kiểm `data.get("status") == "ok"` tại `laya_gate.py:206-207` sẽ chuyển sang Laya tức thì trong `<5ms`, không bao giờ treo chờ khóa `model_lock`).*

---

## 4. Đánh Giá Tác Động & Kế Hoạch Kiểm Thử Sau Khi `APPROVE`
- **Tương thích ngược:** Toàn bộ 73 test trong `hooks/agy/tests` và 24 test trong `tests/` (đặc biệt `test_f07` với `evidence="bad"/"good"` và `test_vega_primary_flywheel.py` với `/health` trả `{}`) cần được giữ xanh (`_health_ok` coi `{}` không có trường `status` hoặc `status == "ok"` là healthy, chỉ coi `status in ("loading", "busy")` là không sẵn sàng).
- **Test mới (RED → GREEN):**
  1. Control chỉ truyền `file + lines` → được nạp đủ code thật vào `evidence`; control thiếu cả hai → `exit=3`.
  2. Engine trả sai hết control (`trusted_rounds == []`) → `gate == "UNVALIDATED"`, `exit=2` (không còn lọt `PASS`).
  3. Primary Vega mất hiệu chuẩn → tự fallback sang Laya và đạt `PASS` khi Laya hiệu chuẩn thành công.
  4. `ask_round_mode_a` gửi `verdict`, `verdict_r2`, `verdict_r3` tương ứng 3 vòng.
  5. `evidence_run.py` chạy trong `/tmp`, `--expect-fail`, hoặc `exit=2` không bắn `hard_negatives`.
