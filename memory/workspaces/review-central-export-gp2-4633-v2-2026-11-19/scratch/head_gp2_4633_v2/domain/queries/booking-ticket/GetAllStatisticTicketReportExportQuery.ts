import { IQuery } from "../../IQuery";

export class GetAllStatisticTicketReportExportQuery implements IQuery {
    public pipeline: any;

    public constructor(pipeline: any) {
        this.pipeline = pipeline;
    }
}
