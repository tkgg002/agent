# Review Report — `gp2_5072_v2` (Focus: Design Pattern & Architecture)

- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service` | **Range:** `origin/develop..origin/feature/GP2-5072-partner-disbursement-export` (`1857993..3ed03e0`)
- **Delta so với v1 (`0a71749`):** 2 commit mới `579e611` + `3ed03e0` (`+646 / -413` LOC)
- **Ngày:** `2026-11-18` | **Agent:** `Gemini 4 Carbon (Medium)` | **Mode:** Propose-Only
- **Rules nạp:** L1 base (`design`, `logic`, `contract`, `security`) | L2 packs: `fintech` (`rules/review/packs/fintech.md`) | L3 profile: `none` (đối chiếu trực tiếp với canonical `PartnerCollectionTransExport` & 90 file hiện hữu trên `origin/develop`)
- **Scope file:** `scope_gp2_5072_v2.json` (R0, 0 token)

## 1. Verdict
**`REQUEST_CHANGES`** — S0: `0` | S1: `5` (**2 Design Pattern** + **3 Logic/Contract/Security còn mở từ v1**) | S2: `3` (**2 Design Pattern** + **1 Rollout Guard**) | S3: `0`

> **Đánh giá tiến triển ở `579e611` + `3ed03e0`:** Tác giả đã xử lý tốt 3 điểm kiến trúc từ v1: gỡ bỏ hoàn toàn monad ngoại lai `@goopay/goopay-library/pkg` (`AsyncResult`/`ok`/`err`), trả `package.json` về `@goopay/goopay-library@^1.1.9` khớp lockfile, xoá wrapper thừa `PaymentBillReader`, chuẩn hoá `QueryHandlerFactory` nhận `mainProcess`, rút gọn `PartnerDisbursementTransExport` về Thin Adapter 30 dòng, thêm guard `ensureClassificationColumns()` cho migration `011`, và chặn `dateTo < dateFr`.
> **Tuy nhiên, xét sâu về Design Pattern (trọng tâm số 1) và Delta v2:** Nhánh `3ed03e0` vẫn còn **2 vi phạm kiến trúc mức `S1` + 2 vi phạm mức `S2`** (trong đó commit `3ed03e0` mới phát sinh lỗi **đảo chiều phụ thuộc `models/` & `data-transfers/` import ngược vào `domain/queries/`**), cộng thêm **3 lỗi `S1` từ v1 chưa được sửa** (`sheetName` tiếng Anh 44 ký tự làm `ExcelJS.readFile` crash ngay lập tức, thiếu `safeText` chống Formula Injection, lọc `payerCode` mất 100% dòng `USER` & lệch ngày biên `UTC+7` / cửa sổ `0ms`).

## 2. Scope (từ `scope.py`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `26 / 16 / 0` (10 modified, 16 added, 0 deleted so với `origin/develop`) |
| LOC +/- | `+1859 / -9` |
| `chokepoints_touched` | `none` |
| `god_files` (> `600`) | `none` (max `234` LOC tại `partner-disbursement-trans-export.pure.ts`) |
| `money_path` files | `11` |
| `layer_violations` (manual Clean-Arch check) | `2` files (`models/trans-his-pg/partner-disbursement-trans-pg.model.ts`, `data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts` — `scope.py` báo `0` do repo chưa có `.agent-project.json`) |

---

## 3. Phần A — Findings về DESIGN PATTERN & ARCHITECTURE (Trọng tâm số 1)

### [S1] `B-DES-03` / `B-DES-05` / `B-DES-08` (`F-01`) — Bỏ qua Template-Method Join Hook (`subQueryClass` / `mergeData`) của `BaseExportProcessor`, gom cả Cross-DB Join (`PaymentBillModel`), UI Mapper và Hậu kiểm `transactionType` vào trong 1 Pagination Handler
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/domain/handlers/trans-his/GetAllPartnerDisbursementTransExportHandler.ts:23-74` vs Canonical `/Users/trainguyen/Documents/work/centralized-export-service/logics/processors/BaseExportProcessor.ts:31-35,219-239`, `/Users/trainguyen/Documents/work/centralized-export-service/logics/export/trans-his/partner-collection-trans-export.pure.ts:130-152,176-177` & `/Users/trainguyen/Documents/work/centralized-export-service/domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler.ts:9-45`
- **Quote:**
  ```typescript
  // GetAllPartnerDisbursementTransExportHandler.ts:37-43, 57-61, 73
  const billsByKey = await this.findBillsByKey(page.data);
  const items = this.toItems(page.data, billsByKey, transactionType);
  const result: IDisbursementExportPage = { data: items, nextCursor: page.nextCursor };
  if (!transactionType) {
    result.total = total;
  }
  ...
  const billIds = [...billKeys].map(Number);
  const query = this.mainProcess.models.PaymentBillModel.find({ _id: { $in: billIds } });
  const bills: IDisbursementBill[] = (await query.select(DISBURSEMENT_BILL_FIELDS).lean().exec()) || [];
  ...
  return items.filter(item => DisbursementItemMapper.matchesTransactionType(item, transactionType));
  ```
- **Vì sao (Phân tích Design Pattern):**
  1. **Phá khuôn mẫu Canonical (`B-DES-03`):** `BaseExportProcessor` đã thiết kế sẵn **Template-Method Per-Chunk Hook** (`subQueryClass`, `buildSubQueryParams`, `mergeData`) chuyên trị bài toán đọc phân trang từ DB chính (Postgres `trans-his`) rồi enrich theo lô từ DB phụ (Mongo `payment-bills`). Luồng song sinh `PartnerCollectionTransExport` (`partner-collection-trans-export.pure.ts:131-152`) và `DisbursementTicketExport` (`disbursement-ticket-export.pure.ts:96-106`) đều đi đúng khuôn này: mỗi `QueryHandler` chỉ đọc **đúng 1 Aggregate/DB** (`GetPaymentBillExportAuxiliaryHandler.ts:9` ghi rõ: *"Reads PaymentBillModel only. No import from the logics layer: the caller decides what to do with the orders."*).
  2. **Vi phạm Single Responsibility (`B-DES-08`):** `GetAllPartnerDisbursementTransExportHandler` đặt trong `domain/handlers/trans-his/` nhưng ôm 4 việc: (a) phân trang Postgres, (b) chọc trực tiếp sang `PaymentBillModel` (nhân bản logic `$in` của `GetPaymentBillExportAuxiliaryHandler`), (c) map dữ liệu hiển thị (`DisbursementItemMapper`), và (d) lọc hậu kiểm `transactionType` trên RAM.
  3. **Hệ quả runtime trực tiếp từ sai lầm kiến trúc:**
     - Vì không dùng pattern chuẩn của `partner-collection-trans-export.pure.ts:176-177` (`chunkSize: 500`), `getConfig()` (`partner-disbursement-trans-export.pure.ts:205-213`) để mặc định `chunkSize = 5000`, đẩy mảng tới **5,000 `billIds`** vào mỗi câu `$in` MongoDB.
     - Khi có filter `transactionType`, handler bỏ qua `result.total` (`line 40-42`), khiến `BaseExportProcessor.ts:207,267` giữ `totalRecords = config.maxRecords` (`1,048,575`) — thanh tiến độ Redis kẹt ở `0.00%` suốt lúc quét cả triệu dòng rồi nhảy vọt lên `100%`. Nếu pre-filter `transactionType` qua `GetPaymentBillExportAuxiliaryQuery` (giống `merchantTransId` ở `partner-collection-trans-export.pure.ts:121-128`), cả `count` lẫn phân trang đều chính xác từ đầu.
- **Blast-radius:** Mọi job `PartnerDisbursementTransExport`, đặc biệt khi xuất khoảng ngày lớn hoặc lọc `transactionType`.
- **Gợi ý sửa:** Mở rộng `GetPaymentBillExportAuxiliaryQuery` / `GetPaymentBillExportAuxiliaryHandler` (hỗ trợ pre-filter `transactionType` và projection mở rộng hoặc `fields`), chuyển phần join `PaymentBillModel` + `DisbursementItemMapper` về `subQueryClass` / `buildSubQueryParams` / `mergeData` trong `partner-disbursement-trans-export.pure.ts`, và đặt `chunkSize: 500`.

### [S1] `B-DES-02` / `B-DES-01` (`F-02`) — Đảo ngược chiều phụ thuộc Clean Architecture (`models/` và `data-transfers/` import ngược vào `domain/queries/`) & Đặt nhầm Mapper/Contracts/Constants vào thư mục CQRS `domain/queries/`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:3-8`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts:15`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/domain/queries/trans-his/disbursement-item.mapper.ts:1-91`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/domain/queries/trans-his/disbursement.contracts.ts:1-78`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/domain/queries/trans-his/partner-disbursement-trans.defined.ts:1-23`
- **Quote:**
  ```typescript
  // models/trans-his-pg/partner-disbursement-trans-pg.model.ts:3-8
  import { IDisbursementCriteria } from "../../domain/queries";
  import {
  	IDisbursementTransDocument,
  	IDisbursementTransPage
  } from "../../domain/queries/trans-his/disbursement.contracts";
  import { DISBURSEMENT_CD_FLOW } from "../../domain/queries/trans-his/partner-disbursement-trans.defined";

  // data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts:15
  import { PayerType } from "../../../domain/queries/trans-his/partner-disbursement-trans.defined";
  ```
- **Vì sao (Phân tích Design Pattern):**
  1. **Layer Inversion (`B-DES-02`):** Kiểm chứng vật lý toàn bộ 90 file hiện hữu trên `origin/develop` (`35` file trong `models/` và `55` file trong `data-transfers/`): **không có bất kỳ file nào (`0/90`) import từ `domain/`** (`EV-20261118T163219-879f`). Chiều phụ thuộc chuẩn của repo là `logics/ -> domain/ -> { models/, data-transfers/, defined/, utils/ }`. Commit `3ed03e0` lại cho cả tầng hạ tầng DB (`models/trans-his-pg/...`) lẫn tầng DTO input (`data-transfers/params/...`) phụ thuộc ngược lên `domain/queries/`.
  2. **Sai Functional Group (`B-DES-01`):** Toàn bộ **43/43 file** trong `domain/queries/**` trên `origin/develop` chỉ chứa duy nhất các class CQRS `*Query.ts` (implement `IQuery`) và `index.ts`. Commit `3ed03e0` di chuyển 3 file không phải `IQuery` (`disbursement-item.mapper.ts`, `disbursement.contracts.ts`, `partner-disbursement-trans.defined.ts`) vào `domain/queries/trans-his/` — thậm chí `disbursement-item.mapper.ts:40-56` chứa luật hiển thị cột UI (`resolveConnector` ẩn/hiện theo `BANK_TRANSFER`). Theo đúng quy ước của repo: interfaces dữ liệu thuộc `data-transfers/entities/trans-his/`, hằng số dùng chung thuộc `defined/` hoặc `utils/constants.ts`, còn hàm biến đổi dòng xuất thuộc `logics/export/trans-his/`.
- **Blast-radius:** Kiến trúc phân tầng của `models/`, `data-transfers/` và `domain/queries/` (tạo vòng/ngược phụ thuộc tiền lệ xấu cho các PR sau).
- **Gợi ý sửa:** Đưa entity/contract interfaces về `data-transfers/entities/trans-his/partner-disbursement-trans.entity.ts` (hoặc khai báo criteria ngay tại tầng model/entity), hằng số `PayerType` / `DISBURSEMENT_CD_FLOW` về `utils/constants.ts` (hoặc `defined/`), và mapper hiển thị về `logics/export/trans-his/`.

### [S2] `B-DES-03` / `B-DES-07` (`F-03`) — Tách nhánh Model SQL riêng (`PartnerDisbursementTransPgModel` 196 LOC) nhân bản `TransHisPgModel` thay vì mở rộng bộ biên dịch bảng (`TEXT_COLUMNS`) của `trans-his-pg`, dẫn tới lỗi ép kiểu `billId`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:28-58,73,82-88,138-196` vs Canonical `/Users/trainguyen/Documents/work/centralized-export-service/models/trans-his-pg/trans-his-pg.model.ts:15-50,70-104` & `/Users/trainguyen/Documents/work/centralized-export-service/models/trans-his-pg/trans-his-pg.query.ts:88-144`
- **Quote:**
  ```typescript
  // partner-disbursement-trans-pg.model.ts:73, 82-88
  const isNumericText = (text: string): boolean => text.trim() !== "" && !Number.isNaN(Number(text));
  ...
  function billIdSql(billId: string, bind: Bind): string {
  	if (!isNumericText(billId)) {
  		return `${BILL_ID_TEXT_SQL}${bind(billId)})`;
  	}
  	const text = String(Number(billId));
  	return `(${BILL_ID_TEXT_SQL}${bind(text)}) OR ${BILL_ID_NUMBER_SQL} = ${bind(text)}::numeric)`;
  }
  ```
- **Vì sao:** `models/trans-his-pg/trans-his-pg.query.ts:101-104,141-143` đã được thiết kế theo **Table-Driven Compiler Pattern** (có sẵn `cdFlow -> core.cd_flow`, `bizType -> core.biz_type`, `info.billId` dùng `JSON_MIXED_IN_PATHS`) để mọi luồng export `trans-his` tái sử dụng chung **1 `TransHisPgModel`**. Thay vì khai báo thêm 4 cột phân loại còn lại (`connector_code`, `sender_party_type`, `sender_merchant_id`, `merchant_info_id`, `merchant_trans_id`) vào bảng `TEXT_COLUMNS` của `trans-his-pg.query.ts`, PR tách hẳn class mới 196 dòng copy nguyên `SELECT_SQL` (25 cột), `FROM_SQL`, `run()` và tự viết lại `billIdSql`. Do tự viết lại thiếu chuẩn `Number.isSafeInteger` (như `partner-collection-trans-export.pure.ts:44`), `isNumericText("Infinity")` trả `true` và `String(Number("9007199254740993"))` làm tròn sai thành `"9007199254740992"` (`EV-20261118T163219-879f`; lỗi tương tự tại `DisbursementItemMapper.toBillKey` dòng `63-64` + `map(Number)` tại `GetAllPartnerDisbursementTransExportHandler.ts:57`).
- **Blast-radius:** Bảo trì song song 2 model Postgres đọc cùng 1 cặp bảng `transaction_history` + `_payload`; sai lệch kết quả nếu `billId` vượt `MAX_SAFE_INTEGER` hoặc chứa `"Infinity"`.
- **Gợi ý sửa:** Mở rộng `trans-his-pg.query.ts` để tái dùng `TransHisPgModel` + `GetAllTransHisExportPgHandler` (hoặc tối thiểu sửa `isNumericText` / `toBillKey` sang `/^\d+$/.test(trimmed) && Number.isSafeInteger(Number(trimmed))`).

### [S2] `B-DES-10` / `B-DES-07` (`F-04`) — Lệch chữ ký Constructor DI trong `ModelRegistry` (`PartnerDisbursementTransPgModel` bỏ tham số `logger`, khác kiểu module export với `TransHisPgModel`) & Gọi lặp `validate()` động theo giờ hệ thống ở cả Enqueue và Worker
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/data-transfers/main-process.ts:85`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:138-144`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/logics/export/trans-his/partner-disbursement-trans.export.ts:9-18`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:200`
- **Quote:**
  ```typescript
  // main-process.ts:85
  this.models[modelName] = new ModelClass(connection, this.logger, plugins);
  // partner-disbursement-trans-pg.model.ts:138-144
  export default class PartnerDisbursementTransPgModel {
  	public constructor(pool: Pool) { this.pool = pool; }
  ```
- **Vì sao:** (1) `MainProcess` truyền `(connection, this.logger, plugins)` cho mọi model trong `ModelRegistry`; `TransHisPgModel` nhận `(pool: Pool, logger: LoggerInstance)` và xuất `export = TransHisPgModel`, trong khi `PartnerDisbursementTransPgModel` bỏ rơi `logger` và dùng `export default`. (2) `PartnerDisbursementTransExportPure.validate()` gọi `ExceedDateRangeValidator` so với `moment().startOf("day")` tại cả lúc enqueue (`validate()`) lẫn lúc worker chạy (`getConfig()`), khiến job hợp lệ tạo lúc `23:59:59` ở biên 365 ngày bị đánh `FAILED` nếu worker xử lý sau `00:00:00`.
- **Blast-radius:** Khả năng quan sát log ở tầng DB model và các job chạy qua mốc nửa đêm.
- **Gợi ý sửa:** Nhận `(pool: Pool, logger?: LoggerInstance)` đồng nhất với `TransHisPgModel`; ở `getConfig()` chỉ transform DTO hoặc truyền mốc `now` cố định thay vì gọi lại rule kiểm biên 365 ngày động.

---

## 4. Phần B — Findings từ 3 Lens còn lại (`Contract`, `Security`, `Logic`) chưa được xử lý ở `3ed03e0`

### [S1] `B-CON-17` (`F-05`) — Tên worksheet tiếng Anh (`44` ký tự) vượt trần `31` ký tự của chuẩn OOXML và làm chính `ExcelJS.Workbook().xlsx.readFile` crash ngay lập tức
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/logics/export/trans-his/partner-disbursement-trans-export.defined.ts:29-32`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:208-211` & `/Users/trainguyen/Documents/work/centralized-export-service/logics/processors/BaseExportProcessor.ts:178-179`
- **Quote:**
  ```typescript
  export const FILE_NAME_SUFFIX: ILabel = {
      vi: "_Giao_Dich_Chi_Ho",
      en: "_Partner_Disbursement_Transactions"
  };
  ```
- **Vì sao:** `BaseExportProcessor` truyền trực tiếp `config.fileName[langCode]` làm `sheetName`. Khi `langCode = "en"`, chuỗi `"18-11-2026_Partner_Disbursement_Transactions"` dài **44 ký tự** (> 31 ký tự chuẩn OOXML; so với `partner-collection-trans-export.pure.ts:172-174` giữ ở 30 ký tự). Bằng chứng runtime mới (`EV-20261118T163219-879f`): khi `WorkbookWriter` xuất file này rồi đọc lại bằng chính `new ExcelJS.Workbook().xlsx.readFile(...)`, ExcelJS **ném thẳng exception `Error: Worksheet name already exists: 18-11-2026_Partner_Disbursement`** và Microsoft Excel báo hỏng file! (Integration test `partner-disbursement-trans-export.integration.test.ts:79,225` chỉ chạy `langCode: "vi"` nên bỏ lọt).
- **Blast-radius:** 100% file xuất khi CMS để ngôn ngữ tiếng Anh (`en`).
- **Gợi ý sửa:** Đổi `FILE_NAME_SUFFIX.en` thành `"_Disbursement_Trans"` (tổng `10 + 19 = 29 <= 31` ký tự) và thêm test `langCode: "en"`.

### [S1] `B-SEC-07` / `B-DES-07` (`F-06`) — Thiếu trung hoà Spreadsheet Formula Injection (`safeText`) trong `transformRow` (lệch chuẩn an toàn so với `PartnerCollectionTransExport`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:99-113,216-234` vs Canonical `/Users/trainguyen/Documents/work/centralized-export-service/logics/export/trans-his/partner-collection-trans-export.pure.ts:98-102,196-212`
- **Quote:**
  ```typescript
  export const transformRow = (item: IDisbursementExportItem, rowIndex: number, langCode: string): ExportCell[] => {
      const lang = toExportLang(langCode);
      return [
          rowIndex,
          formatCreatedAt(item.createdAt),
          toLabel(STATUS_LABELS, item.status, lang),
          item.transId ?? "",
          toAmount(item.value),
          item.merchantTransId ?? "",
          item.merchantEmail ?? "",
          toLabel(PAYER_TYPE_LABELS, item.payer.type, lang),
          item.payer.code ?? "",
          maskName(item.payer.name),
          ...
          item.connector ?? "",
          item.transactionType ?? ""
      ];
  };
  ```
- **Vì sao:** `PartnerCollectionTransExport` bọc `safeText` (thêm `'` cho chuỗi bắt đầu bằng `=`, `+`, `-`, `@`, `\t`, `\r`, `\n`) trên toàn bộ ô chuỗi, còn `PartnerDisbursementTransExport` vẫn ghi thô `merchantTransId`, `merchantEmail`, `payer.code`, `maskName(payer.name)`, `connector`, `transactionType`. Thực nghiệm `EV-20261118T163219-879f` xác nhận `maskName("=CMD|' /C calc'!A0")` trả về `"=***** /** c*******"` (giữ nguyên dấu `=` đầu chuỗi). Lưu ý: dù `merchantTransId` filter param vừa thêm `@Matches(/^[\x20-\x7e]*$/)`, dữ liệu lưu sẵn trong DB từ đối tác gửi lên hoàn toàn nằm trong dải ASCII `0x20-0x7E` (`=`, `+`, `-`, `@` đều thuộc `0x20-0x7E`!).
- **Blast-radius:** Máy nhân viên vận hành mở file `.xlsx` chứa chuỗi đối tác truyền vào.
- **Gợi ý sửa:** Đưa `safeText` ra shared helper (ví dụ `utils/excel.ts` để cả Thu hộ & Chi hộ dùng chung — đúng tinh thần DRY `B-DES-07`) và bọc toàn bộ các ô text trong `transformRow`.

### [S1] `B-LOG-04` / `B-LOG-16` / `F-LOG-08` (`F-07`) — Lọc `payerCode` vẫn mất 100% giao dịch `USER`, Validator ngày cắt chuỗi theo UTC làm lệch biên `UTC+7`, và `YYYY-MM-DD` tạo cửa sổ `0ms`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:48-51,149-151,168-170,180-183` & `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts:24-31`
- **Quote:**
  ```typescript
  // partner-disbursement-trans-export.params.ts:24-31
  const dateFr = moment(params.dateFr, "YYYY-MM-DD").startOf("day");
  const dateTo = moment(params.dateTo, "YYYY-MM-DD").startOf("day");
  ...
  const days = dateTo.diff(dateFr, "days");
  return days >= 0 && days <= MAX_DAYS_EXPORT;

  // partner-disbursement-trans-export.pure.ts:168-170, 180-183
  if (params.payerCode) { criteria.payerMerchantIds = toMatchIds(lookup.payerMerchantId); }
  ...
  const criteria: IDisbursementCriteria = { dateFr: new Date(params.dateFr), dateTo: new Date(params.dateTo) };
  ```
- **Vì sao:**
  1. **`payerCode` với `payerType = USER`:** Cột `Mã bên trả tiền` xuất `payer.userId` (`"U01"`), nhưng `toPayerMerchantFilter` chỉ dò `MerchantModel` -> trả `payerMerchantIds = []` -> SQL `ANY('{}'::text[])` luôn trả **0 dòng** cho mọi ví cá nhân.
  2. **Lệch biên `UTC+7` & cửa sổ `0ms`:** Commit `3ed03e0` mới sửa điều kiện `days >= 0`, nhưng vẫn giữ `moment(params.dateFr, "YYYY-MM-DD")` (cắt bỏ timezone trên chuỗi ISO `"2025-11-17T17:00:00.000Z"` của CMS, làm lệch lùi 1 ngày ở biên 365 ngày khi server chạy `TZ=UTC`) và vẫn giữ `new Date(params.dateFr)` / `new Date(params.dateTo)` (nếu truyền `"2026-11-18"`, `dateOnlyWindowMs = 0`, rơi mất trọn ngày dữ liệu — `EV-20261118T163219-879f`). Kèm theo `params.status.split(",")` tại dòng `150` vẫn chưa `.map(s => s.trim()).filter(Boolean)` như `partner-collection-trans-export.pure.ts:64`.
- **Blast-radius:** Bộ lọc `payerCode`, `dateFr`/`dateTo` và `status` của API export chi hộ.
- **Gợi ý sửa:** Chuẩn hoá ngày theo `moment(raw).utcOffset(7)` (mở rộng `endOf("day")` khi chuỗi `YYYY-MM-DD` không kèm giờ), `.trim()` danh sách `status`, và hỗ trợ lọc `payer.userId` / `sender_customer_id` khi bên trả là `USER`.

### [S2] `B-CON-12` / `B-CON-18` (`F-08`) — Phụ thuộc thứ tự Rollout Migration `011` trên `core-trans-proxy-history-service-v2` (đã có guard `ensureClassificationColumns`, nhưng `origin/develop` của `history-v2` vẫn chưa merge `011`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-5072-v2-2026-11-18/scratch/head_3ed03e0/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:17-23,169-185` & `/Users/trainguyen/Documents/work/core-trans-proxy-history-service-v2/migrations/full_schema.sql:16-50` (`origin/develop` `5f8c379`)
- **Quote:**
  ```typescript
  const CLASSIFICATION_COLUMNS = [
  	"cd_flow", "connector_code", "sender_party_type", "sender_merchant_id", "merchant_trans_id"
  ];
  const CLASSIFICATION_COLUMNS_SQL = `SELECT count(*) AS "total" FROM information_schema.columns
  	WHERE table_schema = 'public' AND table_name = 'transaction_history' AND column_name = ANY($1::text[])`;
  ```
- **Vì sao:** Commit `3ed03e0` đã bổ sung `ensureClassificationColumns()` rất tốt để báo lỗi rõ nghĩa thay vì crash SQL `42703` (nên hạ từ `S1` ở v1 xuống `S2` Rollout Dependency). Tuy nhiên: (1) nhánh `origin/develop` (`5f8c379`) của `core-trans-proxy-history-service-v2` hiện vẫn chưa có migration `011`; (2) `CLASSIFICATION_COLUMNS_SQL` đang hardcode `'public'` và `'transaction_history'` thay vì tách từ hằng `DB_COLLECTION.TRANS_HIS_PG__TRANSACTION_HISTORY` (`line 55`).
- **Blast-radius:** Triển khai môi trường `develop`/`uat`/`prod` nếu thứ tự deploy lệch với `history-v2`.
- **Gợi ý sửa:** Khoá thứ tự deploy sau `history-v2` migration `011` + tách schema/table từ `DB_COLLECTION.TRANS_HIS_PG__TRANSACTION_HISTORY`.

---

## 5. Bảng Đối chiếu Tiến độ Fix v1 (`0a71749`) → v2 (`3ed03e0`)
| Hạng mục từ v1 / Mới ở v2 | Trạng thái ở `3ed03e0` | Ghi chú |
| :--- | :---: | :--- |
| Bỏ `@goopay/goopay-library/pkg` (`AsyncResult`), đồng bộ `package.json` `^1.1.9` với lockfile (v1 `F-07`) | ✅ **RESOLVED** | Xoá luôn `PaymentBillReader` thừa (`B-DES-13`). |
| Chuẩn hoá `QueryHandlerFactory` nhận `mainProcess` & Thin Adapter `PartnerDisbursementTransExport` | ✅ **RESOLVED** | Đúng chữ ký 37 handler chuẩn. |
| Guard kiểm tra 5 cột migration `011` (`ensureClassificationColumns`) (v1 `F-01`) | ⚠️ **MITIGATED (`S2`)** | Có guard báo lỗi rõ, vẫn cần `history-v2` merge `011` trước khi rollout. |
| Chặn `dateTo < dateFr` & validate ASCII `merchantTransId` | ⚠️ **PARTIAL (`S1` `F-07`)** | Đã chặn ngày âm, nhưng còn lỗi lệch `UTC+7` và cửa sổ `0ms` `YYYY-MM-DD`. |
| **Design Pattern:** Join `PaymentBillModel` + Mapper + Post-filter nhồi trong `trans-his` Handler (`F-01` mới) | ❌ **OPEN (`S1`)** | Bỏ qua `subQueryClass`/`mergeData` của `BaseExportProcessor`, thiếu `chunkSize: 500`, kẹt tiến độ `0%` khi lọc `transactionType`. |
| **Design Pattern:** `models/` & `data-transfers/` import ngược vào `domain/queries/` + nhét Mapper/Contracts vào `domain/queries/` (`F-02` mới) | ❌ **NEW IN v2 (`S1`)** | Phát sinh mới khi move file ở `3ed03e0` (0/90 file chuẩn làm vậy). |
| **Design Pattern:** Nhân bản `PartnerDisbursementTransPgModel` 196 LOC thay vì mở rộng `trans-his-pg.query.ts` + lỗi `Number(billId)` (`F-03` mới) | ❌ **OPEN (`S2`)** | Copy-paste `SELECT_SQL` & sai `isSafeInteger` trên `billId`. |
| Tên sheet tiếng Anh dài 44 ký tự > 31 ký tự OOXML làm crash `ExcelJS.readFile` (v1 `F-04` -> `F-05`) | ❌ **OPEN (`S1`)** | Chưa sửa ở `3ed03e0`. |
| Thiếu `safeText` chống Formula Injection trong `transformRow` (v1 `F-05` -> `F-06`) | ❌ **OPEN (`S1`)** | Chưa sửa ở `3ed03e0`. |
| Lọc `payerCode` trả 0 dòng cho `payerType = USER` (v1 `F-02` -> `F-07`) | ❌ **OPEN (`S1`)** | Chưa sửa ở `3ed03e0`. |

## 6. Evidence
| EV | Kind | Lệnh | exit |
| :--- | :--- | :--- | :---: |
| `EV-20261118T163141-991c` | runtime | `node .../scratch/probe_v2.cjs` (bắt sống stack trace `ExcelJS.readFile` ném `Error: Worksheet name already exists: 18-11-2026_Partner_Disbursement` trên sheet 44 ký tự của `3ed03e0`) | 1 |
| `EV-20261118T163219-879f` | runtime | `node .../scratch/probe_v2.cjs` (xác nhận `pgModelDomainImportsCount=3`, `paramsDomainImportsCount=1`, `enSheetNameLength=44`, `maskedFormula="=***** /** c*******"`, `dateOnlyWindowMs=0`, `precisionLost=true` cho `9007199254740993`) | 0 |
