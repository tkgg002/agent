import { describe, it, expect, vi } from "vitest";
import PartnerDisbursementTransPgModel from "../../../models/trans-his-pg/partner-disbursement-trans-pg.model";
import { decodeCursor } from "../../../models/trans-his-pg/trans-his-pg.sort";

const row = (id: string, cursorCreatedAt: string): any => ({
  _id: id,
  transId: `T-${id}`,
  originalTransHisId: null,
  requestId: null,
  transType: "PAYOUT_WALLET",
  status: "SUCCESS",
  sysTrans: false,
  value: "150000",
  noted: "",
  serviceCode: "COLLECTION_DISBURSEMENT",
  channelId: "BANK_TRANSFER",
  isDelete: null,
  createdAt: new Date("2026-11-02T03:00:00Z"),
  updatedAt: null,
  info: { billId: { $numberInt: "123" }, bankConnector: "napas" },
  sender: {},
  receiver: { bankCode: "VCB" },
  error: null,
  payloadId: id,
  sourceFieldTypes: {
    _id: "objectId", info: "object", sender: "object", receiver: "object", error: "null", value: "int32",
    status: "string", transId: "string", transType: "string", sysTrans: "boolean", noted: "string",
    originalTransHisId: "null", serviceCode: "string", channelId: "string", createdAt: "date"
  },
  infoSqlNull: false,
  senderSqlNull: false,
  receiverSqlNull: false,
  errorSqlNull: false,
  cursorCreatedAt
});

const CLASSIFICATION_COLUMN_COUNT = 5;

const makePool = (...answers: any[][]) => {
  const queue = [...answers];
  const query = vi.fn(async (config: any) => {
    if (config.text.includes("information_schema.columns")) {
      return { rows: [{ total: String(CLASSIFICATION_COLUMN_COUNT) }] };
    }
    return { rows: queue.shift() ?? [] };
  });
  const dataCalls = () => query.mock.calls.filter(call => !call[0].text.includes("information_schema"));
  return { pool: { query } as any, query, dataCalls };
};

const paramCount = (text: string) => {
  const placeholders = text.match(/\$\d+/g) ?? [];
  return Math.max(0, ...placeholders.map(placeholder => Number(placeholder.slice(1))));
};
const baseCriteria = { dateFr: new Date("2026-11-01T00:00:00Z"), dateTo: new Date("2026-11-10T23:59:59Z") };

const findPage = async (pool: any, criteria: any, cursor: unknown, limit: number) =>
  new PartnerDisbursementTransPgModel(pool).getPage(criteria, cursor, limit);

describe("PartnerDisbursementTransPgModel.getPage", () => {
  it("reads non-deleted DISBURSEMENT rows newest first, with a keyset cursor on a full page", async () => {
    const rows = [row("a1", "2026-11-02 03:00:00.123456+00"), row("a2", "2026-11-02 02:00:00+00")];
    const { pool, dataCalls } = makePool(rows);
    const page = await findPage(pool, baseCriteria, null, 2);

    const config = dataCalls()[0][0];
    expect(config.text).toContain("core.is_delete IS DISTINCT FROM TRUE");
    expect(config.text).toContain("core.cd_flow = $1");
    expect(config.values[0]).toBe("DISBURSEMENT");
    expect(config.text).toContain("ORDER BY core.created_at DESC NULLS LAST, core.id DESC");
    expect(config.text).not.toContain("OFFSET");
    expect(paramCount(config.text)).toBe(config.values.length);
    expect(config.values[config.values.length - 1]).toBe(2);
    expect(config.query_timeout).toBe(300_000);
    expect(page.data[0]).toMatchObject({
      _id: "a1", transId: "T-a1", status: "SUCCESS", value: 150000, channelId: "BANK_TRANSFER", info: { billId: 123 }
    });
    expect(decodeCursor(page.nextCursor)).toEqual({ value: "2026-11-02 02:00:00+00", id: "a2" });
  });

  it("continues after the cursor row with the exact created_at text and stops when the page is not full", async () => {
    const { pool, dataCalls } = makePool([row("a3", "2026-11-01 01:00:00+00")]);
    const first = await findPage(pool, baseCriteria, null, 1);
    const { pool: nextPool, dataCalls: nextCalls } = makePool([]);
    const next = await findPage(nextPool, baseCriteria, first.nextCursor, 1);

    expect(dataCalls()).toHaveLength(1);
    const config = nextCalls()[0][0];
    expect(config.text).toMatch(/\(core\.created_at, core\.id\) < \(\$\d+::timestamptz, \$\d+\)/);
    expect(config.values).toContain("2026-11-01 01:00:00+00");
    expect(config.values).toContain("a3");
    expect(next).toEqual({ data: [], nextCursor: null });
  });

  it("translates every screen filter to its v2 column", async () => {
    const { pool, dataCalls } = makePool([]);
    await findPage(pool, {
      ...baseCriteria,
      transId: "T1",
      statuses: ["SUCCESS", "FAILED"],
      serviceCode: "COLLECTION_DISBURSEMENT",
      merchantTransIdPattern: "MT\\.01",
      channelId: "BANK_TRANSFER",
      connectorCode: "napas",
      senderPartyType: "WALLET_USER",
      payerMerchantIds: ["m-payer"],
      merchantInfoIds: ["m-master"]
    }, null, 10);

    const { text, values } = dataCalls()[0][0];
    expect(text).toContain("core.trans_id = $");
    expect(text).toContain("core.status = ANY($");
    expect(text).toContain("core.service_code = $");
    expect(text).toContain("core.merchant_trans_id COLLATE \"C\" ~* $");
    expect(text).toContain("core.channel_id = $");
    expect(text).toContain("core.connector_code = $");
    expect(text).toContain("core.sender_party_type = $");
    const ownerSql = String.raw`\(core\.merchant_info_id = ANY\(\$(\d+)::text\[\]\)`;
    const senderSql = String.raw` OR core\.sender_merchant_id = ANY\(\$\1::text\[\]\)\)`;
    const payerMatch = new RegExp(`${ownerSql}${senderSql}`);
    expect(text).toMatch(payerMatch);
    const expectedValues = ["T1", ["SUCCESS", "FAILED"], "napas", "WALLET_USER", ["m-payer"], ["m-master"]];
    expect(values).toEqual(expect.arrayContaining(expectedValues));
    expect(paramCount(text)).toBe(values.length);
  });

  it("matches a numeric billId stored as a number or as text, and a non-numeric billId as text only", async () => {
    const { pool, dataCalls } = makePool([], []);
    await findPage(pool, { ...baseCriteria, billId: "00123" }, null, 10);
    await findPage(pool, { ...baseCriteria, billId: "BILL-A" }, null, 10);

    const numeric = dataCalls()[0][0];
    expect(numeric.text).toContain("payload.info ->> 'billId' = $");
    expect(numeric.text).toContain("$numberInt");
    expect(numeric.values.filter((value: unknown) => value === "123")).toHaveLength(2);
    const text = dataCalls()[1][0];
    expect(text.text).toContain("payload.info ->> 'billId' = $");
    expect(text.text).not.toContain("$numberInt");
    expect(text.values).toContain("BILL-A");
  });

  it("matches nothing when the merchant lookup found no merchant", async () => {
    const { pool, dataCalls } = makePool([]);
    await findPage(pool, { ...baseCriteria, merchantInfoIds: [] }, null, 10);
    const { text, values } = dataCalls()[0][0];
    expect(text).toContain("core.merchant_info_id = ANY($");
    expect(values).toContainEqual([]);
  });

  it("refuses a limit that is not a positive integer, without querying", async () => {
    const { pool, query } = makePool();
    await expect(new PartnerDisbursementTransPgModel(pool).getPage(baseCriteria, null, 0)).rejects.toThrow(TypeError);
    expect(query).not.toHaveBeenCalled();
  });
});

describe("PartnerDisbursementTransPgModel classification columns", () => {
  it("checks the migration 011 columns once per model", async () => {
    const { pool, query, dataCalls } = makePool([], [{ total: "0" }]);
    const model = new PartnerDisbursementTransPgModel(pool);
    await model.getPage(baseCriteria, null, 10);
    await model.countDocuments(baseCriteria);
    const checks = query.mock.calls.filter(call => call[0].text.includes("information_schema"));
    expect(checks).toHaveLength(1);
    expect(checks[0][0].values[0]).toEqual(expect.arrayContaining(["cd_flow", "connector_code", "merchant_trans_id"]));
    expect(dataCalls()).toHaveLength(2);
  });

  it("fails with a configuration error when history v2 has not run migration 011", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ total: "0" }] });
    const model = new PartnerDisbursementTransPgModel({ query } as any);
    await expect(model.getPage(baseCriteria, null, 10)).rejects.toThrow("run migration 011");
    await expect(model.countDocuments(baseCriteria)).rejects.toThrow("run migration 011");
    expect(query).toHaveBeenCalledTimes(2);
  });
});

describe("PartnerDisbursementTransPgModel.countDocuments", () => {
  it("counts the joined rows of the same filter", async () => {
    const { pool, dataCalls } = makePool([{ total: "42" }]);
    const model = new PartnerDisbursementTransPgModel(pool);
    const total = await model.countDocuments({ ...baseCriteria, statuses: ["SUCCESS"] });
    const { text, values } = dataCalls()[0][0];
    expect(total).toBe(42);
    expect(text).toContain("SELECT count(*)");
    expect(text).toContain("JOIN public.transaction_history_payload AS payload");
    expect(text).toContain("core.cd_flow = $1");
    expect(paramCount(text)).toBe(values.length);
  });
});
