"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const assert = require("assert");
const { execFileSync } = require("child_process");

const REPO = "/Users/trainguyen/Documents/work/centralized-export-service";
const SNAP = "/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v3-2026-11-19/scratch/head_8dfc47c";
const ts = require(path.join(REPO, "node_modules/typescript"));
const ExcelJS = require(path.join(REPO, "node_modules/exceljs"));
const mongoose = require(path.join(REPO, "node_modules/mongoose"));

const cache = new Map();

function gitHasFile(rel) {
  try {
    const t = execFileSync("git", ["-C", REPO, "cat-file", "-t", `origin/feat/GP2-4633:${rel}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return t === "blob";
  } catch (_e) {
    return false;
  }
}

function resolveTsFile(baseDir, req) {
  if (!req.startsWith(".")) {
    return require(require.resolve(req, { paths: [REPO] }));
  }
  const candidates = [
    path.resolve(baseDir, req),
    path.resolve(baseDir, req + ".ts"),
    path.resolve(baseDir, req + ".js"),
    path.resolve(baseDir, req, "index.ts"),
    path.resolve(baseDir, req, "index.js"),
  ];
  for (const cand of candidates) {
    const rel = path.relative(REPO, cand);
    const snapCand = !rel.startsWith("..") ? path.join(SNAP, rel) : null;
    if (snapCand && fs.existsSync(snapCand) && fs.statSync(snapCand).isFile()) {
      return loadFile(snapCand, cand);
    }
    if (!rel.startsWith("..") && gitHasFile(rel)) {
      const target = path.join(SNAP, rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const content = execFileSync("git", ["-C", REPO, "show", `origin/feat/GP2-4633:${rel}`]);
      fs.writeFileSync(target, content);
      return loadFile(target, cand);
    }
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      return loadFile(cand, cand);
    }
  }
  throw new Error(`Cannot resolve ${req} from ${baseDir}`);
}

function loadFile(physicalPath, logicalRepoPath) {
  if (cache.has(logicalRepoPath)) return cache.get(logicalRepoPath).exports;
  const mod = { exports: {} };
  cache.set(logicalRepoPath, mod);
  const src = fs.readFileSync(physicalPath, "utf8");
  const out = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
      experimentalDecorators: true,
      emitDecoratorMetadata: true,
    },
    fileName: logicalRepoPath,
  });
  const fn = vm.compileFunction(
    out.outputText,
    ["exports", "require", "module", "__filename", "__dirname"],
    { filename: logicalRepoPath }
  );
  const localRequire = (r) => resolveTsFile(path.dirname(logicalRepoPath), r);
  fn(mod.exports, localRequire, mod, logicalRepoPath, path.dirname(logicalRepoPath));
  return mod.exports;
}

async function main() {
  const { SVC_ENV } = loadFile(path.join(REPO, "svc-env.ts"), path.join(REPO, "svc-env.ts"));
  SVC_ENV.set("TRANS_HIS_EXPORT_SOURCE", "postgres");

  const Pure = loadFile(
    path.join(SNAP, "logics/export/trans-his/partner-user-reserve-export.pure.ts"),
    path.join(REPO, "logics/export/trans-his/partner-user-reserve-export.pure.ts")
  );
  const ExportMod = loadFile(
    path.join(SNAP, "logics/export/trans-his/partner-user-reserve.export.ts"),
    path.join(REPO, "logics/export/trans-his/partner-user-reserve.export.ts")
  );
  const PgQuery = loadFile(
    path.join(SNAP, "models/trans-his-pg/trans-his-pg.query.ts"),
    path.join(REPO, "models/trans-his-pg/trans-his-pg.query.ts")
  );
  const PgMapper = loadFile(
    path.join(REPO, "models/trans-his-pg/trans-his-pg.mapper.ts"),
    path.join(REPO, "models/trans-his-pg/trans-his-pg.mapper.ts")
  );
  const LegacyMongoHandlerMod = loadFile(
    path.join(SNAP, "domain/handlers/trans-his/GetAllTransHisExportHandler.ts"),
    path.join(REPO, "domain/handlers/trans-his/GetAllTransHisExportHandler.ts")
  );
  const QueryHandlerFactory = loadFile(
    path.join(SNAP, "domain/QueryHandlerFactory.ts"),
    path.join(REPO, "domain/QueryHandlerFactory.ts")
  ).default;
  const QueryBus = loadFile(
    path.join(REPO, "domain/QueryBus.ts"),
    path.join(REPO, "domain/QueryBus.ts")
  ).default;

  // 1. Test GetAllTransHisExportHandler.ts .allowDiskUse(true) breaking existing mock chain (test/unit/domain/handlers/GetAllTransHisExportHandler.test.ts:15-24)
  let legacyMockBrokenError = "";
  const existingTestMockModel = {
    find() { return this; },
    sort() { return this; },
    select() { return this; },
    limit() { return this; },
    skip() { return this; },
    lean() { return this; },
    exec: async () => [],
    countDocuments: async () => 0,
  };
  try {
    const h = new LegacyMongoHandlerMod.GetAllTransHisExportHandler({ models: { TransHisModel: existingTestMockModel } });
    await h.execute({ filter: {}, sort: { createdAt: -1 }, select: {} }, {}, { params: { cursor: 0, limit: 10 } });
  } catch (err) {
    legacyMockBrokenError = err.message;
  }
  assert.ok(legacyMockBrokenError.includes("allowDiskUse is not a function"));

  // 2. Test jsonStringSql $in: [] unbound placeholder leak
  const emptyInVals = [];
  const emptyInSql = PgQuery.compileFilter({ "info.extData.statusAfter": { $in: [] }, transId: "T1" }, emptyInVals);
  assert.strictEqual(emptyInSql, "FALSE\n\t\tAND core.trans_id = $2");
  assert.strictEqual(emptyInVals.length, 2);

  // 3. Test toNumber & reserveBalance edge cases (F-LOG-01 / B-LOG-05)
  const nonEjsonPlainObj = Pure.toNumber({ unexpectedKey: "999" });
  const dateObj = Pure.toNumber(new Date("2026-11-19T00:00:00.000Z"));
  const unsafeLong = Pure.toNumber({ $numberLong: "9007199254740993" });
  const floatSum = Pure.reserveBalance({ transType: "PARTNER_RESERVE", status: "SUCCESS", value: 0.2, info: { receiverBalance: 10.1 } });

  // 4. Test real BaseExportProcessor SAGA happy path & subQuery error path
  const paths = PgQuery.normalizeSelect(Pure.SELECT_FIELDS);
  const projectedDoc = PgMapper.toHistoryProjection(
    {
      _id: "65f0a1b2c3d4e5f607182930",
      transId: "T-RES-1",
      transType: "PARTNER_RESERVE",
      status: "SUCCESS",
      value: 300000,
      noted: "\n=1+1",
      createdAt: new Date("2026-11-10T03:00:00.000Z"),
      info: {
        receiverBalance: { $numberInt: "1000000" },
        senderBalance: { $numberInt: "50" },
        extData: { reserveId: "R-1", partnerUserId: "U-1", merchantCode: "MC_A", statusAfter: "AUTHORIZED", reserveLimit: { $numberInt: "5000000" }, merchant: { email: "fallback@mc.vn", name: "Fallback Name" } },
      },
      sender: { customerId: "C1", phone: "0901234567", fullName: "Nguyen Van A" },
      receiver: {},
      error: null,
      payloadId: "65f0a1b2c3d4e5f607182930",
      sourceFieldTypes: {
        _id: "objectId", transId: "string", transType: "string", status: "string", value: "int32",
        noted: "string", createdAt: "date", info: "object", sender: "object", receiver: "object",
      },
      infoSqlNull: false, senderSqlNull: false, receiverSqlNull: false, errorSqlNull: true,
    },
    paths
  );

  const exportDir = fs.mkdtempSync(path.join(os.tmpdir(), "gp2-4633-v3-saga-"));
  process.env.EXPORT_STORAGE_PATH = exportDir;
  const runSaga = async (jobId, shouldThrow) => {
    const events = [];
    const logger = { info() {}, warn() {}, debug() {}, error() {} };
    const mainProcess = {
      models: {
        TransHisPgModel: { getPage: async () => ({ data: [projectedDoc], nextCursor: null }), countDocuments: async () => 1 },
        MerchantModel: {
          find: () => ({ select: () => ({ lean: () => ({ exec: async () => {
            if (shouldThrow) throw new Error("Mongo MerchantModel timeout");
            return [{ merchantCode: "MC_A", merchantEmail: "live@mc.vn", name: "Live Merchant Co" }];
          } }) }) }),
        },
      },
      logger,
      isDbConnected: () => true,
    };
    const factory = new QueryHandlerFactory();
    factory.registerHandlers(mainProcess);
    const queryBus = new QueryBus(factory);
    const params = { exportType: "PartnerUserReserveExport", dateFr: "2026-11-01T00:00:00.000Z", dateTo: "2026-11-15T23:59:59.999Z" };
    const ctx = { params, meta: { langCode: "vi", currentUser: { userId: "ops-1", merchantId: null } }, broker: { logger, emit() {} } };
    const redis = { enqueue: async () => {}, setJobProgress: async (_id, _pct, status, extra) => events.push({ status, extra }) };
    const proc = new ExportMod.PartnerUserReserveExport(ctx, queryBus, redis);
    await proc.execute({ jobId, exportType: "PartnerUserReserveExport", langCode: "vi", params, currentUser: ctx.meta.currentUser }, mainProcess);
    const done = events.find((e) => e.status === "COMPLETED");
    const now = new Date();
    const xlsxPath = path.join(exportDir, String(now.getFullYear()), String(now.getMonth() + 1), done.extra.fileUrl);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(xlsxPath);
    return Array.from(wb.worksheets[0].getRow(2).values).slice(1);
  };

  const happyRow = await runSaga("job-v3-happy", false);
  const errRow = await runSaga("job-v3-err", true);
  fs.rmSync(exportDir, { recursive: true, force: true });

  console.log("PROBE_V3_OK", JSON.stringify({
    legacyMockBrokenError,
    emptyInPlaceholdersLeak: { sql: emptyInSql, valuesCount: emptyInVals.length },
    toNumberQuirks: { nonEjsonPlainObj, dateObj, unsafeLong, floatAfter: floatSum.after },
    happyEmail: happyRow[8],
    subQueryErrorFallbackEmail: errRow[8],
  }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
