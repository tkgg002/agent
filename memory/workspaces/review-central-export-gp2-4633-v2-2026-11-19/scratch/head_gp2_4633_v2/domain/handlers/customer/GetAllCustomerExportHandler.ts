import { IQueryHandler } from "../../IQueryHandler";
import { GetAllCustomerExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllCustomerExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllCustomerExportQuery, context: any, options: any): Promise<any> {
        const { filter, sort } = query;
        const { cursor, limit } = options?.params || {};

        const Model = this.mainProcess.models.CustomerModel;

        const selectFields = {
            _id: 1,
            fullName: 1,
            email: 1,
            phone: 1,
            isActive: 1,
            createdAt: 1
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
