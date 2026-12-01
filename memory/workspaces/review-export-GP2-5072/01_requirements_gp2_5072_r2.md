---
tier: Audit
mode: diff-review
suffix: gp2_5072_r2
repository: /Users/trainguyen/Documents/work/centralized-export-service
base: origin/develop (1857993)
head: origin/feature/GP2-5072-partner-disbursement-export (0a71749)
merge_base: 1857993
created_at: 2026-11-18T09:00:00+07:00
agent: Claude Sonnet 5.5 (OpenCode)
---

# 01. Requirements — `/diff-review` GP2-5072 (r2, sau force-push)

## 1. Yêu cầu gốc
- Lệnh: `/diff-review --repo centralized-export-service --base origin/develop --head feature/GP2-5072-partner-disbursement-export --workspace review-export-GP2-5072`.
- Chế độ Propose-Only / Read-Only. Working tree đang ở `feat/GP2-5081`, KHÔNG checkout; chỉ `git diff/show` theo ref.

## 2. Sự thật đã xác minh (VERIFIED)
- Review r1 (suffix `gp2_5072`) dựa trên head `c1f36d3` / base `3eef807` đã STALE: sau `git fetch origin`, head bị force-update thành `0a71749` (1 commit `#add GP2-5072: export partner disbursement transactions from history v2`) và develop tiến lên `1857993`.
- Merge-base mới = `1857993` (= tip develop) → nhánh đã rebase sạch, diff chỉ còn phần GP2-5072: 25 file, +1623/−6 (gồm 9 file test).
- Repo không có `.agent-project.json` → L1 base + L2 fintech (thủ công); không profile → finding layer = HYPOTHESIS.

## 3. Ràng buộc từ lessons
- Quote trích từ `git show 0a71749:<path>`; không suy diễn từ unit test mock; test qua `evidence_run.py`; Propose-Only; không `git push`.

## 4. DoD
- `scope_gp2_5072_r2.json`, `review_report_gp2_5072_r2.md` verdict rõ; finding có `REF:` + quote; R5 có `06_laya_summary_*`; 05 có `DONE review`; `verify_governance.py` PASSED.
