const path = require("path");
const Module = require("module");
const repoRoot = "/Users/trainguyen/Documents/work/centralized-export-service";
process.env.NODE_PATH = path.join(repoRoot, "node_modules");
Module._initPaths();
require("reflect-metadata");
require("ts-node").register({
  transpileOnly: true,
  project: path.join(repoRoot, "tsconfig.json"),
});

const headDir = path.join(__dirname, "head_8dfc47c");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (parent && parent.filename && parent.filename.startsWith(headDir) && request.startsWith(".")) {
    const candidate = path.resolve(path.dirname(parent.filename), request);
    const rel = path.relative(headDir, candidate);
    if (!rel.startsWith("..")) {
      try { return origResolve.call(this, candidate, parent, isMain, options); } catch (_) {}
      const fallback = path.join(repoRoot, rel);
      return origResolve.call(this, fallback, parent, isMain, options);
    }
  }
  return origResolve.call(this, request, parent, isMain, options);
};

const { mongo } = require("mongoose");
const { Long, Decimal128 } = mongo;
const Pure = require("./head_8dfc47c/logics/export/trans-his/partner-user-reserve-export.pure.ts");
const { compileFilter } = require("./head_8dfc47c/models/trans-his-pg/trans-his-pg.query.ts");
const { GetAllTransHisExportHandler } = require("./head_8dfc47c/domain/handlers/trans-his/GetAllTransHisExportHandler.ts");

(async () => {
  // 1. Out-of-scope allowDiskUse(true) breaks existing mock chain
  const legacyChain = {
    sort: () => legacyChain,
    select: () => legacyChain,
    limit: () => legacyChain,
    skip: () => legacyChain,
    lean: () => legacyChain,
    exec: async () => [],
  };
  const legacyHandler = new GetAllTransHisExportHandler({
    models: { TransHisModel: { find: () => legacyChain, countDocuments: async () => 0 } },
  });
  let legacyMockBrokenError = null;
  try {
    await legacyHandler.execute({ filter: {}, sort: { createdAt: -1 }, select: {} }, {}, { params: { cursor: 0, limit: 500 } });
  } catch (e) {
    legacyMockBrokenError = e.message;
  }

  // 2. jsonStringSql $in: [] binds $1 path before returning FALSE -> $1 unbound SQL parameter leak
  const vals = [];
  const sql = compileFilter({ "info.extData.statusAfter": { $in: [] }, transId: "T1" }, vals);

  // 3. Money arithmetic & BSON Long / Decimal128 / plain object / Date coercion in toNumber & reserveBalance
  const bigLong = Long.fromString("9007199254740993");
  const decBefore = Decimal128.fromString("10.1");
  const decAmount = Decimal128.fromString("0.2");
  const longReserve = Pure.reserveBalance({
    transType: "PARTNER_RESERVE",
    status: "SUCCESS",
    value: Long.fromString("1"),
    info: { receiverBalance: bigLong },
  });
  const decReserve = Pure.reserveBalance({
    transType: "PARTNER_RESERVE",
    status: "SUCCESS",
    value: decAmount,
    info: { receiverBalance: decBefore },
  });
  const nonEjsonPlainObj = Pure.toNumber({ unexpectedKey: "999" });
  const dateCoerced = Pure.toNumber(new Date("2026-11-19T00:00:00.000Z"));

  // 4. Prototype lookup in buildSort & unvalidated sortType in PartnerUserReserveExportParams
  const protoSort = Pure.buildSort({ sortBy: "toString", sortType: "asc" });
  const unvalidatedSortTypePassed = (() => {
    const v = Pure.validate({
      dateFr: "2026-04-01T00:00:00.000Z",
      dateTo: "2026-04-02T00:00:00.000Z",
      sortBy: "value",
      sortType: { nested: true },
    });
    return typeof v.sortType;
  })();

  // 5. Numeric vs string info.extData.merchantCode mismatch
  const mcFilterVals = [];
  const mcSql = compileFilter(Pure.buildFilter({ merchantCode: "77" }), mcFilterVals);

  console.log("PROBE_GP2_4633_V3_ALL_OK", JSON.stringify({
    legacyMockBrokenError,
    emptyInPlaceholdersLeak: { sql, valuesCount: vals.length, values: vals },
    moneyIssues: {
      bigLongInput: "9007199254740993",
      longReserveBefore: longReserve.before,
      longReserveAfter: longReserve.after,
      decReserveAfter: decReserve.after,
      nonEjsonPlainObj,
      dateCoerced,
    },
    protoSortKeys: Object.keys(protoSort),
    unvalidatedSortTypePassed,
    mcSqlRequiresJsonString: mcSql.includes("jsonb_typeof(cand.v) = 'string'"),
  }));
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
