import { IQueryHandler } from "../../IQueryHandler";
import { GetListCategoryByIdsQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetListCategoryByIdsHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetListCategoryByIdsQuery, context: any, options: any): Promise<any> {
        const { listIdRef } = query;
        const ticketCategoriesModel = this.mainProcess.models.TicketCategoriesModel;
        const selectFields = {
            _id: 1,
            id: 1,
            name: 1,
            parent: 1,
            cateType: 1
        };

        const filter = { id: { $in: listIdRef } };

        const rawData = await ticketCategoriesModel.find(filter)
            .select(selectFields)
            .lean()
            .exec();

        return {
            data: rawData
        };
    }
}
