/**
 * Opt-in: runs the SQL of the Postgres trans-his model against a real database (read-only, SELECT only).
 *   TRANS_HIS_PG_IT_URL=postgres://user:pass@host:port/db            the Postgres checks
 *   TRANS_HIS_MONGO_IT_URL=mongodb://host:port/db                    also the Mongo-vs-Postgres parity of a few cases
 * Without TRANS_HIS_PG_IT_URL the whole file is skipped. The checks hold for any data: invariants of the answer, not fixed numbers.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import TransHisPgModel from "../../models/trans-his-pg/trans-his-pg.model";
import { GetAllTransHisExportPgHandler } from "../../domain/handlers/trans-his/GetAllTransHisExportPgHandler";
import { GetListTransHisByTransIdPgHandler } from "../../domain/handlers/trans-his/GetListTransHisByTransIdPgHandler";
import { GetListTransHisByTransIdQuery } from "../../domain/queries";
import * as TransHisPure from "../../logics/export/trans-his/trans-his-export.pure";
import * as CollectionPure from "../../logics/export/trans-his/trans-his-collection-export.pure";
import * as InternalPure from "../../logics/export/trans-his/internal-transfer-export.pure";
import * as ReservePure from "../../logics/export/trans-his/partner-user-reserve-export.pure";
import { GetPaymentBillExportAuxiliaryHandler } from "../../domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler";
import * as PartnerCollectionPure from "../../logics/export/trans-his/partner-collection-trans-export.pure";
import { runParity } from "../tools/trans-his-parity";

const pgUrl = process.env.TRANS_HIS_PG_IT_URL;
const mongoUrl = process.env.TRANS_HIS_MONGO_IT_URL;
const DAY = 86_400_000;

if (!pgUrl) {
  console.warn("[trans-his-pg.integration.test.ts] Skipping live PostgreSQL integration suite because TRANS_HIS_PG_IT_URL is not set.");
}

describe.skipIf(!pgUrl)("trans-his postgres model on a real database", () => {
  let pool: Pool;
  let handler: GetAllTransHisExportPgHandler;
  let model: any;
  let latest: Date;

  const query = (pure: any, params: any) => pure.getConfig(params, "vi").query;
  const window = (days: number, end: Date = latest) => ({ dateFr: new Date(end.getTime() - days * DAY).toISOString(), dateTo: end.toISOString() });

  /** What BaseExportProcessor does: chunk after chunk until there is no cursor; the total comes with the first chunk. */
  const pageAll = async (q: any, chunk: number) => {
    const rows: any[] = [];
    let cursor: any = null;
    let total = 0;
    let pages = 0;
    do {
      const result = await handler.execute(q, {}, { params: { cursor, limit: chunk } });
      if (pages === 0) { total = result.total; }
      rows.push(...result.data);
      cursor = result.nextCursor;
      pages++;
    } while (cursor);
    return { rows, total, pages };
  };

  const expectConsistent = (result: { rows: any[]; total: number }, from: string, to: string) => {
    expect(result.rows.length).toBe(result.total);
    expect(new Set(result.rows.map(r => r._id)).size).toBe(result.rows.length);
    const times = result.rows.map(r => r.createdAt.getTime());
    times.forEach(t => {
      expect(t).toBeGreaterThanOrEqual(new Date(from).getTime());
      expect(t).toBeLessThanOrEqual(new Date(to).getTime());
    });
    for (let i = 1; i < times.length; i++) { expect(times[i]).toBeLessThanOrEqual(times[i - 1]); } // createdAt newest first
  };

  beforeAll(async () => {
    pool = new Pool({ connectionString: pgUrl, max: 4 });
    model = new TransHisPgModel(pool, {} as any);
    const mainProcess: any = { models: { TransHisPgModel: model } };
    handler = new GetAllTransHisExportPgHandler(mainProcess);
    latest = (await pool.query("SELECT max(created_at) AS latest FROM public.transaction_history")).rows[0].latest;
  });

  afterAll(async () => { await pool.end(); });

  it("trans-his export: default, transType + status, phone, customerId, partnerCode, sysTrans", async () => {
    const w = window(30);
    const base = await pageAll(query(TransHisPure, w), 2000);
    expect(base.rows.length).toBeGreaterThan(0);
    expectConsistent(base, w.dateFr, w.dateTo);
    base.rows.forEach(r => expect(r.sysTrans).not.toBe(true));

    const typed = await pageAll(query(TransHisPure, { ...w, transType: "CASHIN,TRANSFER", status: "SUCCESS,FAILED" }), 500);
    expectConsistent(typed, w.dateFr, w.dateTo);
    typed.rows.forEach(r => {
      expect(["CASHIN", "TRANSFER"]).toContain(r.transType);
      expect(["SUCCESS", "FAILED"]).toContain(r.status);
    });

    const sample = base.rows.find(r => r.sender?.phone && r.sender?.customerId);
    if (sample) {
      const byPhone = await pageAll(query(TransHisPure, { ...w, phone: sample.sender.phone }), 3);
      expect(byPhone.rows.length).toBeGreaterThan(0);
      expectConsistent(byPhone, w.dateFr, w.dateTo);
      byPhone.rows.forEach(r => expect([r.sender?.phone, r.receiver?.phone]).toContain(sample.sender.phone));
      const byCustomer = await pageAll(query(TransHisPure, { ...w, customerId: sample.sender.customerId }), 3);
      expect(byCustomer.rows.length).toBeGreaterThan(0);
      byCustomer.rows.forEach(r => expect([r.sender?.customerId, r.receiver?.customerId]).toContain(sample.sender.customerId));
    }

    const partner = (await pool.query("SELECT partner_code, created_at FROM public.transaction_history WHERE partner_code <> '' LIMIT 1")).rows[0];
    if (partner) {
      const pw = window(1, new Date(partner.created_at.getTime() + DAY / 2));
      const byPartner = await pageAll(query(TransHisPure, { ...pw, partnerCode: partner.partner_code, sysTrans: String(false) }), 2);
      byPartner.rows.forEach(r => expect(r.info.partnerCode).toBe(partner.partner_code));
    }

    const sys = await pageAll(query(TransHisPure, { ...window(1), sysTrans: "true" }), 1500);
    expectConsistent(sys, window(1).dateFr, window(1).dateTo);
    sys.rows.forEach(r => expect(r.sysTrans).toBe(true));
  });

  it("the ADJUST condition keeps adjustWalletType 1 and missing, drops other values", async () => {
    const adjust = (await pool.query("SELECT created_at FROM public.transaction_history WHERE trans_type = 'ADJUST' ORDER BY created_at DESC LIMIT 1")).rows[0];
    if (!adjust) { return; }
    const w = window(30, new Date(adjust.created_at.getTime() + DAY));
    const result = await pageAll(query(TransHisPure, { ...w, transType: "ADJUST" }), 4);
    expectConsistent(result, w.dateFr, w.dateTo);
    result.rows.forEach(r => expect([1, null, undefined]).toContain(r.info?.adjustWalletType));
  });

  it("collection export: connector and master merchant are matched on info", async () => {
    const found = (await pool.query(
      "SELECT p.info->>'bankConnector' AS connector, c.created_at FROM public.transaction_history c JOIN public.transaction_history_payload p ON p.transaction_history_id = c.id " +
      "WHERE c.sys_trans IS NOT TRUE AND p.info->>'bankConnector' IS NOT NULL ORDER BY c.created_at DESC LIMIT 1"
    )).rows[0];
    if (!found) { return; }
    const w = window(10, new Date(found.created_at.getTime() + DAY));
    const result = await pageAll(query(CollectionPure, { ...w, connector: found.connector, transType: "CASHIN,CASHOUT,BANK_TRANSFER,MERCHANT_PAYMENT" }), 5);
    expect(result.rows.length).toBeGreaterThan(0);
    expectConsistent(result, w.dateFr, w.dateTo);
    result.rows.forEach(r => expect(r.info.bankConnector).toBe(found.connector));
  });

  it("internal transfer export: default, regex, $expr and the nested $or of REFUND_CASHIN + sysTrans", async () => {
    const row = (await pool.query("SELECT created_at FROM public.transaction_history WHERE trans_type IN ('INTERNAL_BANK_TRANSFER','REFUND_CASHIN') ORDER BY created_at DESC LIMIT 1")).rows[0];
    if (!row) { return; }
    const w = window(30, new Date(row.created_at.getTime() + DAY));
    for (const params of [{}, { partnerCode: "a" }, { senderAccount: "0" }, { receiverAccount: "0" }, { connector: "bidv" }, { sysTrans: "false" }]) {
      const result = await pageAll(query(InternalPure, { ...w, ...params }), 3);
      expect(result.rows.length).toBe(result.total);
      expect(new Set(result.rows.map(r => r._id)).size).toBe(result.rows.length);
    }
    // one day: the PAY branch is every system PAY of the window
    const day = window(1, new Date(row.created_at.getTime() + DAY / 2));
    const nested = await pageAll(query(InternalPure, { ...day, transType: "REFUND_CASHIN,PAY", sysTrans: "true" }), 5000);
    expect(nested.rows.length).toBe(nested.total);
    nested.rows.forEach(r => { if (r.transType !== "REFUND_CASHIN") { expect(r.sysTrans).toBe(true); } });
  });

  it("cursor paging across the NULL segment gives the same rows in the same order as one big page, for both directions", async () => {
    const w = window(1);
    for (const sortType of ["asc", "desc"]) {
      const q = query(TransHisPure, { ...w, sysTrans: "true", sortBy: "transFee", sortType });
      const paged = await pageAll(q, 7);
      const whole = await handler.execute(q, {}, { params: { cursor: null, limit: paged.rows.length + 1 } });
      expect(paged.rows.map(r => r._id)).toEqual(whole.data.map((r: any) => r._id));
      expect(new Set(paged.rows.map(r => r._id)).size).toBe(paged.rows.length);
      expect(paged.rows.length).toBe(paged.total);
      // NULL fees are one block: first when ascending, last when descending
      const isNull = paged.rows.map(r => r.info?.fee === undefined || r.info?.fee === null);
      const firstNonNull = isNull.indexOf(false);
      const lastNonNull = isNull.lastIndexOf(false);
      if (isNull.includes(true) && firstNonNull >= 0) {
        if (sortType === "asc") { expect(isNull.slice(0, firstNonNull).every(Boolean)).toBe(true); expect(isNull.slice(firstNonNull).some(Boolean)).toBe(false); }
        else { expect(isNull.slice(lastNonNull + 1).every(Boolean)).toBe(true); expect(isNull.slice(0, lastNonNull + 1).some(Boolean)).toBe(false); }
      }
    }
  });

  it("a filter key no document can have (the characters of a string `info` param) gives an empty export, as Mongo does", async () => {
    const q = query(TransHisPure, { ...window(30), info: "{a:1}" });
    const result = await handler.execute(q, {}, { params: { cursor: null, limit: 10 } });
    expect(result).toEqual({ data: [], nextCursor: null, total: 0 });
  });

  it("sortBy of a stored field the exports pass raw (internal transfer): noted pages in order, cursor round trip, NULL block at the right end", async () => {
    const row = (await pool.query("SELECT created_at FROM public.transaction_history WHERE trans_type IN ('INTERNAL_BANK_TRANSFER','REFUND_CASHIN') ORDER BY created_at DESC LIMIT 1")).rows[0];
    if (!row) { return; }
    const w = window(30, new Date(row.created_at.getTime() + DAY));
    for (const sortBy of ["noted", "receiver.credit", "receiver.bankCode", "_id"]) {
      for (const sortType of ["asc", "desc"]) {
        const q = query(InternalPure, { ...w, sortBy, sortType });
        const paged = await pageAll(q, 3);
        const whole = await handler.execute(q, {}, { params: { cursor: null, limit: paged.rows.length + 1 } });
        expect(paged.rows.map(r => r._id), `${sortBy} ${sortType}`).toEqual(whole.data.map((r: any) => r._id));
        expect(new Set(paged.rows.map(r => r._id)).size).toBe(paged.rows.length);
        expect(paged.rows.length).toBe(paged.total);
        const values = paged.rows.map(r => (sortBy === "_id" ? r._id : sortBy.split(".").reduce((v: any, k) => v?.[k], r)));
        const present = values.filter(v => typeof v === "string") as string[];
        const order = (a: string, b: string) => (Buffer.from(a).compare(Buffer.from(b)));
        const sorted = [...present].sort(order);
        expect(present, `${sortBy} ${sortType}`).toEqual(sortType === "asc" ? sorted : sorted.reverse());
      }
    }
  });

  it("a keyword regex is translated (JavaScript \\d, anchors) and runs on the server", async () => {
    const w = window(30);
    for (const params of [{ receiverAccount: "^\\d+$" }, { originalTransHisId: "\\bx" }, { partnerCode: "a.c" }, { senderAccount: "[0-9]{2}" }]) {
      const result = await pageAll(query(InternalPure, { ...w, ...params }), 50);
      expect(result.rows.length).toBe(result.total);
    }
    await expect(model.countDocuments(query(InternalPure, { ...w, partnerCode: "(?<=a)b" }).filter)).rejects.toThrow("Invalid transaction history regex");
  });

  it("idempotencyKey is read when the column exists and left out when it does not", async () => {
    const hasColumn = (await pool.query("SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'transaction_history' AND column_name = 'idempotency_key'")).rows.length > 0;
    const page = await model.getPage({ createdAt: { $gte: new Date(latest.getTime() - DAY) } }, {}, { transId: 1, idempotencyKey: 1 }, null, 20);
    expect(page.data.length).toBeGreaterThan(0);
    if (!hasColumn) { page.data.forEach((d: any) => expect(d).not.toHaveProperty("idempotencyKey")); }
  });

  it("refuses what it does not know before sending any SQL", async () => {
    await expect(model.getPage({ transId: { $ne: "x" } }, {}, {}, null, 10)).rejects.toThrow("unsupported");
    await expect(model.getPage({ transId: "x" }, { error: 1 }, {}, null, 10)).rejects.toThrow("unsupported");
  });

  it("payout lookup by transIds", async () => {
    const ids: string[] = (await pool.query("SELECT trans_id FROM public.transaction_history ORDER BY created_at DESC LIMIT 200")).rows.map((r: any) => r.trans_id);
    const lookup = new GetListTransHisByTransIdPgHandler({ models: { TransHisPgModel: model } } as any);
    const list: any[] = [...ids, undefined, "NO-SUCH-TRANS-ID", ids[0]];
    const result = await lookup.execute(new GetListTransHisByTransIdQuery(list as string[]), {}, {});
    expect(result.data.map((d: any) => d.transId).sort()).toEqual([...ids].sort());
    result.data.forEach((d: any) => expect(Object.keys(d).sort()).toEqual(["_id", "status", "transId"]));
    expect((await lookup.execute(new GetListTransHisByTransIdQuery([]), {}, {})).data).toEqual([]);
  });

  it("partner user reserve export (UC04): the extData filters count the same rows as plain SQL", async () => {
    const sample = (await pool.query(
      "SELECT c.created_at, p.info #>> '{extData,reserveId}' AS reserve_id, p.info #>> '{extData,merchantCode}' AS merchant_code, " +
      "p.info #>> '{extData,partnerUserId}' AS partner_user_id, p.info #>> '{extData,statusAfter}' AS status_after " +
      "FROM public.transaction_history c JOIN public.transaction_history_payload p ON p.transaction_history_id = c.id " +
      "WHERE c.trans_type IN ('PARTNER_RESERVE', 'PARTNER_RESERVE_RELEASE') AND p.info #>> '{extData,reserveId}' IS NOT NULL " +
      "ORDER BY (p.info #>> '{extData,statusAfter}' IS NOT NULL) DESC, c.created_at DESC LIMIT 1"
    )).rows[0];
    if (!sample) { console.warn("[UC04] no reserve movement in this database: skipped"); return; }
    // 7 days: some older rows (Oct 2026 on the test database) carry an idempotency_key whose source metadata lacks it, and the model refuses them
    const w = window(7, new Date(sample.created_at.getTime() + 1000));
    const sqlCount = async (extra: string, values: unknown[] = []) => (await pool.query(
      "SELECT count(*)::int AS n FROM public.transaction_history c JOIN public.transaction_history_payload p ON p.transaction_history_id = c.id " +
      "WHERE c.trans_type IN ('PARTNER_RESERVE', 'PARTNER_RESERVE_RELEASE') AND c.is_delete IS DISTINCT FROM TRUE AND c.created_at >= $1 AND c.created_at <= $2 " + extra,
      [w.dateFr, w.dateTo, ...values]
    )).rows[0].n as number;

    const all = await pageAll(query(ReservePure, w), 500);
    expect(all.rows.length).toBeGreaterThan(0);
    expectConsistent(all, w.dateFr, w.dateTo);
    expect(all.total).toBe(await sqlCount(""));
    all.rows.forEach(r => expect(["PARTNER_RESERVE", "PARTNER_RESERVE_RELEASE"]).toContain(r.transType));

    const byField: [string, string, string][] = [
      ["merchantCode", "merchantCode", "AND p.info #>> '{extData,merchantCode}' = $3"],
      ["reserveId", "reserveId", "AND p.info #>> '{extData,reserveId}' = $3"],
      ["partnerUserId", "partnerUserId", "AND p.info #>> '{extData,partnerUserId}' = $3"]
    ];
    for (const [param, field, sql] of byField) {
      const value = ({ merchantCode: sample.merchant_code, reserveId: sample.reserve_id, partnerUserId: sample.partner_user_id } as any)[param];
      if (!value) { continue; }
      const result = await pageAll(query(ReservePure, { ...w, [param]: value }), 3);
      expect(result.rows.length).toBeGreaterThan(0);
      expect(result.total).toBe(await sqlCount(sql, [value]));
      result.rows.forEach(r => expect(String(r.info.extData[field])).toBe(value));
    }

    // statusAfter is written by partner-service since GP2-4632: older data has none, and then nothing can match
    const statusAfter = sample.status_after || "AUTHORIZED";
    const after = await pageAll(query(ReservePure, { ...w, statusAfter: statusAfter + ", " }), 500);
    expect(after.total).toBe(await sqlCount("AND c.status = 'SUCCESS' AND p.info #>> '{extData,statusAfter}' = $3", [statusAfter]));
    expect(after.rows.length).toBe(after.total);
    after.rows.forEach(r => {
      expect(r.status).toBe("SUCCESS");
      expect(r.info.extData.statusAfter).toBe(statusAfter);
    });
  }, 120000);

  it("partner collection export (UC02): base conditions, every filter, paging and the raw count", async () => {
    const latestRow = (await pool.query(
      "SELECT c.created_at FROM public.transaction_history c JOIN public.transaction_history_payload p ON p.transaction_history_id = c.id " +
      "WHERE c.cd_flow = 'COLLECTION' ORDER BY c.created_at DESC LIMIT 1"
    )).rows[0];
    if (!latestRow) { console.warn("[UC02] no collection transaction in this database: skipped"); return; }
    const billStub: any = { find: () => billStub, select: () => billStub, limit: () => billStub, lean: () => billStub, exec: async () => [] };
    const ucHandler = new GetAllTransHisExportPgHandler({ models: { TransHisPgModel: model } } as any);
    const billHandler = new GetPaymentBillExportAuxiliaryHandler({ models: { PaymentBillModel: billStub } } as any);
    const w = window(7, new Date(latestRow.created_at.getTime() + 1000));
    const run = async (params: any, chunk = 3) => {
      const q = (await PartnerCollectionPure.getConfig({ ...w, ...params }, "vi", async query => billHandler.execute(query, {}, {}))).query;
      const rows: any[] = [];
      let cursor: any = 0;
      let total = 0;
      let pages = 0;
      do {
        const result = await ucHandler.execute(q, {}, { params: { cursor, limit: chunk } });
        if (pages === 0) { total = result.total; }
        rows.push(...result.data);
        cursor = result.nextCursor;
        pages++;
      } while (cursor && pages < 400);
      return { rows, total, pages };
    };

    const all = await run({});
    expect(all.rows.length).toBeGreaterThan(0);
    expectConsistent(all, w.dateFr, w.dateTo);
    all.rows.forEach(r => {
    });
    // the conditions of the CMS list screen (OPS_SCREENS), counted by plain SQL
    const screen = (await pool.query(
      "SELECT count(*)::int AS n FROM public.transaction_history c JOIN public.transaction_history_payload p ON p.transaction_history_id = c.id " +
      "WHERE c.cd_flow = 'COLLECTION' AND c.biz_type IS DISTINCT FROM 'COLLATERAL_DEPOSIT' AND c.biz_type IS DISTINCT FROM 'DEPOSIT_EWALLET' AND c.is_delete IS DISTINCT FROM TRUE AND c.created_at >= $1 AND c.created_at <= $2",
      [w.dateFr, w.dateTo]
    )).rows[0].n;
    console.log("[UC02] window", w.dateFr, "->", w.dateTo, "| export rows:", all.total, "| rows of the CMS list screen:", screen);
    expect(all.total).toBe(screen);

    const sample = all.rows[0];
    const one = await run({ transId: sample.transId });
    expect(one.rows.map(r => r.transId)).toEqual([sample.transId]);

    const byStatus = await run({ status: sample.status });
    expectConsistent(byStatus, w.dateFr, w.dateTo);
    byStatus.rows.forEach(r => expect(r.status).toBe(sample.status));

    const email = sample.info?.masterMerchantInfo?.email;
    if (email && email.length >= 3) {
      const byEmail = await run({ merchantEmail: email.slice(0, Math.max(3, email.indexOf("@"))) });
      expect(byEmail.rows.map(r => r.transId)).toContain(sample.transId);
    }
    const code = sample.info?.merchantInfo?.code;
    if (code && code.length >= 3) {
      const byCode = await run({ payeeCode: code });
      expect(byCode.rows.map(r => r.transId)).toContain(sample.transId);
      expect((await run({ payeeType: "USER" })).rows.length).toBe(0);
    }
    if (sample.info?.billId !== undefined && sample.info?.billId !== null) {
      const byBill = await run({ billId: String(sample.info.billId) });
      expect(byBill.rows.map(r => r.transId)).toContain(sample.transId);
      byBill.rows.forEach(r => expect(String(r.info.billId)).toBe(String(sample.info.billId)));
    }
    expect((await run({ serviceCode: "OTHER_SERVICE" })).rows.length).toBe(0);
    if (sample.serviceCode) {
      (await run({ serviceCode: sample.serviceCode })).rows.forEach(r => expect(r.serviceCode).toBe(sample.serviceCode));
    }
  }, 300_000);

  it("health ping answers", async () => {
    await expect(model.ping()).resolves.toBeUndefined();
  });
});

describe.skipIf(!pgUrl || !mongoUrl)("Mongo vs Postgres parity (a few cases; the full list is test/tools/trans-his-parity.ts)", () => {
  it("has no difference", async () => {
    const lines: string[] = [];
    const result = await runParity({
      pgUrl: pgUrl as string,
      mongoUrl: mongoUrl as string,
      only: /^(th Aug CASHIN|th sort transFee asc \(|int default wide|int nested|x th inclusive|x th info param|x int sort noted asc|payout)/,
      log: line => lines.push(line)
    });
    expect(result.differences, lines.join("\n")).toBe(0);
    expect(result.casesRun).toBeGreaterThan(0);
  }, 600_000);
});
