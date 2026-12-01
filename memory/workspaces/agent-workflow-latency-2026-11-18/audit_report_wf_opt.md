# Audit Report — `agent-workflow-latency-2026-11-18` (suffix `wf_opt`)

tier: T2 | Agent: Claude Opus 5.5 | 2026-11-18 | Nguồn: User `approve` tối ưu 1–6

## A. Kết quả theo từng điểm
| # | Điểm | Kết quả | Biên lai |
| :--- | :--- | :--- | :--- |
| 1 | Scratch ngoài repo không bị coi là source | `is_scratch_path` + `SCRATCH_ROOTS` (env `AGY_SCRATCH_ROOTS`, mặc định `~/.gemini/antigravity/brain`). Điều chỉnh so với đề xuất gốc để không bỏ gate cho repo chưa có manifest | EV-20261118T140527-72d9 |
| 2 | H6 không tiêm khi write bị deny | `src_edits` bỏ tool call có kết quả `status=ERROR` (chỉ khi ánh xạ kết quả chắc chắn). H6 vốn đã tiêm bản đầy đủ 1 lần/turn | EV-20261118T140527-72d9 |
| 3 | H1 BOOT ≤1.5KB | Không sửa — đo thật 744B; số 8.4KB cũ là sai số đo (đính chính tại 09 mục đầu) | đo trong phiên, ngoài evidence_run |
| 4 | H7 không chạy linter cho turn chỉ đọc + checklist | `wrote_workspace` thay `touched("workspaces/")`; H7 công nhận `close_task.py check/finalize`; lý do chặn có `CLOSE_HINT` (đã hiển thị thật trong phiên này) | EV-20261118T140526-cd3c |
| 5 | `tooling/close_task.py` | `check` (test → git diff → DG3) và `finalize` (verify → DONE). Dùng thật để đóng task này | EV-20261118T140434-8a3c |
| 6 | H4 tính APPROVE cùng turn với 09 | `approval_scan_start`; clean-room giữ nghiêm (chỉ sau 09); DG0/DG1 PASS vẫn bắt buộc trước | EV-20261118T140526-cd3c |

Phạm vi thay đổi (EV-20261118T140536-b729): `agy_guard.py` + `test_agy_guard.py` 2 files changed, 204 insertions, 16 deletions (gộp cả fix `active_ws` của suffix `wf_latency`); file mới `tooling/close_task.py` 94 dòng, `tests/test_close_task.py` 64 dòng. Restore-point: `hooks/agy/agy_guard.py.bak_20261118T1400`.

## B. 6 mục Audit bắt buộc

### 1. Phản biện từng dòng (line-by-line / git diff)
- `SCRATCH_ROOTS` / `is_scratch_path`: `resolve()` hai phía nên symlink không lách được; OSError → coi là không phải scratch (giữ gate).
- `WS_WRITE_CMD` + `wrote_workspace`: **Self-heal SH1** — bản đầu khớp `>` trong `2>&1`/`>/dev/null` → lệnh đọc bị coi là ghi; đã thêm `re.sub` loại redirect trước khi so; test_37 có ca `2>&1 >/dev/null`.
- `_tool_results` / `src_edits`: chỉ bỏ qua khi `len(res) == len(tcs)`; transcript không có kết quả → vẫn tính là sửa (bảo thủ).
- `approval_scan_start`: lùi tới USER_INPUT đã mở turn ghi 09 đầu tiên; clean-room trả `first_sol_idx + 1` như cũ.
- H7 regex thêm `close_task\.py\s+check|finalize`; linter trigger dùng `wrote_workspace`.
- `CLOSE_HINT.format(ws=...)`: **Self-heal SH2** — tránh in `None`, dùng `ws or "<ws>"`.
- `close_task.py`: `finalize` không append DONE khi governance thất bại; ghi file mode `a`.

### 2. Chống suy diễn — trace runtime thật (không mockup)
- RED trên bản `.bak_20261118T1400`: 6 test mới đều thất bại, exit=1 (EV-20261118T140256-f5a9).
- GREEN: hooks/agy/tests 71 tests OK (EV-20261118T140526-cd3c); hooks + tests/ chạy chuỗi `&&`, exit=0, tests/ 24 tests OK (EV-20261118T140434-8a3c).
- Trace trên transcript THẬT phiên a7aefdd2 (EV-20261118T140527-72d9): `src_edits` bản cũ có `session_breakdown.py` (write bị deny, nằm trong scratch), bản mới không; `is_src(scratch)` cũ=True mới=False; `is_src(agy_guard.py)` mới=True; mốc APPROVE cũ=65 mới=23.
- Trung thực: phép trace [2] (H7 turn-1) không phân biệt được cũ/mới vì bản `.bak_1400` đã có fix `active_ws`; hành vi "không lint turn chỉ đọc" được chứng minh bởi test_37 (RED trên bản cũ, EV-20261118T140256-f5a9).
- Runtime check component `tooling`: `harness2_engine.py validate-surface` errors rỗng (EV-20261118T140455-47b8).
- Dogfood: `close_task.py check` chạy test + diff + DG3 trên chính task này (EV-20261118T140434-8a3c, EV-20261118T140444-516a).

### 3. Concurrency / timeout
Hook là tiến trình ngắn đọc transcript; không có state chia sẻ mới, không worker/heartbeat. `close_task.py` chạy tuần tự, không timeout riêng (kế thừa của từng tool con). `git diff --stat` trong `check` là toàn repo (gồm cả file đang dở dang ngoài phạm vi) — chấp nhận, ghi chú.

### 4. Kiểm tra suy diễn & báo cáo láo
- Đính chính công khai số đo H1 (744B, không phải 8.4KB) và FINAL_AUDIT (3.1KB, không phải 12.3KB) — sai do regex đếm cả output tool.
- Engine DG1 lần đầu là Vega `:8222` với `trusted_rounds` rỗng (không hiệu chuẩn được) → đã chạy đối chiếu trên Laya `:8200` bằng `--url`, gate PASS (EV-20261118T140612-0f4e).
- Chưa đo lại tổng thời gian phiên sau tối ưu (cần phiên mới) — mức giảm ~25–35% vẫn là ước tính.

### 5. Self-Improvement Loop (lessons)
Đề xuất lesson (chờ User đồng ý trước khi ghi `lessons.md`): *Khi đo kích thước text do hook tiêm, phải đo tại nguồn (gọi handler) chứ không regex trên transcript — output tool có thể chứa cùng văn bản.* Phát hiện ngoài phạm vi: H5 chặn nhầm lệnh heredoc khi nội dung file chứa cụm từ lệnh bị cấm (đã né bằng write_file, chưa sửa).

### 6. Kết quả QC /laya_router (DG3)
Gate dg0, dg1, dg2, dg3 đều PASS trên Laya `:8200`; dg3 chạy sau lần sửa code cuối, claim A-5 FLAG đã resolve bằng REF `close_task.py:58-71` (EV-20261118T140612-0f4e).

### Security
Không secret/PII; không lệnh mạng mới; `close_task.py` gọi 3 tool nội bộ bằng list args (không `shell=True`); lệnh test do agent truyền vào chạy qua `evidence_run.py` như trước.
