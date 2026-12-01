// Postgres twin of GetListTransHisByTransIdHandler (TRANS_HIS_EXPORT_SOURCE=postgres).
import { IQueryHandler } from "../../IQueryHandler";
import { GetListTransHisByTransIdQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetListTransHisByTransIdPgHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetListTransHisByTransIdQuery, context: any, options: any): Promise<any> {
        const { listTransId } = query;
        if (!Array.isArray(listTransId) || listTransId.length === 0) {
            return { data: [] };
        }

        const transHisModel = this.mainProcess.models.TransHisPgModel;

        const selectFields = {
            _id: 1,
            transId: 1,
            status: 1
        };

        const filter = { transId: { $in: listTransId } };

        const rawData = await transHisModel.find(filter, selectFields);

        return {
            data: rawData
        };
    }
}
