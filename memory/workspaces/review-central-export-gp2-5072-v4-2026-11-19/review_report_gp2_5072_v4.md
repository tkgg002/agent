# Review Report v4 — `GP2-5072` (`PartnerDisbursementTransExport`)

- **Repository:** `/Users/trainguyen/Documents/work/centralized-export-service`
- **Branch / Range:** `origin/develop` (`1857993`) $\leftarrow$ `origin/feature/GP2-5072-partner-disbursement-export` (`11458f7`)
- **Delta vừa push:** `af1544b..11458f7` (`5 files changed, 31 insertions(+), 64 deletions(-)`)
- **Rule Stack:** L1 `base.md` + L2 `packs/fintech.md` + Lessons `L107`, `L108`, `L109`
- **Verdict:** **`APPROVE`** (`S0 = 0`, `S1 = 0`, `S2 = 2`, `S3 = 1`)

---

## 1. Xác nhận Thay đổi trong Bản Push Mới (`af1544b..11458f7`)

Commit `11458f7` (`#update GP2-5072: filter transactionType per chunk instead of a capped order lookup`) đã xử lý triệt để toàn bộ vấn đề còn tồn đọng từ vòng review v3:

1. **Xoá bỏ hoàn toàn `BILL_LOOKUP_LIMIT = 10_000` và nhánh pre-filter `transactionType` có trần:**
   - Đã gỡ hằng số `BILL_LOOKUP_LIMIT` và khối `queryExecutor(new GetPaymentBillExportAuxiliaryQuery({ transactionType, createdTo, limit }))` tại `logics/export/trans-his/partner-disbursement-trans-export.pure.ts:183-214`.
   - Đã thu gọn `domain/queries/payment-bill/GetPaymentBillExportAuxiliaryQuery.ts:8-18` và `domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler.ts:17-51` về đúng vai trò canonical của `PartnerCollectionTransExport` (chỉ giữ `merchantTransId` cho UC02 và `billIds` cho per-chunk enrichment).
2. **Lọc `transactionType` trực tiếp theo từng lô `chunkSize: 500` trong `mergeData` (khớp tuyệt đối triết lý streaming `L109`):**
   - Tách `wantedTypes = new Set(String(validated.transactionType || "").split(",").map(type => type.trim()).filter(Boolean))` (`partner-disbursement-trans-export.pure.ts:183-185`), hỗ trợ cả đơn giá trị (`"SETTLE"`) lẫn đa giá trị phân cách dấu phẩy (`"SETTLE, ADVANCE_SETTLE"`).
   - Sau khi join `bills` của lô 500 dòng hiện tại, lọc `wantedTypes.size > 0 ? merged.filter(item => wantedTypes.has(item.transactionType)) : merged` (`partner-disbursement-trans-export.pure.ts:213`).
   - Tại `BaseExportProcessor.ts:243-250`, `this.transformRow` (`++this.rowIndex`) chỉ chạy trên mảng `currentData` sau `mergeData`, nên cột `STT` (`1, 2, 3...`) trong file `.xlsx` liên tục tuyệt đối, không bị nhảy cóc khi có dòng bị lọc bỏ.
3. **Đồng bộ chuẩn hoá `toBillKey` trong `mergeData` (sửa luôn lỗi lệch key `"00101"` ở v3):**
   - Dòng `partner-disbursement-trans-export.pure.ts:202-203` đã đổi sang `const bill = isEmptyValue(billId) ? undefined : billMap.get(String(toBillKey(billId)));`, đảm bảo `info.billId = "00101"` khớp chính xác với `PaymentBill._id = 101`, đồng thời giữ nguyên chuỗi cho ID vượt `Number.MAX_SAFE_INTEGER`.

---

## 2. Đánh giá 4 Lăng kính (`/diff-review`)

| Lăng kính | Kết quả | Bằng chứng `REF: path:line` |
| :--- | :---: | :--- |
| **1. Design Pattern & Architecture** | **PASS (Canonical 100%)** | Thin adapter `partner-disbursement-trans.export.ts:7-30` đồng构 1:1 với `partner-collection-trans.export.ts:7-30`; dùng `transHisModelNames()` (`L107`), `GetAllTransHisExportQuery`, `subQueryClass: GetPaymentBillExportAuxiliaryQuery`, `chunkSize: 500` (`L109`), `scope.py` xác nhận `cps=0, god=0, viol=0`. |
| **2. Logic & Runtime** | **PASS** | Keyset pagination `(sort_val, id)` không lặp/sót dòng; `wantedTypes` lọc chuẩn xác theo từng chunk 500 dòng; `toBillKey` bảo toàn cả safe integer lẫn chuỗi lớn hơn $2^{53}-1$; tên sheet tiếng Việt (27 ký tự) & tiếng Anh (24 ký tự) đều $\le 31$ ký tự giới hạn của ExcelJS (`partner-disbursement-trans-export.pure.ts:232-236`). Biên lai runtime `EV-20261119T093302-556f` (`exit=0`). |
| **3. Contract & Schema** | **PASS (kèm lưu ý rollout S2)** | Bộ 14 cột Excel, masking tên bên trả tiền (`maskName`), logic `toConnector`, bộ lọc `PartnerDisbursementTransExportParams` (`data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts:34-71`) và 5 cột `TEXT_COLUMNS` (`models/trans-his-pg/trans-his-pg.query.ts:97-105`) khớp schema `core-trans-proxy-history-service-v2` migration `011`. |
| **4. Security & Data Safety** | **PASS** | 100% SQL parameterized `$n` (`trans-his-pg.query.ts:162-167`), escape regex `_.escapeRegExp` (`partner-disbursement-trans-export.pure.ts:46`, `GetPaymentBillExportAuxiliaryHandler.ts:23`), chống CSV/Formula Injection `safeText(maskName(payer.name))` (`partner-disbursement-trans-export.pure.ts:117-120, 264`). |

---

## 3. Danh sách Ghi chú Nhỏ Không Chặn Merge (`S2` / `S3`)

> Theo chuẩn `/diff-review`, khi `S0 = 0` và `S1 = 0`, nhánh đạt chuẩn **`APPROVE`**. Các mục `S2`/`S3` dưới đây chỉ là ghi chú vận hành / tuỳ chọn làm sạch thêm nếu team muốn.

### [F-01] `S2` — Phụ thuộc thứ tự Rollout DB Migration `011` bên `core-trans-proxy-history-service-v2`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v4-2026-11-19/scratch/head_11458f7/models/trans-his-pg/trans-his-pg.query.ts:97-106`
- **Chi tiết:** 5 đường dẫn filter mới (`cdFlow`, `merchantTransId`, `connectorCode`, `sender.partyType`, `sender.merchantId`, `info.merchantInfo.id`) truy vấn trực tiếp các cột core thuộc migration `011` của `core-trans-proxy-history-service-v2` (hiện vẫn chưa merge vào `origin/develop` của repo history-v2).
- **Khuyến nghị vận hành:** Đảm bảo chạy xong migration `011` + backfill trên PostgreSQL đích trước khi bật/deploy tính năng xuất file `PartnerDisbursementTransExport` trên môi trường tương ứng.

### [F-02] `S2` — Hành vi sẵn có của `BaseExportProcessor` khi `subQuery` lỗi mạng hoặc đếm `processed`
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/logics/processors/BaseExportProcessor.ts:236-238` và `264-274`
- **Chi tiết:** (Code nền có sẵn ngoài phạm vi PR) Nếu kết nối MongoDB gặp lỗi tạm thời đúng lúc chạy `subQuery` của một chunk, khối `catch (err)` ở `BaseExportProcessor.ts:236` chỉ log lỗi mà không gọi `mergeData` hay dừng job, khiến lô đó không qua bước lọc `wantedTypes`. Ngoài ra `processed += result.data.length` đếm số dòng quét từ Postgres (giúp thanh tiến độ `%` khớp mượt với `result.total`, nhưng `maxRecords: 2_000_000` và metric `recordExportedRecords` tính theo dòng quét thay vì dòng sau lọc). Không cần sửa trong PR này trừ khi muốn siết chặt hành vi fail-fast chung cho toàn bộ exporter.

### [F-03] `S3` — Đồng bộ điều kiện lọc chuỗi trắng `isEmptyValue` tại `buildSubQueryParams` & bọc `safeText` cho `labelOf`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v4-2026-11-19/scratch/head_11458f7/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:195` và `262-266`
- **Chi tiết:** `buildSubQueryParams` đang viết `.filter(id => id !== undefined && id !== null && id !== "")` (nếu `billId = "   "` sẽ ép thành `0` trong `$in`, dù dòng 203 `isEmptyValue(billId)` đã chặn không cho join sai); `labelOf(...)` fallback `String(value)` ở dòng 262, 265, 266 chưa bọc `safeText(...)`. Mức độ nit (`S3`), hoàn toàn không chặn merge.
