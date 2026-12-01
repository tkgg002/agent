// domain/queries/RefundRequestQuery.ts
import { IQuery } from "../../IQuery";

export class GetAllRefundRequestForCurrentMerchantExportQuery implements IQuery {
  public filter: any;
  public sort: object;

  public constructor(filter: any, sort: object = { createdAt: -1 }) {
    this.filter = filter;
    this.sort = sort;
  }
}
