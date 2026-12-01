# Tasks — Audit `doc-cpqr.ini` vs CPQR v1.0

- [x] **T1 (Snapshot Source Spec):** Lưu nguyên văn Tài liệu CPQR v1.0 vào `source_doc_cpqr_v1.0.md` (mask email tác giả theo Rule #20) để lấy tọa độ `file:line` chính xác cho đối chiếu & DG3.
- [x] **T2 (Forensic Audit Nhóm A — A1..A7):** Đối chiếu từng câu, từng mã lỗi, từng số mục và lập luận của A1–A7 với `source_doc_cpqr_v1.0.md`.
- [x] **T3 (Forensic Audit Nhóm B — B1..B4):** Đối chiếu từng bẫy tích hợp B1–B4, kiểm tra tính đúng đắn kỹ thuật (JSON canonicalization, Gson/Jackson/Go, `reason`, timestamp, HTTP 417) và kiểm tra tuyên bố *"đúng như code đang chạy"*.
- [x] **T4 (Forensic Audit Nhóm C — C1..C4):** Đối chiếu 4 giới hạn kiến trúc C1–C4 với tài liệu gốc và rà soát giả định "As-Built v1.0".
- [x] **T5 (Gap Check — Điểm bỏ sót):** Rà soát toàn văn Tài liệu CPQR v1.0 (đặc biệt code mẫu JS/Java ở Mục 1.7–1.8, đặc tả từng trường ở Mục 2, luồng trạng thái ở Mục 3–4) để tìm các lỗi thực sự mà `doc-cpqr.ini` đã bỏ sót.
- [x] **T6 (DG3 Gate & Audit Report):** Chạy `laya_gate.py run --stage dg3`, xuất `audit_report_cpqr.md`, cập nhật `05_progress_cpqr.md` (`DONE`), chạy `verify_governance.py`.
- [x] **T7 (S4 Execute & S5 Post-Edit Audit — sau lệnh `update lại doc-cpqr.ini`):** Tạo restore-point `doc-cpqr.ini.bak`, cập nhật `/Users/trainguyen/Documents/review/doc-cpqr.ini` bám sát 1-1 theo `09_tasks_solution_cpqr.md`, xác thực cấu trúc bảng & diff (`EV-20261130T104142-8fcc`), chạy hậu kiểm `DG3` và `verify_governance.py`.
