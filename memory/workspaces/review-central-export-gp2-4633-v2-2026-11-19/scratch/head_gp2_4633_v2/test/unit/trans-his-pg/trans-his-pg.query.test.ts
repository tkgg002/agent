import { describe, it, expect } from "vitest";
import {
  approvedRegex,
  compileFilter,
  decodeCursor,
  encodeCursor,
  normalizeSelect,
  pageSegments,
  resolveSort,
  TransHisPgUnsupportedError
} from "../../../models/trans-his-pg/trans-his-pg.query";
import * as TransHisPure from "../../../logics/export/trans-his/trans-his-export.pure";
import * as CollectionPure from "../../../logics/export/trans-his/trans-his-collection-export.pure";
import * as InternalPure from "../../../logics/export/trans-his/internal-transfer-export.pure";
import * as ReservePure from "../../../logics/export/trans-his/partner-user-reserve-export.pure";
import * as PartnerCollectionPure from "../../../logics/export/trans-his/partner-collection-trans-export.pure";
import * as PartnerDisbursementPure from "../../../logics/export/trans-his/partner-disbursement-trans-export.pure";

const range = { dateFr: "2026-07-01T00:00:00.000Z", dateTo: "2026-07-31T23:59:59.999Z" };
const compile = (filter: any) => {
  const values: unknown[] = [];
  const sql = compileFilter(filter, values);
  return { sql, values };
};
const exportFilter = (pure: any, params: any) => pure.getConfig({ ...range, ...params }, "vi").query.filter;
const refused = (filter: any) => expect(() => compile(filter)).toThrow(TransHisPgUnsupportedError);
const placeholders = (sql: string) => Array.from(new Set((sql.match(/\$\d+/g) || []).map(p => Number(p.slice(1))))).sort((a, b) => a - b);

describe("compileFilter: partner user reserve export (UC04)", () => {
  it("builds every UC04.R03 filter: transType $in, extData equals, statusAfter $in, status $in, createdAt range", () => {
    const filter = ReservePure.buildFilter({
      reserveId: "R1", merchantCode: "MC1", partnerUserId: "U1", statusAfter: "AUTHORIZED, PENDING", ...range
    });
    const { sql, values } = compile(filter);
    expect(sql).toContain("core.trans_type = ANY($1::text[])");
    expect(sql).toContain("core.status = ANY(");
    expect(sql).toContain("core.is_delete IS DISTINCT FROM TRUE");
    expect(sql).toContain("core.created_at >=");
    expect(values).toContainEqual(["PARTNER_RESERVE", "PARTNER_RESERVE_RELEASE"]);
    expect(values).toContainEqual(["AUTHORIZED", "PENDING"]);
    expect(values).toContain("R1");
    expect(values).toContain("MC1");
    expect(values).toContain("U1");
    expect(values).toContain('$."extData"."reserveId"[*]');
    expect(values).toContain('$."extData"."statusAfter"[*]');
    // $in on a JSON string path: a stored string equal to one of the items
    expect(sql).toContain("(cand.v #>> '{}') = ANY(");
    expect(placeholders(sql)).toEqual(Array.from({ length: placeholders(sql).length }, (_v, i) => i + 1));
  });

  it("an empty statusAfter list matches nothing; the extData paths take nothing else", () => {
    expect(compile({ "info.extData.statusAfter": { $in: [] } }).sql).toBe("FALSE");
    refused({ "info.extData.statusAfter": "AUTHORIZED" });
    refused({ "info.extData.statusAfter": { $in: [1] } });
    refused({ "info.extData.reserveId": { $in: ["R1"] } });
    refused({ "info.extData.reserveId": { $regex: "R", $options: "i" } });
    refused({ "info.extData.other": "x" });
  });
});

describe("compileFilter: every shape the exports build", () => {
  it("trans-his export: sysTrans $ne, transType $in, createdAt range", () => {
    const { sql, values } = compile(exportFilter(TransHisPure, { transType: "PAY,CASHIN" }));
    expect(sql).toContain("core.sys_trans IS DISTINCT FROM TRUE");
    expect(sql).toContain("core.trans_type = ANY($1::text[])");
    expect(sql).toContain("core.created_at >= $2::timestamptz");
    expect(sql).toContain("core.created_at <= $3::timestamptz");
    expect(values[0]).toEqual(["PAY", "CASHIN"]);
    expect(values.slice(1)).toEqual(["2026-07-01T00:00:00.000Z", "2026-07-31T23:59:59.999Z"]);
    expect(placeholders(sql)).toEqual([1, 2, 3]);
  });

  it("keeps the createdAt bounds inclusive ($gte, $lte) and honours exclusive ones", () => {
    const inclusive = compile({ createdAt: { $gte: new Date("2026-01-01T00:00:00Z"), $lte: new Date("2026-01-02T00:00:00Z") } }).sql;
    expect(inclusive).toContain(">=");
    expect(inclusive).toContain("<=");
    const exclusive = compile({ createdAt: { $gt: new Date("2026-01-01T00:00:00Z"), $lt: new Date("2026-01-02T00:00:00Z") } }).sql;
    expect(exclusive).toMatch(/created_at > \$1::timestamptz\s+AND core.created_at < \$2::timestamptz/);
  });

  it("transId, status $in, partnerCode, transIdRef params", () => {
    const { sql, values } = compile(exportFilter(TransHisPure, { transId: "T1", status: "SUCCESS,FAILED", partnerCode: "P1" }));
    expect(sql).toContain("core.trans_id = $");
    expect(sql).toContain("core.status = ANY(");
    expect(sql).toContain("core.partner_code = $");
    expect(values).toContain("T1");
    expect(values).toContainEqual(["SUCCESS", "FAILED"]);
    expect(values).toContain("P1");
  });

  it("customerId / phone: $or over sender and receiver columns (phone wins when both are given)", () => {
    const customer = compile(exportFilter(TransHisPure, { customerId: "C1" }));
    expect(customer.sql).toMatch(/\(\(core.sender_customer_id = \$\d+\)\s+OR \(core.receiver_customer_id = \$\d+\)\)/);
    const phone = compile(exportFilter(TransHisPure, { customerId: "C1", phone: "0901" }));
    expect(phone.sql).toContain("core.sender_phone");
    expect(phone.sql).not.toContain("customer_id");
  });

  it("walletPayOnly: excludes COLLECTION_DISBURSEMENT and requires PAY rows to have channelId WALLET and non-null serviceCode, preserving customerId/phone $or", () => {
    const { sql, values } = compile(exportFilter(TransHisPure, { customerId: "C1", walletPayOnly: "true" }));
    expect(sql).toMatch(/\(\(core\.sender_customer_id = \$\d+\)\s+OR \(core\.receiver_customer_id = \$\d+\)\)/);
    expect(sql).toContain("core.service_code IS DISTINCT FROM $");
    expect(sql).toMatch(/\(\(core\.trans_type IS DISTINCT FROM \$\d+\)\s+OR \(core\.trans_type = \$\d+ AND core\.channel_id = \$\d+ AND core\.service_code IS NOT NULL\)\)/);
    expect(values).toContain("COLLECTION_DISBURSEMENT");
    expect(values).toContain("PAY");
    expect(values).toContain("WALLET");
  });

  it("the default transType list includes ADJUST, so the adjustWalletType condition is part of the default export", () => {
    expect(compile(exportFilter(TransHisPure, {})).sql).toContain("adjustWalletType");
  });

  it("ADJUST: info.adjustWalletType $in [1, null] also matches a missing field", () => {
    const { sql, values } = compile(exportFilter(TransHisPure, { transType: "ADJUST,PAY" }));
    expect(sql).toContain("jsonb_path_query(payload.info");
    expect(sql).toContain("= ANY($");
    expect(sql).toContain("cand.v = 'null'::jsonb");
    expect(sql).toContain("NOT payload.info ? 'adjustWalletType'");
    expect(sql).toContain("NOT COALESCE(jsonb_path_exists(payload.info");
    expect(values).toContainEqual(["1"]);
    expect(values).toContain("$.\"adjustWalletType\"[*]");
    // no ADJUST: no such condition
    expect(compile(exportFilter(TransHisPure, { transType: "PAY" })).sql).not.toContain("adjustWalletType");
  });

  it("only numbers (no null) in $in: no missing-field branch", () => {
    const { sql } = compile({ "info.adjustWalletType": { $in: [1, 2] } });
    expect(sql).not.toContain("jsonb_path_exists");
    expect(sql).toContain("EXISTS (SELECT 1 FROM jsonb_path_query");
  });

  it("sysTrans param: text cast like Mongoose, unknown text throws", () => {
    expect(compile(exportFilter(TransHisPure, { sysTrans: "true" })).sql).toContain("core.sys_trans IS TRUE");
    expect(compile(exportFilter(TransHisPure, { sysTrans: "false" })).sql).toContain("core.sys_trans IS FALSE");
    expect(() => compile(exportFilter(TransHisPure, { sysTrans: "maybe" }))).toThrow(TypeError);
    expect(compile({ sysTrans: { $ne: false } }).sql).toContain("IS DISTINCT FROM FALSE");
  });

  it("a key no document can have (the characters of the string `info` param) is FALSE, not a refusal: Mongo matches nothing, the export is empty", () => {
    expect(compile({ "0": "{" }).sql).toBe("FALSE");
    expect(compile({ foo: 1, "a.b": "x" }).sql).toBe("FALSE\n\t\tAND FALSE");
    expect(compile({ transId: "T", x: { $in: ["a"] } }).sql).toBe("core.trans_id = $1\n\t\tAND FALSE");
    // the real param path: info is a string, so the pure file spreads its characters as keys
    const filter = exportFilter(TransHisPure, { info: "{a:1}" });
    expect(Object.keys(filter)).toEqual(expect.arrayContaining(["0", "1", "4"]));
    const { sql, values } = compile(filter);
    expect(sql.split("\n\t\tAND ").filter(part => part === "FALSE")).toHaveLength(5);
    expect(values).not.toContain("{");
    for (const pure of [CollectionPure]) {
      expect(compile(exportFilter(pure, { info: "xy" })).sql).toMatch(/(^|AND )FALSE(\n|$)/m);
    }
    // still loud for what is not a value Mongo can compare as a string / number
    refused({ "0": null });
    refused({ "0": { a: 1 } });
    refused({ "0": "a\u0000b" });
    refused({ "0": { $ne: "x" } });
  });

  it("transIdRef / transIdRefs: a name no document has never matches", () => {
    expect(compile({ transIdRef: "X" }).sql).toBe("FALSE");
    expect(compile({ transIdRef: { $in: ["X", "Y"] } }).sql).toBe("FALSE");
    expect(compile({ transId: "T", transIdRef: "X" }).sql).toContain("AND FALSE");
  });

  it("collection export: masterMerchantEmail and connector are type-strict string paths of info", () => {
    const { sql, values } = compile(exportFilter(CollectionPure, { masterMerchantEmail: "a@b.c", connector: "bidv" }));
    expect(sql).toContain("jsonb_typeof(cand.v) = 'string' AND (cand.v #>> '{}') = $");
    expect(values).toContain("$.\"masterMerchantInfo\".\"merchantEmail\"[*]");
    expect(values).toContain("$.\"bankConnector\"[*]");
    expect(values).toContain("a@b.c");
    expect(values).toContain("bidv");
  });

  it("partner collection export: every filter of UC02 compiles to bound SQL", () => {
    const filter = PartnerCollectionPure.buildFilter({
      transId: "T1",
      status: "SUCCESS,FAILED",
      merchantEmail: "a.b@x.com",
      payeeCode: "MC01",
      billId: "123",
      ...range
    });
    const { sql, values } = compile(filter);
    expect(sql).toContain("core.cd_flow = $");
    expect(sql).toContain("core.biz_type IS NULL OR NOT (core.biz_type = ANY(");
    expect(sql).toContain("core.status = ANY(");
    expect(values).toContain("COLLECTION");
    expect(values).toContain('$."masterMerchantInfo"."email"[*]');
    expect(values).toContain('$."merchantInfo"."code"[*]');
    expect(values).toContain('$."billId"[*]');
    expect(values).toContainEqual(["123"]);
    expect(placeholders(sql)).toEqual(Array.from({ length: values.length }, (_v, i) => i + 1));
  });

  it("partner collection base: cdFlow equals, bizType $nin keeps a missing or null bizType", () => {
    const { sql, values } = compile(PartnerCollectionPure.baseFilter());
    expect(sql).toBe("core.cd_flow = $1\n\t\tAND (core.biz_type IS NULL OR NOT (core.biz_type = ANY($2::text[])))\n\t\tAND core.is_delete IS DISTINCT FROM TRUE");
    expect(values).toEqual(["COLLECTION", ["COLLATERAL_DEPOSIT", "DEPOSIT_EWALLET"]]);
    // isDelete takes {$ne: boolean} or a boolean: a deleted row is out, a null flag stays in
    expect(compile({ isDelete: { $ne: true } }).sql).toBe("core.is_delete IS DISTINCT FROM TRUE");
    refused({ isDelete: { $ne: "true" } });
    refused({ isDelete: { $in: [true] } });
    expect(compile({ bizType: { $nin: [] } }).sql).toBe("TRUE");
    refused({ cdFlow: { $in: ["COLLECTION"] } });
    refused({ bizType: "X" });
    refused({ bizType: { $in: ["X"] } });
  });

  it("partner disbursement export: every filter of opsSearchDisbursementTrans compiles to its classification column", () => {
    const filter = PartnerDisbursementPure.buildFilter({
      transId: "T1",
      status: "SUCCESS,FAILED",
      serviceCode: "COLLECTION_DISBURSEMENT",
      merchantTransId: "MT.01",
      billId: "123",
      channelId: "BANK_TRANSFER",
      connector: "NAPAS",
      payerType: "MERCHANT",
      payerCode: "MC01",
      merchantEmail: "a@x.com",
      ...range
    }, { payer: "m-payer", master: "m-master" });
    const { sql, values } = compile(filter);
    expect(sql).toContain("core.cd_flow = $");
    expect(sql).toContain("core.is_delete IS DISTINCT FROM TRUE");
    expect(sql).toContain("core.merchant_trans_id COLLATE \"C\" ~* $");
    expect(sql).toContain("core.connector_code = $");
    expect(sql).toContain("core.sender_party_type = $");
    expect(sql).toMatch(/\(\(core\.merchant_info_id = ANY\(\$\d+::text\[\]\)\)\s+OR \(core\.sender_merchant_id = ANY\(\$\d+::text\[\]\)\)\)/);
    expect(values).toEqual(expect.arrayContaining(["DISBURSEMENT", "napas", "MERCHANT", ["m-payer"], ["m-master"]]));
    expect(placeholders(sql)).toEqual(Array.from({ length: values.length }, (_v, i) => i + 1));
  });

  it("partner disbursement export: a merchant lookup that found nothing matches no row", () => {
    const { sql } = compile(PartnerDisbursementPure.buildFilter({ payerCode: "NOPE", merchantEmail: "none@x.vn" }, {}));
    expect(sql).toContain("(FALSE)\n\t\t\tOR (FALSE)");
    refused({ connectorCode: { $regex: "nap", $options: "i" } });
    refused({ "sender.merchantId": "m1" });
  });

  it("info.billId $in: a number matches the stored number (Extended JSON or plain) and the stored string", () => {
    const { sql, values } = compile({ "info.billId": { $in: [123, "123"] } });
    expect(sql).toContain("jsonb_typeof(cand.v) = 'string'");
    expect(sql).toContain("jsonb_typeof(cand.v) = 'number'");
    expect(sql).toContain("$numberInt");
    expect(values).toContainEqual(["123"]);
    expect(compile({ "info.billId": { $in: [] } }).sql).toBe("FALSE");
    refused({ "info.billId": { $in: [null] } });
    refused({ "info.billId": { $in: [{ $gt: 1 }] } });
    refused({ "info.billId": { $gt: 1 } });
  });

  it("info.merchantInfo.code $exists: false is the payeeType USER filter, a stored null still exists", () => {
    const missing = compile(PartnerCollectionPure.buildFilter({ payeeType: "USER" }));
    expect(missing.sql).toContain("NOT COALESCE(jsonb_path_exists(payload.info, $");
    expect(missing.values).toContain('$."merchantInfo"."code"');
    expect(compile({ "info.merchantInfo.code": { $exists: true } }).sql).toBe("COALESCE(jsonb_path_exists(payload.info, $1::jsonpath), FALSE)");
    refused({ "info.merchantInfo.code": { $exists: 1 } });
    refused({ "info.merchantInfo.code": { $exists: false, $ne: "x" } });
    refused({ "info.desc": { $exists: false } });
  });

  it("internal transfer: case-insensitive regexes are bound, never inlined", () => {
    const filter = exportFilter(InternalPure, { partnerCode: " ibt1 ", receiverAccount: "4502", originalTransHisId: "abc" });
    const { sql, values } = compile(filter);
    expect(sql).toContain('core.partner_code COLLATE "C" ~* $');
    expect(sql).toContain('(cand.v #>> \'{}\') COLLATE "C" ~* $');
    expect(values).toContain("$.\"bankTransferResponse\".\"partnerCode\"[*]");
    expect(sql).toContain('core.receiver_credit COLLATE "C" ~* $');
    expect(sql).toContain('core.original_trans_his_id COLLATE "C" ~* $');
    expect(values).toEqual(expect.arrayContaining(["ibt1", "4502", "abc"]));
    expect(sql).not.toContain("ibt1");
    expect(sql).not.toContain("4502");
  });

  it("internal transfer: $expr senderAccount ($regexMatch of $ifNull) and connector ($eq of $ifNull)", () => {
    const sender = compile(exportFilter(InternalPure, { senderAccount: "^86" }));
    expect(sender.sql).toContain("payload.info -> 'bankAccountNumber'");
    expect(sender.sql).toContain("payload.sender -> 'bankAccount'");
    expect(sender.sql).toContain('COLLATE "C" ~* $');
    expect(sender.values).toContain("\\A86");
    const connector = compile(exportFilter(InternalPure, { connector: "bidv" }));
    expect(connector.sql).toContain("payload.info -> 'bankConnector'");
    expect(connector.sql).toContain("payload.info -> 'connector'");
    expect(connector.sql).toContain("(x.v #>> '{}') = $");
    expect(connector.values).toContain("bidv");
  });

  it("internal transfer: REFUND_CASHIN with sysTrans true is an $or of whole filters (nested $or inside)", () => {
    const filter = exportFilter(InternalPure, { transType: "INTERNAL_BANK_TRANSFER,REFUND_CASHIN", sysTrans: "true", partnerCode: "goop" });
    expect(Object.keys(filter)).toEqual(["$or"]);
    const { sql, values } = compile(filter);
    expect(sql.match(/core.partner_code COLLATE "C" ~\* /g)).toHaveLength(2);
    expect(sql).toContain("core.sys_trans IS TRUE");
    expect(sql).toContain("core.trans_type = $");
    expect(sql).toContain("core.trans_type = ANY($");
    expect(values.filter(v => v === "REFUND_CASHIN")).toHaveLength(1);
    expect(placeholders(sql)).toEqual(Array.from({ length: values.length }, (_v, i) => i + 1));
  });

  it("an empty $in is no match", () => {
    expect(compile({ transType: { $in: [] } }).sql).toBe("FALSE");
  });

  it("null / undefined in a transId $in match nothing (transId is never null); in another path they are refused", () => {
    expect(compile({ transId: { $in: ["A", null, undefined, 5] } })).toEqual({ sql: "core.trans_id = ANY($1::text[])", values: [["A", "5"]] });
    expect(compile({ transId: { $in: [null, undefined] } }).sql).toBe("FALSE");
    refused({ transId: null });
    refused({ status: { $in: ["A", null] } });
    refused({ transId: { $in: [{ $ne: 1 }] } });
  });

  it("payout lookup shape: transId $in list", () => {
    const { sql, values } = compile({ transId: { $in: ["A", "B"] } });
    expect(sql).toBe("core.trans_id = ANY($1::text[])");
    expect(values).toEqual([["A", "B"]]);
  });

  it("a number on a String path is cast to its text", () => {
    expect(compile({ transId: 123 }).values).toEqual(["123"]);
  });
});

describe("compileFilter: refusals (loud, before any SQL)", () => {
  it("a key below a stored field that is not listed", () => {
    refused({ "info.foo": 1 });
    refused({ "sender.bankAccount": "x" });
    refused({ noted: "x" });
    refused({ info: { a: 1 } });
  });
  it("operator injection on a known key", () => {
    refused({ transId: { $ne: "x" } });
    refused({ "info.bankConnector": { $ne: "x" } });
    refused({ "info.partnerCode": { $where: "1" } });
  });
  it("top-level operators other than $or / $and / $expr", () => {
    refused({ $where: "1" });
    refused({ $nor: [{ transId: "x" }] });
  });
  it("unknown $expr and unsupported regex forms", () => {
    refused({ $expr: { $eq: ["$a", "$b"] } });
    refused({ $expr: { $regexMatch: { input: "$info.x", regex: "a", options: "i" } } });
    refused({ "info.partnerCode": { $regex: "a" } });
    refused({ "info.partnerCode": { $regex: "a", $options: "m" } });
    refused({ "info.partnerCode": { $regex: /a/ } });
    refused({ transId: { $regex: "a", $options: "i" } });
  });
  it("wrong value types", () => {
    refused({ transId: { x: 1 } });
    refused({ transId: ["a"] });
    refused({ transId: null });
    refused({ "info.bankConnector": 5 });
    refused({ createdAt: { $gte: "2026-01-01" } });
    refused({ createdAt: { $gte: new Date("x") } });
    refused({ createdAt: {} });
    refused({ createdAt: new Date() });
    refused({ transId: "a\u0000b" });
    refused({ "info.adjustWalletType": { $in: ["1"] } });
    refused({ "info.adjustWalletType": 1 });
  });
  it("empty / non-object filters, empty $or / $and, too deep $or / $and", () => {
    refused({});
    refused(null);
    refused({ $or: [] });
    refused({ $or: [1] });
    refused({ $or: [{ $or: [{ $or: [{ $or: [{ $or: [{ transId: "x" }] }] }] }] }] });
    refused({ $and: [] });
    refused({ $and: [1] });
    refused({ $and: [{}] });
    refused({ $and: [{ $and: [{ $and: [{ $and: [{ $and: [{ transId: "x" }] }] }] }] }] });
  });
});

describe("resolveSort", () => {
  it("defaults to createdAt newest first", () => {
    for (const sort of [undefined, null, {}]) {
      expect(resolveSort(sort)).toMatchObject({ expr: "core.created_at", type: "timestamptz", direction: "DESC" });
    }
  });
  it("maps the sort keys the export builds", () => {
    expect(resolveSort({ createdAt: 1 })).toMatchObject({ direction: "ASC", type: "timestamptz" });
    expect(resolveSort({ "sender.fullName": -1 })).toMatchObject({ expr: "core.sender_full_name COLLATE \"C\"", type: "text", direction: "DESC" });
    expect(resolveSort({ value: 1 })).toMatchObject({ expr: "core.value", type: "numeric" });
    expect(resolveSort({ "info.fee": -1 })).toMatchObject({ expr: "core.fee", type: "numeric" });
    expect(resolveSort({ "info.productInvestTypeName": 1 }).expr).toContain("payload.info #>> '{productInvestTypeName}'");
    expect(resolveSort({ sysTrans: 1 }).type).toBe("boolean");
  });
  it("a name no document has sorts nothing (default order); a stored but unsupported key is refused", () => {
    expect(resolveSort({ merchantAccount: 1 }).expr).toBe("core.created_at");
    expect(() => resolveSort({ error: 1 })).toThrow(TransHisPgUnsupportedError);
    expect(() => resolveSort({ "info.other": 1 })).toThrow(TransHisPgUnsupportedError);
    expect(() => resolveSort({ info: 1 })).toThrow(TransHisPgUnsupportedError);
    expect(() => resolveSort({ sender: 1 })).toThrow(TransHisPgUnsupportedError);
    expect(() => resolveSort({ "sender.bankAccount": 1 })).toThrow(TransHisPgUnsupportedError);
    expect(() => resolveSort({ idempotencyKey: 1 })).toThrow(TransHisPgUnsupportedError);
    expect(() => resolveSort({ "info.billId": 1 })).toThrow(TransHisPgUnsupportedError);
  });
  it("maps the stored fields that have a column or a String path of the schema (internal transfer passes sortBy raw)", () => {
    const columns: Record<string, string> = {
      "_id": "core.id", "noted": "core.noted", "receiver.credit": "core.receiver_credit", "receiver.email": "core.receiver_email",
      "receiver.merchantId": "core.receiver_merchant_id", "receiver.merchantCode": "core.receiver_merchant_code",
      "info.merchantInfo.id": "core.merchant_info_id", "info.masterMerchantInfo.merchantCode": "core.master_merchant_code"
    };
    for (const [key, column] of Object.entries(columns)) {
      expect(resolveSort({ [key]: 1 })).toEqual({ expr: `${column} COLLATE "C"`, type: "text", direction: "ASC" });
    }
    const json: Record<string, [string, string]> = {
      "sender.email": ["sender", "email"], "sender.avatar": ["sender", "avatar"], "sender.authId": ["sender", "authId"],
      "sender.walletId": ["sender", "walletId"], "sender.merchantId": ["sender", "merchantId"], "receiver.avatar": ["receiver", "avatar"],
      "receiver.authId": ["receiver", "authId"], "receiver.creditName": ["receiver", "creditName"], "receiver.bankCode": ["receiver", "bankCode"],
      "receiver.userId": ["receiver", "userId"], "receiver.masterMerchantId": ["receiver", "masterMerchantId"]
    };
    for (const [key, [column, name]] of Object.entries(json)) {
      const spec = resolveSort({ [key]: -1 });
      expect(spec.type).toBe("text");
      expect(spec.direction).toBe("DESC");
      expect(spec.expr).toBe(`(CASE WHEN jsonb_typeof(payload.${column} #> '{${name}}') = 'string' THEN payload.${column} #>> '{${name}}' END) COLLATE "C"`);
    }
    // the existing info paths keep their SQL
    expect(resolveSort({ "info.productInvestTypeName": 1 }).expr).toBe(
      "(CASE WHEN jsonb_typeof(payload.info #> '{productInvestTypeName}') = 'string' THEN payload.info #>> '{productInvestTypeName}' END) COLLATE \"C\""
    );
  });
  it("the internal transfer export passes sortBy raw: noted sorts, with the null order and the id tie-break of the other keys", () => {
    const sort = InternalPure.getConfig({ ...range, sortBy: "noted", sortType: "asc" }, "vi").query.sort;
    expect(sort).toEqual({ noted: 1 });
    const spec = resolveSort(sort);
    const segments = pageSegments(spec, { value: "ghi chu", id: "abc" }, 4);
    expect(segments[0].orderBy).toBe('core.noted COLLATE "C" ASC NULLS FIRST, core.id ASC');
    expect(segments[0].where).toBe('(core.noted COLLATE "C") IS NOT NULL AND ((core.noted COLLATE "C"), core.id) > ($4::text, $5::text)');
    expect(segments[0].values).toEqual(["ghi chu", "abc"]);
    const first = pageSegments(resolveSort({ noted: -1 }), null, 1);
    expect(first.map(segment => segment.where)).toEqual(['(core.noted COLLATE "C") IS NOT NULL', '(core.noted COLLATE "C") IS NULL']);
    expect(first[0].orderBy).toBe('core.noted COLLATE "C" DESC NULLS LAST, core.id DESC');
    // a cursor round trip of a mapped key: the text of the last row's value is bound back as text
    const next = decodeCursor(encodeCursor({ value: "abc", id: "i" }));
    expect(pageSegments(resolveSort({ "receiver.credit": 1 }), next, 1)[0].where).toContain('((core.receiver_credit COLLATE "C"), core.id) > ($1::text, $2::text)');
  });
  it("refuses several keys and any direction but 1 / -1", () => {
    expect(() => resolveSort({ createdAt: 1, value: 1 })).toThrow(TransHisPgUnsupportedError);
    expect(() => resolveSort({ createdAt: "asc" })).toThrow(TransHisPgUnsupportedError);
    expect(() => resolveSort({ createdAt: 0 })).toThrow(TransHisPgUnsupportedError);
    expect(() => resolveSort([["createdAt", 1]])).toThrow(TransHisPgUnsupportedError);
  });
});

describe("normalizeSelect", () => {
  it("accepts the select of the exports (transIdRef selects nothing) and an empty select as the whole document", () => {
    expect(normalizeSelect({ transId: 1, transIdRef: 1, info: 1, "sender.phone": 1 })).toEqual(["transId", "transIdRef", "info", "sender.phone"]);
    expect(normalizeSelect({})).toBeUndefined();
    expect(normalizeSelect(undefined)).toBeUndefined();
  });
  it("refuses unknown fields, exclusions and odd paths", () => {
    expect(() => normalizeSelect({ foo: 1 })).toThrow(TransHisPgUnsupportedError);
    expect(() => normalizeSelect({ transId: 0 })).toThrow(TransHisPgUnsupportedError);
    expect(() => normalizeSelect({ "info.$": 1 })).toThrow(TransHisPgUnsupportedError);
    expect(() => normalizeSelect("transId")).toThrow(TransHisPgUnsupportedError);
  });
});

describe("keyset cursor", () => {
  it("round trips and rejects anything it did not produce", () => {
    const cursor = { value: "2026-07-01 00:00:00.123+00", id: "65f0a1b2c3d4e5f607182930" };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
    expect(decodeCursor(encodeCursor({ value: null, id: "x" }))).toEqual({ value: null, id: "x" });
    for (const bad of [5, "", "%%%", Buffer.from("{}").toString("base64url"), Buffer.from("[1,2]").toString("base64url"), Buffer.from("[\"a\"]").toString("base64url")]) {
      expect(() => decodeCursor(bad)).toThrow(TypeError);
    }
  });

  const desc = resolveSort({});
  const asc = resolveSort({ createdAt: 1 });

  it("descending: first page is the non-null segment then the null one", () => {
    const segments = pageSegments(desc, null, 5);
    expect(segments).toHaveLength(2);
    expect(segments[0].where).toBe("(core.created_at) IS NOT NULL");
    expect(segments[0].orderBy).toBe("core.created_at DESC NULLS LAST, core.id DESC");
    expect(segments[1].where).toBe("(core.created_at) IS NULL");
    expect(segments.every(s => s.values.length === 0)).toBe(true);
  });

  it("descending after a row: row comparison (created_at, id) < (cursor), then the NULL rows", () => {
    const segments = pageSegments(desc, { value: "2026-07-01 00:00:00.123+00", id: "abc" }, 7);
    expect(segments[0].where).toBe("(core.created_at) IS NOT NULL AND ((core.created_at), core.id) < ($7::timestamptz, $8::text)");
    expect(segments[0].values).toEqual(["2026-07-01 00:00:00.123+00", "abc"]);
    expect(segments[1].where).toBe("(core.created_at) IS NULL");
  });

  it("descending after a NULL row: only the NULL rows after its id", () => {
    const segments = pageSegments(desc, { value: null, id: "abc" }, 3);
    expect(segments).toHaveLength(1);
    expect(segments[0].where).toBe("(core.created_at) IS NULL AND core.id < $3::text");
    expect(segments[0].values).toEqual(["abc"]);
  });

  it("ascending: NULL first, ids ascending, > comparison", () => {
    const first = pageSegments(asc, null, 1);
    expect(first[0].where).toBe("(core.created_at) IS NULL");
    expect(first[1].orderBy).toBe("core.created_at ASC NULLS FIRST, core.id ASC");
    const afterValue = pageSegments(asc, { value: "v", id: "i" }, 1);
    expect(afterValue).toHaveLength(1);
    expect(afterValue[0].where).toContain("((core.created_at), core.id) > ($1::timestamptz, $2::text)");
    const afterNull = pageSegments(asc, { value: null, id: "i" }, 1);
    expect(afterNull).toHaveLength(2);
    expect(afterNull[0].where).toBe("(core.created_at) IS NULL AND core.id > $1::text");
    expect(afterNull[1].where).toBe("(core.created_at) IS NOT NULL");
  });

  it("casts the cursor value to the type of the sort expression", () => {
    expect(pageSegments(resolveSort({ value: -1 }), { value: "10", id: "i" }, 1)[0].where).toContain("$1::numeric");
    expect(pageSegments(resolveSort({ status: 1 }), { value: "OK", id: "i" }, 1)[0].where).toContain("$1::text");
    expect(pageSegments(resolveSort({ sysTrans: 1 }), { value: "true", id: "i" }, 1)[0].where).toContain("$1::boolean");
  });
});

describe("approvedRegex (ported from core-trans-proxy-history-service-v2)", () => {
  it("keeps plain keywords and escaped metacharacters, translates the JavaScript-only forms", () => {
    expect(approvedRegex("abc")).toBe("abc");
    expect(approvedRegex("mc\\.payee")).toBe("mc\\.payee");
    expect(approvedRegex("a.b")).toBe("a[^\\n]b");
    expect(approvedRegex("^86")).toBe("\\A86");
    expect(approvedRegex("end$")).toBe("end(?=\\n?\\Z)");
    expect(approvedRegex("\\d+\\s\\w")).toBe("[0-9]+[ \\t\\n\\v\\f\\r][A-Za-z0-9_]");
    expect(approvedRegex("\\D\\W")).toBe("[^0-9][^A-Za-z0-9_]");
    expect(approvedRegex("[\\d_]")).toBe("[0-9_]");
    expect(approvedRegex("\\bword\\b\\B")).toBe("\\yword\\y\\Y");
    expect(approvedRegex("a\\nb\\t")).toBe("a\\nb\\t");
    expect(approvedRegex("a{2,5}(?:b|c)*")).toBe("a{2,5}(?:b|c)*");
    expect(approvedRegex("[^a-z]")).toBe("[^a-z]");
  });

  it("throws for what it cannot translate", () => {
    for (const bad of ["(unterminated", "(?<=a)b", "(?=a)", "(?!a)", "a{300}", "a}", "[]", "[^]", "[a[b]", "[\\D]", "a+?", "\\1", "\\x41", "\\u0041", "\\p{L}", "Nguyễn", "tab\u0000", "[abc"]) {
      expect(() => approvedRegex(bad), bad).toThrow("Invalid transaction history regex");
    }
  });

  it("the keyword filters bind the translated pattern, never the text, and compare under COLLATE C", () => {
    const { sql, values } = compile({ originalTransHisId: { $regex: "^T\\d+$", $options: "i" } });
    expect(sql).toBe('core.original_trans_his_id COLLATE "C" ~* $1');
    expect(values).toEqual(["\\AT[0-9]+(?=\\n?\\Z)"]);
    const expr = compile(exportFilter(InternalPure, { senderAccount: "^86" }));
    expect(expr.values).toContain("\\A86");
    expect(expr.sql).toContain('(x.v #>> \'{}\') COLLATE "C" ~* $');
    expect(compile({ "info.bankTransferResponse.partnerCode": { $regex: "a.c", $options: "i" } }).values).toContain("a[^\\n]c");
  });

  it("a keyword it cannot translate stops the export instead of matching something else", () => {
    expect(() => compile({ "receiver.credit": { $regex: "(?<=a)b", $options: "i" } })).toThrow("Invalid transaction history regex");
    expect(() => compile(exportFilter(InternalPure, { partnerCode: "Nguyễn" }))).toThrow("Invalid transaction history regex");
  });
});
