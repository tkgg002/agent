import { IQueryHandler } from "../../IQueryHandler";
import { GetAllCampaignExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllCampaignExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllCampaignExportQuery, context: any, options: any): Promise<any> {
        const { filter, sort } = query;
        const { cursor, limit } = options?.params || {};

        const Model = this.mainProcess.models.CampaignModel;

        const selectFields = {
            _id: 1,
            campaignCode: 1,
            campaignName: 1,
            available: 1,
            validStartDate: 1,
            validEndDate: 1,
            campaignConfig: 1,
            serviceApplicablePayment: 1,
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
