# 08. Tasks — Audit Case C7 (`c7_genotp`)

- [x] **T1 — Truy vết toàn bộ caller của `mobile-service.genOtp` và `action: "mobile-signin"`:**
  - Context: `/Users/trainguyen/Documents/work/mobile-service/start.ts:51`, `/Users/trainguyen/Documents/work/mobile-service/publish/otp.publish.ts:32-126`, `/Users/trainguyen/Documents/work/mobile-auth-gateway/integrate-services/v1/auth/auth.genOtp.ts:6-15`, `/Users/trainguyen/Documents/work/mobile-auth-gateway/integrate-services/v1/auth/auth.register.ts:71-77`, `/Users/trainguyen/Documents/work/merchant-portal-gateway/integrate-services/v1/auth/auth.genOtp.ts:6-15`.
  - DoD: Lập bản đồ đầy đủ các luồng gọi hợp lệ và các cửa công khai (`authenticate: false`).

- [x] **T2 — Kiểm toán cơ chế validate SĐT, kiểm tra khách hàng & rate-limit trong `mobile-service` và `goopay-library`:**
  - Context: `/Users/trainguyen/Documents/work/package/helpers/function.helper.js:298-305`, `/Users/trainguyen/Documents/work/mobile-service/logics/otp.logic.ts:53-89`, `/Users/trainguyen/Documents/work/workload-sre-testing/goopay-testing/testing-application/onpremise-fpt/landing-page-gateway.yaml:133-165`.
  - DoD: Xác định đầy đủ nguyên nhân gốc rễ (Root Cause `F1..F5`) gắn `file:line`, phân biệt rõ `VERIFIED` vs giới hạn không có repo source `landing-page-gateway`.

- [x] **T3 — Kiểm định các phát hiện qua Decision Gate `DG3` (`laya_gate.py run --stage dg3`):**
  - Context: Bộ claims `A-F` có `REF:` nguyên văn + `>=2 control_false` + `>=1 control_true`.
  - DoD: `laya_gate.py` hoàn tất (`PASS`, `06_laya_summary_dg3_20261126T233659.json`), ghi kết quả vào `05_progress_c7_genotp.md` và `13_analysis_c7_genotp.md`.

- [x] **T4 — Xuất báo cáo Propose-Only & kiểm tra governance (`verify_governance.py`):**
  - Context: `13_analysis_c7_genotp.md`, `09_tasks_solution_c7_genotp.md`, `audit_report_c7_genotp.md`.
  - DoD: Không chỉnh sửa source code; trình 1 kiến trúc phòng thủ đa lớp tối ưu nhất và chờ `APPROVE` nếu User muốn chuyển sang triển khai code.
