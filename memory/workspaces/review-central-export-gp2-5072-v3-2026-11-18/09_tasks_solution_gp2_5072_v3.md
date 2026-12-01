# 09. Tasks Solution — Vá Gọn 10 Dòng Cuối Cho `GP2-5072` v3 (`af1544b`, Propose-Only)

> **Nguyên tắc (S3 — Single Optimal Solution):** Kiến trúc & Design Pattern ở `af1544b` đã đạt chuẩn Canonical 100%; giải pháp duy nhất dưới đây chỉ vá mỏng đúng **3 điểm nhỏ (~10 dòng code)** ánh xạ 1-1 tới `F-01`, `F-02`, `F-03`, `F-05` và khoá rollout `F-04` mà không đụng chạm cấu trúc mới.

## 1. Bảng Ánh xạ 1-1 Findings → Giải pháp
| Finding | Mức | Giải pháp duy nhất đề xuất |
| :--- | :---: | :--- |
| **`F-01` (`B-LOG-12/04`)** | `S1` | **Xoá bỏ hoàn toàn `BILL_LOOKUP_LIMIT = 10_000` (`pure.ts:11,185-195`) và nhánh pre-filter `transactionType` trong `GetPaymentBillExportAuxiliaryHandler.ts:36-49`**; tận dụng đúng vòng lặp streaming **`chunkSize: 500`** sẵn có của `BaseExportProcessor` (kéo từ từ 500 dòng Postgres -> gọi `subQueryClass` lấy 500 bill theo `_id` -> lọc `transactionType` ngay trong `mergeData` -> ghi từ từ xuống Excel stream), vừa không bao giờ bị cắt trần `10,000` đơn, vừa không `COLLSCAN` bảng `payment-bills` và nhẹ RAM tuyệt đối. |
| **`F-03` (`B-LOG-05`)** | `S2` | Chuẩn hoá `toBillKey` dùng `String(billId).trim()`, lọc bằng `!isEmptyValue(id)` trong `buildSubQueryParams`, và tra `billMap` trong `mergeData` qua `String(toBillKey(row.info.billId))` để khớp cả `"00101"` và không ép `"   "` thành `0`. |
| **`F-04` (`B-CON-12/18`)** | `S2` | Khoá thứ tự rollout: merge & chạy migration `011` + `CLASSIFICATION_COLUMNS=true` trên `core-trans-proxy-history-service-v2` trước khi deploy nhánh này. |
| **`F-05` (`B-SEC-07`)** | `S3` | Bọc `safeText(labelOf(...))` ở 3 cột nhãn trong `transformRow`. |

---

## 2. Code Demo (Chuẩn triết lý Streaming `chunkSize: 500` — Xoá bỏ hoàn toàn cục `10,000` trên nền `af1544b`)

```typescript
// logics/export/trans-his/partner-disbursement-trans-export.pure.ts
// 1. XOÁ bỏ hằng BILL_LOOKUP_LIMIT = 10_000 (dòng 11) và XOÁ đoạn pre-filter transactionType ở getConfig() (dòng 185-195),
//    đồng thời bỏ luôn nhánh transactionType thừa trong GetPaymentBillExportAuxiliaryHandler.ts (dòng 36-49)!
// 2. Giữ nguyên chunkSize: 500 đọc từ từ 500 dòng -> subQueryClass lấy 500 bill theo _id -> lọc transactionType ngay trong mergeData:
const wantedTypes = new Set(
    String(validated.transactionType || "").split(",").map(v => v.trim()).filter(Boolean)
);
```

```typescript
// logics/export/trans-his/partner-disbursement-trans-export.pure.ts — FIX F-01 (S1), F-03 (S2) & F-05 (S3)
export const toBillKey = (billId: string | number): string | number => {
    const text = String(billId).trim();
    const asNumber = Number(text);
    return text !== "" && Number.isSafeInteger(asNumber) ? asNumber : text;
};
...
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
            merchantTransId: bill?.merchantTransId ?? row?.info?.merchantTransId ?? "",
            merchantEmail: bill?.merchantInfo?.email ?? "",
            payer: toPayer(bill?.transactionParties?.payer),
            connector: toConnector(row, bill?.transactionParties?.payee),
            transactionType: bill?.embedData?.transactionType ?? ""
        };
    });
    // Lọc từng lô 500 dòng ngay lúc stream ra Excel (FileGenerator.writeRows([]) tự bỏ qua lô rỗng, không giới hạn 10,000!)
    return wantedTypes.size > 0 ? merged.filter(item => wantedTypes.has(item.transactionType)) : merged;
},
...
// Trong transformRow:
safeText(labelOf(PAYER_TYPE_LABELS, payer.type, lang)),
safeText(payer.code),
safeText(maskName(payer.name)),
safeText(labelOf(SERVICE_LABELS, item.serviceCode, lang)),
safeText(labelOf(CHANNEL_LABELS, item.channelId, lang)),
```
