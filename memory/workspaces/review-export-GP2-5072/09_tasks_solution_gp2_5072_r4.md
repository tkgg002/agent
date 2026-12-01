# 09. Tasks Solution — `gp2_5072_r4` (Propose-Only)

Ánh xạ 1-1 với `review_report_gp2_5072_r4.md`. Chưa sửa gì trong repo.

| Finding | Đề xuất sửa | Code demo |
| :--- | :--- | :--- |
| R4-1 (S1) lọc nằm trong `mergeData`, lỗi sub-query bị nuốt | để lỗi sub-query làm job fail khi có `transactionType` | trong `mergeData`: `if (wantedTypes.size > 0 && (bills ?? []).length === 0 && primaryData.some(r => r?.info?.billId)) throw new Error("payment-bills lookup failed")` (hoặc dựng cờ `subQueryRequired` đọc ở `BaseExportProcessor.ts:236`) |
| R4-2 (S2) `toBillKey` đưa chuỗi vào `_id` Number | chỉ nhận id nguyên dương an toàn | `.map(toBillKey).filter((id): id is number => typeof id === "number")` |
| R4-3 (S2) thiếu `MinLength` | như khuôn | `@MinLength(3, { message: "ERR_MIN_LENGTH_3" })` cho `merchantTransId`, `merchantEmail`, `payerCode` |
| R4-4 (S2) thiếu guard cột 011 | kiểm 1 lần ở `getConfig` hoặc ghi điều kiện triển khai | `SELECT count(*) FROM information_schema.columns WHERE table_name='transaction_history' AND column_name = ANY($1)` |
| R4-5..7 (S3) | nối `PARTNER_DISBURSEMENT_PG_IT_URL` vào script test; ghi nguồn `cd_flow`; cân nhắc `maxRecords: 1_048_575` | — |

Điều kiện triển khai: môi trường phải chạy migration `011` bản **GP2-5067** (8 cột). Chờ `APPROVE`.
