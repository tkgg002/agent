import { Types } from "mongoose";
import { IQueryHandler } from "../../IQueryHandler";
import { GetListIDExpiredQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetListIDExpiredHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetListIDExpiredQuery, context: any, options: any): Promise<any> {
        const { listIds, filter = {} } = query;

        const IDExpiredModel = this.mainProcess.models.IDExpiredModel;

        const idsToFetch = Array.isArray(listIds) ? listIds : [];

        const validObjectIds = [...new Set(idsToFetch)]
            .filter(id => Types.ObjectId.isValid(id))
            .map(id => new Types.ObjectId(id));

        if (validObjectIds.length === 0) {
            return [];
        }

        const queryObj: any = { _id: { $in: validObjectIds } };
        if (Object.keys(filter).length > 0) {
            Object.assign(queryObj, filter);
        }

        const records = await IDExpiredModel.find(queryObj).lean().exec();

        return records;
    }
}
