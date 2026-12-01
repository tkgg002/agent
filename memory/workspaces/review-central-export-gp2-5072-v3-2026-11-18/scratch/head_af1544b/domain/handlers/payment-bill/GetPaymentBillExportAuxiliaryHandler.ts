import * as _ from "lodash";
import { IQueryHandler } from "../../IQueryHandler";
import { GetPaymentBillExportAuxiliaryQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

/** Default cap of the merchantTransId lookup, same as the order lookup of the list API */
export const DEFAULT_BILL_LOOKUP_LIMIT = 1000;

/** Reads PaymentBillModel only. No import from the logics layer: the caller decides what to do with the orders. */
export class GetPaymentBillExportAuxiliaryHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetPaymentBillExportAuxiliaryQuery, _context: any, _options: any): Promise<{ data: any[] }> {
        const Bill = this.mainProcess.models.PaymentBillModel;

        const merchantTransId = query.merchantTransId?.trim();
        if (merchantTransId) {
            const cap = query.limit || DEFAULT_BILL_LOOKUP_LIMIT;
            const matched = await Bill.find({ merchantTransId: { $regex: _.escapeRegExp(merchantTransId), $options: "i" } })
                .select({ _id: 1 })
                .limit(cap)
                .lean()
                .exec();
            if ((matched || []).length >= cap) {
                this.mainProcess.logger?.warn(
                    `[GetPaymentBillExportAuxiliary] merchantTransId "${merchantTransId}" matches at least ${cap} orders: only the first ${cap} are used`
                );
            }
            return { data: matched || [] };
        }

        const transactionType = query.transactionType?.trim();
        if (transactionType) {
            const cap = query.limit || DEFAULT_BILL_LOOKUP_LIMIT;
            const filter: Record<string, any> = { "embedData.transactionType": transactionType };
            // An order is created before its transaction: only the upper bound of the export range can bound the orders
            if (query.createdTo) { filter.createdAt = { $lte: query.createdTo }; }
            const matched = await Bill.find(filter).select({ _id: 1 }).limit(cap).lean().exec();
            if ((matched || []).length >= cap) {
                this.mainProcess.logger?.warn(
                    `[GetPaymentBillExportAuxiliary] transactionType "${transactionType}" matches at least ${cap} orders: only the first ${cap} are used`
                );
            }
            return { data: matched || [] };
        }

        if (!query.billIds.length) {
            return { data: [] };
        }
        const bills = await Bill.find({ _id: { $in: query.billIds } })
            .select({
                "_id": 1,
                "merchantTransId": 1,
                "embedData.transactionType": 1,
                "merchantInfo.email": 1,
                "transactionParties.payer": 1,
                "transactionParties.payee.bankAccountNumber": 1
            })
            .lean()
            .exec();
        return { data: bills || [] };
    }
}
