import { IQueryHandler } from "../../IQueryHandler";
import { GetAllSalesRevenueReportExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllSalesRevenueReportExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllSalesRevenueReportExportQuery, context: any, options: any): Promise<any> {
        const { filter, sort } = query;
        const { cursor, limit } = options?.params || {};

        const Model = this.mainProcess.models.OrderModel;

        const selectFields = {
            _id: 1,
            orderOwner: 1,
            infoContact: 1,
            paymentInfo: 1,
            refundInfo: 1,
            infoTicket: 1,
            statusTicket: 1,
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
