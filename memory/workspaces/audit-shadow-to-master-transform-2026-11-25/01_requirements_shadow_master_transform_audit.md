# Requirements: Kiểm tra chức năng Transform từ Shadow sang Master

tier: T1
mode: read-only-audit
workspace: audit-shadow-to-master-transform-2026-11-25
suffix: shadow_master_transform_audit
created_at: 2026-11-25T17:15:30+07:00

## 1. Yêu cầu của User
- Câu hỏi nguyên văn: `"chức năng tranform từ shadow -> master có chưa"`
- Mục tiêu kiểm chứng:
  - **R1:** Xác minh trong toàn bộ 3 repo chính của `data-hub` (`centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`) chức năng transform từ Shadow sang Master đã được triển khai hay chưa, gồm những tầng nào (Worker engine, Control Plane API, CMS UI).
  - **R2:** Xác minh danh sách đầy đủ các chiến lược (`transform_type`), các hàm transform cấp field (`transform_fn`), field directives (`@other_fields`, `@type_presence`), đích DB Master được hỗ trợ và các cơ chế kích hoạt (realtime, batch/manual, cron schedule).
  - **R3:** Phân biệt rõ phần **đã cài đặt strategy thật** trên Worker với phần **mới khai báo ở enum/UI** (chưa có strategy riêng và fallback về `copy_1_to_1`), đính kèm bằng chứng `file:line`.

## 2. Ràng buộc Thực thi (Technical Constraints từ S0 Boot)
- **Propose-Only / Read-Only:** Chỉ đọc code và lập báo cáo vật lý; **cấm sửa source code** trong `data-hub`.
- **Zero-Speculation:** Mọi khẳng định phải gắn đường dẫn file và dòng code thực tế (`file:line`), không suy diễn từ README cũ (đã đối chiếu trực tiếp `flatten.go` cho `OrphanKeySuffixes`).
- **No Shadow Files (Rule #4/#9) & Decision Gate DG3 (Rule #10):** Do phạm vi tra cứu vượt ngưỡng T0 (đọc trên 3 repo, 18 file dự án), bắt buộc lưu hồ sơ vật lý vào `memory/workspaces/audit-shadow-to-master-transform-2026-11-25/`, kiểm định các phát hiện qua `laya_gate.py --stage dg3` và chạy `verify_governance.py`.
- **Lesson áp dụng:** `L087` (kiểm tra `transmute_realtime_gate.go` cho luồng kích hoạt realtime), `L095` (kiểm tra cơ chế spec-driven transform & multi-source).
