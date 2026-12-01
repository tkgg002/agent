import { IQueryHandler } from "../../IQueryHandler";
import { GetListBusinessLineQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetListBusinessLineHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetListBusinessLineQuery, context: any, options: any): Promise<any> {
        const { listBusinessLine } = query;
        const businessLineModel = this.mainProcess.models.BusinessLineModel;

        const selectFields = {
            code: 1,
            name: 1
        };

        const filter = { code: { $in: listBusinessLine } };

        const rawData = await businessLineModel.find(filter)
            .select(selectFields)
            .lean()
            .exec();
        return {
            data: rawData
        };
    }
}
