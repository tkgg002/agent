// domain/handlers/GetAllTransHisExportHandler.ts
import * as _ from "lodash";
import { IQueryHandler } from "../../IQueryHandler";
import { GetAllTransHisExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllTransHisExportHandler implements IQueryHandler {
  private mainProcess: MainProcess;

  public constructor(mainProcess: MainProcess) {
    this.mainProcess = mainProcess;
  }

  public async execute(query: GetAllTransHisExportQuery, context: any, options: any): Promise<any> {

    const { filter, sort, select } = query;
    const { cursor, limit } = options?.params || {};

    const Model = this.mainProcess.models.TransHisModel;

    // _id breaks the ties of the sort key: the skip window of the next chunk neither repeats nor loses a row
    const sortKey = Object.keys(sort || {})[0];
    const sortWithTieBreaker = sort && !("_id" in sort)
      ? { ...sort, _id: (sort as any)[sortKey] === 1 ? 1 : -1 }
      : sort;

    // allowDiskUse: a sort by value / status past the 100MB in-memory limit of MongoDB spills to disk instead of failing the job
    let findQuery = Model.find(filter)
      .sort(sortWithTieBreaker)
      .select(select)
      .limit(limit)
      .allowDiskUse(true);

    if (cursor && cursor > 0) {
      findQuery = findQuery.skip(cursor);
    }

    const [rawData, total] = await Promise.all([
      findQuery.lean().exec(),
      cursor ? Promise.resolve(0) : Model.countDocuments(filter)
    ]);

    const data = rawData.map((doc: any) => ({
      ...doc,

      phoneSender: _.get(doc, "sender.fullName") || "",
      phoneReceiver: _.get(doc, "receiver.fullName") || "",
      bankConnector: _.get(doc, "info.bankConnector") || "",
      sourceOfFundCode: _.get(doc, "info.sourceOfFund.code") || "",
      sourceOfFundName: _.get(doc, "info.sourceOfFund.name") || "",
      transAmount: _.get(doc, "info.transAmount"),
      fee: _.get(doc, "info.fee"),
      productInvestTypeName: _.get(doc, "info.productInvestTypeName") || ""
    }));

    return {
      data,
      nextCursor: Array.isArray(data) && data.length === limit ? (cursor || 0) + limit : null,
      total
    };
  }
}
