# 09. Solution đề xuất — `gp2_5588` (Propose-Only, chờ APPROVE; áp dụng cho tác giả PR)

Ánh xạ 1-1 với finding trong `review_report_gp2_5588.md`. Không sửa source trong phiên review.

## F1 — 6 validator anh em còn quy tắc cũ (S2)
Xác nhận phạm vi với PM/FE rồi thay thân validator bằng helper chung (hoặc tách ticket). Code demo (ví dụ `trans-his-export.params.ts`):
```ts
import { isWithinOneCalendarMonth } from "../../../utils/export-date-window";
public validate(value: any, args: ValidationArguments) {
    const params = args.object as any;
    if (!params.dateFr || !params.dateTo) return true;
    return isWithinOneCalendarMonth(params.dateFr, params.dateTo);
}
public defaultMessage() { return "EXCEED_ONE_MONTH_RANGE_EXPORT"; }
```

## F2 — `vnStartOfDay` phụ thuộc TZ máy với `YYYY-MM-DD` (S2)
```ts
export const vnStartOfDay = (value: moment.MomentInput): moment.Moment =>
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? moment.utc(value, "YYYY-MM-DD").utcOffset(VN_UTC_OFFSET_MINUTES, true).startOf("day")
        : moment(value).utcOffset(VN_UTC_OFFSET_MINUTES).startOf("day");
```
Và thêm test chạy với `process.env.TZ` đặt trước khi import (hoặc 2 project vitest với `TZ` khác nhau).

## F3 — đổi quy tắc 31 ngày → 1 tháng theo lịch (S2)
Ghi rõ vào mô tả MR là thay đổi nghiệp vụ có chủ ý, kèm xác nhận PM. Nếu không muốn chặn mới khoảng 30–31 ngày:
```ts
return !from.isBefore(to.clone().subtract(1, "month")) || to.diff(from, "days") <= MAX_DAYS_EXPORT;
```
