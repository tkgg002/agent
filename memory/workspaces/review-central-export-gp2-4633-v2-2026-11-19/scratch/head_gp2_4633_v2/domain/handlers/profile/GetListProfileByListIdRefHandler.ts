import { IQueryHandler } from "../../IQueryHandler";
import { GetListProfileByListIdRefQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetListProfileByListIdRefHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetListProfileByListIdRefQuery, context: any, options: any): Promise<any> {
        const { listIdRef } = query;

        const profileModel = this.mainProcess.models.ProfileModel;

        const selectFields = {
            _id: 0,
            idRef: 1,
            firstName: 1,
            lastName: 1,
            gender: 1,
            identification: 1,
            portrait: 1,
            reasonNoted: 1,
            status: 1,
            faceMatching: 1,
            blackList: 1,
            riskType: 1,
            violationType: 1,
            createdBy: 1,
            lastUpdatedBy: 1,
            createdAt: 1,
            updatedAt: 1
        };

        const filter = { idRef: { $in: listIdRef } };

        const rawData = await profileModel.find(filter)
            .select(selectFields)
            .lean()
            .exec();

        return {
            data: rawData
        };
    }
}
