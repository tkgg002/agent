import { IQueryHandler } from "../../IQueryHandler";
import { GetMerchantByCodesExportAuxiliaryQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

/** Reads MerchantModel only. No import from the logics layer: the caller decides what to do with the merchants. */
export class GetMerchantByCodesExportAuxiliaryHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetMerchantByCodesExportAuxiliaryQuery, _context: any, _options: any): Promise<{ data: any[] }> {
        if (!query.merchantCodes.length) {
            return { data: [] };
        }
        const merchants = await this.mainProcess.models.MerchantModel.find({ merchantCode: { $in: query.merchantCodes } })
            .select({ merchantCode: 1, merchantEmail: 1, name: 1 })
            .lean()
            .exec();
        return { data: merchants || [] };
    }
}
