import { IQuery } from "../../IQuery";

export class GetListProfileByListIdRefQuery implements IQuery {
    public listIdRef: string[];

    public constructor(listIdRef: string[]) {
        this.listIdRef = listIdRef;
    }
}
