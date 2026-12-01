import { IQuery } from "../../IQuery";

export interface IDisbursementCriteria {
  dateFr: Date;
  dateTo: Date;
  transId?: string;
  statuses?: string[];
  serviceCode?: string;
  merchantTransIdPattern?: string;
  billId?: string;
  channelId?: string;
  connectorCode?: string;
  senderPartyType?: string;
  payerMerchantIds?: string[];
  merchantInfoIds?: string[];
}

export class GetAllPartnerDisbursementTransExportQuery implements IQuery {
  public readonly criteria: IDisbursementCriteria;
  public readonly transactionType?: string;

  public constructor(criteria: IDisbursementCriteria, transactionType?: string) {
    this.criteria = criteria;
    this.transactionType = transactionType;
  }
}
