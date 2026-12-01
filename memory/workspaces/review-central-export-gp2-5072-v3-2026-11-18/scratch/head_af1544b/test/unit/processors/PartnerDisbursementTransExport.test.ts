import { describe, it, expect, beforeEach, vi } from "vitest";
import { Context } from "moleculer";
import { PartnerDisbursementTransExport } from "../../../logics/export/trans-his/partner-disbursement-trans.export";
import { GetMerchantQuery } from "../../../domain/queries";

vi.mock("@goopay/goopay-library/helpers", () => ({
    RequestHelper: {
        getLangCode: vi.fn().mockReturnValue("vi")
    }
}));

const today = new Date().toISOString().slice(0, 10);
const mainProcess = { models: {} };

describe("PartnerDisbursementTransExport", () => {
    let queryBus: any;
    const processorWith = (params: Record<string, unknown>) => {
        const context = { meta: { langCode: "vi" }, params } as unknown as Context;
        const processor: any = new PartnerDisbursementTransExport(context, queryBus, {} as any);
        processor.mainProcess = mainProcess;
        return processor;
    };

    beforeEach(() => {
        queryBus = { execute: vi.fn() };
    });

    it("requires the trans-his model of the source, the bill model and the merchant model", () => {
        const required = processorWith({}).getRequiredModelName();
        expect(required).toEqual(expect.arrayContaining(["PaymentBillModel", "MerchantModel"]));
        expect(required.length).toBe(3);
    });

    it("rejects an export without a date range before queueing it", () => {
        expect(() => processorWith({ dateTo: today }).validate()).toThrow();
    });

    it("runs the pre-filter lookups through the query bus with the job's mainProcess", async () => {
        queryBus.execute.mockResolvedValue({ data: { _id: "m-payer" } });
        const config = await processorWith({ dateFr: today, dateTo: today, payerCode: "MC01" }).getConfig();
        expect(queryBus.execute.mock.calls[0][0]).toBeInstanceOf(GetMerchantQuery);
        expect(queryBus.execute.mock.calls[0][3]).toBe(mainProcess);
        expect(config.query.filter.$and[0].$or[0]).toEqual({ "info.merchantInfo.id": { $in: ["m-payer"] } });
    });

    it("numbers the rows", () => {
        const processor = processorWith({});
        expect(processor.transformRow({ transId: "T1" }, "vi")[0]).toBe(1);
        expect(processor.transformRow({ transId: "T2" }, "vi")[0]).toBe(2);
    });
});
