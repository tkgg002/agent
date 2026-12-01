# Review Report v2 — `feat/GP2-4633` (`PartnerUserReserveExport`) $\rightarrow$ `develop`

- **Repository:** `/Users/trainguyen/Documents/work/centralized-export-service`
- **Base / Head:** `origin/develop` (`10dfef8`) $\leftarrow$ `origin/feat/GP2-4633` (`8dfc47c`)
- **Trạng thái nhánh (Rule 5B):** `origin/feat/GP2-4633` đang ở `8dfc47c`, chứa `origin/develop` (`10dfef8` là merge-base, `NO_MERGE_CONFLICT`, chưa merge vào `origin/develop`).
- **Rule Stack:** L1 `base.md` + L2 `packs/fintech.md` + Lessons `L107`, `L108`, `L109`
- **Design Verdict (R3.0):** **`ON-PATTERN`** (cấu trúc của `PartnerUserReserveExport` khớp khuôn `e83a6c1`, nhưng còn 1 thay đổi thừa ngoài phạm vi trên shared handler `GetAllTransHisExportHandler.ts`)
- **Final Verdict:** **`REQUEST_CHANGES`** (`S0 = 0`, `S1 = 1`, `S2 = 2`, `S3 = 0`)

---

## 1. R3.0 So Khuôn Canonical (`Template-First`)

- **Khuôn tham chiếu từ `origin/develop` (`10dfef8`):** Commit `e83a6c1` (`PartnerDisbursementTransExport` — `GP2-5072`, 15 files, `+989/-7` LOC) và `11589aa` (`PartnerCollectionTransExport` — `GP2-5081`).
- **Số đo 0-token (`scope_gp2_4633_v2.json`):**
  - Tổng tệp thay đổi: `19` tệp (`+1,043 / -8` LOC; tỉ lệ `LOC mới / LOC khuôn e83a6c1` $\approx 1.05\times \le 2\times$).
  - Số tệp mới theo lớp: `data-transfers/params`: 1; `domain/queries`: 1; `domain/handlers`: 1; `logics/export`: 2; `test`: 3 (`cps = 0`, `god = 0`, `layer_violations = 0`).
  - Điểm mở rộng có sẵn mà diff bỏ qua: **Không có (`0`)**.

| Lớp | Khuôn dùng (`e83a6c1` trên `origin/develop`) | Diff dùng (`8dfc47c` trên `origin/feat/GP2-4633`) | Lệch? |
| :--- | :--- | :--- | :---: |
| **Nguồn dữ liệu** | `[...transHisModelNames(), "PaymentBillModel", "MerchantModel"]` (`logics/export/trans-his/partner-disbursement-trans.export.ts:27`) | `[...transHisModelNames(), "MerchantModel"]` (`scratch/head_gp2_4633_v2/logics/export/trans-his/partner-user-reserve.export.ts:27`) | Không |
| **Truy vấn chính** | `GetAllTransHisExportQuery(filter, sort, SELECT_FIELDS)` + mở rộng `models/trans-his-pg/trans-his-pg.query.ts:97-105` (không đụng `GetAllTransHisExportHandler.ts`) | `GetAllTransHisExportQuery(...)` + mở rộng `JSON_STRING_PATHS` tại `scratch/head_gp2_4633_v2/models/trans-his-pg/trans-his-pg.query.ts:141-146`, **NHƯNG tự ý sửa thêm `.allowDiskUse(true)` vào shared Mongo handler `GetAllTransHisExportHandler.ts:32`** | **Lệch ở shared Mongo handler (`S1`)** |
| **Làm giàu theo lô** | `subQueryClass: GetPaymentBillExportAuxiliaryQuery` + `buildSubQueryParams` + `mergeData`, `chunkSize: 500` (`partner-disbursement-trans-export.pure.ts:189-238`) | `subQueryClass: GetMerchantByCodesExportAuxiliaryQuery` + `buildSubQueryParams` + `mergeData`, `chunkSize: 500` (`scratch/head_gp2_4633_v2/logics/export/trans-his/partner-user-reserve-export.pure.ts:135-171`) | Không |
| **Validate tham số** | `ExceedDateRangeValidator` (`dateDiff >= 0 && dateDiff <= MAX_DAYS_EXPORT`) (`partner-disbursement-trans-export.params.ts:17-26`) | `ExceedDateRangeValidator` (`dateDiff >= 0 && dateDiff <= MAX_DAYS_EXPORT`) (`scratch/head_gp2_4633_v2/data-transfers/params/trans-his/partner-user-reserve-export.params.ts:16-25`) | Không |
| **Ghi / xuất Excel** | Thin adapter `++this.rowIndex` + `safeText` phủ `[=+\-@\t\r\n]` + tên sheet $\le 31$ ký tự (`partner-disbursement-trans-export.pure.ts:117-120, 232-270`) | Thin adapter `++this.rowIndex` + 16 cột template + `safeText` phủ `[=+\-@\t\r\n]` + tên sheet 28 ký tự $\le 31$ (`scratch/head_gp2_4633_v2/logics/export/trans-his/partner-user-reserve-export.pure.ts:97-100, 147-206`) | Không |
| **Đăng ký** | `data-transfers/params/index.ts`, `domain/queries/index.ts`, `domain/QueryHandlerFactory.ts`, `logics/export/index.ts`, `logics/index.ts` | Đăng ký đúng 5 điểm mở rộng tương ứng (`scratch/head_gp2_4633_v2/domain/QueryHandlerFactory.ts:40, 123`) | Không |
| **Kiểm thử** | Unit pure + handler + query SQL + integration SAGA `.xlsx` | Unit pure + auxiliary handler + `trans-his-pg.query.test.ts` + `trans-his-pg.integration.test.ts` + SAGA `.xlsx` | Không |

---

## 2. Kiểm chứng Đường Lỗi Thực của Điểm Mở Rộng (`Rule 5B` — `EV-20261119T132945-e65f`)

Đã chạy trực tiếp `BaseExportProcessor.execute` + `QueryBus` + `ExcelJS` thật (không mock processor/saga/file-generator) cho cả 2 nhánh của hook `subQueryClass` (`GetMerchantByCodesExportAuxiliaryHandler`) qua `tooling/evidence_run.py` (`EV-20261119T132945-e65f`, `exit=0`):
1. **Nhánh thành công:** `TransHisPgModel.getPage` trả bản ghi đã qua `toHistoryProjection(..., normalizeSelect(SELECT_FIELDS))` $\rightarrow$ `GetMerchantByCodesExportAuxiliaryHandler` trả `live@mc.vn` $\rightarrow$ ghi file `.xlsx` 16 cột, `STT = 1`, số dư `[1000000, 1300000]`, chuỗi công thức `"\n=1+1"` được trung hoà thành `"'\n=1+1"`, job báo `COMPLETED`.
2. **Đường lỗi thật khi `MerchantModel` ném ngoại lệ mạng:** Tại `logics/processors/BaseExportProcessor.ts:236-238`, khối `catch (err)` ghi log lỗi, giữ nguyên `currentData` và chuyển xuống `transformRow`; nhờ `partner-user-reserve-export.pure.ts:197-198` có fallback `safeText(item.merchantEmail || extData.merchant?.email)` và `safeText(item.merchantName || extData.merchant?.name)`, file `.xlsx` vẫn điền được email/tên lưu sẵn trong `extData.merchant` (hoặc chuỗi rỗng) và job hoàn tất `COMPLETED` đúng thiết kế của API `opsGetReserveMovementTrans` bên `core-trans-proxy-history-service-v2` (*"a lookup failure only leaves them empty"*).

---

## 3. Điểm Bắt Buộc Sửa Trước Khi Merge (`S1 MUST-FIX`) & Ghi Chú (`S2`)

### `[B-LOG-01]` `S1` (MUST-FIX — Out-of-Scope Shared Legacy Handler Edit & Disk-Spill Anti-Pattern): Tự ý gắn `.allowDiskUse(true)` vào shared handler `GetAllTransHisExportHandler.ts`
- **Root cause:** Tàn dư từ commit `016fc3f` (lúc dev còn test trên Mongo cũ trước khi merge `origin/develop` `969d715`), tự ý sửa shared handler của nhánh `mongo` đã ngưng dùng trên môi trường đích và bật cờ external disk sort trong vòng lặp phân trang `.skip(cursor)`.
- **REF:**
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v2-2026-11-19/scratch/head_gp2_4633_v2/domain/handlers/trans-his/GetAllTransHisExportHandler.ts:27-33`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v2-2026-11-19/scratch/head_gp2_4633_v2/test/unit/trans-his-pg/trans-his-pg.handlers.test.ts:50-75`
- **Tại sao bắt buộc hoàn nguyên (`S1`):**
  1. **Tràn phạm vi vào Shared Chokepoint của nhánh DB đã khai tử (`L107`, `L110`):** `GetAllTransHisExportHandler.ts` là handler dùng chung cho toàn bộ họ export `trans-his`, và hệ thống đã cắt chuyển một chiều sang `TRANS_HIS_EXPORT_SOURCE=postgres` (`GetAllTransHisExportPgHandler`). Hai PR chuẩn mực liền trước (`PartnerCollectionTransExport` `11589aa` và `PartnerDisbursementTransExport` `e83a6c1`) hoàn toàn không thêm `.allowDiskUse(true)`. Toàn bộ repo `centralized-export-service` hiện **không có bất kỳ `Model.find()` nào dùng `.allowDiskUse(true)`**.
  2. **Phản mẫu hiệu năng đốt Disk I/O lặp lại theo từng chunk (`O(chunks)` external disk sort):** Khác với một truy vấn chạy 1 lần, `GetAllTransHisExportHandler.execute` được `BaseExportProcessor` gọi lặp lại ở mỗi trang với `.sort(sortWithTieBreaker).limit(limit).skip(cursor)`. Nếu nhánh Mongo được kích hoạt (trong môi trường test/parity tool `test/tools/trans-his-parity.ts`) trên tập kết quả sort không có index (`value` / `status`) vượt 100MB RAM, `.allowDiskUse(true)` khiến MongoDB phải **spill ra đĩa cứng để sort lại từ đầu ở MỖI CHUNK (`chunk 1, chunk 2, ..., chunk k`)**, nhân bội Disk I/O gấp `k` lần thay vì fail-fast cảnh báo thiếu index.
  3. **Làm bẩn bộ mock test dùng chung:** Việc thêm `.allowDiskUse(true)` buộc phải sửa dây chuyền mock `chain` trong `trans-his-pg.handlers.test.ts:57, 73` (chính hunk này đã bị Laya `dg3review` đánh `BLOCK / REJECT_LOGIC`) và làm lệch hợp đồng chuỗi hàm so với `test/unit/domain/handlers/GetAllTransHisExportHandler.test.ts:15-24`.
- **Hướng xử lý:** Hoàn nguyên 2 file `domain/handlers/trans-his/GetAllTransHisExportHandler.ts` và `test/unit/trans-his-pg/trans-his-pg.handlers.test.ts` về đúng trạng thái của `origin/develop` (`10dfef8`) (hoặc chỉ giữ assert `_id` tie-breaker mà bỏ `.allowDiskUse(true)`).

---

### `[B-LOG-02]` `S2` — `jsonStringSql` gọi `candidates(..., bind)` trước khi trả `"FALSE"` ở nhánh `$in: []`
- **Root cause:** Thứ tự tạo biểu thức `candidates(...)` có hiệu ứng phụ đẩy tham số vào mảng `values` trước khi kiểm tra danh sách rỗng trong `jsonStringSql`.
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v2-2026-11-19/scratch/head_gp2_4633_v2/models/trans-his-pg/trans-his-pg.query.ts:305-314`
- **Chi tiết:** Dòng 305 gọi `const from = candidates(...)` (đẩy jsonpath vào `values` tại vị trí `$n`) trước khi dòng 311 kiểm tra `texts.length === 0 ? "FALSE" : ...`. Trong toàn bộ luồng xuất file hiện tại nhánh `texts.length === 0` **không thể xảy ra** (vì `partner-user-reserve-export.pure.ts:69` chỉ gán `filter["info.extData.statusAfter"]` khi `afterList.length > 0`). Tuy nhiên nếu sau này có caller truyền trực tiếp `{"info.extData.statusAfter": {"$in": []}}` (như unit test ở `trans-his-pg.query.test.ts:52`), mảng `values` sẽ dư 1 phần tử không được tham chiếu trong chuỗi SQL (`EV-20261119T132945-e65f`). Có thể dời `const from = candidates(...)` xuống sau kiểm tra `texts.length === 0` như `jsonInSql` và `jsonMixedInSql` (xem `09_tasks_solution_gp2_4633_v2.md`).

### `[B-CON-01]` `S2` — Đồng bộ thứ tự deploy với `GP2-4631` / `GP2-4632`
- **Root cause:** Phụ thuộc luồng ghi `info.extData.statusAfter` / `reserveLimit` của `partner-service` và API màn hình `opsSearchReserveMovementTrans` bên `core-trans-proxy-history-service-v2`.
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v2-2026-11-19/scratch/head_gp2_4633_v2/logics/export/trans-his/partner-user-reserve-export.pure.ts:181-185`
- **Chi tiết:** Bản thân SQL của `PartnerUserReserveExport` chỉ đọc `public.transaction_history` + `public.transaction_history_payload` đã có sẵn trên PostgreSQL (không cần migration cột mới), nhưng để các cột `Trạng thái sau biến động` và `Hạn mức khoản đảm bảo` có dữ liệu đối với giao dịch mới, cần đồng bộ lịch release cùng `GP2-4632` (`partner-service` & `core-trans-proxy-history-service-v2`).
