import { IQueryHandler } from "../../IQueryHandler";
import { GetAllReconciliationReportExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllReconciliationReportExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllReconciliationReportExportQuery, context: any, options: any): Promise<any> {
        const { filter, sort } = query;
        const { cursor, limit } = options?.params || {};

        const Model = this.mainProcess.models.ReconciliationModel;

        const selectFields = {
            _id: 1,
            code: 1,
            merchantId: 1,
            state: 1,
            startTime: 1,
            endTime: 1,
            totalBill: 1,
            totalBillPaidAmount: 1,
            totalRefund: 1,
            totalRefundAmount: 1,
            totalFee: 1,
            totalAmount: 1,
            settlementDebt: 1,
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
