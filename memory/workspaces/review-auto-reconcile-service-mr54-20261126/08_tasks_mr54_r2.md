# 08 Tasks — Diff Review Round 2 MR !54 (`mr54_r2`)

- [ ] **R0a MR-RESOLVE:** Re-fetch MR !54 với `--target develop` → `mr_mr54_r2.json`, ghi nhận SHA mới & danh sách commit mới kể từ `32fd4e48`.
- [ ] **R0 SCOPE:** Checkout detached `origin/mr/54` mới, chạy `scope.py` → `scope_mr54_r2.json` và chạy `go test ./...` qua `evidence_run.py`.
- [ ] **R1–R4 DELTA + FULL VERIFICATION:** Kiểm tra từng commit mới và xác minh từng issue từ vòng 1 (`mr54`) đã đóng hay còn tồn tại / phát sinh lỗi mới.
- [ ] **R5 GATE:** Chạy `laya_gate.py` (Mode A `dg1` + `dg3`, Mode B `review` trên delta) với `REF:` verbatim + controls.
- [ ] **R6 REPORT:** Tái kiểm head SHA, lập `review_report_mr54_r2.md`, `09_tasks_solution_mr54_r2.md`, `audit_report_mr54_r2.md`, append `DONE` vào `05_progress_mr54.md`, chạy `verify_governance.py`.
