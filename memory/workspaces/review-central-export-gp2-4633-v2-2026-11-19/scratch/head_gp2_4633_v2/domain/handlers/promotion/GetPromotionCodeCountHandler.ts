import { IQueryHandler } from "../../IQueryHandler";
import { GetPromotionCodeCountQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";
import DbConnectorFactory, { DbType } from "../../../dbHandler/DbConnectorFactory";

export class GetPromotionCodeCountHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetPromotionCodeCountQuery, context: any): Promise<any[]> {
        const { subCollections } = query;
        const logger = context.broker?.logger || console;

        if (!subCollections || subCollections.length === 0) {
            return [];
        }
        const distinctCollections = [...new Set(subCollections)];

        try {
            const dbFactory = DbConnectorFactory.getInstance(logger);
            const dbConnection = await dbFactory.getConnection("promotion");

            if (!dbConnection || dbConnection.type !== DbType.MONGODB || !dbConnection.mongooseConn) {
                logger.error("Promotion MongoDB connection not found or invalid.");
                return [];
            }

            const nativeDb = dbConnection.mongooseConn.db;
            const results: any[] = [];
            const batchSize = 5;

            for (let i = 0; i < distinctCollections.length; i += batchSize) {
                const batch = distinctCollections.slice(i, i + batchSize);
                const batchPromises = batch.map(async collectionName => {
                    try {
                        const collection = nativeDb.collection(collectionName);
                        const count = await collection.countDocuments({});

                        return {
                            subCollection: collectionName,
                            count: count || 0
                        };
                    } catch (err) {
                        logger.error(`Error counting collection ${collectionName}:`, err);
                        return {
                            subCollection: collectionName,
                            count: 0
                        };
                    }
                });

                const batchResults = await Promise.all(batchPromises);
                results.push(...batchResults);
            }

            return results;

        } catch (error) {
            logger.error("Error in GetPromotionCodeCountHandler:", error);
            return [];
        }
    }
}
