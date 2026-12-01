---
tier: T2
suffix: recon_in_flight
status: DONE
---

# 08. Tasks — Điều tra & Đề xuất sửa lỗi `reconcile skipped: previous cycle in flight`

## Task List
- [x] **T1 (S2 Investigate — Scheduler & Guard):** Đọc toàn bộ `centralized-data-service/internal/server/server_jobs.go` và các file liên quan tới reconcile scheduler/runner (`inFlight`, context timeout, panic recovery, concurrency, lock).
- [x] **T2 (S2 Investigate — Deep Call Chain):** Truy vết sâu hàm reconcile được gọi từ `server_jobs.go` xuống `internal/service/recon/*`, `internal/handler/recon/*`, `internal/repository/*` để tìm mọi điểm có thể hang/block vĩnh viễn, deadlock, thiếu timeout, hoặc không release trạng thái `inFlight`.
- [x] **T3 (S2 Investigate — Runtime/Log/DB Read-Only Evidence):** Kiểm tra process/log/DB cục bộ (read-only, nếu đang chạy) và lịch sử git gần nhất (`git log`) để đối chiếu thực tế vì sao "lần chạy reconcile nào cũng lỗi này".
- [x] **T4 (S2.5 Pre-Plan Critique — DG0):** Phản biện mọi giả thuyết đối chiếu `file:line` & runtime thật; chạy `laya_gate.py run --stage dg0`.
- [x] **T5 (S3 Solution + Code Demo & DG1/DG2):** Viết duy nhất 1 giải pháp tối ưu + Code Demo vào `09_tasks_solution_recon_in_flight.md`, chạy `laya_gate.py run --stage dg1` (gộp `S-*` + `D-*`), trình User chờ `APPROVE` (Propose-Only).
- [x] **T6 (S4 Execute — chỉ sau APPROVE):** Restore-point -> sửa code -> viết/chạy unit test & `evidence_run.py` -> S5 Adversarial Audit + `DG3` -> `audit_report_recon_in_flight.md` -> S6 `verify_governance.py`.

## Definition of Done (Propose Phase)
- Root cause được chứng minh 100% bằng `file:line` (và runtime/git evidence nếu có), tách bạch `VERIFIED` vs `HYPOTHESIS`.
- `DG0` và `DG1+DG2` đều `PASS` trên VegaML/Laya Gate.
- `09_tasks_solution_recon_in_flight.md` tồn tại vật lý với Code Demo đầy đủ và hiển thị trên chat.
- Chưa chỉnh sửa bất kỳ dòng source code nào.
