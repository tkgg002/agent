// Fast (<0.5s) offline runtime probe executing real transpiled TS modules from head_af1544b
const path = require("path");
const fs = require("fs");
const os = require("os");
const vm = require("vm");

const repoRoot = "/Users/trainguyen/Documents/work/centralized-export-service";
const headRoot = "/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v3-2026-11-18/scratch/head_af1544b";

const ts = require(path.join(repoRoot, "node_modules/typescript"));
const mongoose = require(path.join(repoRoot, "node_modules/mongoose"));
const ExcelJS = require(path.join(repoRoot, "node_modules/exceljs"));

function loadTsFromHeadOrRepo(relPath) {
  const candidates = [
    path.join(headRoot, relPath),
    path.join(headRoot, relPath + ".ts"),
    path.join(headRoot, relPath, "index.ts"),
    path.join(repoRoot, relPath),
    path.join(repoRoot, relPath + ".ts"),
    path.join(repoRoot, relPath, "index.ts")
  ];
  const found = candidates.find(p => fs.existsSync(p) && fs.statSync(p).isFile());
  if (!found) throw new Error(`Cannot resolve ${relPath}`);
  if (loadTsFromHeadOrRepo.cache[found]) return loadTsFromHeadOrRepo.cache[found].exports;
  const code = fs.readFileSync(found, "utf8");
  const transpiled = ts.transpileModule(code, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
      experimentalDecorators: true,
      emitDecoratorMetadata: true
    }
  }).outputText;
  const mod = { exports: {} };
  loadTsFromHeadOrRepo.cache[found] = mod;
  const localRequire = (spec) => {
    if (spec.startsWith(".")) {
      const resolvedRel = path.relative(
        found.startsWith(headRoot) ? headRoot : repoRoot,
        path.resolve(path.dirname(found), spec)
      );
      return loadTsFromHeadOrRepo(resolvedRel);
    }
    return require(require.resolve(spec, { paths: [path.join(repoRoot, "node_modules")] }));
  };
  const fn = vm.compileFunction(transpiled, ["exports", "require", "module", "__filename", "__dirname"]);
  fn(mod.exports, localRequire, mod, found, path.dirname(found));
  return mod.exports;
}
loadTsFromHeadOrRepo.cache = {};

async function main() {
  require(path.join(repoRoot, "node_modules/reflect-metadata"));
  const Pure = loadTsFromHeadOrRepo("logics/export/trans-his/partner-disbursement-trans-export.pure.ts");
  const { GetPaymentBillExportAuxiliaryHandler } = loadTsFromHeadOrRepo("domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler.ts");
  const { GetPaymentBillExportAuxiliaryQuery } = loadTsFromHeadOrRepo("domain/queries/payment-bill/GetPaymentBillExportAuxiliaryQuery.ts");
  const PgQuery = loadTsFromHeadOrRepo("models/trans-his-pg/trans-his-pg.query.ts");

  // 1. Verify English & Vietnamese sheet names via real ExcelJS write + readFile
  const dateFr = "2026-11-17T00:00:00.000Z";
  const dateTo = "2026-11-18T00:00:00.000Z";
  const cfg = await Pure.getConfig({ dateFr, dateTo }, "en", async () => ({ data: [] }));
  const tmpXlsx = path.join(os.tmpdir(), `probe_v3_${process.pid}.xlsx`);
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: tmpXlsx });
  const ws = wb.addWorksheet(cfg.fileName.en);
  ws.addRow(cfg.columns.map(c => c.en)).commit();
  const row = Pure.transformRow({
    createdAt: new Date("2026-11-18T01:02:03Z"),
    status: "SUCCESS",
    transId: "T1",
    value: 150000,
    merchantTransId: "=CMD|' /C calc'!A0",
    merchantEmail: "master@merchant.vn",
    payer: { type: "MERCHANT", code: "MC01", name: "=CMD|' /C calc'!A0" },
    serviceCode: "=INJECT_SVC",
    channelId: "=INJECT_CH",
    connector: "napas",
    transactionType: "SETTLE"
  }, 1, "en");
  ws.addRow(row).commit();
  await wb.commit();
  const readWb = new ExcelJS.Workbook();
  await readWb.xlsx.readFile(tmpXlsx);
  const readBackSheetName = readWb.worksheets[0].name;
  fs.unlinkSync(tmpXlsx);

  // 2. Verify SQL compilation of PartnerDisbursementTransExport filter via real trans-his-pg.query.ts
  const filterValues = [];
  const compiledSql = PgQuery.compileFilter(
    Pure.buildFilter({
      dateFr, dateTo, transId: "T1", status: "SUCCESS,FAILED", merchantTransId: "MT.1",
      billId: "101", channelId: "BANK_TRANSFER", connector: "NAPAS", payerType: "USER",
      payerCode: "MC01", merchantEmail: "m@x.vn"
    }, { payer: "m-payer", master: "m-master" }),
    filterValues
  );

  // 3. Verify GetPaymentBillExportAuxiliaryHandler transactionType branch calls Bill.find WITHOUT .sort(...)!
  const calls = [];
  const fakeBillModel = {
    find(f) { calls.push({ op: "find", arg: f }); return this; },
    sort(s) { calls.push({ op: "sort", arg: s }); return this; },
    select(s) { calls.push({ op: "select", arg: s }); return this; },
    limit(n) { calls.push({ op: "limit", arg: n }); return this; },
    lean() { calls.push({ op: "lean" }); return this; },
    async exec() { return [{ _id: 1 }]; }
  };
  const auxHandler = new GetPaymentBillExportAuxiliaryHandler({ models: { PaymentBillModel: fakeBillModel }, logger: { warn() {} } });
  await auxHandler.execute(new GetPaymentBillExportAuxiliaryQuery({ transactionType: "SETTLE", createdTo: new Date(dateTo), limit: 10000 }), {}, {});
  const hasSortInTransactionTypeLookup = calls.some(c => c.op === "sort");

  // 4. Verify Mongoose strictQuery cast behavior on real TransHisModel schema when TRANS_HIS_EXPORT_SOURCE="mongo"!
  const transHisSchema = new mongoose.Schema(
    {
      transId: { type: String, required: true },
      requestId: { type: String },
      transIdRef: { type: String },
      sysTrans: { type: Boolean, default: false },
      sender: { fullName: String, customerId: String, merchantId: String },
      receiver: { fullName: String, merchantCode: String, merchantId: String },
      value: { type: Number, required: true },
      transType: { type: String, required: true },
      status: { type: String, required: true },
      error: { type: Object, default: null },
      noted: { type: String, default: "" },
      info: { type: Object, default: {} }
    },
    { timestamps: true }
  );
  const DummyConnModel = mongoose.model("TransHisProbeCast", transHisSchema);
  const rawFilter = Pure.buildFilter({
    dateFr, dateTo, connector: "napas", payerType: "USER", merchantTransId: "MT1"
  });
  const q = DummyConnModel.find(rawFilter);
  const castedFilter = q.cast(DummyConnModel);

  // 5. Verify toBillKey whitespace -> 0 & mergeData leading-zero key mismatch ("00101") + un-sanitized unknown serviceCode/channelId
  const whitespaceBillKey = Pure.toBillKey("   ");
  const subParams = cfg.buildSubQueryParams([{ info: { billId: "00101" } }, { info: { billId: "   " } }]);
  const mergedLeadingZero = cfg.mergeData(
    [{ transId: "T-PAD", info: { billId: "00101" } }],
    [{ _id: 101, merchantTransId: "MT-101", merchantInfo: { email: "a@b.vn" } }]
  );

  console.log(JSON.stringify({
    enFileName: cfg.fileName.en,
    enFileNameLen: cfg.fileName.en.length,
    viFileNameLen: cfg.fileName.vi.length,
    excelJsReadBackSuccess: readBackSheetName === cfg.fileName.en,
    maskedFormulaCell: row[9],
    unknownServiceCodeCell: row[10],
    unknownChannelIdCell: row[11],
    compiledSqlHasAllColumns: compiledSql.includes("core.cd_flow") && compiledSql.includes("core.connector_code") && compiledSql.includes("core.sender_party_type"),
    transactionTypeLookupOps: calls.map(c => c.op),
    hasSortInTransactionTypeLookup,
    mongooseVersion: mongoose.version,
    castedMongoFilterKeys: Object.keys(castedFilter),
    castedMongoFilterStrippedCdFlow: !("cdFlow" in castedFilter),
    castedMongoFilterStrippedConnectorCode: !("connectorCode" in castedFilter),
    castedMongoFilterStrippedSenderPartyType: !("sender.partyType" in castedFilter),
    whitespaceBillKey,
    subParamsForLeadingZeroAndSpaces: subParams,
    mergedLeadingZeroEmail: mergedLeadingZero[0].merchantEmail
  }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
