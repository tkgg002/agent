"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const assert = require("assert");
const { execFileSync } = require("child_process");

const REPO = "/Users/trainguyen/Documents/work/centralized-export-service";
const SNAP = "/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v2-2026-11-19/scratch/head_gp2_4633_v2";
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
  const QueryHandlerFactory = loadFile(
    path.join(SNAP, "domain/QueryHandlerFactory.ts"),
    path.join(REPO, "domain/QueryHandlerFactory.ts")
  ).default;
  const QueryBus = loadFile(
    path.join(REPO, "domain/QueryBus.ts"),
    path.join(REPO, "domain/QueryBus.ts")
  ).default;

  // 1. Verify all v1 blockers/majors are fixed
  let invertedRejected = false;
  try {
    Pure.validate({ dateFr: "2026-11-19T00:00:00.000Z", dateTo: "2025-01-01T00:00:00.000Z" });
  } catch (_e) {
    invertedRejected = true;
  }
  assert.strictEqual(invertedRejected, true, "Inverted date range must be rejected");

  const fSpaced = Pure.buildFilter({ status: "FAILED, SUCCESS", statusAfter: "AUTHORIZED," });
  assert.deepStrictEqual(fSpaced.status, { $in: ["SUCCESS"] });
  assert.deepStrictEqual(fSpaced["info.extData.statusAfter"], { $in: ["AUTHORIZED"] });
  const fBlank = Pure.buildFilter({ reserveId: "   ", statusAfter: " , " });
  assert.strictEqual("info.extData.reserveId" in fBlank, false);
  assert.strictEqual("info.extData.statusAfter" in fBlank, false);
  assert.strictEqual(Pure.toNumber("   "), null);
  assert.strictEqual(Pure.toNumber(mongoose.Types.Decimal128.fromString("1250000")), 1250000);
  assert.strictEqual(Pure.safeText("\n=1+1"), "'\n=1+1");

  // 2. Verify TransHisPgModel projection with Pure.SELECT_FIELDS & compileFilter SQL
  const cfg = Pure.getConfig({
    dateFr: "2026-11-01T00:00:00.000Z",
    dateTo: "2026-11-15T23:59:59.999Z",
    reserveId: "R-1",
    statusAfter: "AUTHORIZED, PENDING",
  });
  assert.strictEqual(cfg.chunkSize, 500);
  const bindVals = [];
  const sql = PgQuery.compileFilter(cfg.query.filter, bindVals);
  const usedPlaceholders = Array.from(new Set((sql.match(/\$\d+/g) || []).map((p) => Number(p.slice(1))))).sort((a, b) => a - b);
  assert.deepStrictEqual(usedPlaceholders, Array.from({ length: bindVals.length }, (_, i) => i + 1));

  // Verify S2 observation: direct compileFilter({ "info.extData.statusAfter": { $in: [] } }) pushes 1 unused bind param
  const emptyInVals = [];
  const emptyInSql = PgQuery.compileFilter({ "info.extData.statusAfter": { $in: [] }, transId: "T1" }, emptyInVals);
  const emptyInUnboundLeak = emptyInSql === "FALSE\n\t\tAND core.trans_id = $2" && emptyInVals.length === 2;
  assert.strictEqual(emptyInUnboundLeak, true);

  // Project a real Postgres row shape through toHistoryProjection with normalizeSelect(SELECT_FIELDS)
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
        unselectedSecret: "should-be-stripped",
      },
      sender: { customerId: "C1", phone: "0901234567", fullName: "Nguyen Van A", unselectedAvatar: "x" },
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
  assert.strictEqual("unselectedSecret" in projectedDoc.info, false);
  assert.strictEqual("unselectedAvatar" in projectedDoc.sender, false);

  // 3. Run REAL BaseExportProcessor SAGA happy path AND real subQuery error path (Rule 5B extension-point error path)
  const exportDir = fs.mkdtempSync(path.join(os.tmpdir(), "gp2-4633-v2-saga-"));
  process.env.EXPORT_STORAGE_PATH = exportDir;

  const runRealSaga = async (jobId, merchantShouldThrow) => {
    const events = [];
    const errorsLogged = [];
    const logger = { info() {}, warn() {}, debug() {}, error: (...args) => errorsLogged.push(String(args[0])) };
    const mainProcess = {
      models: {
        TransHisPgModel: {
          getPage: async () => ({ data: [projectedDoc], nextCursor: null }),
          countDocuments: async () => 1,
        },
        MerchantModel: {
          find: () => ({
            select: () => ({
              lean: () => ({
                exec: async () => {
                  if (merchantShouldThrow) throw new Error("Simulated Mongo network timeout on MerchantModel");
                  return [{ merchantCode: "MC_A", merchantEmail: "live@mc.vn", name: "Live Merchant Co" }];
                },
              }),
            }),
          }),
        },
      },
      logger,
      isDbConnected: () => true,
    };
    const factory = new QueryHandlerFactory();
    factory.registerHandlers(mainProcess);
    const queryBus = new QueryBus(factory);
    const params = { exportType: "PartnerUserReserveExport", dateFr: "2026-11-01T00:00:00.000Z", dateTo: "2026-11-15T23:59:59.999Z" };
    const ctx = {
      params,
      meta: { langCode: "vi", currentUser: { userId: "ops-1", merchantId: null } },
      broker: { logger, emit() {} },
    };
    const redis = {
      enqueue: async () => {},
      setJobProgress: async (_id, _pct, status, extra) => events.push({ status, extra }),
    };
    const proc = new ExportMod.PartnerUserReserveExport(ctx, queryBus, redis);
    await proc.execute({ jobId, exportType: "PartnerUserReserveExport", langCode: "vi", params, currentUser: ctx.meta.currentUser }, mainProcess);
    const done = events.find((e) => e.status === "COMPLETED");
    const now = new Date();
    const xlsxPath = path.join(exportDir, String(now.getFullYear()), String(now.getMonth() + 1), done.extra.fileUrl);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(xlsxPath);
    const row2 = Array.from(wb.worksheets[0].getRow(2).values).slice(1);
    return { status: done.status, row2, errorsLogged };
  };

  const happy = await runRealSaga("job-happy", false);
  const subErr = await runRealSaga("job-suberr", true);
  fs.rmSync(exportDir, { recursive: true, force: true });

  assert.strictEqual(happy.row2[0], 1);
  assert.strictEqual(happy.row2[8], "live@mc.vn");
  assert.strictEqual(happy.row2[12], 1000000);
  assert.strictEqual(happy.row2[13], 1300000);
  assert.strictEqual(happy.row2[15], "'\n=1+1");

  // On subQuery error, BaseExportProcessor logs error and falls back cleanly to extData.merchant.email / name!
  assert.strictEqual(subErr.status, "COMPLETED");
  assert.strictEqual(subErr.errorsLogged.length, 1);
  assert.strictEqual(subErr.row2[8], "fallback@mc.vn");
  assert.strictEqual(subErr.row2[9], "Fallback Name");

  console.log("PROBE_GP2_4633_V2_OK", JSON.stringify({
    designSourceModels: ["TransHisPgModel", "MerchantModel"],
    chunkSize: cfg.chunkSize,
    happyMerchantEmail: happy.row2[8],
    subErrFallbackEmail: subErr.row2[8],
    balances: [happy.row2[12], happy.row2[13]],
    lfNeutralized: happy.row2[15],
    emptyInUnboundLeakObserved: emptyInUnboundLeak,
  }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
