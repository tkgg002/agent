import { IQueryHandler } from "../../IQueryHandler";
import { GetListUnitByListIdQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetListUnitByListIdHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetListUnitByListIdQuery, context: any, options: any): Promise<any> {
        const { listId } = query;

        const disbursementUnitModel = this.mainProcess.models.DisbursementUnitModel;

        const selectFields = {
            _id: 1,
            name: 1
        };

        const filter = { _id: { $in: listId } };

        const rawData = await disbursementUnitModel.find(filter)
            .select(selectFields)
            .lean()
            .exec();

        return {
            data: rawData
        };
    }
}
