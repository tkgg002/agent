// Postgres twin of GetAllTransHisExportHandler (TRANS_HIS_EXPORT_SOURCE=postgres): same answer, the cursor is a keyset text.
import * as _ from "lodash";
import { IQueryHandler } from "../../IQueryHandler";
import { GetAllTransHisExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllTransHisExportPgHandler implements IQueryHandler {
  private mainProcess: MainProcess;

  public constructor(mainProcess: MainProcess) {
    this.mainProcess = mainProcess;
  }

  public async execute(query: GetAllTransHisExportQuery, context: any, options: any): Promise<any> {

    const { filter, sort, select } = query;
    const { cursor, limit } = options?.params || {};

    const Model = this.mainProcess.models.TransHisPgModel;

    const [page, total] = await Promise.all([
      Model.getPage(filter, sort, select, cursor, limit),
      cursor ? Promise.resolve(0) : Model.countDocuments(filter)
    ]);

    const data = page.data.map((doc: any) => ({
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
      nextCursor: page.nextCursor,
      total
    };
  }
}
