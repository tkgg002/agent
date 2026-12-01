import { describe, it, expect, beforeEach, vi } from "vitest";
import { GetAllPartnerUserReserveExportHandler } from "../../../../domain/handlers/trans-his/GetAllPartnerUserReserveExportHandler";
import { GetAllPartnerUserReserveExportQuery } from "../../../../domain/queries/trans-his/GetAllPartnerUserReserveExportQuery";
import MainProcess from "../../../../data-transfers/main-process";

const chain = () => ({
    find: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis(),
    exec: vi.fn(),
    countDocuments: vi.fn()
});

describe("GetAllPartnerUserReserveExportHandler", () => {
    let handler: GetAllPartnerUserReserveExportHandler;
    let transHis: any;
    let merchant: any;
    let logger: any;

    const filter = { transType: { $in: ["PARTNER_RESERVE", "PARTNER_RESERVE_RELEASE"] } };

    beforeEach(() => {
        vi.clearAllMocks();
        transHis = chain();
        merchant = chain();
        logger = { warn: vi.fn(), error: vi.fn(), info: vi.fn() };
        handler = new GetAllPartnerUserReserveExportHandler({
            models: { TransHisModel: transHis, MerchantModel: merchant },
            logger
        } as unknown as MainProcess);
    });

    it("reads trans-his and adds the merchant email and name (one lookup per page)", async () => {
        const query = new GetAllPartnerUserReserveExportQuery(filter, { createdAt: -1 });
        transHis.exec.mockResolvedValue([
            { transId: "T1", info: { extData: { merchantCode: "MC1" } } },
            { transId: "T2", info: { extData: { merchantCode: "MC1" } } },
            { transId: "T3", info: { extData: { merchantCode: "MC2" } } },
            { transId: "T4", info: {} }
        ]);
        transHis.countDocuments.mockResolvedValue(4);
        merchant.exec.mockResolvedValue([
            { merchantCode: "MC1", merchantEmail: "m1@x.com", name: "Shop 1" },
            { merchantCode: "MC2", merchantEmail: "m2@x.com", name: "Shop 2" }
        ]);

        const result = await handler.execute(query, {}, { params: { cursor: 0, limit: 10 } });

        expect(transHis.find).toHaveBeenCalledWith(filter);
        expect(transHis.sort).toHaveBeenCalledWith({ createdAt: -1 });
        expect(transHis.limit).toHaveBeenCalledWith(10);
        expect(merchant.find).toHaveBeenCalledTimes(1);
        expect(merchant.find).toHaveBeenCalledWith({ merchantCode: { $in: ["MC1", "MC2"] } });
        expect(result.total).toBe(4);
        expect(result.nextCursor).toBeNull();
        expect(result.data.map((d: any) => d.merchantEmail)).toEqual(["m1@x.com", "m1@x.com", "m2@x.com", ""]);
        expect(result.data.map((d: any) => d.merchantName)).toEqual(["Shop 1", "Shop 1", "Shop 2", ""]);
    });

    it("returns nextCursor on a full page and skips the count and the lookup on later pages", async () => {
        const query = new GetAllPartnerUserReserveExportQuery(filter);
        transHis.exec.mockResolvedValue([{ transId: "T1", info: {} }, { transId: "T2", info: {} }]);

        const result = await handler.execute(query, {}, { params: { cursor: 50, limit: 2 } });

        expect(transHis.skip).toHaveBeenCalledWith(50);
        expect(transHis.countDocuments).not.toHaveBeenCalled();
        expect(merchant.find).not.toHaveBeenCalled();
        expect(result.total).toBe(0);
        expect(result.nextCursor).toBe(52);
    });

    it("falls back to the merchant embedded in extData when the merchant is not found", async () => {
        const query = new GetAllPartnerUserReserveExportQuery(filter);
        transHis.exec.mockResolvedValue([
            { transId: "T1", info: { extData: { merchantCode: "MC9", merchant: { name: "Embedded", email: "e@x.com" } } } }
        ]);
        transHis.countDocuments.mockResolvedValue(1);
        merchant.exec.mockResolvedValue([]);

        const result = await handler.execute(query, {}, { params: { limit: 10 } });

        expect(result.data[0]).toMatchObject({ merchantEmail: "e@x.com", merchantName: "Embedded" });
    });

    it("keeps the rows and logs a warning when the merchant lookup fails", async () => {
        const query = new GetAllPartnerUserReserveExportQuery(filter);
        transHis.exec.mockResolvedValue([{ transId: "T1", info: { extData: { merchantCode: "MC1" } } }]);
        transHis.countDocuments.mockResolvedValue(1);
        merchant.exec.mockRejectedValue(new Error("db down"));

        const result = await handler.execute(query, {}, { params: { limit: 10 } });

        expect(logger.warn).toHaveBeenCalled();
        expect(result.data).toHaveLength(1);
        expect(result.data[0].merchantEmail).toBe("");
    });
});
