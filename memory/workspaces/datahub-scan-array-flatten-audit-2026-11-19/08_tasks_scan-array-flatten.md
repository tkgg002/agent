# 08 Tasks — Audit Scan Array Flatten (Live)

- [x] **T-1 (S2 Investigate — End-to-End Trace & Git Regression Audit):**
  - Context: Truy vết toàn luồng từ UI (`cdc-cms-web`) -> CMS API (`cdc-cms-service`) -> Worker/CDS (`centralized-data-service/internal/handler/scan/scan_handler.go`, `internal/service/source/scan_service.go`, `scan_array_target_resolver.go`, `transmute/flatten.go`) + đối chiếu `git log -p` các commit gần đây.
  - Logs/Test: `git log -p` (`EV-20261119T170014-3b84`), đọc source `file:line`, kiểm tra timeout cấu hình (axios/proxy/HTTP client/NATS/context) và thuật toán quét/filter/limit/batch.
  - DoD: Đã chỉ rõ `VERIFIED` root cause kèm `file:line` và commit hash `9d41783` cho cả 3 hiện tượng: (1) phản hồi lâu, (2) báo lỗi trên UI nhưng vẫn chạy ngầm, (3) quét thiếu ~90%.
- [x] **T-2 (S2.5 DG0 + S3 Single Best Solution + DG1/DG2 + DG3 Audit Report):**
  - Context: Phản biện giả định qua `DG0`, thiết kế 1 phương án khắc phục tối ưu nhất kèm Code Demo trong `09_tasks_solution_scan-array-flatten.md`, lập báo cáo kiểm toán đầy đủ trong `audit_report_scan-array-flatten.md`.
  - Logs/Test: Đã chạy `laya_gate.py` cho `dg0`, `dg1` (gộp S-* & D-*), `dg3` (`EV-20261119T170158-59c7`) và `verify_governance.py`.
  - DoD: Tất cả cổng Decision Gate và Governance Linter đạt trạng thái hợp lệ; trình bày rõ ràng cho Anh và dừng chờ `APPROVE`.
- [ ] **T-3 (S4 Execute — CHỜ USER APPROVE):**
  - Context: Khắc phục triệt để các lỗi regression trên `cdc-cms-web` / `cdc-cms-service` / `centralized-data-service` theo `09_tasks_solution_scan-array-flatten.md`.
  - Logs/Test: Unit tests + runtime check qua `evidence_run.py`.
  - DoD: Chỉ thực thi sau khi có lệnh `APPROVE` rõ ràng từ Anh.
