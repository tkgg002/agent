// domain/queries/PaymentHistoryQuery.ts
import { IQuery } from "../../IQuery";

export class GetAllPaymentHistoryExportQuery implements IQuery {
  public filter: any;
  public sort: object;
  public select: object;

  public constructor(filter: any, sort: object = { createdAt: -1 }, select: object = {}) {
    this.filter = filter;
    this.sort = sort;
    this.select = select;
  }
}
