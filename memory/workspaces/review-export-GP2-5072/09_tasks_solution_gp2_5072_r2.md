# 09. Tasks Solution — `gp2_5072_r2` (Propose-Only, sửa trong repo `centralized-export-service`)

Ánh xạ 1-1 với `review_report_gp2_5072_r2.md`. Chưa sửa gì trong repo.

| Finding | Đề xuất sửa | Code demo |
| :--- | :--- | :--- |
| F1 (S1) 5 cột PG chưa có ở `main`/`develop` v2 | Không merge trước khi migration `011` (GP2-5067/5154) vào `main` của v2 và `CLASSIFICATION_COLUMNS=true`; thêm guard cột như `HAS_IDEMPOTENCY_KEY_SQL` (`trans-his-pg.model.ts:47-49`) để lỗi rõ ràng thay vì `column does not exist` | `SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='transaction_history' AND column_name='cd_flow'` chạy 1 lần, cache kết quả, ném lỗi cấu hình nếu thiếu |
| F2 (S1) lockfile `goopay-library` | Commit `yarn.lock` (và `package-lock.json` nếu dùng) khớp `^1.6.7`; xác nhận 1.6.7 export `pkg` và `defined/biz-classification`; chạy `vitest` + `tsc` thật | `yarn upgrade @goopay/goopay-library@^1.6.7` |
| F3 (S2) REQUIRED_MODELS | Đi theo pattern anh em | `return [...transHisModelNames(), "PaymentBillModel", "MerchantModel"]` nếu model PG vẫn được nạp theo nguồn; nếu cố ý luôn dùng PG thì thêm comment nêu lý do |
| F4 (S2) range âm | Chặn `dateTo < dateFr` như bản thu hộ | `const days = dateTo.diff(dateFr, "days"); return days >= 0 && days <= MAX_DAYS_EXPORT;` |
| F5 (S2) `transactionType` hậu lọc | Ghi chú giới hạn; hoặc `total` không tin cậy khi có `transactionType` (không hiển thị % chính xác) | tính `totalRecords` bằng `maxRecords` khi `query.transactionType` có giá trị |
| F6 (S2) regex non-ASCII | Validate sớm trong params để trả lỗi `PARAMS_INVALID_FORMAT` thay vì làm job fail | `@Matches(/^[\x20-\x7e]*$/, { message: "PARAMS_INVALID_FORMAT" })` cho `merchantTransId` |
| F7 (S3) `toAmount` | Không sửa trong PR này; xác nhận kiểu `value` do mapper trả | thêm `Number.isFinite` nếu team muốn chặt hơn |

Ngoài phạm vi (cần xác nhận với team, không sửa trong PR): FE gửi `dateFr/dateTo` ISO đầy đủ hay date-only; `chunkSize` mặc định 5000 so với 500 của bản thu hộ.

Chưa sửa gì trong repo. Chờ `APPROVE`.

## Bổ sung Design (addendum)
| Finding | Đề xuất sửa | Code demo |
| :--- | :--- | :--- |
| D1 (S2) models/logics import ngược `domain/handlers` | Đưa `IDisbursementTransReader`, `IDisbursementBillReader`, mapper và `*.defined` về tầng trung lập | `domain/queries/trans-his/disbursement.contracts.ts` chứa interface; handler/model/logic cùng import từ đó |
| D2 (S2) Result monad pattern mới | Theo khuôn `GetAllTransHisExportPgHandler` (mainProcess + ném lỗi) hoặc tách PR/ADR riêng cho Result | `const Model = this.mainProcess.models.PartnerDisbursementTransPgModel;` trong `execute` |
| D3 (S2) DI trong factory | `new Handler(mainProcess)`, resolve model lúc `execute` | `this.handlers.set("GetAllPartnerDisbursementTransExportQuery", new GetAllPartnerDisbursementTransExportHandler(mainProcess));` |
| D4 (S2) trùng helper timeout | Dùng chung hằng/helper từ `trans-his-pg.query.ts` | `export const QUERY_TIMEOUT_MS = 300_000;` ở một nơi |
| D5 (S2) processor không thin | Chuyển `findMerchantIds` vào pure nhận `queryExecutor` | `getConfig(params, langCode, queryExecutor)` như bản thu hộ |

## Bổ sung lần 2 — đối chiếu khuôn `PartnerCollectionTransExport` (commit `11589aa`)
Đề xuất chung: viết lại theo đúng khuôn thu hộ thay vì dựng lớp mới song song. Ánh xạ 1-1 với mục 3C của report.

| Finding | Đề xuất sửa (theo khuôn) | Code demo |
| :--- | :--- | :--- |
| T1 (S2) SQL tự viết, bỏ whitelist | Thêm cột vào `TEXT_COLUMNS`/bảng toán tử của `trans-his-pg.query.ts`, dùng `TransHisPgModel` + `GetAllTransHisExportQuery` | `"info.connectorCode": "core.connector_code", "sender.partyType": "core.sender_party_type", "sender.merchantId": "core.sender_merchant_id", "merchantTransId": "core.merchant_trans_id"` |
| T2 (S2) làm giàu bill trong handler | Dùng hook `subQueryClass`/`buildSubQueryParams`/`mergeData` + mở rộng `GetPaymentBillExportAuxiliaryQuery`; bỏ `PaymentBillReader` | `subQueryClass: GetPaymentBillExportAuxiliaryQuery, buildSubQueryParams: (rows) => ({ billIds: rows.map(r => r.info?.billId) }), mergeData` |
| T3 (S3) chunkSize | Khai báo như khuôn | `chunkSize: 500,` |
| T4 (S2) safeText | Bọc mọi ô text | `safeText(item.merchantTransId)` |
| T5 (S2) MinLength | Như khuôn | `@MinLength(3, { message: "ERR_MIN_LENGTH_3" })` |
| T6 (S2) thiếu integration test | Thêm `test/integration/partner-disbursement-trans-export.integration.test.ts` trên PG có migration `011` | — |
| T7 (S3) file `*.defined.ts` | Đưa hằng lên đầu `*.pure.ts` | — |

Lưu ý: F1 giữ S1 (khuôn thu hộ đi qua công tắc `TRANS_HIS_EXPORT_SOURCE`, PR thì luôn đọc PG). Gate cho T1–T7 là `UNVALIDATED` (engine không tách được control) → kết luận bằng code đọc trực tiếp.

Chưa sửa gì trong repo. Chờ `APPROVE`.
