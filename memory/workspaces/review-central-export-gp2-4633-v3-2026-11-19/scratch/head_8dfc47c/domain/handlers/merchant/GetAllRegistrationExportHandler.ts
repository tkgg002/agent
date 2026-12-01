import { IQueryHandler } from "../../IQueryHandler";
import { GetAllRegistrationExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllRegistrationExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllRegistrationExportQuery, context: any, options: any): Promise<any> {
        const { filter, sort } = query;
        const { cursor, limit } = options?.params || {};

        const Model = this.mainProcess.models.RegistrationModel;

        const selectFields = {
            _id: 1,
            merchantName: 1,
            merchantEmail: 1,
            merchantPhone: 1,
            businessType: 1,
            state: 1,
            registrationChannel: 1,
            registrationLinkDueTime: 1,
            identityName: 1,
            createdAt: 1,
            lastUpdatedAt: 1,
            approvedBy: 1,
            note: 1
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
