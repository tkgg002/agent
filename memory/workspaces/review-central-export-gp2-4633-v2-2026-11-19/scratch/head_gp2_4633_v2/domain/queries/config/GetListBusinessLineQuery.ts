import { IQuery } from "../../IQuery";

export class GetListBusinessLineQuery implements IQuery {
    public listBusinessLine: string[];

    public constructor(listBusinessLine: string[]) {
        this.listBusinessLine = listBusinessLine;
    }
}
