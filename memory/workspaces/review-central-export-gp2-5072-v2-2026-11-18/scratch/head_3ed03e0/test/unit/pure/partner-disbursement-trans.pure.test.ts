import { describe, it, expect, vi } from "vitest";
import { plainToClass } from "class-transformer";
import { validateSync } from "class-validator";
import moment from "moment";
import * as Pure from "../../../logics/export/trans-his/partner-disbursement-trans-export.pure";
import {
  PartnerDisbursementTransExportParams
} from "../../../data-transfers/params/trans-his/partner-disbursement-trans-export.params";
import {
  GetAllPartnerDisbursementTransExportQuery
} from "../../../domain/queries/trans-his/GetAllPartnerDisbursementTransExportQuery";
import { IDisbursementExportItem } from "../../../domain/queries/trans-his/disbursement.contracts";
import { PayerType } from "../../../domain/queries/trans-his/partner-disbursement-trans.defined";

const today = moment().format("YYYY-MM-DD");
const params = (extra: Record<string, unknown> = {}) =>
  plainToClass(PartnerDisbursementTransExportParams, { dateFr: today, dateTo: today, ...extra });
const merchantIds: Record<string, string> = { MC01: "m-payer", "master@merchant.vn": "m-master" };
const queryExecutor = vi.fn(async (query: any) => {
  const key = query.filter.merchantCode ?? query.filter.merchantEmail;
  const merchantId = merchantIds[key];
  return { data: merchantId ? { _id: merchantId } : {} };
});
const configOf = (extra: Record<string, unknown> = {}) =>
  Pure.getConfig({ dateFr: today, dateTo: today, ...extra }, "vi", queryExecutor);
const criteriaOf = async (extra: Record<string, unknown>) => {
  const config = await configOf(extra);
  return (config.query as GetAllPartnerDisbursementTransExportQuery).criteria;
};

describe("PartnerDisbursementTransExportParams", () => {
  it("accepts the screen filters with a date range", () => {
    const screenParams = params({
      payerType: "USER", status: "SUCCESS,FAILED", transactionType: "SETTLE", billId: 101
    });
    expect(validateSync(screenParams)).toHaveLength(0);
  });

  it("requires dateFr and dateTo", () => {
    const errors = validateSync(plainToClass(PartnerDisbursementTransExportParams, { dateTo: today }));
    expect(errors.map(error => error.property)).toContain("dateFr");
  });

  it("rejects a payer type the screen does not offer", () => {
    expect(validateSync(params({ payerType: "WALLET_USER" })).map(error => error.property)).toContain("payerType");
  });

  it("rejects a dateTo before dateFr", () => {
    const errors = validateSync(params({ dateFr: today, dateTo: moment().subtract(3, "days").format("YYYY-MM-DD") }));
    expect(errors.map(error => error.property)).toContain("dateRuleCheck");
  });

  it("rejects a merchantTransId with characters outside ASCII", () => {
    const errors = validateSync(params({ merchantTransId: "ĐƠN-1" }));
    expect(errors.map(error => error.property)).toContain("merchantTransId");
    expect(validateSync(params({ merchantTransId: "MT.01-a" }))).toHaveLength(0);
  });

  it("rejects a range longer than the export limit", () => {
    const errors = validateSync(params({ dateFr: moment().subtract(40, "days").format("YYYY-MM-DD") }));
    expect(errors.map(error => error.property)).toContain("dateRuleCheck");
  });
});

describe("PartnerDisbursementTransExportPure.getConfig criteria", () => {
  it("maps the screen filters like the v2 list, with the merchant ids found by GetMerchantQuery", async () => {
    const criteria = await criteriaOf({
      transId: " T1 ",
      status: "SUCCESS,FAILED",
      serviceCode: "COLLECTION_DISBURSEMENT",
      merchantTransId: " MT.01 ",
      billId: 101,
      channelId: "BANK_TRANSFER",
      connector: " NAPAS ",
      payerType: "USER",
      payerCode: "MC01",
      merchantEmail: "master@merchant.vn"
    });

    expect(criteria).toEqual({
      dateFr: new Date(today),
      dateTo: new Date(today),
      transId: "T1",
      statuses: ["SUCCESS", "FAILED"],
      serviceCode: "COLLECTION_DISBURSEMENT",
      merchantTransIdPattern: "MT\\.01",
      billId: "101",
      channelId: "BANK_TRANSFER",
      connectorCode: "napas",
      senderPartyType: "WALLET_USER",
      payerMerchantIds: ["m-payer"],
      merchantInfoIds: ["m-master"]
    });
  });

  it("looks the payer code up among non-deleted merchants and the merchant account by email", async () => {
    queryExecutor.mockClear();
    await criteriaOf({ payerCode: " MC01 ", merchantEmail: "master@merchant.vn" });
    const filters = queryExecutor.mock.calls.map(call => call[0].filter);
    expect(filters).toEqual([{ merchantCode: "MC01", isDelete: false }, { merchantEmail: "master@merchant.vn" }]);
  });

  it("skips the merchant lookups without those filters", async () => {
    queryExecutor.mockClear();
    await criteriaOf({});
    expect(queryExecutor).not.toHaveBeenCalled();
  });

  it("maps a merchant payer type to the MERCHANT party type", async () => {
    expect((await criteriaOf({ payerType: "MERCHANT" })).senderPartyType).toBe("MERCHANT");
  });

  it("matches nothing for a payer code or merchant email without a merchant", async () => {
    const criteria = await criteriaOf({ payerCode: "NOPE", merchantEmail: "none@x.vn" });
    expect(criteria.payerMerchantIds).toEqual([]);
    expect(criteria.merchantInfoIds).toEqual([]);
  });

  it("adds no filter for empty values", async () => {
    expect(await criteriaOf({ transId: "  ", connector: "", billId: "" })).toEqual({
      dateFr: new Date(today), dateTo: new Date(today)
    });
  });
});

describe("PartnerDisbursementTransExportPure.getConfig", () => {
  it("builds the query with the partner transaction type and the screen columns", async () => {
    const config = await configOf({ transactionType: "SETTLE" });
    expect(config.query).toBeInstanceOf(GetAllPartnerDisbursementTransExportQuery);
    expect(config.query.transactionType).toBe("SETTLE");
    expect(config.columns.map(column => column.vi)).toEqual([
      "STT", "Ngày tạo", "Trạng thái", "Mã chi hộ", "Số tiền", "Mã GD merchant", "Tài khoản merchant",
      "Loại bên trả tiền", "Mã bên trả tiền", "Tên bên trả tiền", "Loại dịch vụ", "Kênh thanh toán",
      "Connector", "Loại giao dịch đối tác"
    ]);
  });

  it("caps the export at the rows one xlsx sheet holds below the header", async () => {
    expect((await configOf()).maxRecords).toBe(1_048_575);
  });
});

describe("PartnerDisbursementTransExportPure.transformRow", () => {
  const item: IDisbursementExportItem = {
    _id: "t1",
    createdAt: new Date("2026-11-02T03:04:05Z"),
    status: "SUCCESS",
    transId: "T1",
    value: 150000,
    merchantTransId: "MT-101",
    merchantEmail: "master@merchant.vn",
    payer: { type: PayerType.User, code: "U01", name: "Nguyen Van A" },
    serviceCode: "COLLECTION_DISBURSEMENT",
    channelId: "BANK_TRANSFER",
    connector: "napas",
    transactionType: "ADVANCE_SETTLE"
  };

  it("writes the screen values with labels in +7 time and the payer name masked", () => {
    expect(Pure.transformRow(item, 1, "vi")).toEqual([
      1, "02/11/2026 10:04:05", "Thành công", "T1", 150000, "MT-101", "master@merchant.vn",
      "Người dùng Ví GooPay", "U01", "N***** V** A", "Dịch vụ Thu chi hộ", "Chuyển khoản ngân hàng",
      "napas", "ADVANCE_SETTLE"
    ]);
  });

  it("uses English labels and keeps unknown codes as they are", () => {
    const merchantPayer = { type: PayerType.Merchant, code: "MC01", name: "Cty" };
    const row = Pure.transformRow({ ...item, status: "NEW_STATUS", channelId: "OTHER", payer: merchantPayer }, 2, "en");
    expect(row[2]).toBe("NEW_STATUS");
    expect(row[7]).toBe("Merchant");
    expect(row[9]).toBe("C**");
    expect(row[11]).toBe("OTHER");
  });

  it("masks every word of the payer name but keeps one-letter words", () => {
    const row = Pure.transformRow({ ...item, payer: { ...item.payer, name: "Le Minh Tu A" } }, 1, "vi");
    expect(row[9]).toBe("L** M*** T** A");
  });

  it("writes empty cells for missing values", () => {
    const emptyItem: IDisbursementExportItem = {
      _id: "t2", transId: "T2", merchantTransId: null, merchantEmail: null,
      payer: { type: null, code: null, name: null }, serviceCode: null, channelId: null,
      connector: null, transactionType: null
    };
    expect(Pure.transformRow(emptyItem, 3, "vi")).toEqual([3, "", "", "T2", 0, "", "", "", "", "", "", "", "", ""]);
  });
});
