import { IQueryHandler } from "../../IQueryHandler";
import { GetMerchantQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetMerchantHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetMerchantQuery, context: any, options: any): Promise<any> {
        const { filter } = query;

        const merchantModel = this.mainProcess.models.MerchantModel;

        const selectFields = {
            _id: 1,
            merchantEmail: 1
        };

        const rawData = await merchantModel.findOne(filter, false, selectFields);

        return {
            data: rawData
        };
    }
}
