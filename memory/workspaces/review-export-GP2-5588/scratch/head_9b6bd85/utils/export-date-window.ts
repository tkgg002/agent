import moment from "moment";

/** Giờ Việt Nam (UTC+7): ngày lịch của bộ lọc portal tính theo giờ VN, không theo giờ của server. */
export const VN_UTC_OFFSET_MINUTES = 7 * 60;

/** 00:00 giờ VN của ngày chứa thời điểm `value` (ISO có offset, ISO UTC hoặc YYYY-MM-DD). */
export const vnStartOfDay = (value: moment.MomentInput): moment.Moment =>
    moment(value).utcOffset(VN_UTC_OFFSET_MINUTES).startOf("day");

/**
 * Khoảng [dateFr, dateTo] không dài quá 1 tháng theo lịch, tính theo ngày giờ VN: ngày bắt đầu không được trước
 * (ngày kết thúc lùi 1 tháng). Lùi 1 tháng kẹp cuối tháng như moment (31/03 -> 28/02), cùng công thức với khoảng mặc định
 * của DS Đơn hàng / LS Giao dịch trên admin portal (`recentListFilter`: hôm nay lùi 1 tháng 00:00 -> hôm nay 23:59:59), nên
 * khoảng mặc định luôn xuất được, kể cả khi tháng trước có 31 ngày (GP2-5588).
 * Ngày không hợp lệ trả true: `IsDateString` báo lỗi đó.
 */
export const isWithinOneCalendarMonth = (dateFr: moment.MomentInput, dateTo: moment.MomentInput): boolean => {
    const from = vnStartOfDay(dateFr);
    const to = vnStartOfDay(dateTo);
    if (!from.isValid() || !to.isValid()) {
        return true;
    }
    return !from.isBefore(to.clone().subtract(1, "month"));
};
