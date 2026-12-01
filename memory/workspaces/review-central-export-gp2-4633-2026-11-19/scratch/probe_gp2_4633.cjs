"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const REPO = "/Users/trainguyen/Documents/work/centralized-export-service";
const SNAP = "/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-2026-11-19/scratch/head_gp2_4633";
const ts = require(path.join(REPO, "node_modules/typescript"));

const cache = new Map();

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
  const Pure = loadFile(
    path.join(SNAP, "logics/export/trans-his/partner-user-reserve-export.pure.ts"),
    path.join(REPO, "logics/export/trans-his/partner-user-reserve-export.pure.ts")
  );
  const ExportMod = loadFile(
    path.join(SNAP, "logics/export/trans-his/partner-user-reserve.export.ts"),
    path.join(REPO, "logics/export/trans-his/partner-user-reserve.export.ts")
  );
  const PgQuery = loadFile(
    path.join(REPO, "models/trans-his-pg/trans-his-pg.query.ts"),
    path.join(REPO, "models/trans-his-pg/trans-his-pg.query.ts")
  );

  // 1. Reproduce F-01: Hardcoded TransHisModel fails prerequisites when only TransHisPgModel is active, and omits chunkSize: 500
  const ctx = {
    params: { dateFr: "2026-11-01T00:00:00.000Z", dateTo: "2026-11-10T00:00:00.000Z" },
    meta: { langCode: "vi" },
    broker: { logger: { info() {}, warn() {}, error() {} }, emit() {} },
  };
  const proc = new ExportMod.PartnerUserReserveExport(ctx, {}, {});
  const cfg = proc.getConfig();
  assert.strictEqual(cfg.chunkSize, undefined, "chunkSize is omitted (falls back to 5000)");
  let prereqErr = "";
  try {
    proc.validatePrerequisites({ models: { TransHisPgModel: {}, MerchantModel: {} } }, cfg);
  } catch (err) {
    prereqErr = err.message;
  }
  assert.ok(prereqErr.includes("Missing required models [TransHisModel]"), "Must fail when only TransHisPgModel is registered");

  // Also check current trans-his-pg.query.ts rejects info.extData.reserveId until JSON_STRING_PATHS is extended
  let pgCompileErr = "";
  try {
    PgQuery.compileFilter(Pure.buildFilter({ reserveId: "R-1" }), []);
  } catch (err) {
    pgCompileErr = err.message;
  }
  assert.ok(pgCompileErr.includes("info.extData.reserveId"), "Confirm JSON_STRING_PATHS needs info.extData.* entries");

  // 2. Reproduce F-03a: Inverted date range (dateTo < dateFr) passes validation without throwing!
  const invertedValidated = Pure.validate({
    dateFr: "2026-11-19T00:00:00.000Z",
    dateTo: "2025-01-01T00:00:00.000Z",
  });
  assert.strictEqual(invertedValidated.dateFr, "2026-11-19T00:00:00.000Z");

  // 3. Reproduce F-03b & F-03c: Spaced status "FAILED, SUCCESS" + statusAfter drops valid SUCCESS, and whitespace reserveId becomes ""
  const fSpaced = Pure.buildFilter({ status: "FAILED, SUCCESS", statusAfter: "AUTHORIZED," });
  assert.deepStrictEqual(fSpaced.status, { $in: [] }, "Spaced status ' SUCCESS' fails === 'SUCCESS' and empties $in");
  assert.deepStrictEqual(fSpaced["info.extData.statusAfter"], { $in: ["AUTHORIZED", ""] }, "Trailing comma injects empty string");
  const fBlank = Pure.buildFilter({ reserveId: "   " });
  assert.strictEqual(fBlank["info.extData.reserveId"], "", "Whitespace reserveId becomes empty-string equality filter");

  // 4. Reproduce F-04: toNumber("   ") === 0 and safeText("\n=1+1") unescaped
  assert.strictEqual(Pure.toNumber("   "), 0);
  assert.strictEqual(Pure.safeText("\n=1+1"), "\n=1+1");

  console.log("PROBE_GP2_4633_REPRO_OK", JSON.stringify({
    prereqErrorOnPgOnly: prereqErr,
    pgUnsupportedKeyError: pgCompileErr,
    invertedDateAccepted: Boolean(invertedValidated),
    spacedStatusWithStatusAfter: fSpaced.status.$in,
    blankReserveIdFilter: fBlank["info.extData.reserveId"],
    blankBalanceToNumber: Pure.toNumber("   "),
    lfFormulaUnescaped: Pure.safeText("\n=1+1").startsWith("\n="),
  }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
