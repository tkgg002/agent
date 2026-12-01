# Tasks — Diff Review Round 2 MR !289 (`approval-service`, suffix: `mr289_r2`)

- **T1 (R0a/R0):** Fetch head SHA mới của MR !289, chạy `mr_resolve.py --target develop` và `scope.py` cho `mr289_r2`.
- **T2 (R3.0 + R1–R4):** Đối chiếu từng finding vòng 1 (F1–F6) với diff mới, kiểm tra phát sinh mới qua 4 lens, chạy `go test ./...` và offline suite qua `evidence_run.py`.
- **T3 (R5/R6):** Chạy `laya_gate.py` (`dg3` + `review` + `dg1` nếu có đề xuất), xác nhận lại head SHA trước R6, lưu `review_report_mr289_r2.md` & `audit_report_mr289_r2.md`, chạy `verify_governance.py`.
