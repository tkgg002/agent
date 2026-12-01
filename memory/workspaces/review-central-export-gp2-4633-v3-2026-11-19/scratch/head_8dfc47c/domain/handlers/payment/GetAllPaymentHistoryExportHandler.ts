// domain/handlers/GetAllPaymentHistoryExportHandler.ts
import * as _ from "lodash";
import { IQueryHandler } from "../../IQueryHandler";
import { GetAllPaymentHistoryExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllPaymentHistoryExportHandler implements IQueryHandler {
  private mainProcess: MainProcess;

  public constructor(mainProcess: MainProcess) {
    this.mainProcess = mainProcess;
  }

  public async execute(query: GetAllPaymentHistoryExportQuery, context: any, options: any): Promise<any> {

    const { filter, sort, select } = query;
    const { cursor, limit } = options.params || {};

    const Model = this.mainProcess.models.PaymentModel;

    let findQuery = Model.find(filter)
      .sort(sort)
      .select(select)
      .limit(limit);

    if (cursor && cursor > 0) {
      findQuery = findQuery.skip(cursor);
    }

    const [rawData, total] = await Promise.all([
      findQuery.lean().exec(),
      cursor ? Promise.resolve(0) : Model.countDocuments(filter)
    ]);

    const data = rawData.map((doc: any) => ({
      ...doc,
      accountMerchant: _.get(doc, "merchant.email") || "",
      bankName: _.get(doc, "instrument.issuer.bankName") || "",
      accountNumber: _.get(doc, "instrument.accountNumber") || "",
      transferNote: _.get(doc, "extraInfo.bankTransfer.remark") || "",
      billAmount: _.get(doc, "extraInfo.billAmount") || 0,
      walletPhone: _.get(doc, "ewalletInfo.ownerPhone") || "",

      bankTransferNumber: _.get(doc, "extraInfo.bankTransfer.accountNumber") || "",
      bankTransferName: _.get(doc, "extraInfo.bankTransfer.bankName") || "",
      transactionParties: doc.transactionParties
    }));

    return {
      data,
      nextCursor: Array.isArray(data) && data.length === limit ? (cursor || 0) + limit : null,
      total
    };
  }
}
