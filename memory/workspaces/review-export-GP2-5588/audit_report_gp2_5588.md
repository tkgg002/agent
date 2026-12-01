---
tier: T2
---
# Báo cáo Kiểm định Đối kháng Cuối Phiên — `gp2_5588`

- **Workspace:** `review-export-GP2-5588` | **Mode:** `propose-only-audit` (Audit độc lập, không sửa source, không push)
- **Phạm vi:** `origin/fix/GP2-5588-export-one-month-window` (`9b6bd85`) so với `origin/develop` (`10dfef8`) tại `/Users/trainguyen/Documents/work/centralized-export-service`
- **Verdict:** `APPROVE` (S0:0, S1:0, S2:3, S3:1). Chi tiết: `review_report_gp2_5588.md`.

---

## Mục 1: Kiểm toán từng dòng `git diff` & từng task

- Đọc từng dòng toàn bộ diff 5 file (`+109 / -30`, `scope_gp2_5588.json`, `EV-20261123T224534-f164`), snapshot ở `scratch/head_9b6bd85/` và `pr_9b6bd85.diff`; cây làm việc của repo không bị sửa (chạy test trên bản `git archive` ở thư mục tạm).
- `utils/export-date-window.ts` (24 dòng): `vnStartOfDay`, `isWithinOneCalendarMonth`. Hai DTO `payment-bill-export.params.ts` và `payment-history-export.params.ts` chỉ còn gọi helper; `defined/validation-message.ts:40-43` thêm key mới.
- Đã grep toàn repo caller của `MAX_DAYS_EXPORT` / `EXCEED_DATE_RANGE_EXPORT`: 6 validator anh em chưa sửa (F1); đã chạy `validateParams` thật trên cả 8 DTO (`EV-20261123T225314-89a6`).

## Mục 2: Chống suy diễn smoke test / mockup & trace runtime thật

- Không dựa vào unit test của PR để kết luận: em chạy lại quy tắc cũ trên bản `develop` (Red, `EV-20261123T225503-f5d3`: cả 2 DTO REJECT "31 ngày" với khoảng FE mặc định `23/10→23/11`) và quy tắc mới trên head (Green, `EV-20261123T225314-89a6`).
- Test của PR dùng `validateParams` với DTO thật, không mock/closure giả; `vi.useFakeTimers` chỉ cố định `now()`.
- Quét toàn bộ năm 2026 (`PROBE_A`) để lượng hoá thay đổi hành vi: 215 khoảng mới được xuất, 57 khoảng 30–31 ngày mới bị chặn.
- Chạy lại dưới `TZ=UTC` và `TZ=Asia/Tokyo` để chứng minh F2.

## Mục 3: Concurrency / Timeout-Heartbeat / Data Continuity

- Không áp dụng trực tiếp: diff chỉ là hàm validate đồng bộ thuần (`async: false`), không có worker, queue, ack, watermark hay cursor. Không có trạng thái dùng chung (không singleton, không cache).
- `ExceedDateRangeValidator` được `class-validator` tạo cho từng lần validate; helper không giữ state. Việc `now()` bị đọc ở `isOlderThanOneYear` là điểm phụ thuộc thời gian duy nhất (đã nêu trong F2 với biên 365 ngày).

## Mục 4: Kiểm tra suy diễn & báo cáo trung thực

- Hai biên lai `EV-20261123T224642-65ec` (`npx` hỏng) và `EV-20261123T224700-341c` (bọc `bash -c` hỏng) **không có kết quả test hợp lệ**, đã ghi rõ trong report mục 6 và không dùng làm chứng cứ.
- `PROBE_C` (khoảng ngược) và việc test pass dưới `America/New_York` được chạy trực tiếp, chưa có biên lai `EV-...`: đã ghi rõ là "chưa có biên lai" trong report.
- Các điểm chưa kiểm chứng được gắn `HYPOTHESIS`: FE có so khớp chuỗi thông báo cũ không; TZ thực tế của container (`Dockerfile` không đặt `TZ`); FE khác có dùng cùng khoảng mặc định "lùi 1 tháng" cho 6 DTO anh em không (không đọc được code FE trong repo này).

## Mục 5: Vòng lặp phản tỉnh & lessons

- Đã đọc `lessons/INDEX.md`; domain Backend/validation không có bài học riêng cho review này. Các ràng buộc áp dụng: `G4` (Build OK ≠ Done, phải chạy runtime), `G2` (Audit: Propose-Only, không sửa source).
- Sai sót trong phiên: gọi `evidence_run.py` với đường dẫn thay vì tên workspace, và bọc lệnh bằng `bash -c` làm biên lai rỗng. Đã tự phát hiện, chạy lại bằng script riêng và ghi chú trong report. Không có lần User sửa lưng nên không ghi lesson mới.

## Mục 6: Kết quả QC & nhận xét từ `/laya_router` (`laya_gate` `DG3`)

- Mode A `run --stage dg3`: `gate=PASS` (`06_laya_summary_dg3_20261123T225605.json`), 6 claim `ACCEPT`, `control_true=1`, `control_false=2`.
- Mode B `review`: `gate=BLOCK` (`06_laya_summary_dg3review_20261123T225604.json`) do file `test/unit/utils/export-date-window.test.ts` (`REJECT_LOGIC`, confidence `0.0883`, `control_corrupted` cho cùng lựa chọn nên tín hiệu yếu). Kiểm lại REF bằng chạy thật: test fail dưới `TZ=Asia/Tokyo` → giữ ở S2 (F2), không nâng S1; ghi lựa chọn này trong report mục 5 để anh quyết định.
- Bảo mật: 4 lệnh grep 0-token (secret, `skip`, float trên tiền, log PAN/OTP) cho 0 kết quả; diff không chạm đường tiền hay secret.
- Tổng test `test/unit`: `develop` `31 failed / 357 passed`, head `31 failed / 365 passed` (`EV-20261123T225348-6b1a`): lỗi có sẵn từ trước, không do PR.
- Đối chiếu DoD: G1 truy vết yêu cầu (GP2-5588 trong commit) ✔; G2 Red→Green ✔; G3 runtime thật ✔ (không phải mock); G4 biên/concurrency: biên lịch ✔, concurrency n/a; G5 regression + caller ✔ (F1); G6 n/a; G7 audit từng dòng + DG3 ✔; G8 bằng chứng vật lý ✔.
