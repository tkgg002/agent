import { describe, it, expect } from "vitest";
import { plainToClass } from "class-transformer";
import { validateSync } from "class-validator";
import moment from "moment";
import * as Pure from "../../../logics/export/trans-his/partner-user-reserve-export.pure";
import { GetAllTransHisExportQuery, GetMerchantByCodesExportAuxiliaryQuery } from "../../../domain/queries";
import { PartnerUserReserveExportParams } from "../../../data-transfers/params/trans-his/partner-user-reserve-export.params";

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

describe("PartnerUserReserveExport validate (the real validateParams)", () => {
    const range = { dateFr: "2026-11-01T00:00:00.000Z", dateTo: "2026-11-02T00:00:00.000Z" };

    it("returns the params of a valid filter, a numeric sortType included", () => {
        const validated = Pure.validate({ ...range, status: "SUCCESS", sortBy: "value", sortType: 1 }, "vi");
        expect(validated.dateFr).toBe(range.dateFr);
        expect(validated.sortType).toBe(1);
    });

    it("rejects a missing date, dateTo before dateFr and a range over the maximum", () => {
        expect(() => Pure.validate({ dateFr: range.dateFr }, "vi")).toThrow();
        expect(() => Pure.validate({ dateFr: range.dateTo, dateTo: range.dateFr }, "vi")).toThrow();
        expect(() => Pure.validate({ dateFr: "2026-01-01T00:00:00.000Z", dateTo: "2026-11-01T00:00:00.000Z" }, "vi")).toThrow();
    });
});

describe("PartnerUserReserveExport filter / sort", () => {
    it("splits a CSV list: trims and drops the empty items", () => {
        expect(Pure.splitCsv(" SUCCESS , ,FAILED,")).toEqual(["SUCCESS", "FAILED"]);
        expect(Pure.buildFilter({ status: "FAILED, SUCCESS" }).status).toEqual({ $in: ["FAILED", "SUCCESS"] });
        expect(Pure.buildFilter({ status: " , " }).status).toBeUndefined();
    });

    it("a statusAfter list with an empty item or only separators does not filter on an empty value", () => {
        expect(Pure.buildFilter({ statusAfter: "AUTHORIZED," })["info.extData.statusAfter"]).toEqual({ $in: ["AUTHORIZED"] });
        const none = Pure.buildFilter({ statusAfter: " , " });
        expect(none["info.extData.statusAfter"]).toBeUndefined();
        expect(none.status).toBeUndefined();
    });

    it("blank values are no filter", () => {
        const filter = Pure.buildFilter({ reserveId: "   ", merchantCode: "", partnerUserId: "  " });
        expect(filter).toEqual({ transType: { $in: ["PARTNER_RESERVE", "PARTNER_RESERVE_RELEASE"] }, isDelete: { $ne: true } });
    });

    it("sortType accepts ASC, ascend, 1 (string or number) and anything else is descending", () => {
        for (const type of ["ASC", "asc", " Ascend ", "1", 1]) {
            expect(Pure.buildSort({ sortBy: "value", sortType: type })).toEqual({ value: 1 });
        }
        for (const type of ["desc", "descend", "-1", -1, "x"]) {
            expect(Pure.buildSort({ sortBy: "value", sortType: type })).toEqual({ value: -1 });
        }
    });

    it("always limits to the two reserve transfer types", () => {
        expect(Pure.buildFilter({})).toEqual({ transType: { $in: ["PARTNER_RESERVE", "PARTNER_RESERVE_RELEASE"] }, isDelete: { $ne: true } });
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
        // a blank string, a boolean and an array are no number (Number("   ") / Number(true) / Number([]) would give 0 or 1)
        expect(Pure.toNumber("   ")).toBeNull();
        expect(Pure.toNumber(true)).toBeNull();
        expect(Pure.toNumber([])).toBeNull();
        expect(Pure.toNumber(" 7 ")).toBe(7);
        expect(Pure.reserveBalance({ transType: "PARTNER_RESERVE", status: "SUCCESS", value: 1, info: {} })).toEqual({ before: null, after: null });
    });
});

describe("PartnerUserReserveExport getConfig / transformRow", () => {
    it("has the 16 template columns (STT and the record id first), a sheet-safe file name and the screen filter", () => {
        const config = Pure.getConfig({ dateFr: "2026-11-01", dateTo: "2026-11-02", reserveId: "R1" });
        expect(config.columns.map((c: any) => c.vi)).toEqual([
            "STT", "Mã bản ghi", "Ngày tạo", "Mã người dùng GooPay", "Mã user liên kết", "Số điện thoại", "Tên người dùng", "Mã merchant",
            "Tài khoản merchant", "Tên merchant", "Trạng thái sau biến động", "Hạn mức khoản đảm bảo",
            "Số dư trước biến động", "Số dư sau biến động", "Trạng thái giao dịch", "Ghi chú"
        ]);
        expect(config.fileName.vi.length).toBeLessThanOrEqual(31);
        expect(config.fileName.en.length).toBeLessThanOrEqual(31);
        expect(config.maxRecords).toBe(2_000_000);
        expect(config.chunkSize).toBe(500);
        expect((config.query as any).filter["info.extData.reserveId"]).toBe("R1");
    });

    it("reuses GetAllTransHisExportQuery with the shared select", () => {
        const config = Pure.getConfig({ dateFr: "2026-11-01", dateTo: "2026-11-02" });
        expect(config.query).toBeInstanceOf(GetAllTransHisExportQuery);
        expect((config.query as any).select).toBe(Pure.SELECT_FIELDS);
    });

    it("the file name carries the date in UTC+7, whatever the time zone of the container", () => {
        const fileName = Pure.getConfig({ dateFr: "2026-11-01", dateTo: "2026-11-02" }).fileName;
        expect(fileName.vi.startsWith(moment().utcOffset(7).format("DD-MM-YYYY"))).toBe(true);
    });

    it("per-chunk hooks: the merchant codes of the chunk (text, unique), then the merchants are merged", () => {
        const config = Pure.getConfig({ dateFr: "2026-11-01", dateTo: "2026-11-02" });
        expect(config.subQueryClass).toBe(GetMerchantByCodesExportAuxiliaryQuery);

        const rows = [
            { transId: "T1", info: { extData: { merchantCode: "MC1" } } },
            { transId: "T2", info: { extData: { merchantCode: " MC1 " } } },
            { transId: "T3", info: { extData: { merchantCode: 77 } } },
            { transId: "T4", info: { extData: { merchantCode: "" } } },
            { transId: "T5", info: {} }
        ];
        expect(config.buildSubQueryParams!(rows)).toEqual({ merchantCodes: ["MC1", "77"] });

        const merged = config.mergeData!(rows, [
            { merchantCode: "MC1", merchantEmail: "a@x.com", name: "A Co" },
            { merchantCode: "77", merchantEmail: "b@x.com", name: "B Co" }
        ]);
        expect(merged.map((r: any) => [r.merchantEmail, r.merchantName])).toEqual([
            ["a@x.com", "A Co"], ["a@x.com", "A Co"], ["b@x.com", "B Co"], ["", ""], ["", ""]
        ]);
    });

    it("keeps the merchant of the record when the lookup gave nothing (the processor skips mergeData on a failure)", () => {
        const row = Pure.transformRow(
            { transType: "PARTNER_RESERVE", status: "SUCCESS", info: { extData: { merchantCode: "MC1", merchant: { email: "r@x.com", name: "Record Co" } } } },
            1,
            "vi"
        );
        expect(row.slice(8, 10)).toEqual(["r@x.com", "Record Co"]);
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
            extData: { reserveId: "R1", partnerUserId: "U1", merchantCode: "MC1", statusAfter: "AUTHORIZED", reserveLimit: 5000 }
        },
        merchantEmail: "m@x.com",
        merchantName: "Shop"
    };

    it("builds a row in the template order: STT, record id, then the columns of the list API, UTC+7", () => {
        expect(Pure.transformRow(item, 7, "vi")).toEqual([
            7, "R1", "02/11/2026 00:30:00", "C1", "U1", "0901234567", "Nguyen Van A", "MC1", "m@x.com", "Shop",
            "Đang hiệu lực", 5000, 1000, 1300, "Thành công", "Nop khoan dam bao"
        ]);
    });

    it("writes the STT from the row index and leaves the record id empty when the record has none", () => {
        const row = Pure.transformRow({ ...item, info: { receiverBalance: 1000, extData: {} } }, 3, "vi");
        expect(row[0]).toBe(3);
        expect(row[1]).toBe("");
    });

    it("leaves statusAfter and reserveLimit empty when the record does not carry them", () => {
        const row = Pure.transformRow({ ...item, info: { receiverBalance: 1000, extData: { partnerUserId: "U1" } } }, 1, "vi");
        expect(row[10]).toBe("");
        expect(row[11]).toBe("");
    });

    it("leaves statusAfter and reserveLimit empty for a transfer that did not succeed", () => {
        const row = Pure.transformRow({ ...item, status: "FAILED" }, 1, "vi");
        expect(row[10]).toBe("");
        expect(row[11]).toBe("");
    });

    it("writes raw statuses without a label and no balance after for a failed transfer", () => {
        const row = Pure.transformRow({ ...item, status: "AUTHORIZED" }, 1, "vi");
        expect(row[14]).toBe("AUTHORIZED");
        expect(row[13]).toBe("");
    });

    it("falls back to extData.remark for the note and tolerates a missing record", () => {
        expect(Pure.transformRow({ ...item, noted: "", info: { ...item.info, extData: { ...item.info.extData, remark: "R" } } }, 1, "vi")[15]).toBe("R");
        const empty = Pure.transformRow({ transType: "PARTNER_RESERVE_RELEASE", status: "FAILED" }, 1, "en");
        expect(empty).toHaveLength(16);
        expect(empty.slice(1, 10)).toEqual(["", "", "", "", "", "", "", "", ""]);
    });

    it("neutralizes formula-like text cells, a leading line feed included", () => {
        const row = Pure.transformRow({ ...item, sender: { ...item.sender, fullName: "=1+1" } }, 1, "vi");
        expect(row[6]).toBe("'=1+1");
        expect(Pure.safeText("\n=1+1")).toBe("'\n=1+1");
        expect(Pure.safeText("\t@x")).toBe("'\t@x");
        expect(Pure.safeText("a\n=1")).toBe("a\n=1");
    });

    it("selects only the paths the export reads, and a row built from that projection is complete", () => {
        const keys = Object.keys(Pure.SELECT_FIELDS);
        // not the whole documents
        expect(keys).not.toContain("info");
        expect(keys).not.toContain("sender");
        expect(keys).toEqual(expect.arrayContaining(["info.extData", "info.senderBalance", "info.receiverBalance", "sender.customerId", "sender.phone", "sender.fullName"]));

        // what the database gives for that projection: nothing else of info / sender
        const projected = {
            transId: "T1", transType: "PARTNER_RESERVE", status: "SUCCESS", value: 300, noted: "Nop khoan dam bao", createdAt: "2026-11-01T17:30:00.000Z",
            sender: { customerId: "C1", phone: "0901234567", fullName: "Nguyen Van A" },
            info: { receiverBalance: 1000, senderBalance: 50, extData: { reserveId: "R1", partnerUserId: "U1", merchantCode: "MC1", statusAfter: "AUTHORIZED", reserveLimit: 5000 } },
            merchantEmail: "m@x.com", merchantName: "Shop"
        };
        expect(Pure.transformRow(projected, 1, "vi")).toEqual(Pure.transformRow({ ...item, transType: "PARTNER_RESERVE" }, 1, "vi"));
    });
});
