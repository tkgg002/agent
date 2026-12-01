import { IQueryHandler } from "../../IQueryHandler";
import { GetAllPartnerDisbursementTransExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";
import { DisbursementItemMapper } from "../../queries/trans-his/disbursement-item.mapper";
import {
  IDisbursementBill,
  IDisbursementExportItem,
  IDisbursementExportPage,
  IDisbursementTransDocument,
  IDisbursementTransPage
} from "../../queries/trans-his/disbursement.contracts";
import { DISBURSEMENT_BILL_FIELDS } from "../../queries/trans-his/partner-disbursement-trans.defined";

const NOT_COUNTED = 0;

export class GetAllPartnerDisbursementTransExportHandler implements IQueryHandler {
  private mainProcess: MainProcess;

  public constructor(mainProcess: MainProcess) {
    this.mainProcess = mainProcess;
  }

  public async execute(
    query: GetAllPartnerDisbursementTransExportQuery,
    context: any,
    options: any
  ): Promise<IDisbursementExportPage> {
    const { criteria, transactionType } = query;
    const { cursor, limit } = options?.params || {};
    const Model = this.mainProcess.models.PartnerDisbursementTransPgModel;

    const [page, total]: [IDisbursementTransPage, number] = await Promise.all([
      Model.getPage(criteria, cursor, limit),
      cursor || transactionType ? Promise.resolve(NOT_COUNTED) : Model.countDocuments(criteria)
    ]);

    const billsByKey = await this.findBillsByKey(page.data);
    const items = this.toItems(page.data, billsByKey, transactionType);
    const result: IDisbursementExportPage = { data: items, nextCursor: page.nextCursor };
    if (!transactionType) {
      result.total = total;
    }
    return result;
  }

  private async findBillsByKey(transList: IDisbursementTransDocument[]): Promise<Map<string, IDisbursementBill>> {
    const billKeys = new Set<string>();
    for (const trans of transList) {
      const billKey = DisbursementItemMapper.toBillKey(trans.info?.billId);
      if (billKey !== null) {
        billKeys.add(billKey);
      }
    }
    if (billKeys.size === 0) {
      return new Map();
    }
    const billIds = [...billKeys].map(Number);
    const query = this.mainProcess.models.PaymentBillModel.find({ _id: { $in: billIds } });
    const bills: IDisbursementBill[] = (await query.select(DISBURSEMENT_BILL_FIELDS).lean().exec()) || [];
    return new Map(bills.map(bill => [String(bill._id), bill]));
  }

  private toItems(
    transList: IDisbursementTransDocument[],
    billsByKey: Map<string, IDisbursementBill>,
    transactionType?: string
  ): IDisbursementExportItem[] {
    const items = transList.map(trans => {
      const billKey = DisbursementItemMapper.toBillKey(trans.info?.billId);
      const bill = billKey === null ? undefined : billsByKey.get(billKey);
      return DisbursementItemMapper.toItem(trans, bill);
    });
    return items.filter(item => DisbursementItemMapper.matchesTransactionType(item, transactionType));
  }
}
