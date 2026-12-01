import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  GetAllPartnerDisbursementTransExportHandler
} from "../../../../domain/handlers/trans-his/GetAllPartnerDisbursementTransExportHandler";
import {
  GetAllPartnerDisbursementTransExportQuery
} from "../../../../domain/queries/trans-his/GetAllPartnerDisbursementTransExportQuery";
import MainProcess from "../../../../data-transfers/main-process";

const criteria = { dateFr: new Date("2026-11-01T00:00:00Z"), dateTo: new Date("2026-11-10T00:00:00Z") };

const bankDoc = {
  _id: "t1",
  transId: "T1",
  createdAt: new Date("2026-11-02T03:00:00Z"),
  status: "SUCCESS",
  value: 150000,
  serviceCode: "COLLECTION_DISBURSEMENT",
  channelId: "BANK_TRANSFER",
  info: { billId: 101, bankConnector: "napas", merchantTransId: "INFO-MT" },
  receiver: { bankCode: "VCB" }
};

const walletDoc = {
  _id: "t2",
  transId: "T2",
  createdAt: new Date("2026-11-02T02:00:00Z"),
  status: "PROCESSING",
  value: 50000,
  serviceCode: "COLLECTION_DISBURSEMENT",
  channelId: "WALLET",
  info: { billId: "102", connector: "napas", merchantTransId: "INFO-MT-2" },
  receiver: {}
};

const bills = [
  {
    _id: 101,
    merchantTransId: "MT-101",
    merchantInfo: { email: "master@merchant.vn" },
    transactionParties: { payer: { merchantCode: "MC01", merchantName: "Cong Ty A" }, payee: {} },
    embedData: { transactionType: "SETTLE" }
  },
  {
    _id: 102,
    merchantTransId: "MT-102",
    merchantInfo: { email: "master@merchant.vn" },
    transactionParties: { payer: { userId: "U01", userName: "Nguyen Van A" } },
    embedData: { transactionType: "ADVANCE_SETTLE" }
  }
];

describe("GetAllPartnerDisbursementTransExportHandler", () => {
  let transModel: any;
  let billQuery: any;
  let billModel: any;
  let handler: GetAllPartnerDisbursementTransExportHandler;
  const firstPage = { params: { cursor: null, limit: 5000 } };
  const queryOf = (transactionType?: string) =>
    new GetAllPartnerDisbursementTransExportQuery(criteria, transactionType);

  beforeEach(() => {
    transModel = {
      getPage: vi.fn().mockResolvedValue({ data: [bankDoc, walletDoc], nextCursor: "next" }),
      countDocuments: vi.fn().mockResolvedValue(2)
    };
    billQuery = {
      select: vi.fn().mockReturnThis(), lean: vi.fn().mockReturnThis(), exec: vi.fn().mockResolvedValue(bills)
    };
    billModel = { find: vi.fn().mockReturnValue(billQuery) };
    const models = { PartnerDisbursementTransPgModel: transModel, PaymentBillModel: billModel };
    handler = new GetAllPartnerDisbursementTransExportHandler({ models } as unknown as MainProcess);
  });

  it("maps like the v2 list: order fields from the bill, connector only for bank transfers", async () => {
    const result = await handler.execute(queryOf(), {}, firstPage);

    expect(transModel.getPage).toHaveBeenCalledWith(criteria, null, 5000);
    expect(billModel.find).toHaveBeenCalledWith({ _id: { $in: [101, 102] } });
    expect(billQuery.select).toHaveBeenCalledWith(expect.objectContaining({ "embedData.transactionType": 1 }));
    expect(result.total).toBe(2);
    expect(result.nextCursor).toBe("next");
    expect(result.data).toEqual([
      {
        _id: "t1", transId: "T1", createdAt: bankDoc.createdAt, status: "SUCCESS", value: 150000,
        merchantTransId: "MT-101", merchantEmail: "master@merchant.vn",
        payer: { type: "MERCHANT", code: "MC01", name: "Cong Ty A" }, serviceCode: "COLLECTION_DISBURSEMENT",
        channelId: "BANK_TRANSFER", connector: "napas", transactionType: "SETTLE"
      },
      {
        _id: "t2", transId: "T2", createdAt: walletDoc.createdAt, status: "PROCESSING", value: 50000,
        merchantTransId: "MT-102", merchantEmail: "master@merchant.vn",
        payer: { type: "USER", code: "U01", name: "Nguyen Van A" }, serviceCode: "COLLECTION_DISBURSEMENT",
        channelId: "WALLET", connector: null, transactionType: "ADVANCE_SETTLE"
      }
    ]);
  });

  it("filters the partner transaction type and gives no total, so the progress is not wrong", async () => {
    const result = await handler.execute(queryOf("ADVANCE_SETTLE"), {}, firstPage);
    expect(result.data.map(item => item.transId)).toEqual(["T2"]);
    expect(result.nextCursor).toBe("next");
    expect(result.total).toBeUndefined();
    expect(transModel.countDocuments).not.toHaveBeenCalled();
  });

  it("falls back to the transaction's merchantTransId and an empty payer when the bill is missing", async () => {
    billQuery.exec.mockResolvedValue(null);
    const result = await handler.execute(queryOf(), {}, firstPage);
    expect(result.data[0]).toMatchObject({
      merchantTransId: "INFO-MT", merchantEmail: null, transactionType: null,
      payer: { type: null, code: null, name: null }
    });
  });

  it("counts only on the first page and skips the bill lookup when no row has a billId", async () => {
    transModel.getPage.mockResolvedValue({ data: [{ ...walletDoc, info: {} }], nextCursor: null });
    const result = await handler.execute(queryOf(), {}, { params: { cursor: "c1", limit: 2 } });
    expect(transModel.countDocuments).not.toHaveBeenCalled();
    expect(billModel.find).not.toHaveBeenCalled();
    expect(result.total).toBe(0);
  });

  it("fails the page when the bill lookup fails instead of exporting rows without order data", async () => {
    billQuery.exec.mockRejectedValue(new Error("mongo down"));
    await expect(handler.execute(queryOf(), {}, firstPage)).rejects.toThrow("mongo down");
  });
});
