// <DOCUMENT filename="domain/handlers/payment-bill/GetAllCollectionDisbursementOrdersExportHandler.ts">
import * as _ from "lodash";
import { IQueryHandler } from "../../IQueryHandler";
import { GetAllCollectionDisbursementOrdersExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllCollectionDisbursementOrdersExportHandler implements IQueryHandler {
  private mainProcess: MainProcess;

  public constructor(mainProcess: MainProcess) {
    this.mainProcess = mainProcess;
  }

  public async execute(query: GetAllCollectionDisbursementOrdersExportQuery, context: any, options: any): Promise<any> {
    const { filter, sort } = query;
    const { cursor, limit = 5000 } = options?.params || {};

    const Model = this.mainProcess.models.PaymentBillModel;
    const DocumentModel = this.mainProcess.models.PaymentBillDocumentModel;

    const selectFields = {
      "_id": 1,
      "merchantInfo.email": 1,
      "merchantTransId": 1,
      "orderId": 1,
      "amount": 1,
      "paidAmount": 1,
      "currency": 1,
      "state": 1,
      "createdAt": 1,
      "lastUpdatedAt": 1,
      "transactionParties": 1,
      "serviceCode": 1,
      "extraInfo": 1,
      "embedData": 1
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

    const billIds = (rawData || [])
      .map((doc: any) => (doc?._id !== undefined && doc?._id !== null ? String(doc._id) : null))
      .filter((id: string | null): id is string => Boolean(id));

    const docFlagSet = new Set<string>();
    if (billIds.length > 0 && DocumentModel && typeof DocumentModel.aggregateInvoiceFlagsByBillIds === "function") {
      try {
        const grouped = await DocumentModel.aggregateInvoiceFlagsByBillIds(billIds);
        for (const group of grouped || []) {
          const sources: string[] = group?.sources || [];
          if (sources.includes("SYNC") || sources.includes("UPLOAD")) {
            docFlagSet.add(String(group._id));
          }
        }
      } catch (err) {
        if (this.mainProcess.logger) {
          this.mainProcess.logger.warn(
            `[GetAllCollectionDisbursementOrdersExportHandler] aggregateInvoiceFlagsByBillIds failed: ${JSON.stringify(err)}`
          );
        }
      }
    }

    const data = (rawData || []).map((doc: any) => {
      const embedded = ((doc?.embedData as any)?.uploaded?.length ?? 0) > 0;
      const hasDocInCollection = doc?._id !== undefined && doc?._id !== null
        ? docFlagSet.has(String(doc._id))
        : false;
      const hasDocument = hasDocInCollection || embedded;

      return {
        _id: doc._id,
        merchantInfoEmail: _.get(doc, "merchantInfo.email") || "",
        merchantTransId: doc.merchantTransId,
        orderId: doc.merchantTransId ? doc.merchantTransId : doc.orderId,
        amount: doc.amount,
        paidAmount: doc.paidAmount,
        currency: doc.currency,
        state: doc.state,
        createdAt: doc.createdAt,
        lastUpdatedAt: doc.lastUpdatedAt,
        transactionParties: doc.transactionParties,
        serviceCode: doc.serviceCode,
        extraInfo: doc.extraInfo,
        hasDocument,
        invoiceDocument: { hasDocument }
      };
    });

    return {
      data,
      nextCursor: Array.isArray(data) && data.length === limit ? (cursor || 0) + limit : null,
      total
    };
  }
}
