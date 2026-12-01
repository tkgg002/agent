// Read-only runtime & design-pattern verification probe for GP2-5072 v2 (3ed03e0)
const path = require("path");
const fs = require("fs");

const repoRoot = "/Users/trainguyen/Documents/work/centralized-export-service";
const headRoot = "/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0";

// Load real dependencies from repo node_modules
const moment = require(path.join(repoRoot, "node_modules/moment"));
const ExcelJS = require(path.join(repoRoot, "node_modules/exceljs"));

async function main() {
  // 1. Check layer violation imports in head_3ed03e0 vs canonical repo
  const pgModelSrc = fs.readFileSync(path.join(headRoot, "models/trans-his-pg/partner-disbursement-trans-pg.model.ts"), "utf8");
  const paramsSrc = fs.readFileSync(path.join(headRoot, "data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts"), "utf8");
  const pgModelDomainImports = pgModelSrc.split("\n").filter(l => l.includes("domain/"));
  const paramsDomainImports = paramsSrc.split("\n").filter(l => l.includes("domain/"));

  // 2. Check OOXML sheetName length in English (3ed03e0 defined.ts)
  const definedSrc = fs.readFileSync(path.join(headRoot, "logics/export/trans-his/partner-disbursement-trans-export.defined.ts"), "utf8");
  const enSuffixMatch = definedSrc.match(/en:\s*"([^"]+)"/);
  const enSuffix = enSuffixMatch ? enSuffixMatch[1] : "";
  const enSheetName = moment("2026-11-18").format("DD-MM-YYYY") + enSuffix;

  // Verify ExcelJS writes >31 char sheetName un-truncated into workbook
  const os = require("os");
  const tmpXlsx = path.join(os.tmpdir(), `probe_gp2_5072_v2_${process.pid}.xlsx`);
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: tmpXlsx });
  const ws = wb.addWorksheet(enSheetName);
  ws.addRow(["No.", "Formula"]).commit();
  // 3. Check formula injection on maskName
  const maskWord = (w) => w.length <= 1 ? w : `${w.slice(0, 1)}${"*".repeat(Math.max(2, w.length - 1))}`;
  const maskName = (v) => !v ? "" : String(v).split(" ").map(maskWord).join(" ");
  const maskedFormula = maskName("=CMD|' /C calc'!A0");
  ws.addRow([1, maskedFormula]).commit();
  await wb.commit();
  const readWb = new ExcelJS.Workbook();
  let excelJsReadBackError = null;
  try {
    await readWb.xlsx.readFile(tmpXlsx);
  } catch (err) {
    excelJsReadBackError = err.message;
  }
  fs.unlinkSync(tmpXlsx);

  // 4. Check UTC+7 date boundary & 0ms YYYY-MM-DD window on 3ed03e0 validator logic
  const constantsSrc = fs.readFileSync(path.join(repoRoot, "utils/constants.ts"), "utf8");
  const maxDaysMatch = constantsSrc.match(/MAX_DAYS_EXPORT\s*=\s*([^\s;]+)/);
  const maxYearMatch = constantsSrc.match(/MAX_YEAR_DAYS_EXPORT\s*=\s*([^\s;]+)/);
  const MAX_DAYS_EXPORT = maxDaysMatch ? maxDaysMatch[1] : "unknown";
  const MAX_YEAR_DAYS_EXPORT = maxYearMatch ? maxYearMatch[1] : "unknown";

  // Frontend VN 31-day range: 2026-10-01 00:00:00+07 (2026-09-30T17:00:00.000Z) -> 2026-10-31 23:59:59+07 (2026-10-31T16:59:59.999Z)
  const vnOctStartIso = "2026-09-30T17:00:00.000Z";
  const vnOctEndIso = "2026-10-31T16:59:59.999Z";
  const validatorDiffDays = moment(vnOctEndIso, "YYYY-MM-DD").startOf("day")
    .diff(moment(vnOctStartIso, "YYYY-MM-DD").startOf("day"), "days");

  // Date-only window in buildCriteria
  const dFr = new Date("2026-11-18");
  const dTo = new Date("2026-11-18");
  const dateOnlyWindowMs = dTo.getTime() - dFr.getTime();

  // 5. Check precision loss in billIdSql / toBillKey
  const unsafeBillId = "9007199254740993";
  const billIdCoerced = String(Number(unsafeBillId));
  const infinityIsNumeric = "Infinity".trim() !== "" && !Number.isNaN(Number("Infinity"));

  console.log(JSON.stringify({
    pgModelDomainImportsCount: pgModelDomainImports.length,
    paramsDomainImportsCount: paramsDomainImports.length,
    enSheetName,
    enSheetNameLength: enSheetName.length,
    exceedsExcel31CharLimit: enSheetName.length > 31,
    excelJsReadBackError,
    maskedFormulaStartsWithEquals: maskedFormula.startsWith("="),
    maskedFormula,
    MAX_DAYS_EXPORT,
    MAX_YEAR_DAYS_EXPORT,
    vn31DayMonthValidatorDiffDays: validatorDiffDays,
    dateOnlyWindowMs,
    unsafeBillIdOriginal: unsafeBillId,
    unsafeBillIdAfterNumberCoercion: billIdCoerced,
    precisionLost: unsafeBillId !== billIdCoerced,
    infinityAcceptedByIsNumericText: infinityIsNumeric
  }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
