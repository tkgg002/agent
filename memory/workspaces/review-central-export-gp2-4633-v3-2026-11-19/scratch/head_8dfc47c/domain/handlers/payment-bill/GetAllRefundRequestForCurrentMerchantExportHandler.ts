// <DOCUMENT filename="domain/handlers/GetAllRefundRequestForCurrentMerchantExportHandler.ts">
import * as _ from "lodash";
import { IQueryHandler } from "../../IQueryHandler";
import { GetAllRefundRequestForCurrentMerchantExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllRefundRequestForCurrentMerchantExportHandler implements IQueryHandler {
  private mainProcess: MainProcess;

  public constructor(mainProcess: MainProcess) {
    this.mainProcess = mainProcess;
  }

  public async execute(query: GetAllRefundRequestForCurrentMerchantExportQuery, context: any, options: any): Promise<any> {
    const { filter, sort } = query;
    const { cursor, limit } = options.params || {};

    const Model = this.mainProcess.models.RefundRequestModel;

    const selectFields = {
      "id": 1,
      "orderId": 1,
      "paymentId": 1,
      "tranHisId": 1,
      "paidAmount": 1,
      "refundAmount": 1,
      "state": 1,
      "lastUpdatedAt": 1,
      "merchantInfo.merchantEmail": 1,
      "createdAt": 1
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
      ...doc,
      merchantAccount: _.get(doc, "merchantInfo.merchantEmail") || ""
    }));

    const nextCursor = Array.isArray(data) && data.length === limit ? (cursor || 0) + limit : null;

    return {
      data,
      nextCursor,
      total
    };
  }
}
