import { IQueryHandler } from "../../IQueryHandler";
import { GetAllConsentPolicyExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllConsentPolicyExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllConsentPolicyExportQuery, context: any, options: any): Promise<any> {
        const { filter, sort } = query;
        const { cursor, limit } = options?.params || {};

        const Model = this.mainProcess.models.ConsentPolicyModel;

        // purposes / changeHistories are excluded: not exported
        const selectFields = {
            _id: 1,
            title: 1,
            owner: 1,
            type: 1,
            version: 1,
            status: 1,
            stage: 1,
            displayType: 1,
            content: 1,
            links: 1,
            effectiveDate: 1,
            approvedBy: 1,
            createdBy: 1,
            lastUpdatedBy: 1,
            createdAt: 1,
            lastUpdatedAt: 1
        };

        let findQuery = Model.find(filter)
            .sort(sort)
            .select(selectFields)
            .limit(limit);

        if (cursor && cursor > 0) {
            findQuery = findQuery.skip(cursor);
        }

        const [data, total] = await Promise.all([
            findQuery.lean().exec(),
            cursor ? Promise.resolve(0) : Model.countDocuments(filter)
        ]);

        return {
            data,
            nextCursor: Array.isArray(data) && data.length === limit ? (cursor || 0) + limit : null,
            total
        };
    }
}
