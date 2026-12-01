# 08. Tasks — Diff Review `gp2_5072_review`

- [x] **T1 (R0 Scope & S2.5 DG0):** Chạy `tooling/diff_review/scope.py` với `--pack fintech` trên `origin/develop..origin/feature/GP2-5072-partner-disbursement-export`, đối chiếu merge-base, kiểm chứng các giả định ban đầu qua `laya_gate.py run --stage dg0`.
  - *Context:* `/Users/trainguyen/Documents/work/centralized-export-service` (`1857993..0a71749`).
  - *DoD:* Sinh `scope_gp2_5072_review.json`, `DG0 = PASS`.
- [x] **T2 (R1–R4 Deep 4-Lens Investigation & Cross-Repo Check):** Đọc toàn bộ diff và file đầy đủ tại `0a71749`, đối chiếu pattern chuẩn trên `develop` (ví dụ `GP2-5081`, `gp2-5068`) và đối chiếu đầu bên kia tại `core-trans-proxy-history-service-v2` / `admin-portal-gateway` / `merchant-portal-gateway`.
  - *Context:* Tất cả file thay đổi trong `scope_gp2_5072_review.json` + callers toàn repo + upstream/downstream services.
  - *DoD:* Tập hợp findings có `REF:` chính xác + trích dẫn code + phân loại `S0..S3`.
- [x] **T3 (Runtime/Typecheck/Unit Evidence):** Chạy typecheck / unit test / probe kiểm chứng qua `tooling/evidence_run.py` (không sửa repo gốc) để lấy biên lai `EV-...`.
  - *DoD:* Có biên lai `EV-...` trong `06_evidence/`.
- [x] **T4 (R5 Decision Gate DG3 Mode A + Mode B & S3 Remediation Proposal):** Chạy `laya_gate.py review` (Mode B) và `laya_gate.py run --stage dg3` (Mode A với `>=2 control_false` + `>=1 control_true`); lập `09_tasks_solution_gp2_5072_review.md` (Code Demo gợi ý sửa Propose-Only cho các điểm S1/S2).
  - *DoD:* `06_laya_summary_*.json` đạt `PASS` (hoặc resolve hợp lệ mọi `FLAG`), hoàn tất `09_tasks_solution_gp2_5072_review.md`.
- [x] **T5 (R6 Report, Final Audit & Governance Linter):** Xuất `review_report_gp2_5072_review.md`, `audit_report_gp2_5072_review.md`, cập nhật `05_progress_gp2_5072_review.md` (`DONE`) và chạy `verify_governance.py` đạt `PASSED`.
  - *DoD:* `verify_governance.py --workspace review-central-export-gp2-5072-2026-11-18 --suffix gp2_5072_review` trả `PASSED`.
