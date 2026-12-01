# Audit Report — `agent-workflow-latency-2026-11-18` (suffix `wf_latency`)

tier: T2 | Agent: Claude Opus 5.5 | 2026-11-18

## A. Điều tra: vì sao 1 phiên core `/agent` mất ~30 phút
Dữ liệu 10 phiên gần nhất (bỏ phiên hiện tại), đo bằng `scratch_session_breakdown.py` (read-only) — biên lai EV-20261118T131716-2e4e.

| Chỉ số đo thật | Giá trị | Biên lai |
| :--- | :--- | :--- |
| Model steps / thời gian step | 1429 step, 806.4 phút, **33.9s/step** | EV-20261118T131716-2e4e |
| Thời gian thực thi lệnh (Created→Completed) | 204.5 phút = 25% → ~75% là thời gian LLM sinh mỗi step | EV-20261118T131716-2e4e |
| Step governance (docs memory, laya, evidence, verify, lessons, SKILL, .bak) | **687 step, 425.8 phút = 53%** | EV-20261118T131716-2e4e |
| Step task thật | 742 step, 380.6 phút = 47% | EV-20261118T131716-2e4e |
| H7 Stop-hook chặn | **51 lần** | EV-20261118T131716-2e4e |
| edit/write có thời gian ≥5s (ghi file thực ~0ms) | 277 lần, 84.5 phút | EV-20261118T131716-2e4e |
| Hook tiêm text vào context | H1 61×8.4KB, H6 32×12.3KB, H7 51×2.5KB | EV-20261118T131716-2e4e |

Benchmark hook (đo bằng `time` trong phiên, ngoài evidence_run): pre-invocation 0.31–0.56s, pre-write 0.06–0.09s, pre-command 0.06s, stop 0.12–0.22s; H6 `go build ./...` 10.7s, `tsc` 4.4s.

**Kết luận:** Code của hook/tool **không** chậm. Thời gian dồn vào **số lượng step LLM** quy trình bắt buộc (53% thời gian là thủ tục — EV-20261118T131716-2e4e), cộng với **điểm dừng chờ người** và **vòng chặn của hook**:
1. **Thủ tục S1→S6 + H7** (EV-20261118T131716-2e4e): mỗi hạng mục (requirements, progress, tasks, solution, claims, gate, resolve, evidence, git diff, audit_report, verify, DONE) là một step riêng, ~25–60s/step; H7 chặn Stop buộc chạy thêm vòng.
2. **H4 `force_ask`** (`agy_guard.py:1400-1408`): APPROVE gửi kèm yêu cầu (trước khi có file solution) không được tính → mỗi lần sửa source phải chờ User bấm. Tái hiện ngay phiên này: edit `agy_guard.py` chờ 13:08:41→13:10:32.
3. **H4c Anti-Fake-Evidence:** đòi `EV-` cho từng dòng kết luận, kể cả số liệu read-only, và vô hiệu biên lai cũ mỗi khi có file thay đổi → phiên này audit report bị deny 3 lần, phải chạy lại phép đo.
4. **`is_src`** (`agy_guard.py:278-282`) chỉ xét đuôi file → script `.py` scratch ngoài repo dự án cũng bị coi là source, bị đòi gate.
5. **`src_edits`** (`agy_guard.py:309-314`) không kiểm tool call thành công → write bị deny vẫn kích hoạt H6 FINAL_AUDIT 12KB + yêu cầu S5 đầy đủ ở H7.
6. **`active_ws`** bắt nhầm workspace → H7 chặn nhầm 3 lần (đã sửa, mục B).

> Trung thực: khoảng 12:02→13:05 (63 phút) trong phiên này không có tool nào chạy — **chưa xác định** là chờ xác nhận hay User vắng mặt; không tính vào kết luận.

## B. Thay đổi đã thực hiện (F0 — User APPROVE)
| File | Thay đổi | Biên lai |
| :--- | :--- | :--- |
| `hooks/agy/agy_guard.py` | `active_ws`: `WS_NAME_RE` slug + `finditer` + kiểm thư mục tồn tại | EV-20261118T131610-22c1 |
| `hooks/agy/tests/test_agy_guard.py` | thêm 3 test cho `active_ws` | EV-20261118T131610-22c1 |
Tổng diff: 2 files changed, 27 insertions, 4 deletions (EV-20261118T131610-22c1). Restore-point: `hooks/agy/agy_guard.py.bak_20261118T1200`. Script đo lưu trong workspace: `scratch_session_breakdown.py`, `scratch_trace_active_ws.py`.

## C. 6 mục Audit bắt buộc

### 1. Phản biện từng dòng (line-by-line / git diff)
- `WS_NAME_RE = r"/([A-Za-z0-9][A-Za-z0-9._-]*)/"` — loại `'`, `*`, khoảng trắng, `"`, `\`; ký tự đầu không là `.` → không khớp `..`/`.git`.
- `base = ws_root or WS_ROOT` — giữ ngữ nghĩa cũ, dùng lại cho kiểm tồn tại.
- `re.finditer` — match rác phía trước không che match hợp lệ phía sau.
- `(base / name).is_dir() or (FALLBACK_WS_ROOT / name).is_dir()` — đồng bộ với `laya_gate_status` (`agy_guard.py:423`) vốn xét cả 2 root.
- Self-heal trong S5: test mới ban đầu đặt số thứ tự trùng test có sẵn → đã đổi số theo quy ước file, chạy lại toàn bộ.
- Tương thích: 3 thư mục cũ tên có khoảng trắng (`* copy`, bản sao Finder) không còn được nhận diện — là bản sao, chấp nhận.

### 2. Chống suy diễn — trace runtime thật (không mockup/smoke)
- RED trên bản `.bak`: 3 test mới thất bại, exit=1 như kỳ vọng (EV-20261118T131448-9d9f).
- GREEN: hooks/agy/tests 65 tests OK (EV-20261118T131433-42fd); tests/ 20 tests OK (EV-20261118T131611-1ff4).
- Trace runtime: bản cũ trả `"*' -not -path '*"`, bản mới trả `None`; trên transcript thật phiên này trả `agent-workflow-latency-2026-11-18` (EV-20261118T131621-6086).

### 3. Concurrency / timeout
Hàm thuần đọc transcript + `is_dir()`; không có state chia sẻ, không worker, không timeout/heartbeat mới. Chi phí thêm vài `stat`/tool call.

### 4. Kiểm tra suy diễn & báo cáo láo
- Phân loại "governance" dựa trên regex đường dẫn/tên tool → có thể lệch vài %.
- "edit/write ≥5s = chờ xác nhận" là suy luận có căn cứ (hook đo 0.06–0.09s; H4 trả `force_ask` đã tái hiện), không đo trực tiếp UI.
- 63 phút chờ không rõ nguyên nhân: ghi rõ chưa xác định.

### 5. Self-Improvement Loop (lessons)
Đề xuất lesson (chờ User đồng ý): *Hook suy ra ngữ cảnh từ chuỗi tự do (lệnh shell) phải xác minh bằng trạng thái vật lý (thư mục tồn tại) + whitelist ký tự, không chỉ regex loại trừ.* Không vi phạm G1/G2/G6.

### 6. Kết quả QC /laya_router (DG3)
Gate dg0/dg1/dg2/dg3 đều PASS, dg3 chạy sau lần sửa cuối (`06_laya_summary_dg3_20261118T131512.json`) — EV-20261118T131641-bfc8.

### Security
Diff không chứa secret/PII, không lệnh shell mới, không I/O mạng. Ngoài phạm vi: `memory/Untitled-1.ini` chứa hash mật khẩu + URI SFTP có mật khẩu (vi phạm Rule #20) — đã báo User.

## D. Đề xuất tối ưu tốc độ (Propose-Only, chờ APPROVE riêng)
Chi tiết tại `09_tasks_solution_wf_latency.md` mục "Đề xuất tối ưu" (5 điểm).
