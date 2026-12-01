import { IQueryHandler } from "../../IQueryHandler";
import { GetAllIDExpiredNotificationLogExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllIDExpiredNotificationLogExportHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetAllIDExpiredNotificationLogExportQuery, context: any, options: any): Promise<any> {
        const { filter, sort } = query;
        const { cursor, limit } = options?.params || {};

        const logFilter = (filter as any)?.logFilter || {};
        const idExpiredFilter = (filter as any)?.idExpiredFilter || {};

        const NotificationModel = this.mainProcess.models.IDExpiredNotificationLogModel;
        const IDExpiredModel = this.mainProcess.models.IDExpiredModel;

        const requestID = context?.requestID;

        try {
            if (idExpiredFilter.phone) {
                const matchedIds = await IDExpiredModel.find({ phone: idExpiredFilter.phone }).select("_id").lean().exec();
                if (matchedIds.length === 0) {
                    return { data: [], nextCursor: null, total: 0 };
                }
                logFilter.idExpired = { $in: matchedIds.map((x: any) => x._id.toString()) };
            }

            let findQuery = NotificationModel.find(logFilter).sort(sort).limit(limit);

            if (cursor && cursor > 0) {
                findQuery = findQuery.skip(cursor);
            }

            const [rawData, total] = await Promise.all([
                findQuery.lean().exec(),
                cursor ? Promise.resolve(0) : NotificationModel.countDocuments(logFilter)
            ]);

            return {
                data: rawData || [],
                nextCursor: (rawData || []).length === limit ? (cursor || 0) + limit : null,
                total
            };
        } catch (error) {
            console.error("[Export Error] TraceID:", requestID, error);
            throw error;
        }
    }
}
