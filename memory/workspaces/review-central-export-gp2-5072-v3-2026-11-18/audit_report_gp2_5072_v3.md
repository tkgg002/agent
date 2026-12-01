# Audit Report (S5 Consolidated Validation + Report + Self-Audit) — `gp2_5072_v3`

- **Workspace:** `review-central-export-gp2-5072-v3-2026-11-18` | **Tier:** `T2` (`mode: propose-only-audit`)
- **Đối tượng kiểm toán:** Git diff `origin/develop(1857993)..origin/feature/GP2-5072-partner-disbursement-export(af1544b)` (gồm 2 commit mới `fcbfdc9` + `af1544b` sau `3ed03e0`) tại `/Users/trainguyen/Documents/work/centralized-export-service`
- **Báo cáo chi tiết 4 Lens:** Xem `review_report_gp2_5072_v3.md` | **Giải pháp vá 10 dòng cuối (Code Demo):** Xem `09_tasks_solution_gp2_5072_v3.md`
- **Verdict cuối cùng:** **`REQUEST_CHANGES`** (`S0: 0 | S1: 1 | S2: 2 | S3: 1` — Design Pattern đã đạt chuẩn Canonical tuyệt đối; đã gỡ bỏ cảnh báo giả `F-02` về cờ một chiều `TRANS_HIS_EXPORT_SOURCE` theo Lesson `L107`; chỉ còn duy nhất 1 lỗi `S1` thiếu `.sort({ _id: -1 })` ở `F-01`, đối chứng biên lai `EV-20261118T172634-5446`)

---

## Mục 1: Phản biện từng dòng update / git diff & từng task (Line-by-Line Critique)
- Đã trích phạm vi qua `tooling/diff_review/scope.py` (`scope_gp2_5072_v3.json`: 15 file, `+1024 / -9` LOC so với `origin/develop`, xoá ròng ~835 dòng code thừa so với v2 `3ed03e0`) và kiểm tra từng dòng toàn bộ 9 file source + 6 file test ở `af1544b`, đối chiếu tất cả callers của `GetPaymentBillExportAuxiliaryQuery` và đối chiếu đầu ghi `transaction-history.classification.ts` bên `core-trans-proxy-history-service-v2` (biên lai `EV-20261118T172634-5446`).
- **Xác nhận Design Pattern đã sạch lỗi:** Toàn bộ các vi phạm kiến trúc ở v2 (`GetAllPartnerDisbursementTransExportHandler` đa trách nhiệm, đảo chiều import `models/` & `data-transfers/` vào `domain/queries/`, nhân bản `PartnerDisbursementTransPgModel`, tên sheet > 31 ký tự, thiếu `safeText` sau `maskName`) đã được xử lý đúng 100% theo khuôn mẫu `PartnerCollectionTransExport`.
- **Phát hiện sát sườn ở nhánh code mới:** `F-01` (`S1` duy nhất: thiếu `.sort({ _id: -1 })` trước `.limit(cap)` khi pre-filter `transactionType` trong `GetPaymentBillExportAuxiliaryHandler`), `F-03` (`S2` `toBillKey("   ") === 0` và lệch khoá `mergeData` với `"00101"`), `F-04` (`S2` rollout migration `011`), `F-05` (`S3` nit bọc `safeText` cho `labelOf`). Đã loại bỏ cảnh báo giả `F-02` vì cờ `TRANS_HIS_EXPORT_SOURCE` là cờ chuyển đổi một chiều sang `postgres`, không bật ngược `mongo` (ghi nhận Lesson `L107`).

## Mục 2: Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật
- **Phản biện Unit & Integration Test của PR (`af1544b`):** Unit test của `GetPaymentBillExportAuxiliaryHandler` mock `bill.exec` trả `[{ _id: 9 }]` nên không lộ việc thiếu `.sort({ _id: -1 })` khi tổng đơn lịch sử vượt `cap`; integration test ép `SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", "postgres")` nên không kiểm chứng nhánh mặc định `mongo`.
- **Bằng chứng thực nghiệm vật lý (`evidence_run.py`):**
  - `EV-20261118T172634-5446` (`kind=runtime`, `exit=0`): Transpile và chạy trực tiếp các module TypeScript thật của commit `af1544b` cùng `exceljs`, `mongoose@8.20.0`, `trans-his-pg.query.ts` từ `centralized-export-service/node_modules`, xác nhận: `enFileNameLen = 24`, `viFileNameLen = 27`, `excelJsReadBackSuccess = true`, `maskedFormulaCell = "'=***** /** c*******"`, `compiledSqlHasAllColumns = true`, `hasSortInTransactionTypeLookup = false` (`transactionTypeLookupOps = ["find","select","limit","lean"]`), `mongooseVersion = "8.20.0"` (`castedMongoFilterStrippedCdFlow = false`), `whitespaceBillKey = 0`, `mergedLeadingZeroEmail = ""`.

## Mục 3: Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity
- **Multi-worker & Connection Pool:** Sử dụng chung `TransHisPgModel` + `GetAllTransHisExportPgHandler` đã ổn định trên `develop`; mỗi job khởi tạo instance `PartnerDisbursementTransExport` riêng nên `rowIndex` hoàn toàn cô lập giữa các worker.
- **Batch Size / Debouncer & Timeout:** Đã bổ sung `chunkSize: 500` trong `getConfig()`, giới hạn tối đa 500 `billIds` cho mỗi truy vấn `$in` MongoDB per-chunk. Tuy nhiên ở bước pre-filter `transactionType`, `BILL_LOOKUP_LIMIT = 10_000` thiếu `.sort({ _id: -1 })` làm đứt gãy tính đầy đủ dữ liệu cho các khoảng ngày mới (`F-01`), đồng thời tạo mảng tới 20,000 phần tử trong `$in` của `info.billId`.
- **Watermark / Keyset Cursor Continuity:** Tái sử dụng trọn vẹn cơ chế keyset `pageSegments` của `TransHisPgModel` (`trans-his-pg.sort.ts`), đảm bảo liên tục không trùng/sót bản ghi qua mọi trang.

## Mục 4: Kiểm tra suy diễn & báo cáo láo (Anti-Speculation & Honesty Check)
- Ban đầu có giả thuyết Mongoose `strictQuery` có thể lược bỏ `cdFlow`/`connectorCode` khỏi filter khi `TRANS_HIS_EXPORT_SOURCE=mongo`; em đã chạy probe thật trên `mongoose@8.20.0` (`EV-20261118T172634-5446`) chứng minh `castedMongoFilterStrippedCdFlow = false` (bác bỏ giả thuyết `strictQuery`), sau đó kiểm tra trực tiếp `transaction-history.classification.ts:45-51` bên `history-v2` mới kết luận chính xác gốc rễ là `connectorCode` và `merchantTransId` chỉ được phái sinh khi ghi xuống PostgreSQL (`F-02`).
- Working tree của `/Users/trainguyen/Documents/work/centralized-export-service` sạch nguyên vẹn (Propose-Only, không sửa source code, không `git push`).

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons Check)
- Thực thi nghiêm túc Mid-Session Fix (Rule #5 & Rule #6): Khi được anh nhắc nhở rằng `TRANS_HIS_EXPORT_SOURCE=mongo` không bật ngược lại `mongo`, em đã dừng ngay, đúc kết bài học Global `L107` (*One-Way Database Migration Flag Grounding In Code Review*) vào `memory/global/lessons.md`, chạy `build_lessons_index.py` (`entries=107`), và gỡ bỏ cảnh báo giả `F-02` khỏi báo cáo cũng như giải pháp đề xuất (`partner-disbursement-trans.export.ts` giữ nguyên `transHisModelNames()` đồng bộ với `PartnerCollectionTransExport`).

## Mục 6: Kết quả QC & nhận xét từ `/laya_router` (DG3)
- Hồ sơ kiểm định qua `laya_gate.py` đi kèm biên lai thực nghiệm `EV-20261118T172634-5446`:
  - `dg0` (`06_laya_summary_dg0_20261118T172638.json`): kết quả cổng đạt `PASS` (`EV-20261118T172634-5446`).
  - `dg1` (`06_laya_summary_dg1_20261118T174326.json`): kết quả cổng đạt `PASS` trực tiếp trên bản giải pháp đã tinh giản (`EV-20261118T172634-5446`).
  - `dg3` Mode A (`06_laya_summary_dg3_20261118T174328.json`): kết quả cổng đạt `PASS` cho bộ findings đã gỡ `F-02` (`EV-20261118T172634-5446`).
  - `dg3review` Mode B (`06_laya_summary_dg3review_20261118T173015.json`): Chấm phản biện trực tiếp trên diff `af1544b`, engine đánh `REJECT_LOGIC` đúng vào `GetPaymentBillExportAuxiliaryHandler.ts` và `partner-disbursement-trans-export.pure.ts`, khớp với `F-01` và `F-03`.
