// <DOCUMENT filename="domain/handlers/GetAllExportJobsHandler.ts">
import { IQueryHandler } from "../../IQueryHandler";
import { GetAllExportJobsQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";
import { RedisManager } from "../../../caching/RedisManager";

export class GetAllExportJobsHandler implements IQueryHandler {
    private mainProcess: MainProcess;
    private redis: RedisManager;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
        this.redis = RedisManager.getInstance();
    }

    public async execute(query: GetAllExportJobsQuery, context: any, options: any): Promise<any> {
        const { filter, sort } = query;
        const { cursor, limit } = options.params || {};

        const finalLimit = limit !== undefined ? limit : 20;

        const Model = this.mainProcess.models.ExportJobModel;

        if (!Model) {
            throw new Error("ExportJobModel not initialized");
        }

        const selectFields = {
            jobId: 1,
            userId: 1,
            merchantId: 1,
            exportType: 1,
            status: 1,
            progress: 1,
            fileUrl: 1,
            error: 1,
            createdAt: 1,
            lastUpdatedAt: 1
        };

        let findQuery = Model.find(filter)
            .sort(sort)
            .select(selectFields)
            .limit(finalLimit);

        if (cursor && cursor > 0) {
            findQuery = findQuery.skip(cursor);
        }

        const [rawData, total] = await Promise.all([
            findQuery.lean().exec(),
            Model.countDocuments(filter)
        ]);

        const cleanupPromises = rawData
            .filter((job: any) => job.status === "PROCESSING")
            .map(async (job: any) => {
                try {
                    const redisStatus = await this.redis.getJobStatus(job.jobId);
                    if (!redisStatus || Object.keys(redisStatus).length === 0) {
                        try {
                            await Model.updateOne(
                                { jobId: job.jobId },
                                {
                                    status: "FAILED",
                                    progress: 100,
                                    error: "Job expired",
                                    lastUpdatedAt: new Date()
                                }
                            );
                            job.status = "FAILED";
                            job.error = "Job expired";
                            job.progress = 100;
                        } catch (dbErr: any) {
                            this.mainProcess.logger.warn(`Failed to update DB for stale job ${job.jobId}:`, dbErr.message);
                        }
                    }
                } catch (err: any) {
                    this.mainProcess.logger.warn(`Failed to check Redis for job ${job.jobId}:`, err.message);
                }
            });

        await Promise.all(cleanupPromises);

        const data = rawData.map((doc: any) => ({
            jobId: doc.jobId,
            userId: doc.userId,
            merchantId: doc.merchantId,
            exportType: doc.exportType,
            status: doc.status,
            progress: doc.progress,
            fileUrl: doc.fileUrl,
            error: doc.error,
            createdAt: doc.createdAt,
            lastUpdatedAt: doc.lastUpdatedAt
        }));

        return {
            data,
            nextCursor: Array.isArray(data) && data.length === finalLimit ? (cursor || 0) + finalLimit : null,
            total
        };
    }
}
