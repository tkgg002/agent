# Tasks — `fix_datahub_review` (Tier: T2)

- [x] S1 Intake: `01_requirements_fix_datahub_review.md`, `05_progress_fix_datahub_review.md`, `08_tasks_fix_datahub_review.md`
- [x] S2 Investigate (Read-Only): đọc sâu call-site cho F1..F29 trên 3 repo (CDS, CMS, Web), xác nhận từng giả định trước khi thiết kế
- [x] S2.5 Pre-Plan Critique (`DG0` qua `laya_gate.py run --stage dg0`): `PASS` (`06_laya_summary_dg0_20261126T163225.json`)
- [x] S3 Solution: thiết kế phương án tối ưu duy nhất ánh xạ 1-1 `F1..F29` + Code Demo vào `09_tasks_solution_fix_datahub_review.md`
- [x] DG1 + DG2 (`laya_gate.py run --stage dg1` gộp `S-*` + `D-*`): `dg1=PASS`, `dg2=PASS` → trình User, DỪNG CHỜ `APPROVE`
- [x] S4 Execute (sau `APPROVE`): restore-point local, implement 29/29 findings (`F1..F29`) trên 3 repo (CDS/CMS/Web), chạy build/vet/tsc/unit & real-PG tests lấy biên lai `EV-*`
- [x] S5 Adversarial Final Audit + Self-Healing (`F7`/`F8`) + Security Scan (`0 hits`) + `DG3=PASS` (`06_laya_summary_dg3_20261126T173710.json`) → `audit_report_fix_datahub_review.md`
- [x] S6 Close: append `DONE` vào `05_progress_fix_datahub_review.md` & chạy `verify_governance.py --workspace fix-datahub-review-2026-11-26 --suffix fix_datahub_review`
