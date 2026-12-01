import { IQueryHandler } from "../../IQueryHandler";
import { GetAllTicketReportExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllTicketReportExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllTicketReportExportQuery, context: any, options: any): Promise<any> {
        const { filter, sort, select } = query;
        const { cursor, limit } = options?.params || {};

        const Model = this.mainProcess.models.OrderModel;

        let findQuery = Model.find(filter)
            .sort(sort)
            .select(select)
            .limit(limit);

        if (cursor && cursor > 0) {
            findQuery = findQuery.skip(cursor);
        }

        const [rawData, total] = await Promise.all([
            findQuery.lean().exec(),
            cursor ? Promise.resolve(0) : Model.countDocuments(filter)
        ]);

        const data = rawData;

        return {
            data,
            nextCursor: Array.isArray(data) && data.length === limit ? (cursor || 0) + limit : null,
            total
        };
    }
}
