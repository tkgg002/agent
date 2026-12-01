# Requirements — Diff Review MR !416 (`admin-portal-gateway`)

tier: T1
mode: audit-propose-only
- **repo:** `/Users/trainguyen/Documents/work/admin-portal-gateway`
- **mr:** `https://gitlab.goopay.vn/goopay-services/admin-portal-gateway/-/merge_requests/416`
- **head_ref:** `origin/mr/416` (`6245bb277cddff633a20b990a10d7741770eb22b`, `origin/feat/GP2-5647`)
- **target_branch:** `testing-1.12.0` (`target_source=user`, `base_sha=2ea67eb5b156bd12310ac6ddaff3fafc2f303cb9`)

## Yêu cầu
Thực hiện `/diff-review` (Propose-Only, 4 Lens × 3-Layer Rules, R0 → R6) cho MR !416 của `admin-portal-gateway`, bao gồm:
1. R0a/R0: Chốt `target_branch` với User, tính `scope_mr416.json`.
2. R3.0 So khuôn (Template-first) so với commit gần nhất trên nhánh đích.
3. R1 Security, R2 Logic, R3 Design, R4 Contract.
4. R5 Decision Gate (`laya_gate.py` Mode B `review` + Mode A `dg3`).
5. R6 Report (`review_report_mr416.md`) + cập nhật `05_progress_mr416.md`.
