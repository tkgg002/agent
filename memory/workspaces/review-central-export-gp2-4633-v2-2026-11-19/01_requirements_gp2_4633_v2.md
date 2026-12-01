---
tier: T2
mode: propose-only-audit
workspace: review-central-export-gp2-4633-v2-2026-11-19
suffix: gp2_4633_v2
repo: /Users/trainguyen/Documents/work/centralized-export-service
base_ref: origin/develop
head_ref: origin/feat/GP2-4633
---

# 01. Requirements — Diff Review v2 (`feat/GP2-4633` -> `develop`)

## 1. Mục tiêu
Kiểm tra lại bản push mới trên nhánh `origin/feat/GP2-4633` merge vào `origin/develop` tại `/Users/trainguyen/Documents/work/centralized-export-service` theo quy trình `/diff-review` 4 lăng kính (`Design Pattern`, `Logic & Runtime`, `Contract`, `Security`), đối chiếu với 5 phát hiện ở vòng 1 (`F-01`..`F-05`), chế độ **Propose-Only** (không tự sửa source code dự án, không `git push`).

## 2. Ràng buộc Thực thi từ Lessons & Kiến trúc Hệ thống (Technical Constraints)
- **`L107` (One-Way Database Migration Flag Grounding):** `TRANS_HIS_EXPORT_SOURCE` là cờ chuyển đổi một chiều sang `postgres`, không bao giờ bật ngược `mongo`. Giữ quy ước `transHisModelNames()`, không bắt lỗi giả `mongo`.
- **`L108` (Hardcoded Batch Size Shadowing):** Kiểm tra kích thước lô (`chunkSize`, `limit`) không tạo trần ngầm làm rớt dữ liệu.
- **`L109` (Preserve Small-Chunk Streaming Over Capped Sync Pre-Filters):** Tôn trọng kiến trúc streaming `chunkSize: 500` + `subQueryClass` + `mergeData` của `BaseExportProcessor`.
- **No Shadow Files & Propose-Only (`G1`–`G4`):** Lưu đầy đủ hồ sơ T2 tại workspace `review-central-export-gp2-4633-v2-2026-11-19`, chạy probe runtime thực tế qua `evidence_run.py` lấy biên lai `EV-...`, kiểm định qua `laya_gate.py` (`dg0`, `dg1`, `dg3`, `review`), và pass `verify_governance.py`.
