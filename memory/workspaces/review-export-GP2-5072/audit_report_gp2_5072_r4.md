# Audit Report — `gp2_5072_r4` (diff-review chạy lại ở head 11458f7)

- **tier:** T2
- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service` | **Range:** `1857993..11458f7`, 15 file, +989/−7
- **Ngày:** 2026-11-19 | **Agent:** Claude Sonnet 5.5 | **Mode:** Propose-Only
- **Báo cáo đầy đủ:** `review_report_gp2_5072_r4.md` | **Scope:** `scope_gp2_5072_r4.json`

## 1. Phản biện từng dòng `git diff`
- **Verdict `REQUEST_CHANGES`** (S0=0, S1=1, S2=3, S3=3). Đã đọc từng dòng ở `11458f7`: pure (270), processor (31), params (71), `trans-his-pg.query.ts` (444, đọc 60-444), handler phụ trợ (52), `BaseExportProcessor.ts` (đoạn 160-290), integration test (264), unit test processor, và diff của `index.ts`/`logics/index.ts`.
- Mỗi finding r3 (R3-1..R3-12) được đối chiếu lại ở mục 3 của report.

## 2. Chống suy diễn smoke / mockup & trace runtime thật
- Unit test dùng mock; không dùng để suy ra hệ thống chạy được. Chạy lại integration test trên Postgres 16 thật (docker, migration 002-010 của v2 + 011 bản GP2-5067): **4/4 pass** `EV-20261119T092915-c983`.
- R4-1: chạy cả SAGA (`processor.execute`) với 1 dòng `billId: "abc"` thêm vào dữ liệu seed, đọc lại file xlsx thật: 4 dòng, không lọc `transactionType`, log `Error executing sub-query` `EV-20261119T094153-5101`. File probe đã xóa khỏi worktree.
- R4-2: probe mongoose 8 `CastError` `EV-20261119T093555-24e1`.
- `tsc` exit 0 `EV-20261119T092909-0264`; vitest 125 pass / 4 skip / 3 file fail có sẵn trên develop `EV-20261119T092912-5a40`. Các receipt ghi `exit=0` là của wrapper `bash`; kết quả thật đọc từ log.

## 3. Concurrency / Timeout-Heartbeat / Data Continuity
- Cursor keyset trên PG: test phân trang pass; chưa kiểm hàng `created_at` NULL ở ranh giới trang.
- Pre-filter (merchant lookup) chạy 1 lần trước vòng chunk; không thêm lock/heartbeat/AckWait.
- Lỗi sub-query bị nuốt trong vòng chunk (`BaseExportProcessor.ts:219-238`) là điểm mất continuity ở R4-1.

## 4. Kiểm tra suy diễn & báo cáo láo (trung thực)
- `git fetch origin` chạy ngay trước R0 và trước verdict: head `11458f7`, develop `1857993`, không đổi.
- Chưa chạy Mode B `review`. Chưa kiểm formula injection trên Excel thật. `cd_flow = DISBURSEMENT` chưa đối chiếu với file gateway (R4-6).
- dg3 cho R4-4 `UNVALIDATED` (engine không tách được control): kết luận bằng code, không bằng engine.

## 5. Vòng lặp phản tỉnh & Lessons
- Áp dụng: `L037`, `L040` (quote từ SHA cố định), `L049` (Propose-Only), `L062` (không suy diễn từ mock), bài học fetch-trước-verdict của r3.
- Ở r3 em duyệt `APPROVE` mà không chạy thử đường lỗi của chunk; lần này chạy cả SAGA mới thấy R4-1.

## 6. Kết quả QC & nhận xét từ `/laya_router` (DG3)
- Mode A đợt 1: `06_laya_summary_dg3_20261119T094830.json` → `NEEDS_RESOLUTION` (FLAG R4-1, R4-3) → `resolve` kèm REF → `PASS`; `trusted_rounds=[r3]`.
- Mode A đợt 2 (R4-4): `06_laya_summary_dg3_20261119T095002.json` → `UNVALIDATED`.
- Controls: đợt 1 `control_true=2`, `control_false=3`; đợt 2 `control_true=2`, `control_false=2`.
