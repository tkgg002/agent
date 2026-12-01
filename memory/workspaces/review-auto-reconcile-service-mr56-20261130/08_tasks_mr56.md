# 08 Tasks — Diff Review MR !56 (`auto-reconcile-service`)

1. **R0a MR-RESOLVE:** Chạy `mr_resolve.py --repo /Users/trainguyen/Documents/work/auto-reconcile-service --mr https://gitlab.goopay.vn/goopay-services/auto-reconcile-service/-/merge_requests/56 --out .../mr_mr56.json`. Xác minh `source`, `target_branch`, `state`, `head_sha`, `base_sha`, `unavailable`.
2. **R0 SCOPE:** Chạy `scope.py` (0 token) với `--base <base_sha> --head origin/mr/56 --pack fintech` (và `--manifest` nếu có) -> `scope_mr56.json`.
3. **R3.0 SO KHUÔN (Template-first, chạy đầu tiên):** Tìm khuôn trên `<base>`, lập bảng so khuôn theo lớp, đo số liệu 0-token và ra `Design Verdict` (`ON-PATTERN` / `OFF-PATTERN` / `NO-TEMPLATE`).
4. **R1 Security / R2 Logic / R3 Design / R4 Contract:** Đọc checklist L1 + L2 `fintech`, kiểm tra diff + callers + đường lỗi thật (qua `evidence_run.py` khi khả thi), thu thập findings có `REF: <abs_path>:<start>-<end>` + quote thật + `root_cause`.
5. **R5 GATE:** Chạy `laya_gate.py review` (Mode B, `--max-rounds 3`) và `laya_gate.py run --stage dg3` (Mode A với `>=2 control_false`, `>=1 control_true`).
6. **R6 REPORT & S6 CLOSE:** Fetch/check lại head SHA (`ls-remote`), tổng hợp & khử trùng theo `root_cause` + `REF` vào `review_report_mr56.md` và `audit_report_mr56.md`, append `DONE` vào `05_progress_mr56.md`, chạy `verify_governance.py`.
