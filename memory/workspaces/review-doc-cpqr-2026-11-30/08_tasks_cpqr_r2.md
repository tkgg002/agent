# Tasks — Audit Vòng 2 (`cpqr_r2`)

- [x] **T1 (Extract & Diff 3 bản `.docx`):** Trích xuất `0955`, `1145`, `1326` (mask PII email) và diff từng dòng `0955 -> 1145` và `1145 -> 1326`.
- [x] **T2 (Verify `doc-cpqr.ini` 11:59 vs `1145` & `1326`):** Kiểm tra trạng thái vá từng mục trong `doc-cpqr.ini` trên bản mới nhất `(2).docx` (13:26).
- [x] **T3 (Regression & Residual Audit trên `(2).docx`):** Rà soát lỗi mới phát sinh (trường ma `partnerTransactionId` trong Cancel ở dòng 131, đổi ngược `NOT_FOUND` `amount`/`transactionTime` từ `0` sang giá trị lệnh Cancel) và các lỗi vòng 1 còn tồn đọng (`A8` lặp 3 header `GP-SIGN`, `M2` `PROCESSING` vs `114`, thiếu Mục 1.5, thiếu JSON sample `401`/`422`, `A9`, Request `bodySign`).
- [x] **T4 (Evidence + DG1 + DG3 + S6 Close):** Thu thập biên lai `EV-`, tạo `09_tasks_solution_cpqr_r2.md` & `audit_report_cpqr_r2.md`, chạy `DG1` & `DG3` (`PASS`), chạy `verify_governance.py --suffix cpqr_r2`.
