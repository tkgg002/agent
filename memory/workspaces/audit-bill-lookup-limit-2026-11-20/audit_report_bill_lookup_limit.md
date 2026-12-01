# Audit Report (S5 Consolidated Validation + Report + Self-Audit) — `bill_lookup_limit`

- **Workspace:** `audit-bill-lookup-limit-2026-11-20` | **Tier:** `T2` (`mode: propose-only-audit`)
- **Đối tượng kiểm toán:** `export const DEFAULT_BILL_LOOKUP_LIMIT = 1000;` tại `/Users/trainguyen/Documents/work/centralized-export-service/domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler.ts:7,20-34` và luồng gọi tại `logics/export/trans-his/partner-collection-trans-export.pure.ts:12,121-152` (`HEAD` trên `develop`: `10dfef8`)
- **Giải pháp đề xuất (Code Demo):** Xem `09_tasks_solution_bill_lookup_limit.md` (Propose-Only, chờ `APPROVE`)
- **Verdict kiểm toán:** **`REQUEST_CHANGES`** (`S0: 0 | S1: 1 | S2: 1 | S3: 1` — đối chứng biên lai thực nghiệm `EV-20261120T110330-07a4` và `EV-20261120T110356-ef4c`)

---

## Mục 1: Phản biện từng dòng update / git diff & từng task (Line-by-Line Critique)
- Đã rà soát toàn bộ lịch sử commit (`11589aa` thêm `DEFAULT_BILL_LOOKUP_LIMIT = 1000` ở `GP2-4552` và `GP2-5081`, `e83a6c1` sửa nhánh `billIds` ở `GP2-5072`) và toàn bộ callers trên repo `centralized-export-service`, đồng thời đối chiếu chéo với nguồn gốc List API đồng bộ tại `core-trans-proxy-history-service-v2` (`origin/feature/pnguyen/GP2-5069-ops-collection-trans:logics/transHis.collectionOps.logic.ts:11,110-128`) và `payment-bill-service/logics/payment-bill.logic.ts:323-485`.
- **Phát hiện `F-01` (`S1` — Silent Data Loss & Unanchored `$regex` Scan):**
  - `GetPaymentBillExportAuxiliaryHandler.ts:23-27` chạy `Bill.find({ merchantTransId: { $regex: _.escapeRegExp(merchantTransId), $options: "i" } }).select({ _id: 1 }).limit(cap).lean().exec()` với `cap = 1000`.
  - Truy vấn này không có `.sort(...)` (thậm chí thua cả List API `getPaymentBillsOps` vốn có `sort = { createdAt: -1 }` và `isDelete = false`), không chặn thời gian theo kỳ xuất báo cáo, và dùng `$regex` không neo đầu (`^`) kèm cờ `"i"` nên không thể B-Tree seek trên index `{ merchantTransId: 1 }` (`payment-bill.model.ts:65`) mà phải quét dọc tập đơn lịch sử toàn hệ thống.
  - Khi bảng `payment-bills` có `>= 1,000` đơn cũ khớp chuỗi con (`@MinLength(3)`), handler cắt cứng 1,000 đơn cũ đầu tiên, nhân đôi qua `billIdVariants` thành mảng `2,000` phần tử trong `filter.$and` (`info.billId` JSONB trên PostgreSQL), làm mất trắng các giao dịch thu hộ mới phát sinh trong khoảng `dateFr..dateTo` (`EV-20261120T110330-07a4`).
- **Phát hiện `F-02` (`S2` — Mongoose `CastError` trên `_id: Number` & ép kiểu `billId` lệch):**
  - `partner-collection-trans-export.pure.ts:137-139` biến `"   "` thành `0`, làm tròn `"9007199254740993"` thành `9007199254740992`, và đẩy chuỗi không phải số như `"x1"` xuống `Bill.find({ _id: { $in: billIds } })`. Trên `PaymentBillModel` thật (`_id: Number`), `"x1"` gây nổ `CastError` (`EV-20261120T110330-07a4`), khiến `BaseExportProcessor.ts:236` bắt lỗi và bỏ qua `mergeData` của cả lô 500 dòng.
- **Phát hiện `F-03` (`S3` — Độ phủ kiểm thử):** Unit test hiện tại dùng mock `vi.fn()` nên không bắt được `CastError` trên schema Mongoose thật và đang khóa cứng hành vi cắt trần `1000` (`EV-20261120T110356-ef4c`).

## Mục 2: Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật
- **Phản biện Unit Test hiện hữu:** Bộ 34 unit test trong `GetPaymentBillExportAuxiliaryHandler.test.ts` và `partner-collection-trans.pure.test.ts` đều pass (`34 passed (34)`, `EV-20261120T110356-ef4c`) nhưng chỉ dùng stub `bill.find = vi.fn()`, hoàn toàn che khuất cả hiện tượng cắt mất đơn mới ở trần `1000` lẫn lỗi `CastError` của Mongoose `PaymentBillModel` (`_id: Number`).
- **Bằng chứng thực nghiệm vật lý (`evidence_run.py`):**
  - `EV-20261120T110330-07a4` (`kind=runtime`, `exit=0`): Khởi chạy `MongoMemoryServer` + `mongoose` + `PaymentBillModel` + `TransHisModel` + `GetPaymentBillExportAuxiliaryHandler` + `PartnerCollectionTransExportPure` thật từ repo `centralized-export-service`:
    - Với `1,005` đơn năm 2025 (`ORD-2025-0001..1005`) và `2` đơn kèm giao dịch thu hộ tháng 11 năm 2026 (`9001`, `9002`), gọi `getConfig({ dateFr: "2026-11-01...", dateTo: "2026-11-20...", merchantTransId: "ord" })` sinh `inListLength = 2000`, `contains9001 = false`, `contains9002 = false`, `exportedTransInNov2026 = 0` (`EV-20261120T110330-07a4`).
    - Gọi `buildSubQueryParams` và `handler.execute` với `[9001, "   ", "9007199254740993", "x1"]` sinh `builtBillIds = [9001, 0, 9007199254740992, "x1"]` và nổ `CastError: Cast to Number failed for value "x1" (type string) at path "_id" for model "payment-bills"` (`EV-20261120T110330-07a4`).

## Mục 3: Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity
- **Multi-worker & Memory Bound (`chunkSize: 500`):** Trong giải pháp đề xuất tại `09_tasks_solution_bill_lookup_limit.md`, việc gỡ bỏ pre-filter `1000` và chuyển lọc `merchantTransId` vào `mergeData` tận dụng nguyên vẹn khung phân trang `chunkSize: 500` của `BaseExportProcessor.ts:208-275`: mỗi bước chỉ giữ tối đa 500 bản ghi trên RAM, tra tối đa 500 khóa chính `_id` trên `PaymentBillModel` (`O(log N)` PK seek), và `FileGenerator.writeRows([])` (`FileGenerator.ts:56`) tự bỏ qua lô rỗng mà không cấp phát bộ nhớ thừa.
- **Progress Continuity & Keyset Cursor:** Khoảng ngày export bị chặn cứng `<= 31` ngày (`MAX_DAYS_EXPORT = 31`, `utils/constants.ts:206`), đọc tuần tự qua keyset cursor trên partial covering index `idx_th_cd_flow_created_at_id` (`cd_flow = 'COLLECTION'`). `BaseExportProcessor.ts:264-273` tính `processed += result.data.length` khớp 1-1 với `totalRecords = result.total` nên tiến độ `%` và cursor liên tục không đứt gãy hay lặp trang.

## Mục 4: Kiểm tra suy diễn & báo cáo láo (Anti-Speculation & Honesty Check)
- Không suy diễn rằng dòng `COLLECTION` trên `transaction_history` có sẵn cột `core.merchant_trans_id`: đã kiểm chứng trực tiếp tại `core-trans-proxy-history-service-v2` (`transHis.collectionOps.logic.ts:111`: *"The collection row is the payee side and has no merchantTransId"*) và `partner-collection-trans-export.integration.test.ts:107-113` để khẳng định `merchantTransId` của Thu hộ chỉ nằm trên `PaymentBillModel`, từ đó chọn đúng giải pháp lọc trong `mergeData` theo từng lô `chunkSize: 500` thay vì đẩy filter sai sang `TransHisPgModel`.
- Working tree của `/Users/trainguyen/Documents/work/centralized-export-service` giữ nguyên trạng sạch sẽ (Propose-Only, chưa sửa code, không `git push`).

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons Check)
- Đã tuân thủ nghiêm ngặt các bài học `L109` (*Preserve Small-Chunk Streaming Over Capped Sync Pre-Filters*), `L081` (*No Full-Table Scans on Large Databases*), `L107` (*One-Way Database Migration Flag Grounding*), và `L047` (*Clean CLI Args*). Không phát sinh vi phạm lesson nào trong phiên.

## Mục 6: Kết quả QC & nhận xét từ `/laya_router` (DG3)
- Toàn bộ 4 cổng kiểm định qua `laya_gate.py` đều có hồ sơ vật lý đi kèm biên lai thực nghiệm `EV-20261120T110330-07a4` và `EV-20261120T110356-ef4c`:
  - `dg0` (`06_laya_summary_dg0_20261120T110659.json`): cổng đạt `PASS` (`EV-20261120T110330-07a4`).
  - `dg1` & `dg2` (`06_laya_summary_dg1_20261120T110955.json`, `06_laya_summary_dg2_20261120T110955.json`): cổng đạt `PASS` cho nguyên nhân gốc và Code Demo giải pháp duy nhất (`EV-20261120T110330-07a4`).
  - `dg3` Mode A (`06_laya_summary_dg3_20261120T110959.json`): cổng đạt `PASS` cho toàn bộ phát hiện kiểm toán `F-01..F-03` (`EV-20261120T110330-07a4`, `EV-20261120T110356-ef4c`).
