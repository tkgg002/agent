import { IQuery } from "../../IQuery";


export class GetListMerchantByIdsQuery implements IQuery {
    public listId: string[];

    public constructor(listId: string[]) {
        this.listId = listId;
    }
}
