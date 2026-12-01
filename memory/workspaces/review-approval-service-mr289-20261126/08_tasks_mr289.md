# Tasks — Diff Review MR !289 (`approval-service`)

- **Workspace:** `review-approval-service-mr289-20261126` | **Suffix:** `mr289` | **Mode:** Propose-Only (Audit)
- **T1 (R0a/R0):** Chạy `mr_resolve.py` + xác nhận nhánh đích `develop` với User + chạy `scope.py` (5 files, +226/-0 LOC). — **DONE**
- **T2 (R3.0 + R1–R4):** So khuôn từ base (`ce824bd`, `9bd6a87`), rà soát 4 lens (Security, Logic, Design, Contract) + pack Fintech, chạy `go test ./...` qua `evidence_run.py` (`EV-20261126T153935-3a80`, `EV-20261126T154047-b945`). — **DONE**
- **T3 (R5/R6):** Chạy `laya_gate.py` (Mode A `dg3` + `resolve` → `PASS`, Mode B `review` → `BLOCK`), kiểm lại head SHA `d9c686da` trước R6, xuất `review_report_mr289.md` & `audit_report_mr289.md`, verify governance. — **DONE**
