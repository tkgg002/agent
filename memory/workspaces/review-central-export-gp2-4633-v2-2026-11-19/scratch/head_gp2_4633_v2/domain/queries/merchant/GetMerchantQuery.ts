import { IQuery } from "../../IQuery";

export class GetMerchantQuery implements IQuery {
    public filter: any;

    public constructor(filter: any) {
        this.filter = filter;
    }
}
