// <DOCUMENT filename="domain/handlers/GetAllCentralReconExportHandler.ts">
import { IQueryHandler } from "../../IQueryHandler";
import { GetAllCentralReconExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllCentralReconExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllCentralReconExportQuery, context: any, options: any): Promise<any> {
        const { selectColumns, filterConditions, sort } = query;
        const { cursor, limit } = options?.params || {};

        const Model = this.mainProcess.models.CentralReconModel;

        const [result, total] = await Promise.all([
            Model.getAll(selectColumns, filterConditions, cursor, limit, sort),
            cursor ? Promise.resolve(0) : Model.countDocuments(filterConditions)
        ]);

        return {
            data: result.data,
            nextCursor: result.nextCursor,
            total
        };
    }
}
