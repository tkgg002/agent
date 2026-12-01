"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const REPO = "/Users/trainguyen/Documents/work/centralized-export-service";
const SNAP = "/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v4-2026-11-19/scratch/head_11458f7";
const ts = require(path.join(REPO, "node_modules/typescript"));
const ExcelJS = require(path.join(REPO, "node_modules/exceljs"));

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
    path.join(SNAP, "logics/export/trans-his/partner-disbursement-trans-export.pure.ts"),
    path.join(REPO, "logics/export/trans-his/partner-disbursement-trans-export.pure.ts")
  );
  const PgQuery = loadFile(
    path.join(SNAP, "models/trans-his-pg/trans-his-pg.query.ts"),
    path.join(REPO, "models/trans-his-pg/trans-his-pg.query.ts")
  );
  const AuxQueryMod = loadFile(
    path.join(SNAP, "domain/queries/payment-bill/GetPaymentBillExportAuxiliaryQuery.ts"),
    path.join(REPO, "domain/queries/payment-bill/GetPaymentBillExportAuxiliaryQuery.ts")
  );
  const AuxHandlerMod = loadFile(
    path.join(SNAP, "domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler.ts"),
    path.join(REPO, "domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler.ts")
  );

  // 1. Verify BILL_LOOKUP_LIMIT is removed and AuxiliaryQuery has only [billIds, limit, merchantTransId]
  assert.strictEqual("BILL_LOOKUP_LIMIT" in Pure, false, "BILL_LOOKUP_LIMIT must be removed");
  const auxQ = new AuxQueryMod.GetPaymentBillExportAuxiliaryQuery({ billIds: [101, "9007199254740993"] });
  assert.deepStrictEqual(Object.keys(auxQ).sort(), ["billIds", "limit", "merchantTransId"]);

  // 2. Verify getConfig does NOT call queryExecutor for transactionType and compiles valid SQL
  let executorCalls = 0;
  const config = await Pure.getConfig(
    {
      dateFr: "2026-11-01T00:00:00.000Z",
      dateTo: "2026-11-15T23:59:59.999Z",
      transactionType: "SETTLE, ADVANCE_SETTLE",
      connector: " NAPAS ",
      payerType: "MERCHANT",
    },
    "vi",
    async () => {
      executorCalls += 1;
      return { data: [] };
    }
  );
  assert.strictEqual(executorCalls, 0, "queryExecutor must not be called when only transactionType is set");
  assert.strictEqual(config.chunkSize, 500);
  assert.strictEqual(config.fileName.en.length <= 31, true);
  assert.strictEqual(config.fileName.vi.length <= 31, true);

  const sqlValues = [];
  const whereSql = PgQuery.compileFilter(config.query.filter, sqlValues);
  assert.ok(whereSql.includes("core.cd_flow = $1"), "SQL must filter core.cd_flow");
  assert.ok(whereSql.includes("core.connector_code ="), "SQL must filter core.connector_code");

  // 3. Simulate 2 chunks streaming (chunk 1 filters 3 -> 1 row; chunk 2 filters 2 -> 1 row with unsafe bigint)
  const chunk1Primary = [
    { transId: "T-101", status: "SUCCESS", value: 250000, serviceCode: "COLLECTION_DISBURSEMENT", channelId: "BANK_TRANSFER", createdAt: "2026-11-10T03:00:00.000Z", info: { billId: "00101", bankConnector: "napas" }, receiver: { bankCode: "VCB" } },
    { transId: "T-102", status: "SUCCESS", value: 100000, serviceCode: "COLLECTION_DISBURSEMENT", channelId: "WALLET", createdAt: "2026-11-10T04:00:00.000Z", info: { billId: 102 } },
    { transId: "T-103", status: "FAILED", value: 50000, serviceCode: "COLLECTION_DISBURSEMENT", channelId: "WALLET", createdAt: "2026-11-10T05:00:00.000Z", info: {} },
  ];
  const subParams1 = config.buildSubQueryParams(chunk1Primary);
  assert.deepStrictEqual(subParams1.billIds, [101, 102]);

  const mockBillsChunk1 = [
    { _id: 101, merchantTransId: "MT-101", merchantInfo: { email: "m@test.vn" }, transactionParties: { payer: { merchantCode: "MC01", merchantName: "=Evil Corp" }, payee: { bankAccountNumber: "9999" } }, embedData: { transactionType: "SETTLE" } },
    { _id: 102, merchantTransId: "MT-102", embedData: { transactionType: "FEE_OTHER" } },
  ];

  // Also verify GetPaymentBillExportAuxiliaryHandler executes clean $in projection
  let capturedFindFilter = null;
  const fakeMainProcess = {
    models: {
      PaymentBillModel: {
        find: (f) => {
          capturedFindFilter = f;
          return {
            select: () => ({
              lean: () => ({
                exec: async () => mockBillsChunk1,
              }),
            }),
          };
        },
      },
    },
  };
  const auxHandler = new AuxHandlerMod.GetPaymentBillExportAuxiliaryHandler(fakeMainProcess);
  const subRes1 = await auxHandler.execute(new config.subQueryClass(subParams1), {}, {});
  assert.deepStrictEqual(capturedFindFilter, { _id: { $in: [101, 102] } });

  const merged1 = config.mergeData(chunk1Primary, subRes1.data);
  assert.deepStrictEqual(merged1.map((r) => r.transId), ["T-101"]);

  const unsafeId = "9007199254740993";
  const chunk2Primary = [
    { transId: "T-201", status: "PROCESSING", value: 500000, serviceCode: "COLLECTION_DISBURSEMENT", channelId: "WALLET", createdAt: "2026-11-11T01:00:00.000Z", info: { billId: unsafeId } },
    { transId: "T-202", status: "SUCCESS", value: 75000, serviceCode: "COLLECTION_DISBURSEMENT", channelId: "WALLET", createdAt: "2026-11-11T02:00:00.000Z", info: { billId: "   " } },
  ];
  const subParams2 = config.buildSubQueryParams(chunk2Primary);
  assert.strictEqual(subParams2.billIds[0], unsafeId, "Unsafe integer billId must remain string");
  const merged2 = config.mergeData(chunk2Primary, [
    { _id: unsafeId, merchantTransId: "MT-201", merchantInfo: { email: "u@test.vn" }, transactionParties: { payer: { userId: "U01", userName: "Nguyen Van B" } }, embedData: { transactionType: "ADVANCE_SETTLE" } },
  ]);
  assert.deepStrictEqual(merged2.map((r) => r.transId), ["T-201"]);

  // 4. Stream transformed rows to a real ExcelJS file and verify contiguous STT & CSV formula neutralization
  const tmpFile = path.join(os.tmpdir(), `probe_gp2_5072_v4_${Date.now()}.xlsx`);
  const wbWriter = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: tmpFile });
  const ws = wbWriter.addWorksheet(config.fileName.en);
  ws.addRow(config.columns.map((c) => c.vi)).commit();
  let rowIndex = 0;
  for (const item of [...merged1, ...merged2]) {
    ws.addRow(Pure.transformRow(item, ++rowIndex, "vi")).commit();
  }
  await wbWriter.commit();

  const wbReader = new ExcelJS.Workbook();
  await wbReader.xlsx.readFile(tmpFile);
  const sheet = wbReader.worksheets[0];
  assert.strictEqual(sheet.name, config.fileName.en);
  assert.strictEqual(sheet.rowCount, 3);
  const r2 = Array.from(sheet.getRow(2).values).slice(1);
  const r3 = Array.from(sheet.getRow(3).values).slice(1);
  assert.strictEqual(r2[0], 1, "Chunk 1 survivor gets STT 1");
  assert.strictEqual(r2[9], "'=**** C***", "Masked formula name must be neutralized by safeText");
  assert.strictEqual(r2[13], "SETTLE");
  assert.strictEqual(r3[0], 2, "Chunk 2 survivor gets contiguous STT 2");
  assert.strictEqual(r3[13], "ADVANCE_SETTLE");
  fs.unlinkSync(tmpFile);

  console.log("PROBE_V4_OK", JSON.stringify({
    chunkSize: config.chunkSize,
    enSheetLen: config.fileName.en.length,
    viSheetLen: config.fileName.vi.length,
    sttRows: [r2[0], r3[0]],
    maskedFormulaCell: r2[9],
    matchedTransIds: [r2[3], r3[3]],
  }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
