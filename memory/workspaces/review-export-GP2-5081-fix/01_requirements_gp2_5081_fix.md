---
tier: Audit
mode: diff-review
suffix: gp2_5081_fix
repository: /Users/trainguyen/Documents/work/centralized-export-service
base: origin/develop (10dfef8f89c83e5d98552c630b41af52a661ec7a)
head: origin/feat/GP2-5081-stt-transid-columns (28a2c8e22c8669a81c609a312db4fc361ec1edca)
merge_base: 10dfef8f89c83e5d98552c630b41af52a661ec7a
created_at: 2026-11-25T09:09:35+07:00
agent: Claude Sonnet 5.5 (OpenCode)
---

# 01. Requirements — `/diff_review` GP2-5081 (thêm cột STT + Mã giao dịch)

## 1. Yêu cầu gốc
- User: `/diff_review --repo centralized-export-service --base origin/develop --head feat/GP2-5081-stt-transid-columns --workspace review-export-GP2-5081-fix`. Propose-Only, không checkout working tree chính, không push.

## 2. Sự thật đã xác minh (VERIFIED)
- `git fetch origin` 2026-11-25T09:09: develop `10dfef8`, head `28a2c8e` (1 commit, 3 file, +53/-36). Head nằm trước develop 0 commit, chưa merge (`merge-base --is-ancestor` = NOT_MERGED).
- Commit duy nhất `28a2c8e` (uyen.phuong, 2026-11-20): "PartnerCollectionTransExport: add the STT and Mã giao dịch columns".
- Repo không có `.agent-project.json` → chỉ nạp L1 base (+ pack fintech theo `--pack` nếu cần).

## 3. Ràng buộc (từ lessons)
- L005/L067: so khuôn + callchain đến writer; L046/L065: không mock, chạy thật; L052: Propose-Only.
- Quote từ worktree detached đúng SHA; test chạy qua `evidence_run.py`.

## 4. DoD
- scope_gp2_5081_fix.json, review_report_gp2_5081_fix.md (Design Verdict + Verdict), dg3 gate, 05 có DONE, verify_governance PASSED.
