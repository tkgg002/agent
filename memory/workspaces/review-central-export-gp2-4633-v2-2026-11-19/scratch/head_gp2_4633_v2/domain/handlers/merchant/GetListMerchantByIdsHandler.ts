import { IQueryHandler } from "../../IQueryHandler";
import { GetListMerchantByIdsQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetListMerchantByIdsHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetListMerchantByIdsQuery, context: any, options: any): Promise<any> {
        const { listId } = query;

        const merchantModel = this.mainProcess.models.MerchantModel;

        const selectFields = {
            _id: 1,
            merchantEmail: 1
        };

        const filter = { _id: { $in: listId } };

        const rawData = await merchantModel.find(filter)
            .select(selectFields)
            .lean()
            .exec();

        return {
            data: rawData
        };
    }
}
