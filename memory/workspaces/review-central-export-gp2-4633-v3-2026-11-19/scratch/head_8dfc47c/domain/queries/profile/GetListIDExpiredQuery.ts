import { IQuery } from "../../IQuery";

export class GetListIDExpiredQuery implements IQuery {
    public listIds: string[];
    public filter: any;

    public constructor(params: string[] | { listIds: string[]; filter?: any }) {
        if (Array.isArray(params)) {
            this.listIds = params;
            this.filter = {};
        } else {
            this.listIds = params.listIds || [];
            this.filter = params.filter || {};
        }
    }
}
