import { describe, it, expect } from "vitest";
import { DisbursementItemMapper } from "../../../../domain/queries/trans-his/disbursement-item.mapper";
import {
  IDisbursementBill,
  IDisbursementTransDocument
} from "../../../../domain/queries/trans-his/disbursement.contracts";

const walletTrans: IDisbursementTransDocument = {
  _id: "t2",
  transId: "T2",
  status: "PROCESSING",
  channelId: "WALLET",
  info: { billId: "102", connector: "napas", merchantTransId: "INFO-MT-2" },
  receiver: {}
};

const userBill: IDisbursementBill = {
  _id: 102,
  merchantTransId: "MT-102",
  transactionParties: { payer: { userId: "U01", name: "Nguyen Van A" } },
  embedData: { transactionType: "ADVANCE_SETTLE" }
};

describe("DisbursementItemMapper.toBillKey", () => {
  it("normalizes a numeric billId stored as a number or text", () => {
    expect(DisbursementItemMapper.toBillKey(101)).toBe("101");
    expect(DisbursementItemMapper.toBillKey("00101")).toBe("101");
  });

  it("gives no key for an empty or non-numeric billId", () => {
    expect(DisbursementItemMapper.toBillKey(undefined)).toBeNull();
    expect(DisbursementItemMapper.toBillKey("")).toBeNull();
    expect(DisbursementItemMapper.toBillKey("BILL-A")).toBeNull();
  });
});

describe("DisbursementItemMapper.toItem", () => {
  it("shows no connector for a wallet disbursement and takes the payer from the bill", () => {
    const item = DisbursementItemMapper.toItem(walletTrans, userBill);
    expect(item.connector).toBeNull();
    expect(item.payer).toEqual({ type: "USER", code: "U01", name: "Nguyen Van A" });
    expect(item.merchantTransId).toBe("MT-102");
  });

  it("shows the connector when the bill pays to a bank account, preferring info.connector", () => {
    const bankBill = { ...userBill, transactionParties: { payee: { bankAccountNumber: "0011" } } };
    const trans = { ...walletTrans, info: { connector: "bidv", bankConnector: "napas" } };
    expect(DisbursementItemMapper.toItem(trans, bankBill).connector).toBe("bidv");
  });

  it("shows bankConnector for a bank transfer channel without info.connector", () => {
    const trans = { ...walletTrans, channelId: "BANK_TRANSFER", info: { bankConnector: "napas" } };
    expect(DisbursementItemMapper.toItem(trans).connector).toBe("napas");
  });

  it("detects a bank destination from the receiver or the credit target", () => {
    const byReceiver = { ...walletTrans, receiver: { bankAccountNo: "0022" } };
    const byTarget = { ...walletTrans, info: { connector: "napas", target: { credit: "0033" } } };
    expect(DisbursementItemMapper.toItem(byReceiver).connector).toBe("napas");
    expect(DisbursementItemMapper.toItem(byTarget).connector).toBe("napas");
  });

  it("names a merchant payer and falls back to the transaction when the bill is missing", () => {
    const merchantPayer = { merchantCode: "MC01", merchantName: "Cty A" };
    const merchantBill = { ...userBill, transactionParties: { payer: merchantPayer } };
    expect(DisbursementItemMapper.toItem(walletTrans, merchantBill).payer).toEqual({
      type: "MERCHANT", code: "MC01", name: "Cty A"
    });
    expect(DisbursementItemMapper.toItem(walletTrans)).toMatchObject({
      merchantTransId: "INFO-MT-2", merchantEmail: null, payer: { type: null, code: null, name: null }
    });
  });
});

describe("DisbursementItemMapper.matchesTransactionType", () => {
  it("keeps every item without a filter and only the matching ones with it", () => {
    const item = DisbursementItemMapper.toItem(walletTrans, userBill);
    expect(DisbursementItemMapper.matchesTransactionType(item)).toBe(true);
    expect(DisbursementItemMapper.matchesTransactionType(item, "ADVANCE_SETTLE")).toBe(true);
    expect(DisbursementItemMapper.matchesTransactionType(item, "SETTLE")).toBe(false);
  });
});
