# 09. Tasks Solution — Kiến trúc Canonical & Khắc phục Triệt để `GP2-5072` v2 (Propose-Only)

> **Nguyên tắc (S3 — Single Optimal Solution):** Trình bày **ĐÚNG 1 PHƯƠNG ÁN TỐI ƯU NHẤT**, ánh xạ 1-1 tới `F-01..F-08` trong `review_report_gp2_5072_v2.md`, đưa `PartnerDisbursementTransExport` về đúng 100% khuôn mẫu kiến trúc Canonical của `centralized-export-service` (tương đồng với `PartnerCollectionTransExport` + `BaseExportProcessor` + Clean Architecture 1 chiều).

## 1. Bảng Ánh xạ 1-1 Findings → Giải pháp Kiến trúc
| Finding | Mức | Giải pháp duy nhất đề xuất |
| :--- | :---: | :--- |
| **`F-01` (`B-DES-03/05/08`)** | `S1` | Tách join `PaymentBillModel` + `DisbursementItemMapper` + hậu kiểm `transactionType` ra khỏi `GetAllPartnerDisbursementTransExportHandler`; dùng chuẩn **`subQueryClass: GetPaymentBillExportAuxiliaryQuery` + `buildSubQueryParams` + `mergeData`** của `BaseExportProcessor` (mở rộng `GetPaymentBillExportAuxiliaryQuery` hỗ trợ `transactionType` pre-filter & `fields` projection) kèm `chunkSize: 500`. |
| **`F-02` (`B-DES-02/01`)** | `S1` | Khôi phục chiều phụ thuộc 1 chiều `logics/ -> domain/ -> { models/, data-transfers/, defined/, utils/ }`: chuyển contracts dữ liệu sang `data-transfers/entities/trans-his/partner-disbursement-trans.entity.ts`, hằng số `PayerType` / `DISBURSEMENT_CD_FLOW` sang `utils/constants.ts` (hoặc `defined/`), và mapper hiển thị (`disbursement-item.mapper.ts`) về `logics/export/trans-his/`. `domain/queries/trans-his/` chỉ giữ class `*Query.ts`. |
| **`F-03` (`B-DES-03/07`)** | `S2` | Ưu tiên mở rộng bảng `TEXT_COLUMNS` / `TEXT_OPERATORS` của `models/trans-his-pg/trans-his-pg.query.ts` (thêm `connector_code`, `sender_party_type`, `sender_merchant_id`, `merchant_info_id`, `merchant_trans_id`) để tái dùng `TransHisPgModel` + `GetAllTransHisExportPgHandler` (hoặc nếu giữ model riêng cho query phức tạp thì tái dùng helper `billIdVariants` / `Number.isSafeInteger` thay cho `String(Number(billId))`). |
| **`F-04` (`B-DES-10/07`)** | `S2` | Chuẩn hoá constructor `(pool: Pool, logger?: LoggerInstance)` khớp `MainProcess.initializeModels` (`main-process.ts:85`); tại `getConfig()` ở worker chỉ `plainToInstance` (hoặc truyền mốc thời gian tạo job) để tránh lệch ngày qua nửa đêm. |
| **`F-05` (`B-CON-17`)** | `S1` | Rút ngắn `FILE_NAME_SUFFIX.en` từ `"_Partner_Disbursement_Transactions"` (tổng 44 ký tự) xuống `"_Disbursement_Trans"` (tổng 29 ký tự `<= 31` ký tự OOXML), tránh lỗi crash `ExcelJS.readFile` (`Worksheet name already exists`). |
| **`F-06` (`B-SEC-07`)** | `S1` | Trích `safeText` thành helper dùng chung `utils/excel.ts` (hoặc import chuẩn) và bọc toàn bộ ô chuỗi trong `transformRow` (kể cả kết quả của `maskName`). |
| **`F-07` (`B-LOG-04/16`)** | `S1` | (a) Khi lọc `payerCode`: nếu `payerType === PayerType.User` (hoặc không truyền `payerType`), đối chiếu thêm `sender_customer_id` / `transactionParties.payer.userId` thay vì chỉ tìm `MerchantModel`; (b) Chuẩn hoá ngày theo `moment(raw).utcOffset(7)` và mở rộng `startOf("day")` / `endOf("day")` cho chuỗi `YYYY-MM-DD`; (c) `.map(s => s.trim()).filter(Boolean)` cho `status`. |
| **`F-08` (`B-CON-12/18`)** | `S2` | Khoá cổng rollout: chỉ merge/deploy sau khi `core-trans-proxy-history-service-v2` merge migration `011` vào `develop` và bật `CLASSIFICATION_COLUMNS=true`; tách `table_schema`/`table_name` từ `DB_COLLECTION.TRANS_HIS_PG__TRANSACTION_HISTORY`. |

---

## 2. Code Demo (Chuẩn hoá Design Pattern + Khắc phục 5 lỗi `S1`)

### 2.1. Khôi phục ranh giới tầng (`F-02`): Hằng số & Entity đặt ở tầng nền (`utils/` & `data-transfers/entities/`), KHÔNG đặt trong `domain/queries/`
```typescript
// data-transfers/entities/trans-his/partner-disbursement-trans.entity.ts
export enum PayerType {
    Merchant = "MERCHANT",
    User = "USER"
}

export const DISBURSEMENT_CD_FLOW = "DISBURSEMENT";
export const BANK_TRANSFER_CHANNEL = "BANK_TRANSFER";

export interface IDisbursementCriteria {
    dateFr: Date;
    dateTo: Date;
    transId?: string;
    statuses?: string[];
    serviceCode?: string;
    merchantTransIdPattern?: string;
    billIds?: (string | number)[];
    channelId?: string;
    connectorCode?: string;
    senderPartyType?: string;
    payerMerchantIds?: string[];
    payerCustomerId?: string;
    merchantInfoIds?: string[];
}
```

### 2.2. Mở rộng `GetPaymentBillExportAuxiliaryQuery` & Dùng Template-Method Hook của `BaseExportProcessor` (`F-01`, `F-03`, `F-05`, `F-06`, `F-07`)
```typescript
// domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler.ts (mở rộng backward-compatible)
const DISBURSEMENT_BILL_SELECT = {
    "_id": 1,
    "merchantTransId": 1,
    "merchantInfo.email": 1,
    "transactionParties.payer": 1,
    "transactionParties.payee.bankAccountNumber": 1,
    "embedData.transactionType": 1
};

// Pre-filter theo transactionType (hoặc payerUserId) TRƯỚC vòng lặp chunk -> giữ nguyên countDocuments & tiến độ %
if (query.transactionType) {
    const matched = await Bill.find({ "embedData.transactionType": query.transactionType.trim() })
        .select({ _id: 1 })
        .limit(cap)
        .lean()
        .exec();
    return { data: matched || [] };
}

// Per-chunk enrichment đọc đúng 1 Aggregate (PaymentBillModel), cho phép truyền select mở rộng
const selectFields = query.includeParties ? DISBURSEMENT_BILL_SELECT : DEFAULT_BILL_SELECT;
const bills = await Bill.find({ _id: { $in: query.billIds } }).select(selectFields).lean().exec();
return { data: bills || [] };
```

```typescript
// logics/export/trans-his/partner-disbursement-trans-export.pure.ts (Canonical Pattern khớp PartnerCollectionTransExport)
export const FILE_NAME_SUFFIX: ILabel = {
    vi: "_Giao_Dich_Chi_Ho",   // 10 + 17 = 27 <= 31 chars
    en: "_Disbursement_Trans"  // 10 + 19 = 29 <= 31 chars (FIX F-05: không còn crash ExcelJS)
};

export const safeText = (value: unknown): string => {
    const text = value === undefined || value === null ? "" : String(value);
    return /^[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
};

export const parseDateBounds = (rawFr: string, rawTo: string): { dateFr: Date; dateTo: Date } => {
    const isDateOnly = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s.trim());
    const fr = isDateOnly(rawFr)
        ? moment.utc(rawFr.trim(), "YYYY-MM-DD").subtract(7, "hours") // 00:00:00+07:00
        : moment(rawFr);
    const to = isDateOnly(rawTo)
        ? moment.utc(rawTo.trim(), "YYYY-MM-DD").endOf("day").subtract(7, "hours") // 23:59:59.999+07:00
        : moment(rawTo);
    return { dateFr: fr.toDate(), dateTo: to.toDate() };
};

export const toSafeBillId = (billId: unknown): number | string | null => {
    if (billId === undefined || billId === null || billId === "") { return null; }
    const trimmed = String(billId).trim();
    if (/^\d+$/.test(trimmed)) {
        const asNum = Number(trimmed);
        return Number.isSafeInteger(asNum) ? asNum : trimmed; // FIX F-03: không mất chữ số hàng đơn vị
    }
    return trimmed;
};

export const getConfig = async (
    rawParams: unknown,
    langCode: string,
    queryExecutor: QueryExecutor
): Promise<ExportConfig> => {
    const params = toValidatedInstance(rawParams); // không tính lại biên 365 ngày theo giờ worker (FIX F-04)
    const criteria = await buildCriteriaWithPreFilters(params, queryExecutor); // gồm cả payerType=USER & transactionType
    const fileDate = moment().utcOffset(7).format("DD-MM-YYYY");

    return {
        // Primary query chỉ đọc đúng 1 Aggregate: Postgres transaction_history (FIX F-01)
        query: new GetAllPartnerDisbursementTransExportQuery(criteria),
        // Per-chunk join qua Template-Method Hook chuẩn của BaseExportProcessor
        subQueryClass: GetPaymentBillExportAuxiliaryQuery,
        buildSubQueryParams: (primaryData: IDisbursementTransDocument[]) => ({
            billIds: _.uniq(primaryData.map(r => toSafeBillId(r.info?.billId)).filter((v): v is number | string => v !== null)),
            includeParties: true
        }),
        mergeData: (primaryData: IDisbursementTransDocument[], bills: IDisbursementBill[]) => {
            const billsByKey = new Map(bills.map(b => [String(b._id), b]));
            return primaryData.map(trans => {
                const key = toSafeBillId(trans.info?.billId);
                return DisbursementItemMapper.toItem(trans, key === null ? undefined : billsByKey.get(String(key)));
            });
        },
        columns: [...EXPORT_COLUMNS],
        fileName: {
            vi: `${fileDate}${FILE_NAME_SUFFIX.vi}`,
            en: `${fileDate}${FILE_NAME_SUFFIX.en}`
        },
        chunkSize: 500, // FIX F-01: giới hạn <= 500 billIds mỗi câu $in MongoDB
        maxRecords: XLSX_MAX_DATA_ROWS
    };
};

export const transformRow = (item: IDisbursementExportItem, rowIndex: number, langCode: string): ExportCell[] => {
    const lang = toExportLang(langCode);
    return [
        rowIndex,
        formatCreatedAt(item.createdAt),
        safeText(toLabel(STATUS_LABELS, item.status, lang)),
        safeText(item.transId),
        toAmount(item.value),
        safeText(item.merchantTransId),
        safeText(item.merchantEmail),
        safeText(toLabel(PAYER_TYPE_LABELS, item.payer.type, lang)),
        safeText(item.payer.code),
        safeText(maskName(item.payer.name)), // FIX F-06: chặn "=CMD|..." giữ dấu '=' sau maskName
        safeText(toLabel(SERVICE_LABELS, item.serviceCode, lang)),
        safeText(toLabel(CHANNEL_LABELS, item.channelId, lang)),
        safeText(item.connector),
        safeText(item.transactionType)
    ];
};
```

### 2.3. Chuẩn hoá Validator ngày theo múi giờ nghiệp vụ `UTC+7` (`F-07`)
```typescript
// data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts
const dateFr = moment(params.dateFr).utcOffset(7).startOf("day");
const dateTo = moment(params.dateTo).utcOffset(7).startOf("day");
const dateCurrent = moment().utcOffset(7).startOf("day");
if (!dateFr.isValid() || !dateTo.isValid() || dateCurrent.diff(dateFr, "days") > MAX_YEAR_DAYS_EXPORT) {
    return false;
}
const days = dateTo.diff(dateFr, "days");
return days >= 0 && days <= MAX_DAYS_EXPORT;
```
