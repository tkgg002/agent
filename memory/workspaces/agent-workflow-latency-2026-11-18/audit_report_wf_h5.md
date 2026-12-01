# Audit Report — `agent-workflow-latency-2026-11-18` (suffix `wf_h5`)

tier: T2 | Agent: Claude Opus 5.5 | 2026-11-18 | Nguồn: User `APPROVE fix H5`

## A. Kết quả
- `agy_guard.py`: thêm `HEREDOC_RE`, `EXEC_SINK`, `EXEC_RUN`, `strip_file_heredocs`; `handle_pre_command` so `DENY_CMD`/`ASK_CMD` trên chuỗi đã bỏ thân heredoc ghi file. So với restore-point `.bak_20261118T1425`: 23 dòng thêm, 1 dòng sửa (EV-20261118T142912-720e).
- Test mới test_41 (ghi file → ask, gồm ca `$(date)` ở đuôi) và test_42 (10 ca vẫn deny).
- Hành vi trên lệnh THẬT bị chặn nhầm trong phiên này: cũ deny → mới ask; lệnh thật có heredoc chảy vào `python3` vẫn deny (EV-20261118T142820-48d9).

## B. 6 mục Audit bắt buộc

### 1. Phản biện từng dòng (line-by-line / git diff)
- `HEREDOC_RE`: bắt head (dòng có `<<TAG`/`<<'TAG'`/`<<-TAG`), thân non-greedy tới dòng chỉ chứa TAG. Head luôn được giữ → lệnh nối trên cùng dòng head (`<<EOF && …`) vẫn bị kiểm.
- `EXEC_SINK` trên head: tên trình thông dịch, `$(`, backtick, `>(`/`<(` → không bỏ thân. Hệ quả bảo thủ: tên file có đuôi `.sh`/`.py` khớp `\bsh\b`/`\bpython\b` → thân KHÔNG được bỏ (vẫn chặn nếu có lệnh cấm) — chấp nhận vì script là ca rủi ro.
- `EXEC_RUN` trên phần còn lại: nếu lệnh còn gọi trình thông dịch, `./x`, `../x`, `. x` → trả nguyên chuỗi gốc.
- **Self-heal SH1:** bản đầu không chặn "ghi script rồi chạy trong cùng lệnh" → thêm kiểm tra phần còn lại.
- **Self-heal SH2:** SH1 dùng `EXEC_SINK` (có `$(`) cho phần còn lại → lệnh thật có `$(date)` vẫn bị chặn nhầm; và test T7 dùng tên `f.sh` nên không đi qua nhánh SH1 (mutant SURVIVED). Đã tách `EXEC_RUN`, đổi tên file test.

### 2. Chống suy diễn — trace runtime thật (không mockup)
- RED trên `.bak_20261118T1425`: test_41 thất bại, exit=1 (EV-20261118T142820-cf45).
- GREEN: hooks/agy/tests 73 tests OK (EV-20261118T142820-80fa); hooks + tests/ qua `close_task.py check`, exit=0 (EV-20261118T142842-9bec).
- Phát lại 2 lệnh `run_command` THẬT bị deny "Rule 15" trong transcript phiên này qua hook CLI: lệnh 1 (heredoc ghi file + `$(date)`) cũ deny → mới ask; lệnh 2 (heredoc vào `python3`) cũ deny → mới deny. Mutant gỡ nhánh SH1 → test_42 KILLED (EV-20261118T142820-48d9).

### 3. Concurrency / timeout
Regex trên chuỗi lệnh trong tiến trình hook ngắn; không có state, không worker/heartbeat. Regex non-greedy có neo dòng, không lồng lượng từ → không có nguy cơ backtracking bùng nổ ở độ dài lệnh thông thường.

### 4. Kiểm tra suy diễn & báo cáo láo
- Gate dg0/dg1/dg3 PASS nhưng `trusted_rounds` rỗng ở cả 3 lần (engine không hiệu chuẩn được, claim UNVALIDATED) — EV-20261118T142912-720e. Theo Rule #10, kết luận dựa trên code + RED→GREEN + phát lại lệnh thật + mutant, không dựa vào gate.
- Rủi ro còn lại (không mới): ghi script ở một lệnh rồi chạy ở lệnh SAU — tương đương đường `write_file` + chạy script vốn chưa bao giờ qua H5.

### 5. Self-Improvement Loop (lessons)
Áp dụng lesson 2026-11-18 "Hook suy ra ngữ cảnh từ chuỗi tự do phải xác minh": phân biệt dữ liệu (thân heredoc ghi file) với lệnh thực thi; mutant test phát hiện test không phủ nhánh. Không phát sinh lesson mới.

### 6. Kết quả QC /laya_router (DG3)
DG3 chạy sau lần sửa cuối qua `close_task.py check`: gate PASS, claim UNVALIDATED do engine không hiệu chuẩn (`06_laya_summary_dg3_20261118T142857.json`, EV-20261118T142912-720e).

### Security
Thay đổi chỉ NỚI đúng một ca (thân heredoc ghi file, không có dấu hiệu thực thi trong head lẫn phần còn lại); mọi ca nghi ngờ trả về chuỗi gốc để giữ chặn. Không secret/PII.
