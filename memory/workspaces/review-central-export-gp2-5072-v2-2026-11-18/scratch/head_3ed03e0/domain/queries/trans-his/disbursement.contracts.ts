import { PayerType } from "./partner-disbursement-trans.defined";

export interface IDisbursementTransInfo {
  billId?: unknown;
  connector?: string;
  bankConnector?: string;
  merchantTransId?: string;
  target?: { credit?: unknown };
}

export interface IDisbursementReceiver {
  bankCode?: string;
  bankAccountNo?: string;
}

export interface IDisbursementTransDocument {
  _id: string;
  transId?: string;
  createdAt?: Date | string;
  status?: string;
  value?: unknown;
  serviceCode?: string;
  channelId?: string;
  info?: IDisbursementTransInfo;
  receiver?: IDisbursementReceiver;
}

export interface IBillPayer {
  merchantCode?: string;
  merchantName?: string;
  userId?: string;
  userName?: string;
  name?: string;
}

export interface IBillPayee {
  bankAccountNumber?: string;
}

export interface IDisbursementBill {
  _id: number;
  merchantTransId?: string;
  merchantInfo?: { email?: string };
  transactionParties?: { payer?: IBillPayer; payee?: IBillPayee };
  embedData?: { transactionType?: string };
}

export interface IDisbursementPayer {
  type: PayerType | null;
  code: string | null;
  name: string | null;
}

export interface IDisbursementExportItem {
  _id: string;
  transId?: string;
  createdAt?: Date | string;
  status?: string;
  value?: unknown;
  merchantTransId: string | null;
  merchantEmail: string | null;
  payer: IDisbursementPayer;
  serviceCode: string | null;
  channelId: string | null;
  connector: string | null;
  transactionType: string | null;
}

export interface IDisbursementTransPage {
  data: IDisbursementTransDocument[];
  nextCursor: string | null;
}

export interface IDisbursementExportPage {
  data: IDisbursementExportItem[];
  nextCursor: string | null;
  total?: number;
}
