// <DOCUMENT filename="domain/handlers/GetAllPaymentBillExportHandler.ts">
import * as _ from "lodash";
import { IQueryHandler } from "../../IQueryHandler";
import { GetAllPaymentBillForCurrentMerchantExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllPaymentBillForCurrentMerchantExportHandler implements IQueryHandler {
  private mainProcess: MainProcess;

  public constructor(mainProcess: MainProcess) {
    this.mainProcess = mainProcess;
  }

  public async execute(query: GetAllPaymentBillForCurrentMerchantExportQuery, context: any, options: any): Promise<any> {
    const { filter, sort } = query;
    const { cursor, limit } = options.params || {};

    const Model = this.mainProcess.models.PaymentBillModel;

    const selectFields = {
      "_id": 1,
      "merchantInfo.email": 1,
      "merchantTransId": 1,
      "orderId": 1,
      "amount": 1,
      "paidAmount": 1,
      "refundedAmount": 1,
      "orderInfo": 1,
      "payItemOrderId": 1,
      "channelID": 1,
      "apiType": 1,
      "currency": 1,
      "state": 1,
      "createdAt": 1,
      "lastUpdatedAt": 1,
      "payments": 1,
      "extraInfo": 1,
      "createdByUser": 1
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
      merchantInfoEmail: _.get(doc, "merchantInfo.email") || "",
      merchantTransId: doc.merchantTransId,
      orderId: doc.orderId,
      amount: doc.amount,
      paidAmount: doc.paidAmount,
      refundedAmount: doc.refundedAmount,
      orderInfo: doc.orderInfo,
      payItemOrderId: doc.payItemOrderId,
      channelID: doc.channelID,
      apiType: doc.apiType,
      currency: doc.currency,
      state: doc.state,
      createdAt: doc.createdAt,
      lastUpdatedAt: doc.lastUpdatedAt,
      payments: doc.payments,
      extraInfo: doc.extraInfo,
      createdByUser: doc.createdByUser
    }));

    return {
      data,
      nextCursor: Array.isArray(data) && data.length === limit ? (cursor || 0) + limit : null,
      total
    };
  }
}
