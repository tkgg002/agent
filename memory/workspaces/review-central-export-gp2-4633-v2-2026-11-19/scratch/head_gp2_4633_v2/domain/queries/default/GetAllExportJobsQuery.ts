// <DOCUMENT filename="domain/queries/ExportJobQuery.ts">
import { IQuery } from "../../IQuery";

export class GetAllExportJobsQuery implements IQuery {
    public filter: any;
    public sort: any;

    public constructor(
        userId?: string,
        merchantId?: string,
        exportType?: string
    ) {
        this.filter = {};

        if (userId) { this.filter.userId = userId; }
        if (merchantId) { this.filter.merchantId = merchantId; }
        if (exportType) { this.filter.exportType = exportType; }

        this.sort = { createdAt: -1 };
    }
}
