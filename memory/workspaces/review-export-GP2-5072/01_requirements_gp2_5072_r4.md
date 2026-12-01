---
tier: Audit
mode: diff-review
suffix: gp2_5072_r4
repository: /Users/trainguyen/Documents/work/centralized-export-service
base: origin/develop (1857993)
head: origin/feature/GP2-5072-partner-disbursement-export (11458f7)
merge_base: 1857993
created_at: 2026-11-19T09:20:00+07:00
agent: Claude Sonnet 5.5 (OpenCode)
---

# 01. Requirements — `/diff-review` GP2-5072 (r4, sau 3 commit viết lại theo khuôn thu hộ)

## 1. Yêu cầu gốc
- User: tác giả đã đẩy commit sửa các lỗi; đọc commit mới, đánh giá thay đổi, báo em tìm ra bao nhiêu lỗi trong các lần review trước. Propose-Only, không checkout working tree, không push.

## 2. Sự thật đã xác minh (VERIFIED)
- `git fetch origin`: head `3ed03e0` → `11458f7` (3 commit `fcbfdc9`, `af1544b`, `11458f7`); develop vẫn `1857993`. 15 file, +989/−7 (r3: 26 file, +1859/−9).

## 3. Ràng buộc
- `git fetch` + so SHA ngay trước R0 và ngay trước verdict; quote từ worktree detached ở đúng SHA; test chạy qua `evidence_run.py`; không suy diễn từ mock; chạy cả SAGA cho đường lỗi.

## 4. DoD
- scope r4, review_report_gp2_5072_r4.md (verdict + Dropped), dg3 PASS, 05 có DONE, verify_governance PASSED.
