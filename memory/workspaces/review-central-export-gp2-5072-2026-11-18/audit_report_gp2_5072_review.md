# Audit Report (S5 Consolidated Validation + Report + Self-Audit) — `gp2_5072_review`

- **Workspace:** `review-central-export-gp2-5072-2026-11-18` | **Tier:** `T2` (`mode: propose-only-audit`)
- **Đối tượng kiểm toán:** Git diff `origin/develop(1857993)..origin/feature/GP2-5072-partner-disbursement-export(0a71749)` tại `/Users/trainguyen/Documents/work/centralized-export-service`
- **Báo cáo chi tiết 4 Lens:** Xem `review_report_gp2_5072_review.md` | **Đề xuất khắc phục (Code Demo):** Xem `09_tasks_solution_gp2_5072_review.md`
- **Verdict cuối cùng:** **`REQUEST_CHANGES`** (`S0: 0 | S1: 5 | S2: 3 | S3: 1`, đối chứng biên lai `EV-20261118T154133-3880`, `EV-20261118T154251-bdc8`)

---

## Mục 1: Phản biện từng dòng update / git diff & từng task (Line-by-Line Critique)
- Đã trích phạm vi thay đổi qua `tooling/diff_review/scope.py` (`scope_gp2_5072_review.json`) và đọc toàn bộ cả 25 file trong commit `0a71749` (`+1623 / -6` LOC: 17 file source + 8 file unit test), kết hợp đối chiếu trực tiếp 3 repo liên quan trên máy (biên lai `EV-20261118T154133-3880`, `EV-20261118T154251-bdc8`):
  1. `centralized-export-service` (`BaseExportProcessor.ts`, `FileGenerator.ts`, `validator.ts`, `MainProcess`, `start.ts`, `partner-collection-trans-export.pure.ts`, `payment-bill.model.ts`, `merchant.model.ts`, `trans-his-pg.model.ts`).
  2. `core-trans-proxy-history-service-v2` (`origin/develop:migrations/full_schema.sql` đối chiếu `origin/feature/GP2-5067-disbursement-payer-testing:migrations/011_transaction_history_classification.sql` & `logics/transHis.disbursement.logic.ts`).
  3. `admin-portal-web` (`origin/develop:src/pages/partner-disbursement/list/index.tsx`, `src/utils/export.ts`, `NewProTable.tsx`) & `merchant-service` (`logics/merchant.logic.ts`).
- Các đầu việc `T1..T5` trong `08_tasks_gp2_5072_review.md` được thực hiện theo chế độ Propose-Only, không chỉnh sửa working tree của dự án.

## Mục 2: Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật
- **Phản biện Unit Test của PR:** Bộ 8 file unit test trong commit `0a71749` sử dụng mock pool/finder in-memory nên bỏ lọt: (a) schema thực tế của `origin/develop` bên `history-v2` chưa có cột `cd_flow`; (b) `dateTo < dateFr` và ngày biên `UTC+7` từ `NewProTable`; (c) hành vi thật của `ExcelJS.stream.xlsx.WorkbookWriter` khi `sheetName` dài 44 ký tự; (d) `payerCode` là `userId` khi `payerType = USER`.
- **Bằng chứng thực nghiệm vật lý (`evidence_run.py`):**
  - `EV-20261118T154133-3880` (`kind=runtime`, `exit=0`): Chạy trực tiếp `exceljs@4.4.0`, `xlsx@0.20.3`, `class-validator@0.14.0`, `class-transformer@0.5.1`, `moment@2.30.1` từ `centralized-export-service/node_modules`, xác nhận: `reversedDateErrors = []`, `utcBoundaryDiffDays = 366`, `dateOnlyWindowMs = 0`, `enSheetNameLength = 44` ghi thẳng vào `xl/workbook.xml`, `maskedFormulaName = "=***** /** c*******"`.
  - `EV-20261118T154251-bdc8` (`kind=unit`, `exit=0`): Kiểm chứng `"use strict"` trên getter `dateRuleCheck` (`strictGetterError = null` -> loại bỏ giả thuyết lỗi ảo) và xác nhận `package.json = "^1.6.7"` lệch với `yarn.lock = "1.1.9"`.

## Mục 3: Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity
- **Multi-worker & Shared State:** Tại `ExportWorker.ts:38-82` và `ExportLogic.ts:44`, mỗi job khởi tạo một instance `new PartnerDisbursementTransExport(...)` riêng biệt nên biến đếm `private rowIndex` không bị xung đột giữa các worker chạy đồng thời.
- **Timeout & Batch Size / Debouncer:** `PartnerDisbursementTransPgModel` đặt `query_timeout = 300_000` ms cho mỗi trang SQL; tuy nhiên thiếu cấu hình `chunkSize: 500` trong `getConfig()` khiến mỗi vòng lặp đẩy tới `5,000` `billIds` vào câu `$in` của MongoDB `payment-bills` (ghi nhận tại `F-06`).
- **Watermark / Keyset Cursor Continuity:** `buildPageSql` dùng keyset `(core.created_at, core.id) < ($n::timestamptz, $m)` kèm `core.created_at::text AS "cursorCreatedAt"` khớp thứ tự `ORDER BY core.created_at DESC NULLS LAST, core.id DESC`, giữ tính liên tục không trôi/lặp dòng; tuy nhiên ở biên `maxRecords = 1_048_575`, `BaseExportProcessor` kiểm tra điều kiện dừng sau `writeRows` nên có nguy cơ vượt trần dòng `.xlsx` (ghi nhận tại `F-06`).

## Mục 4: Kiểm tra suy diễn & báo cáo láo (Anti-Speculation & Honesty Check)
- Tất cả 9 findings (`F-01`..`F-09`) đều gắn `REF: <path>:<start>-<end>` khớp dòng code thật của commit `0a71749` và repo đối tác, kèm biên lai thực nghiệm `EV-20261118T154133-3880` và `EV-20261118T154251-bdc8`.
- Giả thuyết `plainToInstance` lỗi trên getter `dateRuleCheck` trong strict mode đã được bác bỏ sau khi đo bằng `EV-20261118T154251-bdc8` (`strictGetterError = null`) nên không đưa vào danh sách lỗi.
- Trung thực về môi trường local: `node_modules/@goopay/goopay-library` trên đĩa đang ở bản `1.1.9` theo lockfile cũ (`EV-20261118T154251-bdc8`), chưa chứa sub-path `@goopay/goopay-library/pkg` của `^1.6.7`.

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons Check)
- Tuân thủ quy trình S0 Boot (`GEMINI.md`, `lessons/INDEX.md`, `02_golang_and_concurrency.summary.md`, `/diff-review`), khởi tạo đầy đủ tài liệu S1 trước khi phân tích, bảo toàn chế độ Propose-Only (Rule #1A, #13, G2), tạo workspace riêng `review-central-export-gp2-5072-2026-11-18` tránh ghi đè lịch sử cũ (Rule #17), và không ghi thô secret/PII (Rule #20). Không phát sinh vi phạm lesson trong phiên.

## Mục 6: Kết quả QC & nhận xét từ `/laya_router` (DG3)
- Hồ sơ kiểm định Decision Gate `laya_gate` đi kèm biên lai thực nghiệm `EV-20261118T154133-3880` và `EV-20261118T154251-bdc8`:
  - `dg0` (`06_laya_summary_dg0_20261118T154553.json`): kết quả `gate=PASS` (`EV-20261118T154133-3880`).
  - `dg3` Mode A (`06_laya_summary_dg3_20261118T154737.json`): kết quả `gate=PASS` sau khi phân giải 2 mục `FLAG` vào `04_decisions_review-export-GP2-5072-2026-11-18.md` (`EV-20261118T154133-3880`, `EV-20261118T154251-bdc8`).
  - `dg3review` Mode B (`06_laya_summary_dg3review_20261118T154750.json`): kết quả `gate=PASS` trên toàn bộ 17 source file (`EV-20261118T154133-3880`).
