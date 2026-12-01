# 09. Tasks Solution — Xử lý Triệt để `DEFAULT_BILL_LOOKUP_LIMIT = 1000` (`Propose-Only`)

> **Nguyên tắc (S3 — Single Optimal Solution & Lesson `L109`):** Chỉ đề xuất **đúng 1 phương án tối ưu duy nhất** bám sát triết lý **Streaming Lô Nhỏ (`chunkSize: 500`)** của `centralized-export-service` (đồng bộ 100% với `PartnerDisbursementTransExport` tại commit `e83a6c1`). Tuyệt đối chưa sửa bất kỳ file nào trong repo khi chưa có `APPROVE` của anh.

---

## 1. Bảng Ánh xạ 1-1 Findings → Giải pháp Duy nhất

| Mã | Mức | Phát hiện Vật lý (`VERIFIED` + `EV-20261120T110330-07a4`) | Giải pháp Duy nhất Đề xuất |
| :--- | :---: | :--- | :--- |
| **`F-01`** | **`S1`** | **Mất dữ liệu thầm lặng (Silent Data Loss) & Quét `$regex` toàn bảng `payment-bills`:** `GetPaymentBillExportAuxiliaryHandler.ts:7,20-34` và `partner-collection-trans-export.pure.ts:12,121-128` sao chép trần `1000` từ API danh sách đồng bộ (`TransHisCollectionOpsLogic:11,118`), nhưng chạy `Bill.find({ merchantTransId: { $regex, $options: "i" } }).select({ _id: 1 }).limit(1000)` **không có `.sort()`, không chặn ngày, không lọc `isDelete: false`**. Khi lịch sử bảng `payment-bills` có `>= 1000` đơn cũ khớp chuỗi con 3 ký tự (vd `"ord"`), Mongo trả về 1,000 đơn cũ đầu tiên (nhân đôi thành `2,000` phần tử trong `$in` JSONB `info.billId` trên Postgres), làm **rơi sạch các giao dịch thu hộ mới trong kỳ `dateFr..dateTo` (xuất ra 0 dòng)** mà chỉ log `warn` nội bộ. | **Xoá bỏ hoàn toàn `DEFAULT_BILL_LOOKUP_LIMIT = 1000`, `BILL_LOOKUP_LIMIT = 1000` và nhánh pre-filter `merchantTransId`** ở cả Query, Handler lẫn `partner-collection-trans-export.pure.ts`. Tận dụng ngay vòng lặp streaming **`chunkSize: 500`** sẵn có (vốn đã tra PK `_id: { $in: billIds }` lấy `bill.merchantTransId` cho từng lô 500 dòng trong khoảng `<= 31` ngày) để **lọc trực tiếp `merchantTransId` bên trong `mergeData`** — không giới hạn 1,000 đơn, không quét `$regex` toàn bảng `payment-bills`, không đội RAM. |
| **`F-02`** | **`S2`** | **Nổ `CastError` trên Mongoose `PaymentBillModel` (`_id: Number`) & lỗi ép kiểu `billId`:** `PaymentBillModel` (`payment-bill.model.ts:24`) khai báo `_id: { type: Number }`. `partner-collection-trans-export.pure.ts:137-139` hiện biến `"   "` thành `0`, làm tròn `"9007199254740993"` thành `9007199254740992`, và đẩy chuỗi không phải số như `"x1"` thẳng xuống `Bill.find({ _id: { $in: billIds } })` gây nổ `CastError` trên Mongoose 8 thật (`EV-20261120T110330-07a4`). Khi `CastError` nổ, `BaseExportProcessor.ts:236` bắt lỗi và **nhảy qua `mergeData` của cả lô 500 dòng** (mất dữ liệu làm giàu của 499 dòng hợp lệ và làm lọt dòng chưa lọc hậu kỳ). | Chuẩn hoá `toSafeBillId` ngay tại `GetPaymentBillExportAuxiliaryHandler.ts` (chỉ giữ số nguyên an toàn `Number.isSafeInteger` khớp `_id: Number`, bỏ qua giá trị bẩn thay vì ném `CastError`) và đồng bộ `toBillKey` trong `partner-collection-trans-export.pure.ts`. |
| **`F-03`** | **`S3`** | **Unit/Integration test đang khóa cứng hành vi cắt trần `1000` & mock che khuất `CastError`:** `GetPaymentBillExportAuxiliaryHandler.test.ts:29-48,53` dùng mock `vi.fn()` không chạy qua schema Mongoose `_id: Number` (`EV-20261120T110356-ef4c`), còn `partner-collection-trans.pure.test.ts:167-189` assert pre-filter `BILL_LOOKUP_LIMIT`. | Cập nhật unit test & integration test khớp luồng lọc `merchantTransId` theo từng chunk trong `mergeData`, bổ sung test hồi quy chứng minh `> 1,000` đơn lịch sử cũ không làm mất giao dịch trong kỳ và `billId` bẩn (`"x1"`, `"   "`) không làm nổ `CastError`. |

---

## 2. Code Demo Đề xuất (Giữ chuẩn Streaming `chunkSize: 500`)

### 2.1. `domain/queries/payment-bill/GetPaymentBillExportAuxiliaryQuery.ts`
```typescript
import { IQuery } from "../../IQuery";

/**
 * Per-chunk enrichment of original orders (payment-bills) by primary key `_id`.
 * Immutable, read-only: returns merchantTransId, embedData.transactionType, merchantInfo.email and transactionParties.
 */
export class GetPaymentBillExportAuxiliaryQuery implements IQuery {
    public readonly billIds: (string | number)[];

    public constructor(params: { billIds?: (string | number)[] }) {
        this.billIds = params.billIds || [];
    }
}
```

### 2.2. `domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler.ts`
```typescript
import { IQueryHandler } from "../../IQueryHandler";
import { GetPaymentBillExportAuxiliaryQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

/** PaymentBillModel._id is Number: keep only safe integers so malformed info.billId values never trigger Mongoose CastError */
const toSafeBillIds = (billIds: (string | number)[]): number[] => {
    const out = new Set<number>();
    for (const raw of billIds || []) {
        const num = typeof raw === "number"
            ? raw
            : typeof raw === "string" && /^-?\d+$/.test(raw.trim())
                ? Number(raw.trim())
                : NaN;
        if (Number.isSafeInteger(num)) {
            out.add(num);
        }
    }
    return Array.from(out);
};

/** Reads PaymentBillModel by primary key `_id` only. No capped $regex pre-filter on the full collection. */
export class GetPaymentBillExportAuxiliaryHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetPaymentBillExportAuxiliaryQuery, _context: any, _options: any): Promise<{ data: any[] }> {
        const validIds = toSafeBillIds(query.billIds);
        if (!validIds.length) {
            return { data: [] };
        }
        const Bill = this.mainProcess.models.PaymentBillModel;
        const bills = await Bill.find({ _id: { $in: validIds } })
            .select({
                "_id": 1,
                "merchantTransId": 1,
                "embedData.transactionType": 1,
                "merchantInfo.email": 1,
                "transactionParties.payer": 1,
                "transactionParties.payee.bankAccountNumber": 1
            })
            .lean()
            .exec();
        return { data: bills || [] };
    }
}
```

### 2.3. `logics/export/trans-his/partner-collection-trans-export.pure.ts`
```typescript
// 1. XOÁ hằng `export const BILL_LOOKUP_LIMIT = 1000;` (dòng 12)
// 2. Thêm helper `toBillKey` an toàn cho cả số nguyên lớn và chuỗi khoảng trắng:
export const toBillKey = (billId: string | number): string | number => {
    const text = String(billId).trim();
    const asNumber = Number(text);
    return /^-?\d+$/.test(text) && Number.isSafeInteger(asNumber) ? asNumber : text;
};

// 3. Trong getConfig(params, langCode = "vi", _queryExecutor?: (query: any) => Promise<any>):
//    XOÁ khối pre-filter GetPaymentBillExportAuxiliaryQuery(merchantTransId, BILL_LOOKUP_LIMIT) (dòng 121-128),
//    thay bằng lọc trực tiếp theo từng chunk 500 dòng trong mergeData:
export const getConfig = async (
    params: any,
    langCode: string = "vi",
    _queryExecutor?: (query: any) => Promise<any>
): Promise<ExportConfig> => {
    const validated = validate(params, langCode);
    const filter = buildFilter(validated);
    const sort = buildSort(validated);
    const merchantTransIdPattern = !isEmptyValue(validated.merchantTransId)
        ? new RegExp(_.escapeRegExp(String(validated.merchantTransId).trim()), "i")
        : null;

    return {
        query: new GetAllTransHisExportQuery(filter, sort, SELECT_FIELDS),
        subQueryClass: GetPaymentBillExportAuxiliaryQuery,
        buildSubQueryParams: (primaryData: any[]) => ({
            billIds: _.uniq(
                (primaryData || [])
                    .map(row => row?.info?.billId)
                    .filter(id => !isEmptyValue(id))
                    .map(toBillKey)
            )
        }),
        mergeData: (primaryData: any[], bills: any[]) => {
            const billMap = new Map<string, any>((bills || []).map(bill => [String(bill._id), bill]));
            const merged = (primaryData || []).map(row => {
                const rawBillId = row?.info?.billId;
                const bill = isEmptyValue(rawBillId) ? undefined : billMap.get(String(toBillKey(rawBillId)));
                return {
                    ...row,
                    merchantTransId: bill?.merchantTransId || "",
                    transactionType: bill?.embedData?.transactionType || ""
                };
            });
            return merchantTransIdPattern
                ? merged.filter(item => merchantTransIdPattern.test(item.merchantTransId))
                : merged;
        },
        // ... giữ nguyên columns, fileName, chunkSize: 500, maxRecords: 2_000_000
```
