# 09. Tasks Solution — `gp2_5072_v4` (Propose-Only Review Summary & Optional Hygiene Polish)

## 1. Kết luận Kiến trúc & Phán quyết (`Verdict: APPROVE`)
- Bản push `11458f7` trên `origin/feature/GP2-5072-partner-disbursement-export` đã đạt **`S0 = 0, S1 = 0`** qua cả 4 lăng kính (`Design Pattern`, `Logic & Runtime`, `Contract`, `Security`).
- Tuân thủ nghiêm ngặt các ràng buộc kỹ thuật:
  - **`L107`:** Giữ chuẩn `transHisModelNames()` một chiều sang `postgres`, đồng nhất 100% với `partner-collection-trans.export.ts`.
  - **`L109`:** Giữ nguyên kiến trúc streaming `chunkSize: 500` + `subQueryClass` + lọc `transactionType` theo từng lô trong `mergeData`, xoá sạch trần `BILL_LOOKUP_LIMIT = 10_000`.
- **Không yêu cầu sửa thêm để merge.** Nhánh đã sẵn sàng `APPROVE` (chỉ cần lưu ý thứ tự rollout DB migration `011` bên `core-trans-proxy-history-service-v2` theo `F-01`).

## 2. Phương án Làm sạch Tuỳ chọn Duy nhất cho Nit `F-03` (Optional Hygiene Code Demo — Không chặn Merge)
Nếu team muốn làm sạch luôn nit `F-03` (`S3`) trong một lần tiện tay sau này (đồng bộ `!isEmptyValue(id)` ở `buildSubQueryParams` với dòng 203 và bọc `safeText(labelOf(...))` tại `transformRow`), dùng đúng 1 patch tối giản dưới đây trên `logics/export/trans-his/partner-disbursement-trans-export.pure.ts`:

```typescript
// File: logics/export/trans-his/partner-disbursement-trans-export.pure.ts
        buildSubQueryParams: (primaryData: any[]) => ({
            // numeric ids first, then unique: "101" and 101 are the same order
            billIds: _.uniq(
                (primaryData || [])
                    .map(row => row?.info?.billId)
                    .filter(id => !isEmptyValue(id))
                    .map(toBillKey)
            )
        }),
```

```typescript
// File: logics/export/trans-his/partner-disbursement-trans-export.pure.ts (transformRow)
        safeText(labelOf(PAYER_TYPE_LABELS, payer.type, lang)),
        safeText(payer.code),
        safeText(maskName(payer.name)),
        safeText(labelOf(SERVICE_LABELS, item.serviceCode, lang)),
        safeText(labelOf(CHANNEL_LABELS, item.channelId, lang)),
```
