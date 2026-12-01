# Review Report — `feat/GP2-4633` (`PartnerUserReserveExport`) $\rightarrow$ `develop`

- **Repository:** `/Users/trainguyen/Documents/work/centralized-export-service`
- **Branch / Range:** `origin/develop` (`10dfef8`) $\leftarrow$ `origin/feat/GP2-4633` (`b4ec926` / `7d9bcf1`)
- **Merge-base:** `3eef807` (`14 files changed, 863 insertions(+), 1 deletion(-)` trên nhánh tính năng; xung đột merge trên 4 file với `origin/develop`)
- **Rule Stack:** L1 `base.md` + L2 `packs/fintech.md` + Lessons `L107`, `L108`, `L109`
- **Verdict:** **`BLOCK`** (`S0 = 2`, `S1 = 1`, `S2 = 2`, `S3 = 0`)

---

## 1. Tổng quan Đánh giá 4 Lăng kính (`/diff-review`)

| Lăng kính | Kết quả | Tóm tắt Bằng chứng |
| :--- | :---: | :--- |
| **1. Design Pattern & Architecture** | **BLOCK (`S0`)** | Lặp lại đúng anti-pattern của `GP2-5072` bản đầu: tự viết `GetAllPartnerUserReserveExportQuery` + `GetAllPartnerUserReserveExportHandler` đọc thẳng MongoDB `TransHisModel` + gộp join `MerchantModel` trong handler, bỏ qua hoàn toàn `GetAllTransHisExportQuery` (`TransHisPgModel` theo `TRANS_HIS_EXPORT_SOURCE=postgres`), `transHisModelNames()`, và bộ hook chuẩn `subQueryClass` / `buildSubQueryParams` / `mergeData` (`chunkSize: 500`) của `BaseExportProcessor`. Ngoài ra nhánh merge ngược `testing-1.10.0` (`b4ec926`) và đang conflict 4 file với `origin/develop`. |
| **2. Logic & Runtime** | **REQUEST_CHANGES (`S1`/`S2`)** | (1) `ExceedDateRangeValidator` thiếu `dateDiff >= 0`, cho phép `dateTo < dateFr` lọt qua; (2) `buildFilter` tách `params.status.split(",")` không `.trim()` khiến `"FAILED, SUCCESS"` kết hợp `statusAfter` trả mảng rỗng `[]`; (3) `isEmptyValue` không `.trim()` biến chuỗi trắng `"   "` thành điều kiện lọc `""`; (4) `toNumber("   ")` trả về số dư `0` thay vì `null`; (5) `GetAllPartnerUserReserveExportHandler` phân trang `.skip(cursor)` thiếu tie-breaker `_id`. Đã chứng minh thực nghiệm qua biên lai `EV-20261119T100227-4e3b`. |
| **3. Contract & Cross-Service Parity** | **PASS (kèm lưu ý rollout `S2`)** | Thứ tự 14 cột Excel, công thức `reserveBalance` (`senderBalance` cho `PARTNER_RESERVE_RELEASE`, `receiverBalance` cho `PARTNER_RESERVE`), chỉ hiện `statusAfter` & `reserveLimit` khi `status === "SUCCESS"`, và tên sheet tiếng Việt (`28` ký tự) / tiếng Anh (`28` ký tự $\le 31$) khớp với `core-trans-proxy-history-service-v2` (`af7d093`). |
| **4. Security & Data Safety** | **MINOR (`S2`)** | `safeText` tại `partner-user-reserve-export.pure.ts:63` dùng `/^[=+\-@\t\r]/` thiếu ký tự xuống dòng `\n` (khác chuẩn `/^[=+\-@\t\r\n]/` của `PartnerCollectionTransExport` & `PartnerDisbursementTransExport`), có thể lọt công thức bắt đầu sau `\n` trên cột `noted` / `extData.remark`. |

---

## 2. Chi tiết Các Phát hiện (`F-01` $\rightarrow$ `F-05`)

### [F-01] `S0` (BLOCKER — Data Source & Design Pattern): Đọc nhầm MongoDB `TransHisModel` bằng Bespoke Handler thay vì Canonical Pattern `GetAllTransHisExportQuery` (`TransHisPgModel`) + Per-chunk `subQueryClass` (`chunkSize: 500`)
- **REF:**
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/domain/QueryHandlerFactory.ts:155-156`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/logics/export/trans-his/partner-user-reserve.export.ts:22-24`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/domain/handlers/trans-his/GetAllPartnerUserReserveExportHandler.ts:25-76`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/logics/export/trans-his/partner-user-reserve-export.pure.ts:92-120`
- **Phân tích gốc rễ:**
  1. **Lệch nguồn dữ liệu sau khi hệ thống đã chuyển một chiều sang PostgreSQL (`L107`):** Màn hình CMS `GET /ops/collection-disbursement/reserve-movements` gọi `core-trans-proxy-history-service-v2.opsSearchReserveMovementTrans` đọc trên PostgreSQL v2. Tuy nhiên `PartnerUserReserveExport` lại ghi cứng `getRequiredModelName(): ["TransHisModel", "MerchantModel"]` và đọc `this.mainProcess.models.TransHisModel` (MongoDB cũ). Khi hệ thống vận hành ở chế độ `TRANS_HIS_EXPORT_SOURCE=postgres`:
     - Nếu chỉ khởi tạo `TransHisPgModel`, job chết ngay tại `validatePrerequisites` với lỗi `Model Check Failed: Missing required models [TransHisModel]` (đã tái hiện ở `EV-20261119T100227-4e3b`).
     - Kể cả còn kết nối Mongo cũ, dữ liệu xuất Excel sẽ lệch hoàn toàn so với danh sách trên màn hình CMS.
  2. **Vi phạm Design Pattern Canonical của `export/trans-his` (`PartnerCollectionTransExport` & `PartnerDisbursementTransExport`):**
     - Tự tạo `GetAllPartnerUserReserveExportQuery` + `GetAllPartnerUserReserveExportHandler` gom 2 domain (`trans-his` + `merchant`) vào chung 1 handler, phân trang bằng `.skip(cursor)` **thiếu cả tie-breaker `_id`** ở `.sort(sort)` (`GetAllPartnerUserReserveExportHandler.ts:31`, gây lặp/sót bản ghi khi trùng `createdAt`/`status`/`value`) và bỏ trống `chunkSize` (rơi về mặc định `5,000` thay vì `chunkSize: 500` theo `L108`/`L109`).
- **Hướng khắc phục chuẩn:**
  - Xoá `GetAllPartnerUserReserveExportQuery` và `GetAllPartnerUserReserveExportHandler`.
  - Bổ sung 4 đường dẫn JSONB (`info.extData.reserveId`, `info.extData.merchantCode`, `info.extData.partnerUserId`, `info.extData.statusAfter`) và toán tử `"$in"` cho `jsonStringSql` trong `models/trans-his-pg/trans-his-pg.query.ts:135-142, 294-304` (an toàn tuyệt đối với bind parameter `$n`, không cần migration cột mới).
  - Trong `partner-user-reserve.export.ts`, dùng `[...transHisModelNames(), "MerchantModel"]`.
  - Trong `partner-user-reserve-export.pure.ts`, dùng `GetAllTransHisExportQuery(filter, sort, SELECT_FIELDS)`, `chunkSize: 500`, và tách việc lấy `merchantEmail` / `merchantName` sang `subQueryClass: GetListMerchantByCodesQuery` + `buildSubQueryParams` + `mergeData` theo từng lô 500 dòng.

---

### [F-02] `S0` (BLOCKER — Git Hygiene & Merge Conflict): Merge ngược nhánh `testing-1.10.0` vào feature branch và xung đột 4 file với `origin/develop`
- **REF:**
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/data-transfers/params/index.ts:54-60`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/logics/export/index.ts:55-61`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/logics/index.ts:60-66`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/test/unit/domain/QueryHandlerFactory.test.ts:19-24`
- **Chi tiết:** Nhánh `origin/feat/GP2-4633` đang chứa commit `b4ec926` (`Merge branch 'testing-1.10.0' into feat/GP2-4633`) kéo các commit của nhánh release (`672d87c`, `6d36760`) vào luồng MR về `develop`, đồng thời xuất phát từ base cũ (`3eef807`) trước khi `PartnerCollectionTransExport` và `PartnerDisbursementTransExport` được merge vào `origin/develop` (`10dfef8`), gây xung đột trực tiếp ở 4 file trên.
- **Hướng khắc phục:** Tạo lại nhánh sạch từ `origin/develop` (`10dfef8`) và chỉ cherry-pick/áp dụng thay đổi của `GP2-4633` (tuyệt đối không merge `testing-*` vào nhánh đi về `develop`).

---

### [F-03] `S1` (MAJOR — Validation & Filter Logic): 3 lỗi xử lý tham số đầu vào (`dateTo < dateFr`, `status` có khoảng trắng, chuỗi rỗng toàn dấu cách `"   "`)
- **REF:**
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/data-transfers/params/trans-his/partner-user-reserve-export.params.ts:17-24`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/logics/export/trans-his/partner-user-reserve-export.pure.ts:21-40`
- **Chi tiết (đã tái hiện bằng runtime probe `EV-20261119T100227-4e3b`):**
  1. **Cho phép `dateTo < dateFr`:** `ExceedDateRangeValidator.validate` dòng 23 viết `return dateDiff <= MAX_DAYS_EXPORT;` (thiếu `dateDiff >= 0` như `partner-disbursement-trans-export.params.ts:25`), nên `dateFr = "2026-11-19"`, `dateTo = "2025-01-01"` (`dateDiff = -687`) vẫn pass validate!
  2. **Mất bản ghi khi `params.status` có khoảng trắng quanh dấu phẩy:** Dòng 34 `String(params.status).split(",")` không `.map(s => s.trim()).filter(Boolean)`. Khi truyền `status: "FAILED, SUCCESS"` kèm `statusAfter: "AUTHORIZED"`, phần tử `" SUCCESS"` trượt phép so sánh `s === "SUCCESS"` ở dòng 38, biến `filter.status` thành `{ $in: [] }` và trả về rỗng sai nghiệp vụ! Dòng 36 cũng thiếu `.filter(Boolean)` khi có dấu phẩy cuối (`"AUTHORIZED,"`).
  3. **`isEmptyValue` bỏ lọt chuỗi trắng `"   "`:** Dòng 21 viết `v === undefined || v === null || v === ""` (thiếu `typeof v === "string" && v.trim() === ""`), khiến `reserveId: "   "` tạo điều kiện lọc `filter["info.extData.reserveId"] = ""` thay vì bỏ qua. Ngoài ra `baseFilter()` dòng 24–26 cũng nên bổ sung `isDelete: { $ne: true }` cho đồng bộ với `PartnerCollectionTransExport` / `PartnerDisbursementTransExport`.

---

### [F-04] `S2` (MINOR — Numeric & CSV Safety): `toNumber("   ")` biến chuỗi trắng thành số dư `0` VND và `safeText` thiếu `\n`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/logics/export/trans-his/partner-user-reserve-export.pure.ts:61-72`
- **Chi tiết:**
  - `toNumber` (`lines 67-72`): với chuỗi toàn khoảng trắng `"   "` hoặc mảng `[]`, `Number(raw)` trả về `0` thay vì `null`, làm cột Số dư trước/sau biến động hiển thị `0` sai sự thật; đồng thời `_.isPlainObject(value)` lấy `Object.values(value)[0]` cho mọi object bất kỳ thay vì chỉ các wrapper số Extended JSON (`$numberInt`, `$numberLong`, `$numberDouble`, `$numberDecimal`) hoặc `Decimal128`/`Long`.
  - `safeText` (`line 63`): regex `/^[=+\-@\t\r]/` thiếu `\n` so với chuẩn `/^[=+\-@\t\r\n]/` của các exporter mới trong cùng thư mục `logics/export/trans-his/`.

---

### [F-05] `S2` (MINOR — Rollout Dependency): Đồng bộ thứ tự deploy với `GP2-4631` / `GP2-4632`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633/logics/export/trans-his/partner-user-reserve-export.pure.ts:127-130`
- **Chi tiết:** Nhánh `GP2-4631` / `GP2-4632` (`af7d093`) bên `core-trans-proxy-history-service-v2` hiện đang trên `testing-1.13.0`, chưa merge vào `origin/develop`. Khi đưa lên staging/production cần đảm bảo đồng bộ release với `partner-service` và `core-trans-proxy-history-service-v2`.
