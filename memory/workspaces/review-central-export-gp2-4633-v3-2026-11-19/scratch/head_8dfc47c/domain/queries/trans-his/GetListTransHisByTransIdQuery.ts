// domain/queries/TransHisQuery.ts
import { IQuery } from "../../IQuery";

export class GetListTransHisByTransIdQuery implements IQuery {
  public listTransId: string[];

  public constructor(listTransId: string[]) {
    this.listTransId = listTransId;
  }
}
