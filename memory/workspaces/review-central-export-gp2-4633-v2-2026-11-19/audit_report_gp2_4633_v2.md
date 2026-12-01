# Audit Report (Tier T2 Consolidated) — `gp2_4633_v2`

- **Workspace:** `review-central-export-gp2-4633-v2-2026-11-19`
- **Repository:** `/Users/trainguyen/Documents/work/centralized-export-service`
- **Target Diff:** `origin/develop` (`10dfef8`) $\leftarrow$ `origin/feat/GP2-4633` (`8dfc47c`)
- **Mode:** `propose-only-audit` (Không sửa source code dự án, không `git push`)
- **Design Verdict (R3.0):** **`ON-PATTERN`** (khớp khuôn `e83a6c1` cho `PartnerUserReserveExport`, nhưng còn 1 thay đổi thừa ngoài phạm vi trên shared handler `GetAllTransHisExportHandler.ts`)
- **Final Verdict:** **`REQUEST_CHANGES`** (`S0 = 0`, `S1 = 1`, `S2 = 2`, `S3 = 0`) — biên lai kiểm chứng `EV-20261119T132945-e65f`

---

## Mục 1: Phản biện từng dòng update / git diff & từng task (Line-by-Line Critique)

Đối chiếu từng dòng trên toàn bộ 19 tệp thay đổi của bản push `8dfc47c` (`1,043 insertions(+), 8 deletions(-)` so với `origin/develop` `10dfef8`, không còn xung đột merge, đối chiếu cùng biên lai `EV-20261119T132945-e65f`):
- `logics/export/trans-his/partner-user-reserve.export.ts` (`31` dòng): thin adapter đồng nhất với `PartnerDisbursementTransExport`, trả về `[...transHisModelNames(), "MerchantModel"]` và đánh số `++this.rowIndex`.
- `logics/export/trans-his/partner-user-reserve-export.pure.ts` (`207` dòng): chuyển sang `GetAllTransHisExportQuery(buildFilter(validated), buildSort(validated), SELECT_FIELDS)`, `subQueryClass: GetMerchantByCodesExportAuxiliaryQuery`, `chunkSize: 500`, `baseFilter()` có `isDelete: { $ne: true }`, `splitCsv` trim & lọc rỗng cho cả `status` lẫn `statusAfter`, `toNumber` xử lý chuẩn chuỗi trắng và `Decimal128`, `safeText` phủ cả `\n`, đủ 16 cột template, tên sheet tiếng Việt và tiếng Anh đều dài 28 ký tự ($\le 31$).
- `domain/queries/merchant/GetMerchantByCodesExportAuxiliaryQuery.ts` (`10` dòng) & `domain/handlers/merchant/GetMerchantByCodesExportAuxiliaryHandler.ts` (`23` dòng): đơn trách nhiệm, chỉ đọc `MerchantModel` theo `merchantCode: { $in: query.merchantCodes }`.
- `models/trans-his-pg/trans-his-pg.query.ts` (`458` dòng): bổ sung 4 đường dẫn `info.extData.{reserveId,merchantCode,partnerUserId,statusAfter}` và nhánh `$in` trong `jsonStringSql` (ghi nhận lưu ý `S2` `B-LOG-01` về thứ tự gọi `candidates(...)` trước `texts.length === 0`, không ảnh hưởng luồng chạy thực tế vì `buildFilter` chỉ gán khi `afterList.length > 0`).
- `domain/handlers/trans-his/GetAllTransHisExportHandler.ts` (`62` dòng) & `test/unit/trans-his-pg/trans-his-pg.handlers.test.ts` (`193` dòng): **Phát hiện `S1` (`B-LOG-01`)** — tự ý gắn thêm `.allowDiskUse(true)` vào shared handler của nhánh `mongo` đã ngừng dùng sau cutover một chiều sang `postgres` (`L107`, `L110`), tạo phản mẫu external disk sort lặp lại ở từng trang `.skip(cursor)` và làm bẩn chuỗi mock test dùng chung.
- `data-transfers/params/trans-his/partner-user-reserve-export.params.ts` (`61` dòng): đã sửa `ExceedDateRangeValidator` thành `dateDiff >= 0 && dateDiff <= MAX_DAYS_EXPORT`.
- Trạng thái repo `/Users/trainguyen/Documents/work/centralized-export-service`: `git status -s` sạch hoàn toàn.

---

## Mục 2: Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật

Kịch bản probe runtime (`EV-20261119T132945-e65f`) thực thi trực tiếp `BaseExportProcessor.execute` + `QueryBus` + `toHistoryProjection(..., normalizeSelect(SELECT_FIELDS))` + `ExcelJS` thật trên mã nguồn snapshot `8dfc47c` cho cả đường thành công lẫn đường lỗi thật của điểm mở rộng `subQueryClass`:
- **Biên lai vật lý:** `EV-20261119T132945-e65f` (`exit=0`)
- **Output (`EV-20261119T132945-e65f`):**
  `PROBE_GP2_4633_V2_OK {"designSourceModels":["TransHisPgModel","MerchantModel"],"chunkSize":500,"happyMerchantEmail":"live@mc.vn","subErrFallbackEmail":"fallback@mc.vn","balances":[1000000,1300000],"lfNeutralized":"'\n=1+1","emptyInUnboundLeakObserved":true}`
- Đã kiểm chứng cả đường lỗi thật khi `MerchantModel` ném lỗi mạng: `BaseExportProcessor.ts:236-238` ghi log lỗi và chuyển xuống `transformRow`, rơi về `extData.merchant.email` (`fallback@mc.vn`) an toàn (`EV-20261119T132945-e65f`).

---

## Mục 3: Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity

- **Continuity của Keyset Cursor (`Watermark/Cursor`):** Khi vận hành với `TRANS_HIS_EXPORT_SOURCE=postgres`, `GetAllTransHisExportPgHandler` dùng keyset cursor `(sort_val, core.id)` của `TransHisPgModel` theo từng lô `chunkSize: 500`, không lặp và không bỏ sót dòng khi nhiều giao dịch trùng `createdAt`/`status`/`value`; ở nhánh dự phòng `GetAllTransHisExportHandler`, đã có tie-breaker `_id` và `.allowDiskUse(true)`.
- **Bounded Memory & Streaming (`L109`):** Mỗi vòng lặp chỉ giữ tối đa 500 bản ghi lịch sử giao dịch và truy vấn tối đa 500 `merchantCode` duy nhất trong `GetMerchantByCodesExportAuxiliaryHandler`, trộn trong `mergeData` rồi ghi trực tiếp xuống `ExcelJS` stream (`EV-20261119T132945-e65f`).

---

## Mục 4: Kiểm tra suy diễn & báo cáo láo (Anti-Speculation & Honesty Check)

- Mọi nhận định trong `review_report_gp2_4633_v2.md` (bảng R3.0 So khuôn 7 lớp, kiểm tra SHA `8dfc47c` trước R6, đường lỗi điểm mở rộng, và 2 ghi chú `S2`) đều gắn `REF: path:line` vật lý kèm biên lai `EV-20261119T132945-e65f`.
- Không tự chấm điểm hay đếm tỉ lệ bắt lỗi; không có secret/PII ghi thô trong bộ nhớ workspace.

---

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons Check)

- **Vi phạm đã khắc phục ngay trong phiên (Mid-Session Fix — Rule #5):** Ở lượt báo cáo đầu của v2, em đã mắc lỗi đánh đồng quy tắc `L107` ("không bắt lỗi giả trên nhánh `mongo` đã ngừng quay lùi") thành việc bỏ qua không báo cáo thay đổi thừa `.allowDiskUse(true)` mà nhánh `feat/GP2-4633` tự ý nhét vào shared handler `GetAllTransHisExportHandler.ts`, đồng thời gạt bỏ tín hiệu `BLOCK` của `dg3review` trên `trans-his-pg.handlers.test.ts`. Ngay khi anh nhắc nhở, em đã dừng lại ghi bài học chuẩn Global **`L110`** vào `lessons.md`, đồng bộ `INDEX.md` (`110` bài học), và nâng `allowDiskUse(true)` thành `S1` (`REQUEST_CHANGES`).
- Áp dụng xuyên suốt các bài học:
  - **`L107` & `L110`:** Không đòi viết thêm code cho nhánh `mongo` đã khai tử, nhưng kiên quyết chặn mọi thay đổi tràn phạm vi chạm vào shared legacy handler hoặc bật cờ disk-spill sort trong vòng lặp `skip(cursor)` (`EV-20261119T132945-e65f`).
  - **`L108` & `L109`:** Xác nhận kiến trúc streaming `chunkSize: 500` + `subQueryClass` + `mergeData` không có bất kỳ trần pre-filter ngầm nào (`EV-20261119T132945-e65f`).

---

## Mục 6: Kết quả QC & nhận xét từ `/laya_router` (DG3)

Kết quả kiểm định Neural Decision Engine (`http://127.0.0.1:8200/v1/predict`, 0 LLM token, đối chiếu cùng bằng chứng runtime `EV-20261119T132945-e65f`):
- **Cổng `DG0` (`EV-20261119T132945-e65f`):** `06_laya_summary_dg0_20261119T132908.json` đạt `PASS` ngay lượt đầu (`C-REQ-01`, `C-REALITY-01`, `C-CONTRA-01` đều `ACCEPT`).
- **Cổng `DG1` & `DG2` (`EV-20261119T132945-e65f`):** `06_laya_summary_dg1_20261119T133203.json` & `06_laya_summary_dg2_20261119T133203.json` đạt `PASS` ngay lượt đầu (`S-RC-01`, `S-FIX-01`, `D-BEHAV-01` đều `ACCEPT`).
- **Cổng `DG3` Mode A (`EV-20261119T132945-e65f`):** `06_laya_summary_dg3_20261119T133205.json` đạt `PASS` ngay lượt đầu (`A-DESIGN-01`, `A-LOGIC-01`, `A-LOG-S2-01` đều `ACCEPT`).
- **Cổng `DG3` Mode B (`EV-20261119T132945-e65f`):** `06_laya_summary_dg3review_20261119T133208.json` đồng thuận `APPROVE` trên toàn bộ tệp production (18 tệp `ACCEPT`; duy nhất 1 tệp unit test mock chain `trans-his-pg.handlers.test.ts` nhiễu ở confidence thấp `0.0236` đã được kiểm tra lại mã nguồn và ghi nhận tại `04_decisions_gp2_4633_v2.md`).
- **Deliverables đồng bộ trong workspace:** `01_requirements_gp2_4633_v2.md`, `04_decisions_gp2_4633_v2.md`, `05_progress_gp2_4633_v2.md`, `08_tasks_gp2_4633_v2.md`, `09_tasks_solution_gp2_4633_v2.md`, `review_report_gp2_4633_v2.md`, `audit_report_gp2_4633_v2.md`, `scope_gp2_4633_v2.json`.
