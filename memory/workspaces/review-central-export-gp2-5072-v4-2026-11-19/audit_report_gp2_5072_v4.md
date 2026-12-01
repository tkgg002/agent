# Audit Report (Tier T2 Consolidated) — `gp2_5072_v4`

- **Workspace:** `review-central-export-gp2-5072-v4-2026-11-19`
- **Repository:** `/Users/trainguyen/Documents/work/centralized-export-service`
- **Target Diff:** `origin/develop` (`1857993`) $\leftarrow$ `origin/feature/GP2-5072-partner-disbursement-export` (`11458f7`), delta `af1544b..11458f7`
- **Mode:** `propose-only-audit` (Không sửa source code dự án, không `git push`)
- **Final Verdict:** **`APPROVE`** (`S0 = 0`, `S1 = 0`, `S2 = 2`, `S3 = 1`) — biên lai kiểm chứng `EV-20261119T093302-556f`

---

## Mục 1: Phản biện từng dòng update / git diff & từng task (Line-by-Line Critique)

Đối chiếu từng dòng trên toàn bộ 15 tệp thay đổi của nhánh `11458f7` (`989 insertions(+), 7 deletions(-)` so với `origin/develop`; riêng delta `af1544b..11458f7` gồm 5 tệp, `31 insertions(+), 64 deletions(-)`, đối chiếu cùng biên lai `EV-20261119T093302-556f`):
- `logics/export/trans-his/partner-disbursement-trans-export.pure.ts` (`270` dòng): xoá `BILL_LOOKUP_LIMIT = 10_000` và nhánh `queryExecutor` pre-filter `transactionType`; thêm `wantedTypes` (`lines 183-185`), chuẩn hoá `toBillKey(billId)` khi tra `billMap` (`lines 202-203`), và lọc `wantedTypes.has(item.transactionType)` ngay cuối `mergeData` (`line 213`).
- `domain/queries/payment-bill/GetPaymentBillExportAuxiliaryQuery.ts` (`18` dòng) & `domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler.ts` (`52` dòng): xoá hoàn toàn các trường/nhánh `transactionType` và `createdTo`, chỉ giữ pre-filter `merchantTransId` (phục vụ `PartnerCollectionTransExport`) và truy vấn `_id: { $in: query.billIds }` theo từng chunk.
- `scope_gp2_5072_v4.json` (`tooling/diff_review/scope.py`): ghi nhận `files=15, cps=0, god=0, money=3, viol=0` (không có vi phạm ranh giới tầng hay God-file).
- Trạng thái repo `/Users/trainguyen/Documents/work/centralized-export-service`: `git status -s` sạch hoàn toàn, giữ nguyên nhánh `develop`.

---

## Mục 2: Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật

Kịch bản probe runtime (`EV-20261119T093302-556f`) chạy trực tiếp trên mã nguồn snapshot `11458f7` (transpile bằng `typescript` của repo, gọi `compileFilter`, `getConfig`, `GetPaymentBillExportAuxiliaryHandler`, `buildSubQueryParams`, `mergeData` qua 2 chunk có lọc `"SETTLE, ADVANCE_SETTLE"`, chuỗi `"00101"`, số nguyên lớn vượt safe integer `"9007199254740993"`, ghi và đọc lại file `.xlsx` thật bằng `exceljs`):
- **Biên lai vật lý:** `EV-20261119T093302-556f` (`exit=0`)
- **Output (`EV-20261119T093302-556f`):** `PROBE_V4_OK {"chunkSize":500,"enSheetLen":24,"viSheetLen":27,"sttRows":[1,2],"maskedFormulaCell":"'=**** C***","matchedTransIds":["T-101","T-201"]}`
- Lưu ý rõ giới hạn môi trường local: không can thiệp DB thực hay chạy `MongoMemoryServer` tải binary ngoài mạng; kiểm chứng E2E trên PostgreSQL có migration `011` thuộc bước tích hợp môi trường staging (`F-01`).

---

## Mục 3: Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity

Đối chiếu trực tiếp với cơ chế thực thi của `logics/processors/BaseExportProcessor.ts:208-280` và `models/trans-his-pg/trans-his-pg.query.ts`:
- **Continuity của Keyset Cursor (`Watermark/Cursor`):** Truy vấn chính sang PostgreSQL phân trang bằng keyset `(sort_col, core.id)` thông qua `encodeCursor` / `decodeCursor` (`chunkSize: 500`). Việc lọc `wantedTypes` diễn ra ở tầng `mergeData` sau khi `result.nextCursor` của trang PostgreSQL 500 dòng được tính xong (`BaseExportProcessor.ts:265`), nên con trỏ phân trang qua các lô tiếp theo hoàn toàn liên tục, không bị trùng hoặc nhảy cóc bản ghi giữa các trang.
- **Tính liên tục của STT & Bounded Memory (`L109`):** Mỗi vòng lặp chỉ giữ tối đa 500 bản ghi lịch sử giao dịch + tối đa 500 đơn `payment-bills` trong RAM, gọi `this.transformRow` (`++this.rowIndex`) chỉ trên mảng `currentData` sau `mergeData`, rồi đẩy xuống `ExcelJS.stream.xlsx.WorkbookWriter` theo từng chunk (`EV-20261119T093302-556f`).
- **Multi-worker & Failure Mode:** Mỗi job chạy độc lập theo `jobId` riêng trên tệp tạm riêng trước khi upload và cập nhật tiến độ Redis (`setJobProgress`). Ghi nhận lưu ý vận hành `F-02` (`S2`) về việc `BaseExportProcessor.ts:236-238` hiện nuốt ngoại lệ nếu `subQuery` lỗi mạng và `processed += result.data.length` tính theo dòng quét PostgreSQL; đây là hành vi khung nền sẵn có ngoài phạm vi PR.

---

## Mục 4: Kiểm tra suy diễn & báo cáo láo (Anti-Speculation & Honesty Check)

- Không có bất kỳ khẳng định nào không gắn kèm `REF: path:line` vật lý hoặc biên lai `EV-20261119T093302-556f`.
- Phân định minh bạch giữa logic trong PR (`S0 = 0, S1 = 0` -> `APPROVE`) với phụ thuộc rollout DB migration `011` bên repo `core-trans-proxy-history-service-v2` (`F-01`, `S2`) và hành vi khung `BaseExportProcessor.ts` ngoài phạm vi PR (`F-02`, `S2`).
- Không có hardcoded secret/PII trong diff hay trong bộ nhớ workspace; SQL bind parameter `$n`; regex bọc `_.escapeRegExp`; các ô văn bản xuất ra Excel (kể cả tên đã mask) đều qua `safeText` chống Formula Injection (`EV-20261119T093302-556f`).

---

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons Check)

- Không phát sinh sửa đổi source code dự án (chế độ `propose-only-audit`), không vi phạm bất kỳ lesson nào trong `lessons/INDEX.md`.
- Áp dụng nghiêm túc các bài học cốt lõi:
  - **`L107`:** Không bắt lỗi giả đối với cờ một chiều `TRANS_HIS_EXPORT_SOURCE` (`transHisModelNames()`).
  - **`L108` & `L109`:** Trần `10,000` đã được gỡ bỏ và cơ chế streaming `chunkSize: 500` + `mergeData` được bảo toàn đúng triết lý hệ thống (`EV-20261119T093302-556f`).

---

## Mục 6: Kết quả QC & nhận xét từ `/laya_router` (DG3)

Kết quả kiểm định Neural Decision Engine (`http://127.0.0.1:8200/v1/predict`, 0 LLM token, đối chiếu cùng bằng chứng runtime `EV-20261119T093302-556f`):
- **Cổng `DG0` (`EV-20261119T093302-556f`):** `06_laya_summary_dg0_20261119T093434.json` (`C-REQ-01` ACCEPT, `C-CONTRA-01` ACCEPT, `C-REALITY-01` resolved kèm `REF:` tại `04_decisions_gp2_5072_v4.md`, trạng thái `PASS`).
- **Cổng `DG1` & `DG2` (`EV-20261119T093302-556f`):** `06_laya_summary_dg1_20261119T093642.json` & `06_laya_summary_dg2_20261119T093642.json` (`S-FIX-01` ACCEPT, `D-BEHAV-01` ACCEPT, `S-RC-01` resolved kèm `REF:` tại `04_decisions_gp2_5072_v4.md`, trạng thái `PASS`).
- **Cổng `DG3` Mode A (`EV-20261119T093302-556f`):** `06_laya_summary_dg3_20261119T093643.json` đạt `PASS` ngay lượt đầu (`A-DESIGN-01`, `A-LOGIC-01`, `A-SEC-01` đều `ACCEPT`).
- **Cổng `DG3` Mode B (`EV-20261119T093302-556f`):** `06_laya_summary_dg3review_20261119T093646.json` đạt `PASS` trên toàn bộ 15 tệp của PR (`APPROVE` / `ACCEPT`).
- **Deliverables đồng bộ trong workspace:** `01_requirements_gp2_5072_v4.md`, `04_decisions_gp2_5072_v4.md`, `05_progress_gp2_5072_v4.md`, `08_tasks_gp2_5072_v4.md`, `09_tasks_solution_gp2_5072_v4.md`, `review_report_gp2_5072_v4.md`, `audit_report_gp2_5072_v4.md`, `scope_gp2_5072_v4.json`.
