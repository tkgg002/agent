# 01 — Requirements: diff-review nhận input là Merge Request URL

- **tier:** T2
- **suffix:** diff_review_mr_input
- **Ngày:** 2026-11-25
- **Agent:** Claude Sonnet 5.5 (OpenCode)

## 1. Yêu cầu (nguyên văn User)
Bổ sung cho skill `/diff-review` tính năng quét `/centralized-export-service/-/merge_requests/120` → lấy ra được **branch** và **description** để check diff.

## 2. Phạm vi
| ID | Hạng mục | Vị trí |
| :--- | :--- | :--- |
| R-1 | Script 0-token `mr_resolve.py`: MR ref → `mr_<suffix>.json` (source/target branch, head/base SHA, title, description, state) + fetch `refs/merge-requests/N/head` | `agent/tooling/diff_review/mr_resolve.py` |
| R-2 | SKILL.md: thêm input `--mr`, bước R0a, dùng description cho R3.0/R5 `--objective`, ghi trạng thái MR vào dòng đầu report | `agent/skills/diff-review/SKILL.md` |
| R-3 | Selftest không cần mạng | `agent/tooling/diff_review/selftest.sh` |

## 3. Ràng buộc
- ADR-07: không hardcode host/tên project; host và project path lấy từ URL hoặc `origin` của repo.
- Propose-Only: script chỉ đọc API + `git fetch` ref; không push, không sửa source repo.
- Không bịa dữ liệu: thiếu description/branch → ghi `UNAVAILABLE`, không suy diễn.
- Secret: không in/ghi token ra file (Rule #20).

## 4. Sự thật đã xác minh (S2)
- `glab auth status --hostname gitlab.goopay.vn` → 401 "Token is expired" (runtime 2026-11-25).
- `git ls-remote origin 'refs/merge-requests/120/*'` trả `head=9b6bd85e…`, `merge=1a9b7485…` (một lần chạy được) nhưng `git fetch` ngay sau đó và `curl` API đều timeout (SSH :22 / HTTPS) → mạng tới host không ổn định.
- Repo local `centralized-export-service` có `origin = git@gitlab.goopay.vn:goopay-services/centralized-export-service.git`, `origin/HEAD = main`.
