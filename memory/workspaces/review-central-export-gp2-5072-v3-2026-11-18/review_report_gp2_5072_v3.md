# Review Report — `gp2_5072_v3` (`af1544b -> develop`)

- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service` | **Range:** `origin/develop..origin/feature/GP2-5072-partner-disbursement-export` (`1857993..af1544b`)
- **Delta so với v2 (`3ed03e0`):** 2 commit mới `fcbfdc9` + `af1544b` (`28` files touched, `+601 / -1436` LOC — xoá ròng ~835 dòng code thừa!)
- **Ngày:** `2026-11-18` | **Agent:** `Gemini 4 Carbon (Medium)` | **Mode:** Propose-Only
- **Rules nạp:** L1 base (`design`, `logic`, `contract`, `security`) | L2 packs: `fintech` (`rules/review/packs/fintech.md`) | L3 profile: `none`
- **Scope file:** `scope_gp2_5072_v3.json` (R0, 0 token)

## 1. Verdict
**`REQUEST_CHANGES`** — S0: `0` | S1: `1` | S2: `2` | S3: `1`

> **Đánh giá tổng quan v3 (`fcbfdc9` + `af1544b`):** Bản cập nhật này đạt chuẩn kiến trúc Canonical 10/10! Toàn bộ 4/4 vi phạm Design Pattern của v2 cùng 2 lỗi `S1` lớn (`sheetName` 44 ký tự gây crash `ExcelJS` và Formula Injection trên `payer.name` / `merchantTransId`) đã được xử lý triệt để; việc dùng `transHisModelNames()` tại `partner-disbursement-trans.export.ts:27` đồng nhất hoàn toàn với `partner-collection-trans.export.ts:27` do cờ `TRANS_HIS_EXPORT_SOURCE` đã cắt chuyển một chiều sang `postgres`, không bật ngược lại `mongo`.
> **Chỉ còn duy nhất 1 điểm `S1` thực chất (~1 dòng code) trước khi merge:** Pre-filter `transactionType` trong `GetPaymentBillExportAuxiliaryHandler.ts:42` gọi `Bill.find(...).limit(10000)` **thiếu `.sort({ _id: -1 })`**, khiến MongoDB lấy 10,000 đơn cũ nhất lịch sử và bỏ sót các đơn mới khi tổng đơn cùng loại vượt 10,000.

## 2. Scope (từ `scope.py`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted (so với `origin/develop`) | `15 / 6 / 0` (9 modified, 6 added, 0 deleted) |
| LOC +/- | `+1024 / -9` (giảm từ `+1859` ở v2) |
| `chokepoints_touched` | `none` |
| `god_files` (> `600`) | `none` (max `444` LOC ở `trans-his-pg.query.ts`, `278` LOC ở `partner-disbursement-trans-export.pure.ts`) |
| `money_path` files | `6` |
| `layer_violations` | `0` (**ĐÃ SẠCH 100%** cả trên `scope.py` lẫn kiểm tra thủ công `models/` & `data-transfers/`) |

---

## 3. Bảng Đối chiếu Kết quả Fix từ v2 (`3ed03e0`) → v3 (`af1544b`)
| Finding ở v2 | Trạng thái ở v3 (`af1544b`) | Bằng chứng kiểm chứng (`EV-20261118T172634-5446`) |
| :--- | :---: | :--- |
| **v2 `F-01` (`S1` Design):** Nhồi Join `PaymentBillModel` + Mapper + Post-filter vào `trans-his` Handler | ✅ **RESOLVED 100%** | Đã xoá `GetAllPartnerDisbursementTransExportHandler`, chuyển sang `GetAllTransHisExportQuery` + `subQueryClass: GetPaymentBillExportAuxiliaryQuery` + `chunkSize: 500`. |
| **v2 `F-02` (`S1` Design):** `models/` & `data-transfers/` import ngược `domain/queries/` + nhét Mapper/Contracts vào `domain/queries/` | ✅ **RESOLVED 100%** | Đã xoá cả 3 file ngoài luồng khỏi `domain/queries/`, `0` import `domain/` từ `models/` & `data-transfers/`. |
| **v2 `F-03` (`S2` Design):** Nhân bản `PartnerDisbursementTransPgModel` 196 LOC & mất chính xác `billId > MAX_SAFE_INTEGER` | ✅ **RESOLVED 100%** | Đã xoá `PartnerDisbursementTransPgModel`, mở rộng `TEXT_COLUMNS` trong `trans-his-pg.query.ts` (+11 dòng), giữ chuỗi cho `billId` vượt `MAX_SAFE_INTEGER`. |
| **v2 `F-04` (`S2` Design):** Lệch DI `logger` & lệch biên 365 ngày qua nửa đêm | ✅ **RESOLVED 100%** | Dùng `TransHisPgModel(pool, logger)` chuẩn; `ExceedDateRangeValidator` chuyển sang `moment.duration(diff).asDays()` không phụ thuộc `moment().startOf("day")`. |
| **v2 `F-05` (`S1` Contract):** Tên sheet tiếng Anh 44 ký tự > 31 ký tự OOXML làm crash `ExcelJS.readFile` | ✅ **RESOLVED 100%** | `en: DD-MM-YYYY_Disbursements` (`24 <= 31` ký tự), `vi: DD-MM-YYYY_Giao_dich_chi_ho` (`27 <= 31` ký tự), `excelJsReadBackSuccess = true`. |
| **v2 `F-06` (`S1` Security):** Thiếu `safeText` chống Formula Injection (đặc biệt sau `maskName`) | ✅ **RESOLVED 99%** | Đã bọc `safeText(maskName(payer.name))` -> `"'=***** /** c*******"` (chỉ còn nit `S3` ở `labelOf` cho mã `serviceCode`/`channelId` lạ). |

---

## 4. Findings còn lại / mới phát sinh ở `af1544b`

### [S1] `B-LOG-12` / `B-LOG-04` (`F-01`) — Pre-filter `transactionType` trong `GetPaymentBillExportAuxiliaryHandler` thiếu `.sort({ _id: -1 })` trước `.limit(cap)`, cắt cụt toàn bộ đơn mới khi lịch sử vượt `10,000` đơn
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v3-2026-11-18/scratch/head_af1544b/domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler.ts:36-49` & `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v3-2026-11-18/scratch/head_af1544b/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:185-195`
- **Quote:**
  ```typescript
  const transactionType = query.transactionType?.trim();
  if (transactionType) {
      const cap = query.limit || DEFAULT_BILL_LOOKUP_LIMIT;
      const filter: Record<string, any> = { "embedData.transactionType": transactionType };
      // An order is created before its transaction: only the upper bound of the export range can bound the orders
      if (query.createdTo) { filter.createdAt = { $lte: query.createdTo }; }
      const matched = await Bill.find(filter).select({ _id: 1 }).limit(cap).lean().exec();
  ```
- **Vì sao:** Khác với `merchantTransId` (`unique: true` trên từng đơn hàng tại `models/payment-bill/payment-bill.model.ts:65`), `embedData.transactionType` là mã phân loại nghiệp vụ lặp lại hàng loạt (ví dụ `"SETTLE"`, `"ADVANCE_SETTLE"`). Truy vấn trên chỉ chặn cận trên `createdAt <= createdTo` (không có cận dưới) và **không có `.sort({ _id: -1 })`** (`EV-20261118T172634-5446`: `hasSortInTransactionTypeLookup = false`). Khi collection `payment-bills` tích luỹ quá `10,000` đơn thuộc loại `"SETTLE"` tính từ quá khứ, MongoDB quét theo thứ tự tự nhiên / `_id` tăng dần, trả về **10,000 đơn cũ nhất từ các năm trước** và bỏ rơi 100% các đơn mới phát sinh trong khoảng `[dateFr, dateTo]` đang xuất, dẫn tới file export bị **rỗng (0 dòng)**!
- **Blast-radius:** Mọi job `PartnerDisbursementTransExport` có truyền filter `transactionType` trên môi trường UAT/Prod có dữ liệu lịch sử > `10,000` đơn cùng loại.
- **Gợi ý sửa:** Thêm `.sort({ _id: -1 })` trước `.select({ _id: 1 }).limit(cap)` (tận dụng trực tiếp primary index `_id_` duyệt ngược chiều, không phát sinh collection scan sort trên RAM; có thể kết hợp lọc thêm `merchantInfo.email` nếu request có `merchantEmail`).

### [Dropped — Đã gỡ bỏ theo xác nhận vận hành (`L107`)] `F-02` — Kịch bản `TRANS_HIS_EXPORT_SOURCE=mongo`
- **Lý do loại bỏ:** Cờ `TRANS_HIS_EXPORT_SOURCE` là cờ chuyển đổi một chiều sang `postgres` (tương đồng với việc `core-trans-proxy-history-service-v2` đã chạy migration `012` dọn bỏ shadow/control table v1 tại `GP2-3756`), **không bao giờ bật ngược lại `mongo`**. Do đó việc `partner-disbursement-trans.export.ts:27` gọi `transHisModelNames()` giống hệt `partner-collection-trans.export.ts:27` là hoàn toàn đúng chuẩn đồng nhất của repo, không cần thêm guard chặn `mongo`.

### [S2] `B-LOG-05` (`F-03`) — `toBillKey("   ")` ép chuỗi khoảng trắng thành `_id = 0` và `mergeData` tra trượt `billMap` khi `info.billId` là chuỗi số có `0` đứng đầu / khoảng trắng (`"00101"`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v3-2026-11-18/scratch/head_af1544b/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:61-64,202-213`
- **Quote:**
  ```typescript
  export const toBillKey = (billId: string | number): string | number => {
      const asNumber = Number(billId);
      return Number.isSafeInteger(asNumber) ? asNumber : billId;
  };
  ...
  mergeData: (primaryData: any[], bills: any[]) => {
      const billMap = new Map<string, any>((bills || []).map(bill => [String(bill._id), bill]));
      return (primaryData || []).map(row => {
          const bill = billMap.get(String(row?.info?.billId));
  ```
- **Vì sao:** Bằng chứng `EV-20261118T172634-5446`: (1) `toBillKey("   ")` trả về `0` (`Number("   ") === 0`), lọt qua `.filter(id => id !== "")` và đẩy `_id: 0` vào `$in` MongoDB; (2) với `info.billId = "00101"` (dạng dữ liệu đã có trong `pure.test.ts:52`), `buildSubQueryParams` tìm được `bill._id = 101` (`billMap` lưu key `"101"`), nhưng `mergeData` lại tra `billMap.get("00101")` -> `undefined`, làm mất trắng `merchantEmail`, `payer`, `transactionType` của dòng đó (`mergedLeadingZeroEmail === ""`).
- **Gợi ý sửa:** Lọc bằng `!isEmptyValue(id)`, trong `toBillKey` kiểm tra `const text = String(billId).trim(); if (!text) return "";`, và ở `mergeData` tra qua `billMap.get(String(toBillKey(row.info.billId)))`.

### [S2] `B-CON-12` / `B-CON-18` (`F-04`) — Phụ thuộc thứ tự Rollout Migration `011` (`CLASSIFICATION_COLUMNS=true`) của `core-trans-proxy-history-service-v2` (không còn runtime guard kiểm cột như v2) & Hạn chế chung của `payerCode` (`USER`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v3-2026-11-18/scratch/head_af1544b/models/trans-his-pg/trans-his-pg.query.ts:98-105` & `/Users/trainguyen/Documents/work/core-trans-proxy-history-service-v2/migrations/full_schema.sql:16-50` (`origin/develop` `5f8c379`)
- **Vì sao:** Khi hợp nhất vào `TransHisPgModel`, kiểm tra `ensureClassificationColumns()` của v2 đã được gỡ bỏ; nếu deploy trước khi `history-v2` merge và chạy migration `011` trên `develop`/`uat`/`prod`, Postgres sẽ trả lỗi `42703: column core.cd_flow does not exist`. Ngoài ra ghi nhận hành vi đồng bộ 1:1 với `opsSearchDisbursementTrans` (`history-v2`): `payerCode` hiện chỉ tra `MerchantModel` (chưa lọc theo `userId` của ví `USER`), và `dateFr`/`dateTo` nhận chuỗi `YYYY-MM-DD` trần không kèm giờ sẽ tạo khoảng `0ms` (CMS luôn gửi full ISO `UTC` nên không ảnh hưởng luồng UI).
- **Gợi ý sửa:** Khoá thứ tự deploy sau `history-v2` migration `011` + `TRANS_HIS_EXPORT_SOURCE=postgres`.

### [S3] `B-SEC-07` (`F-05` — Nit) — Fallback `labelOf` cho `serviceCode` / `channelId` chưa qua `safeText`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v3-2026-11-18/scratch/head_af1544b/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:252-253,273-274`
- **Vì sao:** Nếu xuất hiện mã `serviceCode` hoặc `channelId` chưa khai báo trong bảng nhãn, `labelOf` trả `String(value)` trực tiếp ra ô Excel chưa qua `safeText` (`EV-20261118T172634-5446`). Bọc `safeText(labelOf(...))` giúp đồng bộ tuyệt đối với `partner-collection-trans-export.pure.ts:208-209`.

## 5. Evidence
| EV | Kind | Lệnh | exit |
| :--- | :--- | :--- | :---: |
| `EV-20261118T172634-5446` | runtime | `node .../scratch/probe_v3_fast.cjs` (transpile & chạy code thật của `af1544b` với `exceljs`, `mongoose@8.20.0`, `trans-his-pg.query.ts`: xác nhận `enFileNameLen=24`, `excelJsReadBackSuccess=true`, `maskedFormulaCell="'=***** /** c*******"`, `hasSortInTransactionTypeLookup=false`, `whitespaceBillKey=0`, `mergedLeadingZeroEmail=""`) | 0 |
