import { IQueryHandler } from "../../IQueryHandler";
import { GetAllMerchantExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllMerchantExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllMerchantExportQuery, context: any, options: any): Promise<any> {
        const { filter, sort } = query;
        const { cursor, limit } = options?.params || {};

        const Model = this.mainProcess.models.MerchantModel;

        const selectFields = {
            _id: 1,
            merchantCode: 1,
            taxCode: 1,
            merchantEmail: 1,
            name: 1,
            merchantPhone: 1,
            userMobileRef: 1,
            merchantType: 1,
            address: 1,
            isActive: 1,
            createdBy: 1,
            createdAt: 1,
            activeAt: 1,
            platformClient: 1,
            platformMerchantId: 1,
            businessType: 1,
            businessLine: 1,
            merchantRegistrationId: 1,
            identityType: 1,
            identityNumber: 1,
            identityName: 1,
            identityDob: 1,
            masterMerchantId: 1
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
