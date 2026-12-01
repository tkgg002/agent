import { IQuery } from "../../IQuery";

export class GetListCategoryByIdsQuery implements IQuery {
    public listIdRef: string[];

    public constructor(listIdRef: string[]) {
        this.listIdRef = listIdRef;
    }
}
