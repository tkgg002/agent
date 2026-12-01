import { IQueryHandler } from "../../IQueryHandler";
import { GetAllTicketHistoryExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllTicketHistoryExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllTicketHistoryExportQuery, context: any, options: any): Promise<any> {
        const { filter, sort } = query;
        const { cursor, limit } = options?.params || {};

        const Model = this.mainProcess.models.TicketHistoryModel;

        const selectFields = {
            _id: 1,
            ticketId: 1,
            ticketOwner: 1,
            supportId: 1,
            comments: 1,
            categoryId: 1,
            content: 1,
            status: 1,
            application: 1,
            personInCharges: 1,
            createdAt: 1,
            updatedAt: 1
        };

        let findQuery = Model.find(filter)
            .sort(sort)
            .select(selectFields)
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
