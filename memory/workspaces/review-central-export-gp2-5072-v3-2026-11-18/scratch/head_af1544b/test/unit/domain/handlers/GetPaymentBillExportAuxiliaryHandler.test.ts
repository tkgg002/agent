import { describe, it, expect, beforeEach, vi } from "vitest";
import { GetPaymentBillExportAuxiliaryHandler } from "../../../../domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler";
import { GetPaymentBillExportAuxiliaryQuery } from "../../../../domain/queries";
import MainProcess from "../../../../data-transfers/main-process";

describe("GetPaymentBillExportAuxiliaryHandler", () => {
    let handler: GetPaymentBillExportAuxiliaryHandler;
    let bill: any;
    let logger: any;

    beforeEach(() => {
        bill = {
            find: vi.fn().mockReturnThis(),
            select: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            lean: vi.fn().mockReturnThis(),
            exec: vi.fn().mockResolvedValue([])
        };
        logger = { warn: vi.fn() };
        handler = new GetPaymentBillExportAuxiliaryHandler({ models: { PaymentBillModel: bill }, logger } as unknown as MainProcess);
    });

    it("is an immutable value object: the params in, nothing written back", () => {
        const query = new GetPaymentBillExportAuxiliaryQuery({ merchantTransId: "MT1" });
        expect(query).toMatchObject({ merchantTransId: "MT1", billIds: [] });
        expect(Object.keys(query).sort()).toEqual(["billIds", "createdTo", "limit", "merchantTransId", "transactionType"]);
    });

    it("pre-filter: the orders whose merchantTransId contains the text (escaped, case-insensitive, only _id, capped)", async () => {
        bill.exec.mockResolvedValue([{ _id: 7 }]);

        const result = await handler.execute(new GetPaymentBillExportAuxiliaryQuery({ merchantTransId: " MT.1 ", limit: 50 }), {}, {});

        expect(bill.find).toHaveBeenCalledWith({ merchantTransId: { $regex: "MT\\.1", $options: "i" } });
        expect(bill.select).toHaveBeenCalledWith({ _id: 1 });
        expect(bill.limit).toHaveBeenCalledWith(50);
        expect(result).toEqual({ data: [{ _id: 7 }] });
        expect(logger.warn).not.toHaveBeenCalled();
    });

    it("pre-filter: caps at 1000 by default and warns when the cap is reached", async () => {
        bill.exec.mockResolvedValue(Array.from({ length: 1000 }, (_v, i) => ({ _id: i + 1 })));

        await handler.execute(new GetPaymentBillExportAuxiliaryQuery({ merchantTransId: "MT1" }), {}, {});

        expect(bill.limit).toHaveBeenCalledWith(1000);
        expect(logger.warn).toHaveBeenCalled();
    });

    it("per-chunk: merchantTransId and embedData.transactionType of the given orders", async () => {
        bill.exec.mockResolvedValue([{ _id: 101, merchantTransId: "MT101", embedData: { transactionType: "RADA.PLATFORM_FEE" } }]);

        const result = await handler.execute(new GetPaymentBillExportAuxiliaryQuery({ billIds: [101, "x1"] }), {}, {});

        expect(bill.find).toHaveBeenCalledWith({ _id: { $in: [101, "x1"] } });
        expect(bill.select).toHaveBeenCalledWith({
            "_id": 1,
            "merchantTransId": 1,
            "embedData.transactionType": 1,
            "merchantInfo.email": 1,
            "transactionParties.payer": 1,
            "transactionParties.payee.bankAccountNumber": 1
        });
        expect(result.data).toHaveLength(1);
    });

    it("pre-filter: the orders of a partner transaction type created up to the end of the range (only _id, capped)", async () => {
        bill.exec.mockResolvedValue([{ _id: 9 }]);
        const createdTo = new Date("2026-11-30T16:59:59.999Z");

        const query = new GetPaymentBillExportAuxiliaryQuery({ transactionType: " RADA.SETTLE ", createdTo, limit: 10000 });
        const result = await handler.execute(query, {}, {});

        expect(bill.find).toHaveBeenCalledWith({ "embedData.transactionType": "RADA.SETTLE", "createdAt": { $lte: createdTo } });
        expect(bill.select).toHaveBeenCalledWith({ _id: 1 });
        expect(bill.limit).toHaveBeenCalledWith(10000);
        expect(result).toEqual({ data: [{ _id: 9 }] });
    });

    it("reads nothing when there is neither a merchantTransId nor an order id", async () => {
        const result = await handler.execute(new GetPaymentBillExportAuxiliaryQuery({ billIds: [] }), {}, {});
        expect(bill.find).not.toHaveBeenCalled();
        expect(result).toEqual({ data: [] });
    });

    it("a blank merchantTransId is not a pre-filter (falls to the per-chunk branch)", async () => {
        await handler.execute(new GetPaymentBillExportAuxiliaryQuery({ merchantTransId: "   ", billIds: [1] }), {}, {});
        expect(bill.find).toHaveBeenCalledWith({ _id: { $in: [1] } });
    });
});
