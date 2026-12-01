---
tier: T2
mode: propose-only-audit
workspace: review-central-export-gp2-4633-v3-2026-11-19
suffix: gp2_4633_v3
repo: /Users/trainguyen/Documents/work/centralized-export-service
base_ref: origin/develop (10dfef8)
head_ref: origin/feat/GP2-4633 (8dfc47c)
---

# 01. Requirements — Deep `/diff-review` (`feat/GP2-4633` `8dfc47c` -> `develop` `10dfef8`)

## 1. Mục tiêu
Thực hiện `/diff-review` chuyên sâu, đầy đủ từng bước `R0 -> R3.0 -> R1/R2/R3/R4 (song song 4 lens sub-agents cho diff 19 files > 10 files) -> R5 -> R6` theo đúng `agent/skills/diff-review/SKILL.md`, bộ luật 3 lớp (`base/{design,logic,security,contract}.md` + `packs/fintech.md`) và mẫu chuẩn `tooling/diff_review/report_template.md` trên nhánh `origin/feat/GP2-4633` (`8dfc47c`) so với `origin/develop` (`10dfef8`).

## 2. Ràng buộc Thực thi từ Lessons (`L107`–`L110`) & Kỷ luật `/diff-review`
- **`L107` & `L110`:** Cờ `TRANS_HIS_EXPORT_SOURCE` cắt chuyển một chiều sang `postgres`, không bật ngược `mongo`: (a) không bắt viết thêm tương thích cho nhánh `mongo`; (b) bắt buộc phản biện và yêu cầu gỡ mọi thay đổi tràn phạm vi chạm vào shared handler của nhánh `mongo` (`GetAllTransHisExportHandler.ts`) hoặc cờ disk-spill sort trong vòng lặp phân trang.
- **`L108` & `L109`:** Tôn trọng triết lý streaming `chunkSize: 500` + `subQueryClass` + `mergeData`, không đề xuất trần pre-filter gây mất bản ghi.
- **Chuẩn `/diff-review` nghiêm ngặt:** R3.0 So khuôn chạy đầu tiên; diff 19 files (>10) chạy song song 4 sub-agents chuyên biệt cho 4 lens; chạy mọi lệnh grep 0-token trong file luật; chạy đường lỗi thực tế của điểm mở rộng qua `evidence_run.py`; kiểm tra đối chiếu từng dòng toàn bộ 19 files (cả production lẫn unit/integration test); tuân thủ đúng `report_template.md`.
