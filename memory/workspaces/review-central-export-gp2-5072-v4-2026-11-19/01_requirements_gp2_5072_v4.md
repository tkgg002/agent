---
tier: T2
mode: propose-only-audit
workspace: review-central-export-gp2-5072-v4-2026-11-19
suffix: gp2_5072_v4
repo: /Users/trainguyen/Documents/work/centralized-export-service
base_ref: origin/develop (1857993)
head_ref: origin/feature/GP2-5072-partner-disbursement-export (11458f7)
delta_ref: af1544b..11458f7
---

# 01. Requirements — Diff Review v4 (`GP2-5072` commit `11458f7`)

## 1. Mục tiêu
Review bản push mới `11458f7` (`#update GP2-5072: filter transactionType per chunk instead of a capped order lookup`) trên nhánh `origin/feature/GP2-5072-partner-disbursement-export` merge vào `origin/develop` (`1857993`) tại `/Users/trainguyen/Documents/work/centralized-export-service` theo quy trình `/diff-review` 4 lăng kính (`Design Pattern`, `Logic & Runtime`, `Contract`, `Security`) và chế độ **Propose-Only** (tuyệt đối không sửa source code repo).

## 2. Ràng buộc Thực thi từ Lessons & Chỉ thị trực tiếp của Anh (Technical Constraints)
- **`L107` (One-Way Database Migration Flag Grounding):** `TRANS_HIS_EXPORT_SOURCE` là cờ chuyển đổi một chiều sang `postgres`, không bao giờ bật ngược lại `mongo`. Giữ nguyên quy ước `transHisModelNames()` giống `partner-collection-trans.export.ts`, **CẤM** bắt lỗi fallback `mongo`.
- **`L109` (Preserve Small-Chunk Streaming Over Capped Sync Pre-Filters):** `chunkSize: 500` kết hợp `subQueryClass` theo lô 500 và lọc/trộn trong `mergeData` rồi ghi tuần tự ra Excel là triết lý kiến trúc cốt lõi của hệ thống background export (ưu tiên bounded memory & ghi file Excel ổn định hơn tốc độ). **CẤM** phê phán `chunkSize: 500` hay đề xuất lại pre-filter có trần `10,000`.
- **`L108` (Hardcoded Batch Size Shadowing):** Kiểm tra không còn trần cứng làm rớt dữ liệu âm thầm.
- **No Shadow Files & Propose-Only (`G1`, `G2`, `G3`, `G4`):** Lưu đầy đủ hồ sơ T2 tại workspace `review-central-export-gp2-5072-v4-2026-11-19`, chạy probe runtime thực tế qua `evidence_run.py`, kiểm định qua `laya_gate.py` (`dg0`, `dg1`, `dg3`, `review`), và pass `verify_governance.py`.
