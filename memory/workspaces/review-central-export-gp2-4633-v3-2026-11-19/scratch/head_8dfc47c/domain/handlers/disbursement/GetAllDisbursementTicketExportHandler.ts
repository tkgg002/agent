import { IQueryHandler } from "../../IQueryHandler";
import { GetAllDisbursementTicketExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllDisbursementTicketExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllDisbursementTicketExportQuery, context: any, options: any): Promise<any> {
        const { filter, sort } = query;
        const { cursor, limit } = options?.params || {};

        const Model = this.mainProcess.models.DisbursementTicketModel;

        const selectFields = {
            _id: 1,
            ticketCode: 1,
            ticketName: 1,
            status: 1,
            disbursementUnitId: 1,
            disbursementUnitName: 1,
            expenseType: 1,
            totalExpense: 1,
            totalAmount: 1,
            transactionDescription: 1,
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

        return {
            data: rawData,
            nextCursor: Array.isArray(rawData) && rawData.length === limit ? (cursor || 0) + limit : null,
            total
        };
    }
}
