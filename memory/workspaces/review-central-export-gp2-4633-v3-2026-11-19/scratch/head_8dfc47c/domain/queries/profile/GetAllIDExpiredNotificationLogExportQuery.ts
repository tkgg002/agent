import { IQuery } from "../../IQuery";

export class GetAllIDExpiredNotificationLogExportQuery implements IQuery {
    public readonly filter: object;
    public readonly sort: object;

    constructor(filter: object, sort: object) {
        this.filter = filter;
        this.sort = sort;
    }
}
