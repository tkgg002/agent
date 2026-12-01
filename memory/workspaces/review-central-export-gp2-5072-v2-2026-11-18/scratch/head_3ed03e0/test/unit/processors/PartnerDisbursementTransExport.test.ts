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
        const processor = new PartnerDisbursementTransExport(context, queryBus, {} as any);
        (processor as any).mainProcess = mainProcess;
        return processor as any;
    };

    beforeEach(() => {
        queryBus = { execute: vi.fn() };
    });

    it("requires the history v2 model, the bill model and the merchant model", () => {
        const required = processorWith({}).getRequiredModelName();
        expect(required).toEqual(["PartnerDisbursementTransPgModel", "PaymentBillModel", "MerchantModel"]);
    });

    it("rejects an export without a date range before queueing it", () => {
        expect(() => processorWith({ dateTo: today }).validate()).toThrow();
    });

    it("looks the merchants up through the query bus with the job's mainProcess", async () => {
        queryBus.execute.mockResolvedValue({ data: { _id: "m-payer" } });
        const config = await processorWith({ dateFr: today, dateTo: today, payerCode: "MC01" }).getConfig();

        expect(queryBus.execute.mock.calls[0][0]).toBeInstanceOf(GetMerchantQuery);
        expect(queryBus.execute.mock.calls[0][3]).toBe(mainProcess);
        expect(config.query.criteria.payerMerchantIds).toEqual(["m-payer"]);
    });

    it("fails the job config when the merchant lookup fails", async () => {
        queryBus.execute.mockRejectedValue(new Error("mongo down"));
        const processor = processorWith({ dateFr: today, dateTo: today, merchantEmail: "a@b.vn" });
        await expect(processor.getConfig()).rejects.toThrow("mongo down");
    });

    it("numbers the rows", () => {
        const processor = processorWith({});
        const emptyPayer = { type: null, code: null, name: null };
        expect(processor.transformRow({ transId: "T1", payer: emptyPayer }, "vi")[0]).toBe(1);
        expect(processor.transformRow({ transId: "T2", payer: emptyPayer }, "vi")[0]).toBe(2);
    });
});
