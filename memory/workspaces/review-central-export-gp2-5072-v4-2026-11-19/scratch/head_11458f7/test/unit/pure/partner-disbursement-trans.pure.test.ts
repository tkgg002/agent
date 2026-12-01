import { describe, it, expect, vi } from "vitest";
import { plainToClass } from "class-transformer";
import { validateSync } from "class-validator";
import moment from "moment";
import * as Pure from "../../../logics/export/trans-his/partner-disbursement-trans-export.pure";
import { GetAllTransHisExportQuery, GetMerchantQuery, GetPaymentBillExportAuxiliaryQuery } from "../../../domain/queries";
import { PartnerDisbursementTransExportParams } from "../../../data-transfers/params/trans-his/partner-disbursement-trans-export.params";

const dateFr = moment().subtract(1, "days").toISOString();
const dateTo = moment().toISOString();

describe("PartnerDisbursementTransExport params", () => {
    it("requires dateFr and dateTo", () => {
        const props = validateSync(plainToClass(PartnerDisbursementTransExportParams, {})).map(e => e.property);
        expect(props).toEqual(expect.arrayContaining(["dateFr", "dateTo"]));
    });

    it("rejects a range over MAX_DAYS_EXPORT, dateTo before dateFr and an unknown payerType", () => {
        const tooLong = plainToClass(PartnerDisbursementTransExportParams, {
            dateFr: moment().subtract(45, "days").toISOString(), dateTo, payerType: "WALLET_USER"
        });
        const reversed = plainToClass(PartnerDisbursementTransExportParams, { dateFr: dateTo, dateTo: dateFr });
        expect(validateSync(tooLong).map(e => e.property)).toEqual(expect.arrayContaining(["dateRangeCheck", "payerType"]));
        expect(validateSync(reversed).map(e => e.property)).toContain("dateRangeCheck");
    });

    it("rejects a merchantTransId outside ASCII and accepts the screen filters", () => {
        const accented = plainToClass(PartnerDisbursementTransExportParams, { dateFr, dateTo, merchantTransId: "ĐƠN-1" });
        const screen = plainToClass(PartnerDisbursementTransExportParams, {
            dateFr, dateTo, merchantTransId: "MT.01", status: "SUCCESS,FAILED", payerType: "USER", billId: 101, sortType: -1
        });
        expect(validateSync(accented).map(e => e.property)).toContain("merchantTransId");
        expect(validateSync(screen)).toHaveLength(0);
    });
});

describe("PartnerDisbursementTransExport buildFilter (same as opsSearchDisbursementTrans)", () => {
    it("keeps only the non-deleted DISBURSEMENT rows of the range", () => {
        expect(Pure.buildFilter({ dateFr, dateTo })).toEqual({
            cdFlow: "DISBURSEMENT",
            isDelete: { $ne: true },
            createdAt: { $gte: new Date(dateFr), $lte: new Date(dateTo) }
        });
    });

    it("maps every screen filter to the field of the list API", () => {
        const filter = Pure.buildFilter({
            transId: " T1 ",
            status: "SUCCESS, FAILED",
            serviceCode: "COLLECTION_DISBURSEMENT",
            merchantTransId: " MT.01 ",
            billId: "00123",
            channelId: "BANK_TRANSFER",
            connector: " NAPAS ",
            payerType: "USER",
            payerCode: "MC01",
            merchantEmail: "master@merchant.vn"
        }, { payer: "m-payer", master: "m-master" });

        expect(filter).toMatchObject({
            transId: "T1",
            status: { $in: ["SUCCESS", "FAILED"] },
            serviceCode: "COLLECTION_DISBURSEMENT",
            merchantTransId: { $regex: "MT\\.01", $options: "i" },
            channelId: "BANK_TRANSFER",
            connectorCode: "napas",
            "sender.partyType": "WALLET_USER",
            "info.merchantInfo.id": { $in: ["m-master"] }
        });
        expect(filter.$and).toEqual([
            { "info.billId": { $in: [123, "123"] } },
            { $or: [{ "info.merchantInfo.id": { $in: ["m-payer"] } }, { "sender.merchantId": { $in: ["m-payer"] } }] }
        ]);
    });

    it("matches nothing for a payer code or merchant email without a merchant", () => {
        const filter = Pure.buildFilter({ payerCode: "NOPE", merchantEmail: "none@x.vn" }, { payer: null, master: null });
        expect(filter["info.merchantInfo.id"]).toEqual({ $in: [] });
        expect(filter.$and[0].$or[1]).toEqual({ "sender.merchantId": { $in: [] } });
    });

    it("sorts newest first by default and by a whitelisted field", () => {
        expect(Pure.buildSort({})).toEqual({ createdAt: -1 });
        expect(Pure.buildSort({ sortBy: "value", sortType: "asc" })).toEqual({ value: 1 });
        expect(Pure.buildSort({ sortBy: "info.fee", sortType: "asc" })).toEqual({ createdAt: -1 });
    });
});

describe("PartnerDisbursementTransExport getConfig", () => {
    const executorFor = (merchants: Record<string, string>, bills: any[] = []) => vi.fn(async (query: any) => {
        if (query instanceof GetMerchantQuery) {
            const id = merchants[query.filter.merchantCode ?? query.filter.merchantEmail];
            return { data: id ? { _id: id } : {} };
        }
        return { data: bills };
    });

    it("reads trans-his with the screen filter and enriches each chunk with its orders", async () => {
        const config = await Pure.getConfig({ dateFr, dateTo }, "vi", executorFor({}));
        expect(config.query).toBeInstanceOf(GetAllTransHisExportQuery);
        expect(config.query.filter.cdFlow).toBe("DISBURSEMENT");
        expect(config.subQueryClass).toBe(GetPaymentBillExportAuxiliaryQuery);
        expect(config.chunkSize).toBe(500);
        expect(config.columns.map(c => c.vi)).toEqual([
            "STT", "Ngày tạo", "Trạng thái", "Mã chi hộ", "Số tiền", "Mã GD merchant", "Tài khoản merchant",
            "Loại bên trả tiền", "Mã bên trả tiền", "Tên bên trả tiền", "Loại dịch vụ", "Kênh thanh toán",
            "Connector", "Loại giao dịch đối tác"
        ]);
        expect(config.buildSubQueryParams!([{ info: { billId: "101" } }, { info: { billId: 101 } }, { info: {} }]))
            .toEqual({ billIds: [101] });
        // beyond the safe integers Number() would round to another order: keep the text
        expect(config.buildSubQueryParams!([{ info: { billId: "9007199254740993" } }]))
            .toEqual({ billIds: ["9007199254740993"] });
    });

    it("keeps both sheet names within the 31 characters Excel allows", async () => {
        const config = await Pure.getConfig({ dateFr, dateTo }, "vi", executorFor({}));
        expect(config.fileName.vi.length).toBeLessThanOrEqual(31);
        expect(config.fileName.en.length).toBeLessThanOrEqual(31);
    });

    it("looks the payer code and merchant email up through GetMerchantQuery", async () => {
        const queryExecutor = executorFor({ MC01: "m-payer", "master@merchant.vn": "m-master" });
        const config = await Pure.getConfig({ dateFr, dateTo, payerCode: " MC01 ", merchantEmail: "master@merchant.vn" }, "vi", queryExecutor);
        expect(queryExecutor.mock.calls.map(call => call[0].filter)).toEqual([
            { merchantCode: "MC01", isDelete: false },
            { merchantEmail: "master@merchant.vn" }
        ]);
        expect(config.query.filter["info.merchantInfo.id"]).toEqual({ $in: ["m-master"] });
    });

    it("filters the partner transaction type on the orders of each chunk, without any order lookup cap", async () => {
        const queryExecutor = executorFor({});
        const config = await Pure.getConfig({ dateFr, dateTo, transactionType: "SETTLE, ADVANCE_SETTLE" }, "vi", queryExecutor);
        expect(queryExecutor).not.toHaveBeenCalled();
        expect(config.query.filter.$and).toBeUndefined();
        const rows = config.mergeData!(
            [{ transId: "T1", info: { billId: "00101" } }, { transId: "T2", info: { billId: 102 } }, { transId: "T3", info: {} }],
            [
                { _id: 101, embedData: { transactionType: "SETTLE" } },
                { _id: 102, embedData: { transactionType: "RADA.FEE" } }
            ]
        );
        expect(rows.map((row: any) => row.transId)).toEqual(["T1"]);
    });

    it("keeps every row without a transactionType filter", async () => {
        const config = await Pure.getConfig({ dateFr, dateTo }, "vi", executorFor({}));
        const rows = config.mergeData!([{ transId: "T1", info: {} }, { transId: "T2", info: { billId: 9 } }], []);
        expect(rows).toHaveLength(2);
    });

    it("merges the order fields like toListItem of the list API", async () => {
        const config = await Pure.getConfig({ dateFr, dateTo }, "vi", executorFor({}));
        const rows = config.mergeData!(
            [
                { transId: "T1", channelId: "WALLET", info: { billId: 101, connector: "napas" } },
                { transId: "T2", channelId: "WALLET", info: { billId: 102, bankConnector: "bidv", merchantTransId: "INFO-MT" } }
            ],
            [{
                _id: 101, merchantTransId: "MT-101", merchantInfo: { email: "m@x.vn" }, embedData: { transactionType: "SETTLE" },
                transactionParties: { payer: { merchantCode: "MC01", merchantName: "Cong Ty A" }, payee: { bankAccountNumber: "0011" } }
            }]
        );
        expect(rows[0]).toMatchObject({
            merchantTransId: "MT-101", merchantEmail: "m@x.vn", connector: "napas", transactionType: "SETTLE",
            payer: { type: "MERCHANT", code: "MC01", name: "Cong Ty A" }
        });
        expect(rows[1]).toMatchObject({
            merchantTransId: "INFO-MT", merchantEmail: "", connector: null, payer: { type: null, code: null, name: null }
        });
    });
});

describe("PartnerDisbursementTransExport transformRow", () => {
    const item = {
        createdAt: new Date("2026-11-02T03:04:05Z"),
        status: "SUCCESS",
        transId: "T1",
        value: 150000,
        merchantTransId: "MT-101",
        merchantEmail: "master@merchant.vn",
        payer: { type: "USER", code: "U01", name: "Nguyen Van A" },
        serviceCode: "COLLECTION_DISBURSEMENT",
        channelId: "BANK_TRANSFER",
        connector: "napas",
        transactionType: "ADVANCE_SETTLE"
    };

    it("writes the screen values with labels in +7 time and the payer name masked", () => {
        expect(Pure.transformRow(item, 1, "vi")).toEqual([
            1, "02/11/2026 10:04:05", "Thành công", "T1", 150000, "MT-101", "master@merchant.vn",
            "Người dùng Ví GooPay", "U01", "N***** V** A", "Dịch vụ Thu chi hộ", "Chuyển khoản ngân hàng",
            "napas", "ADVANCE_SETTLE"
        ]);
    });

    it("uses English labels, keeps unknown codes and neutralizes formulas", () => {
        const row = Pure.transformRow({ ...item, status: "NEW", channelId: "OTHER", merchantTransId: "=cmd" }, 2, "en");
        expect(row[2]).toBe("NEW");
        expect(row[5]).toBe("'=cmd");
        expect(row[7]).toBe("GooPay Wallet user");
        expect(row[11]).toBe("OTHER");
    });

    it("neutralizes a payer name that would still start a formula after masking", () => {
        const row = Pure.transformRow({ ...item, payer: { type: "MERCHANT", code: "MC01", name: "=CMD|' /C calc'!A0" } }, 1, "vi");
        expect(row[9]).toBe("'=***** /** c*******");
    });

    it("writes empty cells for missing values", () => {
        expect(Pure.transformRow({ transId: "T2", payer: { type: null, code: null, name: null } }, 3, "vi"))
            .toEqual([3, "", "", "T2", 0, "", "", "", "", "", "", "", "", ""]);
    });
});
