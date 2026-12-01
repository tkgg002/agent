# 01. Requirements — `review-export-GP2-4633` (suffix `gp2_4633_r3`)

- **tier:** Audit
- **suffix:** `gp2_4633_r3`
- **repo:** `/Users/trainguyen/Documents/work/centralized-export-service`
- **range:** `origin/develop` (`10dfef8f89c8`) .. `origin/feat/GP2-4633` (`8dfc47c7bbf8`)
- **Ngày:** 2026-11-25 | **Agent:** Claude Sonnet 5.5 | **Mode:** Propose-Only

## Yêu cầu
User chạy `/diff-review` cho nhánh `feat/GP2-4633` so với `origin/develop`. Lượt này tính trên head mới (có thêm 2 commit sau r2: STT/Mã bản ghi, skill review fixes + merge develop).

## Hạn chế môi trường (VERIFIED)
- `git fetch origin` lỗi `ssh: connect to host gitlab.goopay.vn port 22: Operation timed out` → SHA là bản cache cục bộ, **chưa xác minh được với remote**. User đã chọn tiếp tục với ref cục bộ.

## Ràng buộc Thực thi (từ lessons)
- `L001`: kiểm tồn tại file trước khi tạo (suffix `_r3` chưa tồn tại — đã kiểm).
- `L049`/`L030`: Propose-Only — không sửa source repo, không `git push`.
- `L010`/`L012`: mọi claim có `REF:` absolute path khớp file thật tại head `8dfc47c`.
- `L062`: không suy diễn từ test in-memory.

## Definition of Done
- `scope_gp2_4633_r3.json`, Design Verdict (R3.0), 4 lens có finding kèm REF, `claims_dg3_gp2_4633_r3.json`, `06_laya_summary_*` (Mode A + B), `EV-` mới, `review_report_gp2_4633_r3.md`.
