import { describe, it, expect, vi } from "vitest";
import { GetMerchantByCodesExportAuxiliaryHandler } from "../../../../domain/handlers/merchant/GetMerchantByCodesExportAuxiliaryHandler";
import { GetMerchantByCodesExportAuxiliaryQuery } from "../../../../domain/queries";
import MainProcess from "../../../../data-transfers/main-process";

const merchantModel = (merchants: any[] = []) => ({
    find: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    lean: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue(merchants)
});

describe("GetMerchantByCodesExportAuxiliaryHandler", () => {
    it("is an immutable value object", () => {
        const query = new GetMerchantByCodesExportAuxiliaryQuery({ merchantCodes: ["MC1"] });
        expect(query.merchantCodes).toEqual(["MC1"]);
        expect(new GetMerchantByCodesExportAuxiliaryQuery({}).merchantCodes).toEqual([]);
    });

    it("reads the merchants of the codes (one $in, only the fields the export writes)", async () => {
        const MerchantModel = merchantModel([{ merchantCode: "MC1", merchantEmail: "a@x.com", name: "A Co" }]);
        const handler = new GetMerchantByCodesExportAuxiliaryHandler({ models: { MerchantModel } } as unknown as MainProcess);

        const result = await handler.execute(new GetMerchantByCodesExportAuxiliaryQuery({ merchantCodes: ["MC1", "MC2"] }), {}, {});

        expect(MerchantModel.find).toHaveBeenCalledWith({ merchantCode: { $in: ["MC1", "MC2"] } });
        expect(MerchantModel.select).toHaveBeenCalledWith({ merchantCode: 1, merchantEmail: 1, name: 1 });
        expect(result).toEqual({ data: [{ merchantCode: "MC1", merchantEmail: "a@x.com", name: "A Co" }] });
    });

    it("reads nothing without a code", async () => {
        const MerchantModel = merchantModel();
        const handler = new GetMerchantByCodesExportAuxiliaryHandler({ models: { MerchantModel } } as unknown as MainProcess);

        expect(await handler.execute(new GetMerchantByCodesExportAuxiliaryQuery({ merchantCodes: [] }), {}, {})).toEqual({ data: [] });
        expect(MerchantModel.find).not.toHaveBeenCalled();
    });
});
