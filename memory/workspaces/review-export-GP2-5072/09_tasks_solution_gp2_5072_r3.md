# 09. Tasks Solution — `gp2_5072_r3` (Propose-Only)

Ánh xạ 1-1 với `review_report_gp2_5072_r3.md`. Chưa sửa gì trong repo.

| Finding | Đề xuất sửa | Code demo |
| :--- | :--- | :--- |
| R3-1 (S2) `status` không trim | trim + bỏ rỗng như khuôn | `criteria.statuses = params.status.split(STATUS_SEPARATOR).map(s => s.trim()).filter(Boolean);` |
| R3-2 (S2) thiếu `safeText` | bọc ô text | `safeText(item.merchantTransId), safeText(item.merchantEmail), safeText(item.payer.code), safeText(item.connector), safeText(item.transactionType)` |
| R3-3 (S2) thiếu `MinLength` | như khuôn | `@MinLength(3, { message: "ERR_MIN_LENGTH_3" })` cho `merchantTransId`, `merchantEmail`, `payerCode` |
| R3-4 (S2) mã nghiệp vụ không nguồn | ghi nguồn writer v2 / gateway cạnh hằng; xác nhận giá trị với team v2 | `// source: core-trans-proxy-history-service-v2 <file>:<line>` |
| R3-5 (S2) bill đọc trong handler | dùng `subQueryClass`/`mergeData` + `GetPaymentBillExportAuxiliaryQuery` (mở rộng field) | như `partner-collection-trans.export.ts` |
| R3-6 (S2) SELECT/FROM sao chép | export `SELECT_SQL`/`FROM_SQL` từ `trans-his-pg.model.ts` hoặc thêm cột vào whitelist rồi dùng `TransHisPgModel` | — |
| R3-7 (S2) models import domain | chuyển `IDisbursementCriteria`/contracts/hằng về `models/` (hoặc tầng trung lập) | — |
| R3-8..12 (S3) | nối `PARTNER_DISBURSEMENT_PG_IT_URL` vào `test:integration`/README; `chunkSize: 500`; kiểm `Number.isFinite` trong `toAmount` | — |

Điều kiện triển khai: môi trường phải chạy migration `011` bản **GP2-5067** (8 cột), không phải bản GP2-5154. Chờ `APPROVE`.
