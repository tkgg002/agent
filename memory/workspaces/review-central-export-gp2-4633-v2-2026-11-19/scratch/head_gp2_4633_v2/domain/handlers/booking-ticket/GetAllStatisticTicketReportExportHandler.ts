import { IQueryHandler } from "../../IQueryHandler";
import { GetAllStatisticTicketReportExportQuery } from "../../../domain/queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllStatisticTicketReportExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllStatisticTicketReportExportQuery, context: any, options: any): Promise<any> {
        const { pipeline } = query;
        const { cursor, limit } = options?.params || {};
        const Model = this.mainProcess.models.OrderModel;

        const skip = cursor ? Number(cursor) : 0;
        const limitNum = limit ? Number(limit) : 1000;

        const dataPipeline = [
            ...pipeline,
            { $skip: skip },
            { $limit: limitNum }
        ];

        const countPipeline = [
            ...pipeline,
            { $count: "total" }
        ];

        const [rawData, countResult] = await Promise.all([
            Model.aggregate(dataPipeline).allowDiskUse(true),
            cursor ? Promise.resolve(0) : Model.aggregate(countPipeline).allowDiskUse(true)
        ]);

        const data = rawData;

        let total = 0;

        if (typeof countResult === "number") {
            total = countResult;
        } else if (Array.isArray(countResult) && countResult.length > 0) {
            total = countResult[0].total;
        }

        return {
            data,
            nextCursor: Array.isArray(data) && data.length === limitNum ? (skip + limitNum) : null,
            total
        };
    }
}
