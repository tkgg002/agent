import { IQueryHandler } from "../../IQueryHandler";
import { GetListTransHisByTransIdQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetListTransHisByTransIdHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetListTransHisByTransIdQuery, context: any, options: any): Promise<any> {
        const { listTransId } = query;

        const transHisModel = this.mainProcess.models.TransHisModel;

        const selectFields = {
            _id: 1,
            transId: 1,
            status: 1
        };

        const filter = { transId: { $in: listTransId } };

        const rawData = await transHisModel.find(filter)
            .select(selectFields)
            .lean()
            .exec();

        return {
            data: rawData
        };
    }
}
