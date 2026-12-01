// Real runtime verification probe for GP2-5072 v3 (af1544b) using repo's real node_modules
const path = require("path");
const fs = require("fs");
const os = require("os");

const repoRoot = "/Users/trainguyen/Documents/work/centralized-export-service";
const headRoot = "/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v3-2026-11-18/scratch/head_af1544b";

const mongoose = require(path.join(repoRoot, "node_modules/mongoose"));
const { MongoMemoryServer } = require(path.join(repoRoot, "node_modules/mongodb-memory-server"));
const ExcelJS = require(path.join(repoRoot, "node_modules/exceljs"));
const moment = require(path.join(repoRoot, "node_modules/moment"));

async function main() {
  // 1. Check Clean Architecture: 0 domain/ imports in models/ and data-transfers/
  const paramsSrc = fs.readFileSync(path.join(headRoot, "data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts"), "utf8");
  const paramsDomainImports = paramsSrc.split("\n").filter(l => l.includes("domain/")).length;

  // 2. Check English sheet name (DD-MM-YYYY_Disbursements = 24 chars <= 31) with real ExcelJS readFile
  const enSheetName = moment("2026-11-18").format("DD-MM-YYYY") + "_Disbursements";
  const tmpXlsx = path.join(os.tmpdir(), `probe_gp2_5072_v3_${process.pid}.xlsx`);
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: tmpXlsx });
  const ws = wb.addWorksheet(enSheetName);
  ws.addRow(["No.", "Payer name"]).commit();
  // Verify safeText(maskName(...)) from af1544b
  const safeText = (v) => {
    const t = v === undefined || v === null ? "" : String(v);
    return /^[=+\-@\t\r\n]/.test(t) ? `'${t}` : t;
  };
  const maskName = (v) => !v ? "" : String(v).split(" ").map(p => p.length <= 1 ? p : `${p.slice(0, 1)}${"*".repeat(Math.max(2, p.length - 1))}`).join(" ");
  const safeMaskedFormula = safeText(maskName("=CMD|' /C calc'!A0"));
  ws.addRow([1, safeMaskedFormula]).commit();
  await wb.commit();
  const readWb = new ExcelJS.Workbook();
  await readWb.xlsx.readFile(tmpXlsx);
  const readBackSheetName = readWb.worksheets[0].name;
  fs.unlinkSync(tmpXlsx);

  // 3. Test real MongoDB behavior via MongoMemoryServer + Mongoose:
  //    (a) GetPaymentBillExportAuxiliaryHandler transactionType pre-filter WITHOUT .sort({_id: -1}):
  //        Seed 15 orders of transactionType="SETTLE" (_id 1..15, createdAt ascending), query with cap=10 and createdTo=now.
  //        Check whether newest orders (11..15) are completely dropped!
  //    (b) Mongoose strictQuery behavior on TransHisModel schema when querying { cdFlow: "DISBURSEMENT" }!
  const mongoServer = await MongoMemoryServer.create();
  const conn = await mongoose.createConnection(mongoServer.getUri()).asPromise();

  const billSchema = new mongoose.Schema({
    _id: { type: Number, required: true },
    createdAt: { type: Date },
    embedData: { type: Object }
  });
  const Bill = conn.model("payment-bills-probe", billSchema);
  const baseTime = new Date("2025-01-01T00:00:00Z").getTime();
  const seedBills = Array.from({ length: 15 }, (_, i) => ({
    _id: i + 1,
    createdAt: new Date(baseTime + i * 86400_000),
    embedData: { transactionType: "SETTLE" }
  }));
  await Bill.insertMany(seedBills);

  const createdTo = new Date("2026-11-18T23:59:59Z");
  const cap = 10;
  // Exact query from GetPaymentBillExportAuxiliaryHandler.ts:39-42 (no .sort)
  const unsortedMatched = await Bill.find({ "embedData.transactionType": "SETTLE", createdAt: { $lte: createdTo } })
    .select({ _id: 1 })
    .limit(cap)
    .lean()
    .exec();
  const unsortedIds = unsortedMatched.map(b => b._id);
  const newestOrder15IncludedWithoutSort = unsortedIds.includes(15);

  // With .sort({ _id: -1 })
  const sortedMatched = await Bill.find({ "embedData.transactionType": "SETTLE", createdAt: { $lte: createdTo } })
    .sort({ _id: -1 })
    .select({ _id: 1 })
    .limit(cap)
    .lean()
    .exec();
  const sortedIds = sortedMatched.map(b => b._id);
  const newestOrder15IncludedWithSort = sortedIds.includes(15);

  // Test TransHisModel strictQuery behavior on undeclared field cdFlow!
  const transHisSchema = new mongoose.Schema(
    {
      transId: { type: String, required: true },
      value: { type: Number, required: true },
      transType: { type: String, required: true },
      status: { type: String, required: true },
      info: { type: Object, default: {} }
    },
    { timestamps: true }
  );
  const TransHis = conn.model("trans-his-probe", transHisSchema);
  await conn.collection("trans-his-probe").insertMany([
    { transId: "T-NON-CD", value: 100, transType: "TOPUP", status: "SUCCESS" },
    { transId: "T-COL", value: 200, transType: "PAY", status: "SUCCESS", cdFlow: "COLLECTION" },
    { transId: "T-DISB", value: 300, transType: "PAY", status: "SUCCESS", cdFlow: "DISBURSEMENT" }
  ]);
  const mongooseVersion = mongoose.version;
  const mongoStrictDocs = await TransHis.find({ cdFlow: "DISBURSEMENT" }).lean().exec();
  const mongoReturnedTransIds = mongoStrictDocs.map(d => d.transId);

  await conn.close();
  await mongoServer.stop();

  // 4. Test toBillKey & mergeData edge cases from partner-disbursement-trans-export.pure.ts:61-64, 210-212
  const toBillKey = (billId) => {
    const asNumber = Number(billId);
    return Number.isSafeInteger(asNumber) ? asNumber : billId;
  };
  const whitespaceToBillKey = toBillKey("   ");
  const leadingZeroRow = { info: { billId: "00101" } };
  const subQueryBillIds = [toBillKey(leadingZeroRow.info.billId)]; // [101]
  const billMap = new Map([[String(101), { _id: 101, merchantTransId: "MT-101" }]]);
  const mergeLookupResult = billMap.get(String(leadingZeroRow.info.billId)) || null;

  console.log(JSON.stringify({
    paramsDomainImports,
    enSheetName,
    enSheetNameLength: readBackSheetName.length,
    excelJsReadBackSuccess: readBackSheetName === enSheetName,
    safeMaskedFormula,
    unsortedIds,
    newestOrder15IncludedWithoutSort,
    sortedIds,
    newestOrder15IncludedWithSort,
    mongooseVersion,
    mongoStrictQueryDefault: mongoose.get("strictQuery"),
    mongoReturnedTransIdsForCdFlowFilter: mongoReturnedTransIds,
    whitespaceToBillKey,
    subQueryBillIdsFor00101: subQueryBillIds,
    mergeLookupResultFor00101: mergeLookupResult
  }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
