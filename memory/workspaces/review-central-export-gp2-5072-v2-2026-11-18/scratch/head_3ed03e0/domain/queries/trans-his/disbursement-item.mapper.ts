import { BANK_TRANSFER_CHANNEL, PayerType } from "./partner-disbursement-trans.defined";
import {
  IBillPayee,
  IBillPayer,
  IDisbursementBill,
  IDisbursementExportItem,
  IDisbursementPayer,
  IDisbursementTransDocument
} from "./disbursement.contracts";

const NO_PAYER: IDisbursementPayer = { type: null, code: null, name: null };

const isBlankValue = (value: unknown): boolean => value === undefined || value === null || value === "";

const pickFirstPresent = (...values: unknown[]): string | null => {
  const found = values.find(value => !isBlankValue(value));
  return found === undefined ? null : String(found);
};

const toPayer = (payer?: IBillPayer): IDisbursementPayer => {
  if (payer?.merchantCode) {
    const name = pickFirstPresent(payer.merchantName, payer.name);
    return { type: PayerType.Merchant, code: payer.merchantCode, name };
  }
  if (payer?.userId) {
    const name = pickFirstPresent(payer.userName, payer.name);
    return { type: PayerType.User, code: payer.userId, name };
  }
  return NO_PAYER;
};

const toMerchantTransId = (trans: IDisbursementTransDocument, bill?: IDisbursementBill): string | null => {
  const billMerchantTransId = bill?.merchantTransId;
  if (billMerchantTransId !== undefined && billMerchantTransId !== null) {
    return billMerchantTransId;
  }
  return trans.info?.merchantTransId ?? null;
};

const hasBankDestination = (trans: IDisbursementTransDocument, payee?: IBillPayee): boolean => {
  const isBankChannel = trans.channelId === BANK_TRANSFER_CHANNEL;
  const bankAccount = pickFirstPresent(
    payee?.bankAccountNumber,
    trans.receiver?.bankCode,
    trans.receiver?.bankAccountNo,
    trans.info?.target?.credit
  );
  return isBankChannel || bankAccount !== null;
};

const resolveConnector = (trans: IDisbursementTransDocument, payee?: IBillPayee): string | null => {
  if (!hasBankDestination(trans, payee)) {
    return null;
  }
  return pickFirstPresent(trans.info?.connector, trans.info?.bankConnector);
};

export class DisbursementItemMapper {
  public static toBillKey(billId: unknown): string | null {
    if (isBlankValue(billId)) {
      return null;
    }
    const billNumber = Number(String(billId));
    return Number.isFinite(billNumber) ? String(billNumber) : null;
  }

  public static toItem(trans: IDisbursementTransDocument, bill?: IDisbursementBill): IDisbursementExportItem {
    const parties = bill?.transactionParties;
    return {
      _id: trans._id,
      transId: trans.transId,
      createdAt: trans.createdAt,
      status: trans.status,
      value: trans.value,
      merchantTransId: toMerchantTransId(trans, bill),
      merchantEmail: bill?.merchantInfo?.email ?? null,
      payer: toPayer(parties?.payer),
      serviceCode: trans.serviceCode ?? null,
      channelId: trans.channelId ?? null,
      connector: resolveConnector(trans, parties?.payee),
      transactionType: bill?.embedData?.transactionType ?? null
    };
  }

  public static matchesTransactionType(item: IDisbursementExportItem, transactionType?: string): boolean {
    if (!transactionType) {
      return true;
    }
    return item.transactionType === transactionType;
  }
}
