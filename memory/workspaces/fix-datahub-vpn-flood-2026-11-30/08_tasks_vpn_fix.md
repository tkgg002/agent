# 08. Tasks — Thiết Kế & Thực Thi Bịt Lỗi Bắn VPN Trên 3 Repo `data-hub`

- [x] **S1 Intake & S2 Verify:** Kiểm tra toàn bộ caller, interface, unit test hiện hữu của các hàm mục tiêu trên 3 repo để bảo đảm phương án không phá backward-compatibility.
- [x] **S2.5 Pre-Plan Critique (`DG0`):** Phản biện mọi điểm dễ vỡ (fail-closed `topic_helper` vs unit test/SFTP, `ConnectorReader` interface vs cache/singleflight, `ReconSourceAgent` breaker vs dial cooldown, `TransmuteJobStatus` vs React Query/ref) và chạy `laya_gate.py run --stage dg0`.
- [x] **S3 Solution & Code Demo (`09_tasks_solution_vpn_fix.md`):** Lập 1 phương án duy nhất ánh xạ 1-1 `F1..F5` kèm Code Demo chi tiết cho cả 3 repo + kế hoạch kiểm thử thật.
- [x] **DG1 + DG2 Gate:** Chạy `laya_gate.py run --stage dg1` & `dg2` cho giải pháp và Code Demo, chạy `verify_governance.py --stage S3`, trình User và dừng chờ `APPROVE` trước khi chạy S4.
- [x] **S4 Execute (sau `APPROVE`):** Tạo git restore-point local trên cả 3 repo, áp dụng code F1..F5 (bản v2 + 3 ràng buộc biên), viết unit test chốt chặn từng lỗi, chạy `go test -race` / `go build` / `tsc` / `vite build` / `eslint` qua `evidence_run.py`.
- [x] **S5 Adversarial Audit & S6 Close:** Audit từng dòng `git diff`, chạy `DG3` (`PASS`), hoàn thiện `audit_report_vpn_fix.md`, chạy `verify_governance.py --stage S6`.
