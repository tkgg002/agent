import { IQuery } from "../../IQuery";

export class GetListUnitByListIdQuery implements IQuery {
    public listId: string[];

    public constructor(listId: string[]) {
        this.listId = listId;
    }
}
