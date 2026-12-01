# Audit Report (S5 Consolidated Validation + Report + Self-Audit) — `gp2_5072_v2`

- **Workspace:** `review-central-export-gp2-5072-v2-2026-11-18` | **Tier:** `T2` (`mode: propose-only-audit`)
- **Đối tượng kiểm toán:** Git diff `origin/develop(1857993)..origin/feature/GP2-5072-partner-disbursement-export(3ed03e0)` (gồm 2 commit mới `579e611` + `3ed03e0` sau `0a71749`) tại `/Users/trainguyen/Documents/work/centralized-export-service`
- **Báo cáo chi tiết 4 Lens (Trọng tâm Design Pattern):** Xem `review_report_gp2_5072_v2.md` | **Giải pháp & Code Demo:** Xem `09_tasks_solution_gp2_5072_v2.md`
- **Verdict cuối cùng:** **`REQUEST_CHANGES`** (`S0: 0 | S1: 5 | S2: 3 | S3: 0`, đối chứng biên lai `EV-20261118T163219-879f`)

---

## Mục 1: Phản biện từng dòng update / git diff & từng task (Line-by-Line Critique)
- Đã trích phạm vi qua `tooling/diff_review/scope.py` (`scope_gp2_5072_v2.json`: 26 file, `+1859 / -9` LOC so với `origin/develop`) và rà soát từng dòng `git diff 0a71749..3ed03e0` cũng như toàn bộ 18 file production ở `3ed03e0` đối chiếu với luồng canonical `PartnerCollectionTransExport` (`11589aa` / `1857993`), `BaseExportProcessor.ts`, `GetPaymentBillExportAuxiliaryHandler.ts`, `MainProcess`, `TransHisPgModel`, `trans-his-pg.query.ts`, cùng toàn bộ các file trong `models/`, `data-transfers/` và `domain/queries/` (biên lai `EV-20261118T163219-879f`).
- **Ghi nhận công bằng các điểm đã sửa ở `579e611` + `3ed03e0`:** Đã gỡ `@goopay/goopay-library/pkg` (`AsyncResult`), hạ `package.json` về `^1.1.9` khớp lockfile, xoá `PaymentBillReader`, chuẩn hoá `QueryHandlerFactory` nhận `mainProcess`, chuyển `PartnerDisbursementTransExport` thành Thin Adapter 30 dòng, thêm guard `ensureClassificationColumns()`, và chặn `dateTo < dateFr`.
- **Phát hiện Design Pattern & Delta còn mở (`F-01..F-08`):** `F-01` (`S1` vi phạm Template-Method Hook `subQueryClass`/`mergeData` + Single Responsibility trong `GetAllPartnerDisbursementTransExportHandler`), `F-02` (`S1` đảo chiều phụ thuộc `models/` & `data-transfers/` import ngược `domain/queries/` mới phát sinh ở `3ed03e0`), `F-03` (`S2` nhân bản `PartnerDisbursementTransPgModel` 196 LOC & mất chính xác `String(Number(billId))`), `F-04` (`S2` lệch DI `logger` & gọi lặp `validate()` qua nửa đêm), `F-05` (`S1` `sheetName` tiếng Anh 44 ký tự làm crash `ExcelJS.readFile`), `F-06` (`S1` thiếu `safeText`), `F-07` (`S1` lọc `payerCode` rơi toàn bộ dòng `USER` + lệch ngày `UTC+7` / cửa sổ `0ms`), `F-08` (`S2` rollout migration `011`).

## Mục 2: Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật
- **Phản biện Test của PR (`3ed03e0`):** PR bổ sung `partner-disbursement-trans-export.integration.test.ts` (252 LOC, `describe.skipIf(!pgUrl)`), nhưng test chỉ chạy `langCode: "vi"` (27 ký tự `<= 31`) nên bỏ lọt lỗi crash ở `langCode: "en"` (44 ký tự), chỉ test `payerCode: "MC01"` riêng và `payerType: "USER"` riêng mà không test `payerCode: "U01"` của ví người dùng, và không test payload bắt đầu bằng `=`.
- **Bằng chứng thực nghiệm vật lý (`evidence_run.py`):**
  - `EV-20261118T163219-879f` (`kind=runtime`, `exit=0`): Chạy trực tiếp `exceljs` và `moment` từ `centralized-export-service/node_modules` trên code thật của `3ed03e0`, đo kiểm vật lý xác nhận: `pgModelDomainImportsCount = 3`, `paramsDomainImportsCount = 1`, `enSheetNameLength = 44`, `excelJsReadBackError = "Worksheet name already exists: 18-11-2026_Partner_Disbursement"`, `maskedFormula = "=***** /** c*******"`, `dateOnlyWindowMs = 0`, `unsafeBillIdAfterNumberCoercion = "9007199254740992"` (`precisionLost = true`), `infinityAcceptedByIsNumericText = true`.

## Mục 3: Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity
- **Multi-worker & Connection Pool:** Mỗi job tạo instance `PartnerDisbursementTransExport` độc lập (`ExportWorker.ts:206`), không chung biến `rowIndex`. `ensureClassificationColumns()` cache chung một `Promise<void>` và tự xoá cache khi lỗi (`partner-disbursement-trans-pg.model.ts:169-176`), an toàn khi chạy song song `getPage` + `countDocuments`.
- **Batch Size / Debouncer & Timeout:** Thiếu `chunkSize: 500` trong `getConfig()` khiến mỗi vòng `query_and_generate` bắn tới `5,000` ID vào câu `$in` của MongoDB `PaymentBillModel` (`F-01`). Đồng thời khi có `transactionType`, `result.total` bị bỏ trống khiến `BaseExportProcessor` lấy `totalRecords = 1,048,575`, làm thanh tiến độ Redis kẹt quanh `0.00%` suốt thời gian chạy.
- **Watermark / Keyset Cursor Continuity:** Keyset `(core.created_at, core.id) < ($n::timestamptz, $m)` với `core.created_at::text` giữ tính liên tục không lặp/bỏ sót dòng qua các trang.

## Mục 4: Kiểm tra suy diễn & báo cáo láo (Anti-Speculation & Honesty Check)
- Mọi khẳng định về nguyên nhân chậm (`transcript.jsonl:3` lỗi `connection reset by peer` lúc `16:20:10` + server restart lúc `16:22:58` + v1 chạy 33.5 phút + `:8222` VegaML timeout 3s mỗi claim) và toàn bộ 8 findings `F-01..F-08` đều gắn `REF:` thật kèm biên lai `EV-20261118T163219-879f`.
- Working tree của `/Users/trainguyen/Documents/work/centralized-export-service` được giữ nguyên vẹn (chế độ Propose-Only, không sửa source code, không `git push`).

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons Check)
- Tuân thủ quy trình S0 Boot (`GEMINI.md`, `lessons/INDEX.md`, `02_golang_and_concurrency.summary.md`, `/diff-review`), khởi tạo S1 tại workspace sạch `review-central-export-gp2-5072-v2-2026-11-18` (bảo toàn bất biến dữ liệu v1 theo Rule #17), dùng `--url http://127.0.0.1:8200/v1/predict` theo Rule #10 khi `:8222` timeout để giảm thời gian chờ, và bảo vệ Secret/PII (Rule #20). Không vi phạm lesson nào.

## Mục 6: Kết quả QC & nhận xét từ `/laya_router` (DG3)
- Hồ sơ kiểm định qua `laya_gate.py` đi kèm biên lai thực nghiệm `EV-20261118T163219-879f`:
  - `dg0` (`06_laya_summary_dg0_20261118T163325.json`): kết quả cổng đạt `PASS` (`EV-20261118T163219-879f`).
  - `dg1` (`06_laya_summary_dg1_20261118T163730.json`): kết quả cổng đạt `PASS` sau khi phân giải 2 mục `FLAG` (`S-RC-01`, `S-FIX-01`) kèm `REF:` vào `04_decisions_review-central-export-gp2-5072-v2-2026-11-18.md` (`EV-20261118T163219-879f`).
  - `dg3` Mode A (`06_laya_summary_dg3_20261118T163734.json`): kết quả cổng đạt `PASS` sau khi phân giải mục `FLAG` `F-01-DES-HANDLER-JOIN` kèm `REF:` và không có claim nào bị bác bỏ (`EV-20261118T163219-879f`).
  - `dg3review` Mode B (`06_laya_summary_dg3review_20261118T163739.json`): Chấm phản biện trực tiếp trên diff của PR `3ed03e0`, engine đánh `REJECT_LOGIC` đúng vào các file chứa lỗi kiến trúc và nghiệp vụ (`disbursement-item.mapper.ts`, `partner-disbursement-trans-export.defined.ts`, `partner-disbursement-trans-export.pure.ts`, `partner-disbursement-trans-pg.model.ts`), đồng thuận với kết luận **`REQUEST_CHANGES`**.
