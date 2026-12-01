# Audit Report — `gp2_5072_r2` (diff-review chạy lại sau force-push)

- **tier:** T2
- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service` | **Range:** `origin/develop..origin/feature/GP2-5072-partner-disbursement-export` (`1857993..0a71749`), 1 commit, 25 file, +1623/-6
- **Ngày:** 2026-11-18 | **Agent:** Claude Sonnet 5.5 | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4) | L2 `fintech` | L3 none (finding layer = `HYPOTHESIS`)
- **Báo cáo đầy đủ:** `review_report_gp2_5072_r2.md` | **Scope:** `scope_gp2_5072_r2.json`

## 1. Phản biện từng dòng `git diff`
- **Verdict `REQUEST_CHANGES`** — S0: 0 | S1: 2 | S2: 4 | S3: 1. Đã đọc line-by-line toàn bộ 16 file mã nguồn mới/sửa ở head `0a71749` (patch `diff_gp2_5072_src.patch`, 1144 dòng).
- **S1** F1: SQL dùng 5 cột PG chưa có ở `main`/`develop` v2 (`partner-disbursement-trans-pg.model.ts:84-104`). **S1** F2: `package.json:43` `^1.6.7` nhưng `yarn.lock:250-252` còn 1.1.9.
- **S2** F3 `REQUIRED_MODELS` lệch pattern (`partner-disbursement-trans.export.ts:20,52`); F4 range âm (`...params.ts:29`); F5 `transactionType` hậu lọc (`GetAllPartnerDisbursementTransExportHandler.ts:74,110`); F6 regex non-ASCII (`trans-his-pg.regex.ts:14-15`). **S3** F7 `toAmount` (`...pure.ts:79-84`).
- Phát hiện r1 (`c1f36d3`) đã stale vì nhánh bị force-push; r2 chạy lại hoàn toàn trên `0a71749`.

## 2. Chống suy diễn smoke / mockup & trace runtime thật
- Test của PR chạy trên mock pool (`partner-disbursement-trans-pg.model.test.ts:37-41`), không chạm Postgres thật; **không** dùng để suy ra SQL chạy được. F1 vì vậy là VERIFIED về schema (đọc migration), **HYPOTHESIS** về hành vi runtime.
- Runtime thật: `EV-20261118T145709-4ad4` (vitest exit=1) và `EV-20261118T145711-d058` (tsc exit=2) fail do `goopay-library` 1.1.9 thiếu subpath `pkg`/`defined/biz-classification` → **không có biên lai PASS cho head `0a71749`**. Probe: `EV-20261118T150455-e473` (validator), `EV-20261118T150550-c0ec` (regex), `EV-20261118T151641-9ef6` (ExcelJS) đều exit=0.
- Worktree review `wt-gp2-5072` đã dọn sạch file probe (`git status` không còn file lạ).

## 3. Concurrency / Timeout-Heartbeat / Data Continuity (multi-worker, watermark)
- Cursor keyset `(created_at, id)` khớp `ORDER BY` (`partner-disbursement-trans-pg.model.ts:112-121`) → continuity giữ được giữa các trang; `nextCursor` tính trước khi lọc `transactionType`, nên lọc không làm mất trang.
- `count` chỉ chạy trang đầu (`GetAllPartnerDisbursementTransExportHandler.ts:77-82`); read-only, không có ghi, không có lock/heartbeat/AckWait mới → không có rủi ro multi-worker ghi trùng.
- Timeout truy vấn 300s phía client (`model.ts:15`), cùng cơ chế với `TransHisPgModel`; pool size theo README `:64-65` (≥ 2 × `EXPORT_WORKER_CONCURRENCY`) vì mỗi job giữ 2 client (page + count). Không phát hiện race mới.

## 4. Kiểm tra suy diễn & báo cáo láo (trung thực)
- Em **không** xác minh được `goopay-library@1.6.7` có export `pkg`/`biz-classification` (registry `npm.goopay.vn` trả 403; `/Users/trainguyen/Documents/work/package` là 1.2.0 và không có). Kết luận F2 chỉ dựa trên lockfile + lỗi `TS2307` thật.
- F7 bị engine trusted vòng r3 trả `NO` nên em hạ S3 và không tính vào verdict; Mode B `review` cho `APPROVE` mọi file nhưng **không** bắt được F1/F2 → không dùng làm căn cứ chấp thuận.
- Chưa kiểm trên Excel thật cho formula injection (chỉ xác nhận ExcelJS ghi `t="str"`, không có thẻ `<f>`).

## 5. Vòng lặp phản tỉnh (Self-Improvement Loop) & Lessons
- Đã áp dụng: `L037` (ref sai tên → tra nhánh thật), `L040` (trích từ ref chứ không từ working tree), `L049` (Propose-Only), `L062` (không suy diễn từ test mock; chạy qua `evidence_run.py`).
- Vi phạm/lệch: lệnh chuỗi nhiều `echo`/lệnh trong một lần bị hook cắt output vài lần → em đã tách lệnh và ghi ra file để lấy số dòng chính xác. Không có lần nào bị User sửa lưng trong phiên này.
- Bài học mới đáng ghi (đề xuất, chưa ghi `lessons.md`): *sau khi `git fetch`, luôn so lại SHA head/base với workspace cũ; force-push làm kết quả review cũ stale.*

## 6. Kết quả QC & nhận xét từ `/laya_router` (DG3)
- Mode A `run --stage dg3`: `06_laya_summary_dg3_20261118T152536.json` → `NEEDS_RESOLUTION` (FLAG: F1B, F3, F7) → đã `resolve` kèm `REF:` tuyệt đối → `gate=PASS`. Controls: `control_true=1`, `control_false=3`.
- Mode B `review --max-rounds 3`: `06_laya_summary_dg3review_20261118T152614.json` → `gate=PASS`.
- `verify_governance.py --workspace review-export-GP2-5072 --suffix gp2_5072_r2`: xem kết quả chạy ngay sau khi tạo file này.
