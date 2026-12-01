---
tier: Audit
mode: diff-review
suffix: gp2_5072_r3
repository: /Users/trainguyen/Documents/work/centralized-export-service
base: origin/develop (1857993)
head: origin/feature/GP2-5072-partner-disbursement-export (3ed03e0)
merge_base: 1857993
created_at: 2026-11-18T16:55:00+07:00
agent: Claude Sonnet 5.5 (OpenCode)
---

# 01. Requirements — `/diff-review` GP2-5072 (r3, sau 2 commit apply-review)

## 1. Yêu cầu gốc
- `/diff-review --repo centralized-export-service --base origin/develop --head feature/GP2-5072-partner-disbursement-export --workspace review-export-GP2-5072`. Propose-Only, không checkout working tree, không push.

## 2. Sự thật đã xác minh (VERIFIED)
- r2 (head 0a71749) STALE: nhánh có thêm commit 579e611 + 3ed03e0 (16:07) áp dụng các góp ý r2. Lần này em cũng **chưa fetch lại ở r2-addendum** nên đã review code cũ: sai quy trình, lỗi của reviewer.
- Head r3 = 3ed03e0; merge-base = develop tip 1857993; 26 file, +1859/-9.

## 3. Ràng buộc
- Luôn `git fetch` + so SHA ngay trước R0 và ngay trước khi báo verdict; quote từ worktree detached ở đúng SHA; test chạy qua `evidence_run.py`; không suy diễn từ mock.

## 4. DoD
- scope r3, review_report_gp2_5072_r3.md (verdict + Dropped), R5 summary, 05 có DONE, verify_governance PASSED.
