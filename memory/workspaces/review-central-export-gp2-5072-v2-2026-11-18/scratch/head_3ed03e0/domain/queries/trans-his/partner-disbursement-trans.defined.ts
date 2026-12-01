// eslint-disable-next-line no-shadow
export enum PayerType {
  Merchant = "MERCHANT",
  User = "USER"
}

export const DISBURSEMENT_CD_FLOW = "DISBURSEMENT";

export const BANK_TRANSFER_CHANNEL = "BANK_TRANSFER";

export const SENDER_PARTY_TYPE_BY_PAYER_TYPE: Readonly<Record<PayerType, string>> = {
  [PayerType.Merchant]: "MERCHANT",
  [PayerType.User]: "WALLET_USER"
};

export const DISBURSEMENT_BILL_FIELDS = {
  "_id": 1,
  "merchantTransId": 1,
  "merchantInfo.email": 1,
  "transactionParties.payer": 1,
  "transactionParties.payee.bankAccountNumber": 1,
  "embedData.transactionType": 1
} as const;
