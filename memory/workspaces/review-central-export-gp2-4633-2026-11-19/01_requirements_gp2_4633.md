---
tier: T2
mode: propose-only-audit
workspace: review-central-export-gp2-4633-2026-11-19
suffix: gp2_4633
repo: /Users/trainguyen/Documents/work/centralized-export-service
base_ref: origin/develop
head_ref: origin/feat/GP2-4633
---

# 01. Requirements — Diff Review (`feat/GP2-4633` -> `develop`)

## 1. Mục tiêu
Thực hiện review nhánh `origin/feat/GP2-4633` merge vào `origin/develop` trên repository `/Users/trainguyen/Documents/work/centralized-export-service` tương tự quy trình đã làm cho `GP2-5072`: đánh giá đầy đủ 4 lăng kính (`Design Pattern`, `Logic & Runtime`, `Contract`, `Security`) theo chuẩn `/diff-review`, chế độ **Propose-Only** (tuyệt đối không tự sửa source code dự án và không `git push`).

## 2. Ràng buộc Thực thi từ Lessons & Kiến trúc Hệ thống (Technical Constraints)
- **`L107` (One-Way Database Migration Flag Grounding):** Nếu nhánh chạm tới export lịch sử giao dịch dùng `TRANS_HIS_EXPORT_SOURCE`, ghi nhớ đây là cờ chuyển đổi một chiều sang `postgres`, không bao giờ bật ngược `mongo` (không báo lỗi giả `mongo`).
- **`L108` (Audit Hardcoded Batch Sizes Shadowing Env Config):** Rà soát kỹ các kích thước lô (`chunkSize`, `batchSize`, `limit`) xem có ghi đè biến môi trường ngoài ý muốn hoặc áp trần cứng gây rớt dữ liệu âm thầm không.
- **`L109` (Preserve Small-Chunk Streaming Over Capped Sync Pre-Filters):** Tôn trọng triết lý kiến trúc cốt lõi của `centralized-export-service`: ưu tiên đọc/trộn theo lô nhỏ (`chunkSize` vừa phải + `subQueryClass` + `mergeData`) và ghi streaming tuần tự ra Excel với bộ nhớ giới hạn (bounded memory) hơn là gom mảng lớn hoặc áp trần pre-filter gây mất bản ghi.
- **No Shadow Files & Propose-Only (`G1`–`G4`):** Lưu đầy đủ hồ sơ T2 tại workspace `review-central-export-gp2-4633-2026-11-19`, chạy probe runtime thực tế qua `evidence_run.py` lấy biên lai `EV-...`, kiểm định qua `laya_gate.py` (`dg0`, `dg1`, `dg3`, `review`), và pass `verify_governance.py`.
