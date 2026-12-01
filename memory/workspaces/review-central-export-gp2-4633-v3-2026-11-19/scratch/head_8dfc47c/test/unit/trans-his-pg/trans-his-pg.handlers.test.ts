import { describe, it, expect, vi, afterEach } from "vitest";
import { GetAllTransHisExportPgHandler } from "../../../domain/handlers/trans-his/GetAllTransHisExportPgHandler";
import { GetAllTransHisExportHandler } from "../../../domain/handlers/trans-his/GetAllTransHisExportHandler";
import { GetPaymentBillExportAuxiliaryHandler } from "../../../domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler";
import PartnerCollectionTransExport from "../../../logics/export/trans-his/partner-collection-trans.export";
import PartnerDisbursementTransExport from "../../../logics/export/trans-his/partner-disbursement-trans.export";
import { GetListTransHisByTransIdPgHandler } from "../../../domain/handlers/trans-his/GetListTransHisByTransIdPgHandler";
import { GetListTransHisByTransIdHandler } from "../../../domain/handlers/trans-his/GetListTransHisByTransIdHandler";
import PayoutRequestExport from "../../../logics/export/merchant/payout-request.export";
import * as PayoutRequestPure from "../../../logics/export/merchant/payout-request-export.pure";
import QueryHandlerFactory from "../../../domain/QueryHandlerFactory";
import { getTransHisExportSource, transHisModelNames } from "../../../utils/trans-his-export-source";
import { SVC_ENV } from "../../../svc-env";

const doc = {
  _id: "a1",
  transId: "T1",
  sender: { fullName: "Alice" },
  receiver: { fullName: "Bob" },
  info: { bankConnector: "bidv", sourceOfFund: { code: "WALLET", name: { vi: "Ví" } }, transAmount: 5, fee: 2, productInvestTypeName: "P" }
};

describe("GetAllTransHisExportPgHandler", () => {
  const model = () => ({ getPage: vi.fn().mockResolvedValue({ data: [doc, { _id: "a2", transId: "T2" }], nextCursor: "next" }), countDocuments: vi.fn().mockResolvedValue(7) });
  const query: any = { filter: { a: 1 }, sort: { createdAt: -1 }, select: { transId: 1 } };

  it("first chunk: counts, maps the same extra fields as the Mongo handler, passes the keyset cursor on", async () => {
    const TransHisPgModel = model();
    const handler = new GetAllTransHisExportPgHandler({ models: { TransHisPgModel } } as any);
    const result = await handler.execute(query, {}, { params: { cursor: null, limit: 2 } });
    expect(TransHisPgModel.getPage).toHaveBeenCalledWith(query.filter, query.sort, query.select, null, 2);
    expect(TransHisPgModel.countDocuments).toHaveBeenCalledWith(query.filter);
    expect(result.total).toBe(7);
    expect(result.nextCursor).toBe("next");
    expect(result.data[0]).toMatchObject({
      phoneSender: "Alice", phoneReceiver: "Bob", bankConnector: "bidv", sourceOfFundCode: "WALLET", sourceOfFundName: { vi: "Ví" },
      transAmount: 5, fee: 2, productInvestTypeName: "P"
    });
    expect(result.data[1]).toMatchObject({ phoneSender: "", phoneReceiver: "", bankConnector: "", sourceOfFundCode: "", sourceOfFundName: "", productInvestTypeName: "" });
  });

  it("later chunks: no count (total 0 like the Mongo handler)", async () => {
    const TransHisPgModel = model();
    const handler = new GetAllTransHisExportPgHandler({ models: { TransHisPgModel } } as any);
    const result = await handler.execute(query, {}, { params: { cursor: "abc", limit: 2 } });
    expect(TransHisPgModel.countDocuments).not.toHaveBeenCalled();
    expect(result.total).toBe(0);
  });

  it("Mongo handler: _id tie-breaker follows the sort direction (not added twice) and the sort may spill to disk", async () => {
    const sort = vi.fn();
    const allowDiskUse = vi.fn();
    const chain: any = {
      sort: (v: any) => { sort(v); return chain; },
      select: () => chain,
      limit: () => chain,
      allowDiskUse: (v: any) => { allowDiskUse(v); return chain; },
      skip: () => chain,
      lean: () => chain,
      exec: async () => []
    };
    const mongo = new GetAllTransHisExportHandler({ models: { TransHisModel: { find: () => chain, countDocuments: vi.fn().mockResolvedValue(0) } } } as any);
    for (const s of [{ value: 1 }, { createdAt: -1 }, { createdAt: -1, _id: -1 }]) {
      await mongo.execute({ filter: {}, sort: s, select: {} } as any, {}, { params: { cursor: null, limit: 5 } });
    }
    expect(sort.mock.calls.map(c => c[0])).toEqual([{ value: 1, _id: 1 }, { createdAt: -1, _id: -1 }, { createdAt: -1, _id: -1 }]);
    expect(allowDiskUse).toHaveBeenCalledTimes(3);
    expect(allowDiskUse).toHaveBeenCalledWith(true);
  });

  it("gives the same extra fields as the Mongo handler for the same documents", async () => {
    const lean = vi.fn().mockResolvedValue([doc]);
    const chain: any = { sort: () => chain, select: () => chain, limit: () => chain, allowDiskUse: () => chain, skip: () => chain, lean: () => chain, exec: lean };
    const mongo = new GetAllTransHisExportHandler({ models: { TransHisModel: { find: () => chain, countDocuments: vi.fn().mockResolvedValue(1) } } } as any);
    const pg = new GetAllTransHisExportPgHandler({ models: { TransHisPgModel: { getPage: vi.fn().mockResolvedValue({ data: [doc], nextCursor: null }), countDocuments: vi.fn().mockResolvedValue(1) } } } as any);
    const a = await mongo.execute(query, {}, { params: { cursor: null, limit: 5 } });
    const b = await pg.execute(query, {}, { params: { cursor: null, limit: 5 } });
    expect(b.data).toEqual(a.data);
    expect(b.total).toBe(a.total);
  });
});

describe("PartnerCollectionTransExport follows TRANS_HIS_EXPORT_SOURCE", () => {
  it("shares GetAllTransHisExportQuery and the orders handler, whatever the source", () => {
    const original = SVC_ENV.get().TRANS_HIS_EXPORT_SOURCE;
    try {
      SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", "mongo");
      const mongoFactory = new QueryHandlerFactory();
      mongoFactory.registerHandlers({ models: {} } as any);
      expect(mongoFactory.getHandler("GetAllTransHisExportQuery")).toBeInstanceOf(GetAllTransHisExportHandler);
      expect(mongoFactory.getHandler("GetPaymentBillExportAuxiliaryQuery")).toBeInstanceOf(GetPaymentBillExportAuxiliaryHandler);
      expect(mongoFactory.getHandler("GetAllPartnerCollectionTransExportQuery")).toBeUndefined();
      expect((PartnerCollectionTransExport.prototype as any).getRequiredModelName()).toEqual(["TransHisModel", "PaymentBillModel"]);
      SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", "postgres");
      const pgFactory = new QueryHandlerFactory();
      pgFactory.registerHandlers({ models: {} } as any);
      expect(pgFactory.getHandler("GetAllTransHisExportQuery")).toBeInstanceOf(GetAllTransHisExportPgHandler);
      expect(pgFactory.getHandler("GetPaymentBillExportAuxiliaryQuery")).toBeInstanceOf(GetPaymentBillExportAuxiliaryHandler);
      expect((PartnerCollectionTransExport.prototype as any).getRequiredModelName()).toEqual(["TransHisPgModel", "PaymentBillModel"]);
    } finally {
      SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", original);
    }
  });
});

describe("PartnerDisbursementTransExport follows TRANS_HIS_EXPORT_SOURCE", () => {
  it("reads the trans-his model of the source next to the orders and the merchants", () => {
    const original = SVC_ENV.get().TRANS_HIS_EXPORT_SOURCE;
    try {
      SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", "mongo");
      expect((PartnerDisbursementTransExport.prototype as any).getRequiredModelName())
        .toEqual(["TransHisModel", "PaymentBillModel", "MerchantModel"]);
      SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", "postgres");
      expect((PartnerDisbursementTransExport.prototype as any).getRequiredModelName())
        .toEqual(["TransHisPgModel", "PaymentBillModel", "MerchantModel"]);
    } finally {
      SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", original);
    }
  });
});

describe("GetListTransHisByTransIdPgHandler", () => {
  it("builds the filter and select of the Mongo handler and gives {data} from the model's find", async () => {
    const result = [{ _id: "a", transId: "T", status: "SUCCESS" }];
    const find = vi.fn().mockResolvedValue(result);
    const out = await new GetListTransHisByTransIdPgHandler({ models: { TransHisPgModel: { find } } } as any)
      .execute({ listTransId: ["T", undefined] } as any, {}, {});
    expect(find).toHaveBeenCalledWith({ transId: { $in: ["T", undefined] } }, { _id: 1, transId: 1, status: 1 });
    expect(out).toEqual({ data: result });
  });

  it("asks the Mongo model for the same filter and select", async () => {
    const select = vi.fn();
    const chain: any = { select: (fields: any) => { select(fields); return chain; }, lean: () => chain, exec: () => Promise.resolve([]) };
    const find = vi.fn().mockReturnValue(chain);
    const pgFind = vi.fn().mockResolvedValue([]);
    const query: any = { listTransId: ["T", "U", null] };
    await new GetListTransHisByTransIdHandler({ models: { TransHisModel: { find } } } as any).execute(query, {}, {});
    await new GetListTransHisByTransIdPgHandler({ models: { TransHisPgModel: { find: pgFind } } } as any).execute(query, {}, {});
    expect(pgFind).toHaveBeenCalledWith(find.mock.calls[0][0], select.mock.calls[0][0]);
  });

  it("short-circuits without querying Postgres when listTransId is empty", async () => {
    const find = vi.fn();
    const handler = new GetListTransHisByTransIdPgHandler({ models: { TransHisPgModel: { find } } } as any);
    expect(await handler.execute({ listTransId: [] } as any, {}, {})).toEqual({ data: [] });
    expect(find).not.toHaveBeenCalled();
  });
});

describe("PayoutRequestExport", () => {
  it("has no Postgres-specific model override: it needs what BaseExportProcessor says, whatever the trans-his source", () => {
    expect(PayoutRequestExport.prototype.hasOwnProperty("getRequiredModelName")).toBe(false);
  });

  it("buildSubQueryParams filters out missing transInfo.transId values so empty pages return []", async () => {
    const cfg = await PayoutRequestPure.getConfig({ dateFr: "2026-01-01T00:00:00Z", dateTo: "2026-01-02T00:00:00Z" }, "vi");
    expect(cfg.buildSubQueryParams!([{ _id: "1" }, { _id: "2", transInfo: {} }])).toEqual([]);
    expect(cfg.buildSubQueryParams!([{ _id: "1", transInfo: { transId: "T1" } }, { _id: "2" }, { _id: "3", transInfo: { transId: "T1" } }])).toEqual(["T1"]);
  });
});

describe("TRANS_HIS_EXPORT_SOURCE", () => {
  const original = SVC_ENV.get().TRANS_HIS_EXPORT_SOURCE;
  afterEach(() => SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", original));

  it("defaults to mongo; the model names follow the source", () => {
    SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", undefined);
    expect(getTransHisExportSource()).toBe("mongo");
    expect(transHisModelNames()).toEqual(["TransHisModel"]);
    SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", " Postgres ");
    expect(getTransHisExportSource()).toBe("postgres");
    expect(transHisModelNames()).toEqual(["TransHisPgModel"]);
  });

  it("an unknown value stops the service instead of falling back", () => {
    SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", "pg");
    expect(() => getTransHisExportSource()).toThrow("Invalid TRANS_HIS_EXPORT_SOURCE");
  });

  it("the factory registers the Mongo handlers by default and the Postgres ones when the flag is on", () => {
    SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", "mongo");
    const mongoFactory = new QueryHandlerFactory();
    mongoFactory.registerHandlers({ models: {} } as any);
    expect(mongoFactory.getHandler("GetAllTransHisExportQuery")).toBeInstanceOf(GetAllTransHisExportHandler);
    expect(mongoFactory.getHandler("GetListTransHisByTransIdQuery")).toBeInstanceOf(GetListTransHisByTransIdHandler);
    SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", "postgres");
    const pgFactory = new QueryHandlerFactory();
    pgFactory.registerHandlers({ models: {} } as any);
    expect(pgFactory.getHandler("GetAllTransHisExportQuery")).toBeInstanceOf(GetAllTransHisExportPgHandler);
    expect(pgFactory.getHandler("GetListTransHisByTransIdQuery")).toBeInstanceOf(GetListTransHisByTransIdPgHandler);
  });
});
