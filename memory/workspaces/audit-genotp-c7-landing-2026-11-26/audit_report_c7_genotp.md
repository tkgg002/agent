# Audit Report — Case C7 (`c7_genotp`, Propose-Only Read-Only Audit)

## 1. Phản biện từng dòng diff & từng task
- **Phạm vi thực thi:** Phiên audit chỉ đọc (Propose-Only), 0 file source code bị chỉnh sửa trên `mobile-service` và `mobile-auth-gateway` (`EV-20261126T233837-7161`).
- **Đối chiếu yêu cầu (`01_requirements_c7_genotp.md`):**
  - `R1` (Giải thích khi nào case C7 chạy & nguyên nhân gốc rễ): Xác minh `F1..F5` gắn `file:line` trên `mobile-service`, `mobile-auth-gateway`, `merchant-portal-gateway`, `package`, `workload-sre-*` (`EV-20261126T233837-7161`).
  - `R2` (Phương án chặn triệt để): Đề xuất kiến trúc phòng thủ đa lớp tại `09_tasks_solution_c7_genotp.md`.

## 2. Chống suy diễn Smoke Test & Trace Runtime thật
- Không suy diễn từ smoke/unit test giả; mọi khẳng định về hành vi `genOtp`, `validPhoneNumber`, `checkRuleGenOTP` và `AuthGenOtp` đều đối chiếu trực tiếp từ mã nguồn thực tế trên nhánh `main` khớp tag đang chạy production (`mobile-service: 2.0.0-cd8a052e`, `mobile-auth-gateway: 2.2.0-6bcdd741`).
- Phần source code của `landing-page-gateway` chưa có trên máy local được ghi nhận minh bạch là giới hạn quan sát (chỉ xác minh K8s manifest testing tại `workload-sre-testing`), không suy diễn logic bên trong repo này.

## 3. Kiểm tra Concurrency / Timeout / Data Continuity
- Phát hiện điểm yếu concurrency/abuse tại `mobile-service`: `checkRuleGenOTP` ([otp.logic.ts:53-89](file:///Users/trainguyen/Documents/work/mobile-service/logics/otp.logic.ts#L53-L89)) đọc `countTotal` từ MongoDB rồi mới `saveToHis` mà không có distributed lock hay Redis cooldown `SET NX`, đồng thời thiếu rate-limit theo IP nên dễ bị tấn công song song / xoay SĐT (SMS Pumping).

## 4. Kiểm tra Suy diễn / Báo cáo láo
- Đã kiểm chứng toàn bộ đường dẫn `file:line` trước khi ghi báo cáo; không chế tạo dữ liệu hay che giấu việc chưa có repo `landing-page-gateway`.
- Lần chạy `DG3` đầu tiên (`06_laya_summary_dg3_20261126T233612.json`) bị `UNVALIDATED` do prompt claims tiếng Việt đa mệnh đề khiến control không phân tách; đã hiệu chỉnh thành claims đơn ý tiếng Anh khớp nguyên văn mã nguồn theo `L003` và chạy lại đạt `PASS` (`EV-20261126T233837-7161`).

## 5. Self-Improvement Loop (Rà soát Lessons)
- **Áp dụng:** `L003` (hiệu chỉnh calibration claims khi gate `UNVALIDATED`), `L054` (Propose-Only tuyệt đối không sửa source code), `L069` (truy vết toàn bộ callchain đa gateway), `L071` (Direct Summary trước), `L072` (không suy diễn phần code không tồn tại cục bộ).
- **Rà soát vi phạm:** Lượt đầu phân loại nhầm sang T0 bỏ qua hồ sơ workspace dù đã đọc >3 file phân tích luồng & đề xuất giải pháp (Hook `H7` bắt đúng Rule #4/#9) → đã lập đầy đủ hồ sơ workspace và chạy `DG3` + `evidence_run.py` đúng quy trình.

## 6. Kết quả Decision Gate `/laya_router` (`DG3`)
- **Biên lai vật lý:** `EV-20261126T233837-7161` (`exit=0`) xác nhận [06_laya_summary_dg3_20261126T233659.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/audit-genotp-c7-landing-2026-11-26/06_laya_summary_dg3_20261126T233659.json)
- **Engine:** `http://127.0.0.1:8222/v1/predict` | `trusted_rounds: ['r1', 'r2']` | `dg3_gate: PASS` (`A-F1: ACCEPT`, `A-F2: ACCEPT`, `A-F3: ACCEPT`, `A-F4: ACCEPT`, `A-F5: ACCEPT` — `EV-20261126T233837-7161`).
