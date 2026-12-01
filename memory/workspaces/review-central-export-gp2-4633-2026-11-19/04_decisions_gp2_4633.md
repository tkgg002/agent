# 04. Architecture & Gate Decisions — `gp2_4633`

- **[2026-11-19T10:06:05+07:00] Resolve `DG0 / C-CONTRA-01` (`FLAG` -> `ACCEPT`):**
  - Bằng chứng vật lý trực tiếp tại `REF: /Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/data-transfers/params/trans-his/partner-user-reserve-export.params.ts:15-25`: hàm `ExceedDateRangeValidator.validate` dòng 23 trả về `return dateDiff <= MAX_DAYS_EXPORT;` mà không kiểm tra `dateDiff >= 0`, đã được tái hiện thực nghiệm qua biên lai `EV-20261119T100227-4e3b` (`invertedDateAccepted: true`).
- [2026-11-19T10:06:52+07:00] [Agent:laya_gate] DG0 C-CONTRA-01 FLAG resolved: REF: /Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/data-transfers/params/trans-his/partner-user-reserve-export.params.ts:15-25 confirms ExceedDateRangeValidator returns dateDiff <= MAX_DAYS_EXPORT without dateDiff >= 0
