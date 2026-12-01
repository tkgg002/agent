---
tier: Audit
repo: /Users/trainguyen/Documents/work/auto-reconcile-service
mr: https://gitlab.goopay.vn/goopay-services/auto-reconcile-service/-/merge_requests/56
suffix: mr56
---

# 01 Requirements — Diff Review MR !56 (`auto-reconcile-service`)

- **Mục tiêu:** Thực hiện Propose-Only Diff Review theo skill `diff-review` (4 lenses: Security, Logic, Design Pattern, Contract; 3-layer rules L1 -> L2 `fintech` -> L3 profile nếu có; pipeline R0a -> R6) cho MR !56 của repo `goopay-services/auto-reconcile-service`.
- **Ràng buộc thực thi (Technical Constraints từ Lessons & Core Rules):**
  - `G2` (Propose-Only): Tuyệt đối chỉ đọc & báo cáo, CẤM sửa bất kỳ source code nào trong repo đích.
  - `G1` (No Overwrite): Cấm `Overwrite: true` trên các file trong `agent/memory/`; append-only cho `05_progress_mr56.md`.
  - `G3` (Laya Gate): Chạy `laya_gate.py` (Mode B `review` + Mode A `run --stage dg3`) đủ `>=2 control_false` và `>=1 control_true`, mọi finding gắn `REF: <abs_path>:<start>-<end>` + quote thật.
  - `R3.0` (Template-first): Bắt buộc so khuôn từ `<base>` trước khi chạy R1/R2/R4 và ra `Design Verdict` (`ON-PATTERN` / `OFF-PATTERN` / `NO-TEMPLATE`).
  - `L076`, `L077`, `L079`, `L081`, `L082`, `L015`: Đặc biệt lưu ý concurrency/lock/network I/O, graceful shutdown, ticker-lock TTL, secret masking, fail-fast config & interface signature parity trong Golang backend.
  - `R5B` / `R5C`: Kiểm tra head SHA ở R0a và trước R6; kiểm tra trạng thái MR (`state`, `base_assumed`); kiểm tra đường lỗi thật của extension point bằng `evidence_run.py` nếu áp dụng.
