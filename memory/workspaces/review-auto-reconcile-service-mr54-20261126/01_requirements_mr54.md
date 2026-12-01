---
tier: Audit
repo: /Users/trainguyen/Documents/work/auto-reconcile-service
mr: https://gitlab.goopay.vn/goopay-services/auto-reconcile-service/-/merge_requests/54
suffix: mr54
---

# 01 Requirements — Diff Review MR !54 (`auto-reconcile-service`)

- **Mục tiêu:** Thực hiện Propose-Only Diff Review theo skill `diff-review` (4 lenses: Security, Logic, Design Pattern, Contract; 3-layer rules L1 -> L2 -> L3; R0a -> R6) cho MR !54 của repo `goopay-services/auto-reconcile-service`.
- **Ràng buộc thực thi (Technical Constraints từ Lessons):**
  - `L007`: Bắt buộc kiểm tra Design Pattern, Layer Dependency, Template-first (R3.0) trước khi kết luận.
  - `L054`: Tuyệt đối Propose-Only, cấm sửa bất kỳ source code nào.
  - `L015` / `L017`: Mọi finding phải gắn `REF: <abs_path>:<start>-<end>` + trích code thật; chạy `laya_gate.py` đủ control_false & control_true.
  - `L071`: Mở đầu phản hồi bằng Direct Summary 2–4 câu, không khoe số lỗi.
