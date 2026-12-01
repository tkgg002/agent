---
tier: T2
mode: audit
project: data-hub
---
# 01 Requirements — Audit lỗi Scan Array Flatten trên Live (Timeout, Chạy ngầm & Quét thiếu ~90%)

## Yêu cầu từ Anh (User)
- Audit nguyên nhân vì sao thao tác **Scan Array Flatten** trên môi trường Live gặp đồng thời 3 triệu chứng:
  1. Phản hồi quá lâu (latency cao vượt ngưỡng chờ).
  2. UI/API thông báo lỗi nhưng tác vụ thực tế vẫn chạy ngầm ở phía sau.
  3. Kết quả quét bị thiếu gần như ~90% dữ liệu.
- Kiểm tra lịch sử commit gần đây trên `centralized-data-service`, `cdc-cms-service`, `cdc-cms-web` để xác định chính xác commit/thay đổi nào đã làm hỏng hành vi gốc của hàm scan array flatten.
- Chế độ: **Audit & Propose-Only** (TUYỆT ĐỐI KHÔNG tự ý sửa source code khi chưa có `APPROVE` của Anh).

## Ràng buộc Thực thi (Technical Constraints — rút từ Boot S0 Lessons)
- **G2 (Propose-Only & Audit):** Chỉ đọc, truy vết `file:line` + `git log`/`git blame`, lập `09_tasks_solution_scan-array-flatten.md` và `audit_report_scan-array-flatten.md`, chờ `APPROVE`.
- **G3 (Laya Gate):** Chạy đủ `DG0` (Pre-Plan Critique), `DG1/DG2` (cho giải pháp đề xuất + Code Demo), và `DG3` (cho báo cáo Audit) qua `laya_gate.py`.
- **L020 (Detached Context & Cursor-Scoped Bounds):** Kiểm tra việc dùng context tách rời (`context.WithoutCancel` / `context.Background`), timeout tầng FE/CMS/Worker, và giới hạn batch/cursor/limit/filter khi scan.
- **L032 (Target-Route Deduplication & Nil/Field Guard):** Kiểm tra logic resolve target (`scan_array_target_resolver.go`) và xử lý mảng/flatten (`scan_service.go`, `scan_handler.go`).
