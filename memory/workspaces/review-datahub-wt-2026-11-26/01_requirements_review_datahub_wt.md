---
tier: Audit
suffix: review_datahub_wt
skill: diff-review
repos:
  - /Users/trainguyen/Documents/work/data-hub/cdc-cms-service (base 0a83bce8 = origin/develop tree, snap 877b232e)
  - /Users/trainguyen/Documents/work/data-hub/cdc-cms-web (base 7154d18f, snap a1edecfb)
  - /Users/trainguyen/Documents/work/data-hub/centralized-data-service (base c055a7f2, snap 5755dfde)
base: origin/develop (fetched 2026-11-26 15:15; develop chỉ thêm merge commit recon-heal, tree == HEAD local → 0 file lệch)
head: working tree chưa commit + untracked (snapshot bằng commit-tree tạm, không đổi index/branch)
---
# Requirements — diff-review 3 service data-hub vs develop
- User: "/diff_review 3 service data-hub: cdc-cms-service, cdc-cms-web, centralized-data-service so với dev". Remote không có nhánh `dev` → dùng `origin/develop` (nhánh dev duy nhất).
- Propose-Only: chỉ đọc & báo cáo, không sửa source.
- 4 lens (Security/Logic/Design/Contract) x 3 lớp luật (L1 base, L2 fintech, L3 profile data-hub); R3.0 so khuôn chạy trước.
- Finding bắt buộc REF path:start-end + trích code; verdict BLOCK/REQUEST_CHANGES/APPROVE theo từng repo.
- DoD: scope_*.json, lens_*.json, review_report_review_datahub_wt.md, claims_dg3, 06_laya_summary, EV-*.
