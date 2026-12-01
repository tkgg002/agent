import { IQueryHandler } from "../../IQueryHandler";
import { GetAllWalletAdjustmentRequestExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllWalletAdjustmentRequestExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllWalletAdjustmentRequestExportQuery, context: any, options: any): Promise<any> {
        const { filter, sort } = query;
        const { cursor, limit } = options?.params || {};

        const Model = this.mainProcess.models.WalletAdjustmentModel;

        const selectFields = {
            _id: 1,
            requestId: 1,
            walletType: 1,
            fromWalletName: 1,
            toWalletName: 1,
            referenceId: 1,
            currency: 1,
            amount: 1,
            approvalStatus: 1,
            transStatus: 1,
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
