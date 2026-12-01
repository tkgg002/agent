---
tier: Audit
mode: propose-only-audit
workspace: review-export-GP2-5588
suffix: gp2_5588
repo: /Users/trainguyen/Documents/work/centralized-export-service
base_ref: origin/develop (10dfef8)
head_ref: origin/fix/GP2-5588-export-one-month-window (9b6bd85)
---

# 01. Requirements — `/diff-review` `fix/GP2-5588-export-one-month-window` -> `develop`

## 1. Mục tiêu
`/diff-review` R0 -> R3.0 -> R1/R2/R3/R4 -> R5 -> R6 theo `agent/skills/diff-review/SKILL.md` (L1 base, L2 pack fintech nếu áp dụng; repo không có `.agent-project.json` nên không có L3). Diff 1 commit / 5 file (<=10) nên 4 lens chạy tuần tự bởi Brain. Propose-Only: không sửa source.

## 2. Ràng buộc
- Finding bắt buộc có `REF: path:start-end` + quote; gộp theo `root_cause`; không tự chấm điểm.
- Fetch lại SHA head trước R6; chạy đường lỗi thật qua `evidence_run.py`, không dựa vào mock.
- Cấm `git push`, `reset --hard`, sửa source.
