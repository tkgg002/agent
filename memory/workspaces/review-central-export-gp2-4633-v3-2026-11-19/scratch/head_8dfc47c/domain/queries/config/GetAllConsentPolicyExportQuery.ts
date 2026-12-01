import { IQuery } from "../../IQuery";

export class GetAllConsentPolicyExportQuery implements IQuery {
    public filter: any;
    public sort: object;

    public constructor(filter: any, sort: object = { createdAt: -1, _id: -1 }) {
        this.filter = filter;
        this.sort = sort;
    }
}
