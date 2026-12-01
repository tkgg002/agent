---
tier: Audit
suffix: mr289
repo: /Users/trainguyen/Documents/work/approval-service
mr: https://gitlab.goopay.vn/goopay-services/approval-service/-/merge_requests/289
mode: propose-only
---

# Requirements — Diff Review MR !289 (`approval-service`)

- **Mục tiêu:** Review MR !289 của `goopay-services/approval-service` theo quy trình `/diff-review` (R0a → R0 → R3.0 → R1–R4 → R5 Gate → R6 Report), chế độ Propose-Only (chỉ đọc & báo cáo, không sửa source code).
- **Ràng buộc kỹ thuật (từ GEMINI.md & Lessons INDEX):**
  - Mọi finding bắt buộc có `REF: <abs_path>:<start>-<end>` + trích code thật (L015).
  - R3.0 So khuôn từ base trước khi đánh giá các lens (L007, mục 5A).
  - Không tự sửa source code, không chạy `git push`/`reset --hard` (G2, Rule #15).
  - Mọi khẳng định build/test chạy qua `evidence_run.py` lấy biên lai `EV-...` (G4, L067).
  - Kiểm chứng qua `laya_gate.py` (Mode B review + Mode A dg3) sau cùng (G3, L017).
  - Không ghi token/secret vào workspace (Rule #20).
