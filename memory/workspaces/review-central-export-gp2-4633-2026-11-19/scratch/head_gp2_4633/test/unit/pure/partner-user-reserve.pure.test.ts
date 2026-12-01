import { describe, it, expect, vi } from "vitest";
import { plainToClass } from "class-transformer";
import { validateSync } from "class-validator";
import moment from "moment";
import * as Pure from "../../../logics/export/trans-his/partner-user-reserve-export.pure";
import { PartnerUserReserveExportParams } from "../../../data-transfers/params/trans-his/partner-user-reserve-export.params";

vi.mock("../../../utils/validator", () => ({
    validateParams: vi.fn((_schema, params) => params)
}));

describe("PartnerUserReserveExport params", () => {
    it("requires dateFr and dateTo", () => {
        const props = validateSync(plainToClass(PartnerUserReserveExportParams, {})).map(e => e.property);
        expect(props).toContain("dateFr");
        expect(props).toContain("dateTo");
    });

    it("rejects a range over MAX_DAYS_EXPORT", () => {
        const dto = plainToClass(PartnerUserReserveExportParams, {
            dateFr: moment().subtract(45, "days").toISOString(),
            dateTo: moment().toISOString()
        });
        expect(validateSync(dto).map(e => e.property)).toContain("dateRangeCheck");
    });

    it("accepts a valid filter including statusAfter", () => {
        const dto = plainToClass(PartnerUserReserveExportParams, {
            dateFr: moment().subtract(1, "days").toISOString(),
            dateTo: moment().toISOString(),
            reserveId: "R1",
            partnerUserId: "U1",
            merchantCode: "MC1",
            status: "SUCCESS",
            statusAfter: "AUTHORIZED"
        });
        expect(validateSync(dto)).toHaveLength(0);
    });
});

describe("PartnerUserReserveExport filter / sort", () => {
    it("always limits to the two reserve transfer types", () => {
        expect(Pure.buildFilter({})).toEqual({ transType: { $in: ["PARTNER_RESERVE", "PARTNER_RESERVE_RELEASE"] } });
    });

    it("maps the UC04.R03 filters to info.extData (exact, trimmed)", () => {
        const filter = Pure.buildFilter({
            reserveId: " R1 ",
            partnerUserId: "U1",
            merchantCode: "MC1",
            status: "SUCCESS,FAILED",
            dateFr: "2026-11-01T00:00:00.000Z",
            dateTo: "2026-11-02T00:00:00.000Z"
        });
        expect(filter["info.extData.reserveId"]).toBe("R1");
        expect(filter["info.extData.partnerUserId"]).toBe("U1");
        expect(filter["info.extData.merchantCode"]).toBe("MC1");
        expect(filter.status).toEqual({ $in: ["SUCCESS", "FAILED"] });
        expect(filter.createdAt.$gte).toEqual(new Date("2026-11-01T00:00:00.000Z"));
        expect(filter.createdAt.$lte).toEqual(new Date("2026-11-02T00:00:00.000Z"));
        expect(filter).not.toHaveProperty("info.extData.statusAfter");
    });

    it("filters on statusAfter (several values) and then only returns successful transfers", () => {
        const only = Pure.buildFilter({ statusAfter: "AUTHORIZED, PENDING" });
        expect(only["info.extData.statusAfter"]).toEqual({ $in: ["AUTHORIZED", "PENDING"] });
        expect(only.status).toEqual({ $in: ["SUCCESS"] });
        expect(Pure.buildFilter({ statusAfter: "TERMINATED", status: "SUCCESS,FAILED" }).status).toEqual({ $in: ["SUCCESS"] });
        // a failed transfer has no statusAfter, so nothing can match
        expect(Pure.buildFilter({ statusAfter: "TERMINATED", status: "FAILED" }).status).toEqual({ $in: [] });
    });

    it("sorts by createdAt desc by default and only by whitelisted fields", () => {
        expect(Pure.buildSort({})).toEqual({ createdAt: -1 });
        expect(Pure.buildSort({ sortBy: "value", sortType: "asc" })).toEqual({ value: 1 });
        expect(Pure.buildSort({ sortBy: "info.secret", sortType: "asc" })).toEqual({ createdAt: -1 });
    });
});

describe("reserveBalance", () => {
    it("reserve: before is the receiver balance, after adds the amount", () => {
        expect(Pure.reserveBalance({ transType: "PARTNER_RESERVE", status: "SUCCESS", value: 300, info: { receiverBalance: 1000, senderBalance: 5 } }))
            .toEqual({ before: 1000, after: 1300 });
    });

    it("release: before is the sender balance, after subtracts the amount", () => {
        expect(Pure.reserveBalance({ transType: "PARTNER_RESERVE_RELEASE", status: "SUCCESS", value: 300, info: { senderBalance: 1000, receiverBalance: 5 } }))
            .toEqual({ before: 1000, after: 700 });
    });

    it("has no balance after when the transfer is not successful", () => {
        expect(Pure.reserveBalance({ transType: "PARTNER_RESERVE", status: "FAILED", value: 300, info: { receiverBalance: 1000 } }))
            .toEqual({ before: 1000, after: null });
    });

    it("reads Extended JSON, string and missing balances", () => {
        expect(Pure.toNumber({ $numberInt: "10" })).toBe(10);
        expect(Pure.toNumber({ $numberLong: "1234567890123" })).toBe(1234567890123);
        expect(Pure.toNumber("42")).toBe(42);
        expect(Pure.toNumber(undefined)).toBeNull();
        expect(Pure.toNumber("abc")).toBeNull();
        expect(Pure.reserveBalance({ transType: "PARTNER_RESERVE", status: "SUCCESS", value: 1, info: {} })).toEqual({ before: null, after: null });
    });
});

describe("PartnerUserReserveExport getConfig / transformRow", () => {
    it("has the 14 template columns, a sheet-safe file name and the screen filter", () => {
        const config = Pure.getConfig({ dateFr: "2026-11-01", dateTo: "2026-11-02", reserveId: "R1" });
        expect(config.columns.map((c: any) => c.vi)).toEqual([
            "Ngày tạo", "Mã người dùng GooPay", "Mã user liên kết", "Số điện thoại", "Tên người dùng", "Mã merchant",
            "Tài khoản merchant", "Tên merchant", "Trạng thái sau biến động", "Hạn mức khoản đảm bảo",
            "Số dư trước biến động", "Số dư sau biến động", "Trạng thái giao dịch", "Ghi chú"
        ]);
        expect(config.fileName.vi.length).toBeLessThanOrEqual(31);
        expect(config.fileName.en.length).toBeLessThanOrEqual(31);
        expect(config.maxRecords).toBe(2_000_000);
        expect((config.query as any).filter["info.extData.reserveId"]).toBe("R1");
    });

    const item = {
        transType: "PARTNER_RESERVE",
        status: "SUCCESS",
        value: 300,
        noted: "Nop khoan dam bao",
        createdAt: "2026-11-01T17:30:00.000Z",
        sender: { customerId: "C1", phone: "0901234567", fullName: "Nguyen Van A" },
        info: {
            receiverBalance: 1000,
            extData: { partnerUserId: "U1", merchantCode: "MC1", statusAfter: "AUTHORIZED", reserveLimit: 5000 }
        },
        merchantEmail: "m@x.com",
        merchantName: "Shop"
    };

    it("builds a row in the template order, UTC+7, without STT", () => {
        expect(Pure.transformRow(item, 1, "vi")).toEqual([
            "02/11/2026 00:30:00", "C1", "U1", "0901234567", "Nguyen Van A", "MC1", "m@x.com", "Shop",
            "Đang hiệu lực", 5000, 1000, 1300, "Thành công", "Nop khoan dam bao"
        ]);
    });

    it("leaves statusAfter and reserveLimit empty when the record does not carry them", () => {
        const row = Pure.transformRow({ ...item, info: { receiverBalance: 1000, extData: { partnerUserId: "U1" } } }, 1, "vi");
        expect(row[8]).toBe("");
        expect(row[9]).toBe("");
    });

    it("leaves statusAfter and reserveLimit empty for a transfer that did not succeed", () => {
        const row = Pure.transformRow({ ...item, status: "FAILED" }, 1, "vi");
        expect(row[8]).toBe("");
        expect(row[9]).toBe("");
    });

    it("writes raw statuses without a label and no balance after for a failed transfer", () => {
        const row = Pure.transformRow({ ...item, status: "AUTHORIZED" }, 1, "vi");
        expect(row[12]).toBe("AUTHORIZED");
        expect(row[11]).toBe("");
    });

    it("falls back to extData.remark for the note and tolerates a missing record", () => {
        expect(Pure.transformRow({ ...item, noted: "", info: { ...item.info, extData: { ...item.info.extData, remark: "R" } } }, 1, "vi")[13]).toBe("R");
        const empty = Pure.transformRow({ transType: "PARTNER_RESERVE_RELEASE", status: "FAILED" }, 1, "en");
        expect(empty).toHaveLength(14);
        expect(empty.slice(1, 8)).toEqual(["", "", "", "", "", "", ""]);
    });

    it("neutralizes formula-like text cells", () => {
        const row = Pure.transformRow({ ...item, sender: { ...item.sender, fullName: "=1+1" } }, 1, "vi");
        expect(row[4]).toBe("'=1+1");
    });
});
