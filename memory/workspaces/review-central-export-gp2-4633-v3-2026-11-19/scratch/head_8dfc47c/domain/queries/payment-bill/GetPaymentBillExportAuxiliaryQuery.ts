import { IQuery } from "../../IQuery";

/**
 * Original orders (payment-bills) an export needs next to its primary rows. Immutable, read only:
 * - merchantTransId: pre-filter, the orders whose merchantTransId contains the text (only `_id`, at most `limit`);
 * - billIds: per-chunk enrichment, merchantTransId, embedData.transactionType, merchantInfo.email and transactionParties of these orders.
 */
export class GetPaymentBillExportAuxiliaryQuery implements IQuery {
    public readonly merchantTransId?: string;
    public readonly billIds: (string | number)[];
    public readonly limit?: number;

    public constructor(params: { merchantTransId?: string; billIds?: (string | number)[]; limit?: number }) {
        this.merchantTransId = params.merchantTransId;
        this.billIds = params.billIds || [];
        this.limit = params.limit;
    }
}
