# 09. Remediation Proposal (Propose-Only) — `gp2_5072_review`

> **Trạng thái:** `PROPOSE-ONLY` (Brain / Diff-Review Audit — tuyệt đối không tự ý sửa source code cho tới khi User yêu cầu/APPROVE).
> **Ánh xạ 1-1:** Giải pháp khắc phục duy nhất, tối ưu nhất cho từng finding từ `F-01` đến `F-09` trong `review_report_gp2_5072_review.md`.

## 1. Giải pháp theo từng Finding (`F-01` .. `F-09`)

1. **`F-01` (`[S1] B-CON-12 / B-CON-18` — Cột PostgreSQL migration `011` chưa có trên `origin/develop` của `history-v2`):**
   - **Quy trình tích hợp:** Chặn merge `feature/GP2-5072-partner-disbursement-export -> develop` cho tới khi `core-trans-proxy-history-service-v2` merge migration `011_transaction_history_classification.sql` vào `develop`, chạy migration trên DB `develop`, và bật `CLASSIFICATION_COLUMNS=true`.
   - **Phòng vệ trong code (`PartnerDisbursementTransPgModel`):** Bổ sung kiểm tra `information_schema.columns` một lần (cache promise tương tự `TransHisPgModel.selectSql` tại `models/trans-his-pg/trans-his-pg.model.ts:47-49,118-134`) cho `cd_flow` / `connector_code` / `merchant_trans_id` / `sender_party_type` / `sender_merchant_id` để trả lỗi cấu hình tường minh thay vì crash SQL `42703`.

2. **`F-02` (`[S1] B-LOG-04 / B-CON-04` — `payerCode` trả 0 dòng khi `payerType = USER`):**
   - Khi `params.payerType === PayerType.User`, không tra `MerchantModel` theo `merchantCode`; thay vào đó lọc theo `core.sender_customer_id = $n` (hoặc tra `payment-bills` theo `transactionParties.payer.userId` giống `PartnerCollectionTransExport` tra đơn hàng ở `partner-collection-trans-export.pure.ts:121-128`). Khi không truyền `payerType`, cho phép khớp `OR` giữa `payerMerchantIds` (nếu có merchant) và `userId` của ví.

3. **`F-03` (`[S1] B-LOG-05 / B-LOG-16 / F-LOG-08` — Lỗi khoảng ngày `dateTo < dateFr`, lệch ngày biên `UTC+7` & cửa sổ `0ms` cho `YYYY-MM-DD`):**
   - Chuẩn hóa parse ngày theo múi giờ nghiệp vụ `+07:00` (`moment.parseZone(raw)` hoặc `moment(raw).utcOffset(7)`): kiểm tra `dateFr.isValid() && dateTo.isValid()`, bắt buộc `dateTo.isSameOrAfter(dateFr)` (`diffDays >= 0 && diffDays <= MAX_DAYS_EXPORT`), và trong `buildCriteria` nếu `params.dateFr` / `params.dateTo` là chuỗi ngày thuần `YYYY-MM-DD` thì mở rộng đầu/cuối ngày theo `UTC+7` (`startOf("day")` -> `endOf("day")`), còn nếu đã là ISO timestamp đầy đủ thì giữ nguyên mốc thời gian thực.

4. **`F-04` (`[S1] B-CON-17` — `sheetName` tiếng Anh dài 44 ký tự > giới hạn 31 ký tự của Excel):**
   - Rút gọn `FILE_NAME_SUFFIX.en` xuống `<= 21` ký tự (ví dụ `"_Disbursement_Trans"` -> `10 + 19 = 29 <= 31` ký tự, đồng bộ với `"_Collection_payments"` = 30 ký tự ở `partner-collection-trans-export.pure.ts:174`), hoặc cắt an toàn `sheetName.slice(0, 31)` tại `FileGenerator`.

5. **`F-05` (`[S1] B-SEC-07` — Thiếu chống Spreadsheet Formula Injection `safeText`):**
   - Áp dụng helper `safeText` (prefix `'` khi chuỗi bắt đầu bằng `[=+\-@\t\r\n]`, tương tự `partner-collection-trans-export.pure.ts:99-102`) cho toàn bộ các ô text trong `transformRow` (bao gồm cả kết quả sau `maskName(item.payer.name)`).

6. **`F-06` (`[S2] B-LOG-18 / B-LOG-13` — `chunkSize` lớn cho `$in` MongoDB, lệch `total` khi lọc `transactionType`, và biên `maxRecords`):**
   - Khai báo `chunkSize: 500` trong `getConfig()` (đồng bộ `partner-collection-trans-export.pure.ts:177`) để giới hạn kích thước `$in` trên `payment-bills` <= 500 ID/trang; nếu có `transactionType`, tra trước `billIds` hoặc không dùng `count(*)` chưa lọc làm mẫu số phần trăm; đồng thời giới hạn `limit = Math.min(chunkSize, maxRecords - processed)` để không bao giờ ghi lố `1,048,575` dòng dữ liệu.

7. **`F-07` (`[S2] B-SEC-17` — Lệch `package.json` vs `package-lock.json` / `yarn.lock`):**
   - Chạy cập nhật lockfile tương ứng với trình quản lý gói chuẩn của repo cho `@goopay/goopay-library@^1.6.7` và commit kèm PR.

8. **`F-08` (`[S2] B-LOG-17 / B-LOG-05` — Ép kiểu số `billId` / `value` và `status.split`):**
   - Dùng `/^\d+$/.test(trimmed)` + `Number.isSafeInteger(Number(trimmed))` trong `isNumericText` và `toBillKey`; kiểm tra `Number.isFinite` trong `toAmount`; chuẩn hóa `params.status.split(",").map(s => s.trim()).filter(Boolean)`.

9. **`F-09` (`[S3] B-DES-07` — Gọi lặp `validate()` ở worker):**
   - Trong `buildConfig()`, chỉ dùng `plainToInstance` (hoặc tách rule kiểm tra mốc `dateCurrent` khỏi bước đọc config trong worker) để job đã `QUEUED` hợp lệ lúc `23:59` không bị đánh fail oan khi sang `00:00` ngày hôm sau.

## 2. Code Demo Minh Họa (Propose-Only)

```typescript
// 1. data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts
const VN_OFFSET_MINUTES = 7 * 60;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

const toVnDayStart = (raw: string) =>
    (DATE_ONLY_RE.test(raw.trim()) ? moment.utc(raw.trim(), "YYYY-MM-DD", true).subtract(7, "hours") : moment(raw))
        .utcOffset(VN_OFFSET_MINUTES)
        .startOf("day");

@ValidatorConstraint({ name: "ExceedDateRangePartnerDisbursementTrans", async: false })
class ExceedDateRangeValidator implements ValidatorConstraintInterface {
    public validate(_value: unknown, args: ValidationArguments): boolean {
        const params = args.object as PartnerDisbursementTransExportParams;
        if (!params.dateFr || !params.dateTo) { return true; }
        const dateFr = toVnDayStart(params.dateFr);
        const dateTo = toVnDayStart(params.dateTo);
        if (!dateFr.isValid() || !dateTo.isValid()) { return false; }
        const dateCurrent = moment().utcOffset(VN_OFFSET_MINUTES).startOf("day");
        if (dateCurrent.diff(dateFr, "days") > MAX_YEAR_DAYS_EXPORT) { return false; }
        const rangeDays = dateTo.diff(dateFr, "days");
        return rangeDays >= 0 && rangeDays <= MAX_DAYS_EXPORT;
    }
    // ...
}

// 2. logics/export/trans-his/partner-disbursement-trans-export.defined.ts
export const FILE_NAME_SUFFIX: ILabel = {
    vi: "_Giao_Dich_Chi_Ho",        // 10 + 17 = 27 <= 31 chars
    en: "_Disbursement_Trans"       // 10 + 19 = 29 <= 31 chars (Excel sheetName limit)
};

// 3. logics/export/trans-his/partner-disbursement-trans-export.pure.ts
export const safeText = (value: unknown): string => {
    const text = value === undefined || value === null ? "" : String(value);
    return /^[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
};

const parseBoundDate = (raw: string, endOfDayWhenDateOnly: boolean): Date => {
    const trimmed = raw.trim();
    if (DATE_ONLY_RE.test(trimmed)) {
        const m = moment.utc(trimmed, "YYYY-MM-DD", true).utcOffset(VN_OFFSET_MINUTES, true);
        return (endOfDayWhenDateOnly ? m.endOf("day") : m.startOf("day")).toDate();
    }
    return new Date(trimmed);
};
```
