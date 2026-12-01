// domain/handlers/GetAllRefundRequestExportHandler.ts
import * as _ from "lodash";
import { IQueryHandler } from "../../IQueryHandler";
import { GetAllRefundRequestExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllRefundRequestExportHandler implements IQueryHandler {
  private mainProcess: MainProcess;

  public constructor(mainProcess: MainProcess) {
    this.mainProcess = mainProcess;
  }

  public async execute(query: GetAllRefundRequestExportQuery, context: any, options: any): Promise<any> {

    const { filter, sort } = query;
    const { cursor, limit } = options.params || {};

    const Model = this.mainProcess.models.RefundRequestModel;

    const selectFields = {
      "_id": 1,
      "tranHisId": 1,
      "paymentId": 1,
      "orderId": 1,
      "merchantTransId": 1,
      "paidAmount": 1,
      "refundAmount": 1,
      "state": 1,
      "processState": 1,
      "bankConnector": 1,
      "partnerCode": 1,
      "refundTargetSource": 1,
      "merchantInfo.merchantEmail": 1,
      "createdAt": 1,
      "lastUpdatedAt": 1
    };

    let findQuery = Model.find(filter)
      .sort(sort)
      .select(selectFields)
      .limit(limit);

    if (cursor && cursor > 0) {
      findQuery = findQuery.skip(cursor);
    }
    const [rawData, total] = await Promise.all([
      findQuery.lean().exec(),
      cursor ? Promise.resolve(0) : Model.countDocuments(filter)
    ]);

    const data = rawData.map((doc: any) => ({
      _id: doc._id,
      tranHisId: doc.tranHisId,
      paymentId: doc.paymentId,
      orderId: doc.orderId,
      merchantTransId: doc.merchantTransId,
      paidAmount: doc.paidAmount,
      refundAmount: doc.refundAmount,
      state: doc.state,
      processState: doc.processState,
      bankConnector: doc.bankConnector,
      partnerCode: doc.partnerCode,
      refundTargetSource: doc.refundTargetSource,
      merchantInfoEmail: _.get(doc, "merchantInfo.merchantEmail") || "",
      createdAt: doc.createdAt,
      lastUpdatedAt: doc.lastUpdatedAt
    }));

    return {
      data,
      nextCursor: Array.isArray(data) && data.length === limit ? (cursor || 0) + limit : null,
      total
    };
  }
}
