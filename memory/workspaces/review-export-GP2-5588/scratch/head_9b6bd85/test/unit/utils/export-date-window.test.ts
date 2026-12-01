import { describe, it, expect, vi, afterEach } from 'vitest';
import { isWithinOneCalendarMonth, vnStartOfDay } from '../../../utils/export-date-window';
import { validateParams } from '../../../utils/validator';
import { PaymentBillExportParams } from '../../../data-transfers/params/payment-bill/payment-bill-export.params';
import { PaymentHistoryExportParams } from '../../../data-transfers/params/payment/payment-history-export.params';

// Khoảng FE gửi: 00:00 giờ VN của ngày bắt đầu -> 23:59:59.999 giờ VN của ngày kết thúc, dạng ISO UTC.
const vnStart = (ymd: string) => new Date(`${ymd}T00:00:00.000+07:00`).toISOString();
const vnEnd = (ymd: string) => new Date(`${ymd}T23:59:59.999+07:00`).toISOString();

describe('export-date-window', () => {
    it('vnStartOfDay lấy ngày theo giờ VN, không theo phần ngày UTC', () => {
        // 00:00 VN 23/10 = 17:00Z 22/10
        expect(vnStartOfDay('2026-10-22T17:00:00.000Z').format('YYYY-MM-DD')).toBe('2026-10-23');
        expect(vnStartOfDay('2026-10-23').format('YYYY-MM-DD')).toBe('2026-10-23');
    });

    it('khoảng mặc định 1 tháng khi tháng trước có 31 ngày (23/10 -> 23/11, 32 ngày lịch) được xuất', () => {
        expect(isWithinOneCalendarMonth(vnStart('2026-10-23'), vnEnd('2026-11-23'))).toBe(true);
    });

    it('chặn khi dài hơn 1 tháng một ngày', () => {
        expect(isWithinOneCalendarMonth(vnStart('2026-10-22'), vnEnd('2026-11-23'))).toBe(false);
        expect(isWithinOneCalendarMonth(vnStart('2026-10-23'), vnEnd('2026-11-24'))).toBe(false);
    });

    it('kẹp cuối tháng như khoảng mặc định FE: 28/02 -> 31/03 được, 27/02 -> 31/03 bị chặn', () => {
        expect(isWithinOneCalendarMonth(vnStart('2026-02-28'), vnEnd('2026-03-31'))).toBe(true);
        expect(isWithinOneCalendarMonth(vnStart('2026-02-27'), vnEnd('2026-03-31'))).toBe(false);
    });

    it('nhận cả dạng YYYY-MM-DD', () => {
        expect(isWithinOneCalendarMonth('2026-10-23', '2026-11-23')).toBe(true);
        expect(isWithinOneCalendarMonth('2026-10-22', '2026-11-23')).toBe(false);
    });
});

describe('PaymentBillExportParams / PaymentHistoryExportParams: giới hạn 1 tháng', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    for (const [name, Dto] of [
        ['PaymentBillExportParams', PaymentBillExportParams],
        ['PaymentHistoryExportParams', PaymentHistoryExportParams],
    ] as const) {
        it(`${name}: khoảng mặc định 23/10 -> 23/11 hợp lệ, 22/10 -> 23/11 báo "không quá 1 tháng"`, () => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date('2026-11-23T10:00:00.000+07:00'));
            expect(() => validateParams(Dto, { dateFr: vnStart('2026-10-23'), dateTo: vnEnd('2026-11-23') }, 'vi')).not.toThrow();
            expect(() => validateParams(Dto, { dateFr: vnStart('2026-10-22'), dateTo: vnEnd('2026-11-23') }, 'vi'))
                .toThrow('Thời gian không quá 1 tháng.');
        });
    }

    it('PaymentBillExportParams: vẫn chặn ngày bắt đầu quá 1 năm', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-11-23T10:00:00.000+07:00'));
        expect(() => validateParams(PaymentBillExportParams, { dateFr: vnStart('2025-11-22'), dateTo: vnEnd('2025-12-01') }, 'vi'))
            .toThrow('Thời gian không quá 1 năm.');
        expect(() => validateParams(PaymentBillExportParams, { dateFr: vnStart('2025-11-23'), dateTo: vnEnd('2025-12-01') }, 'vi'))
            .not.toThrow();
    });
});
