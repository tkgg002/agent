# Review Report — `gp2_5072_review`

- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service` | **Range:** `origin/develop..origin/feature/GP2-5072-partner-disbursement-export` (`1857993..0a71749`)
- **Ngày:** `2026-11-18` | **Agent:** `Gemini 4 Carbon (Medium)` | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4) | L2 packs: `fintech` (`rules/review/packs/fintech.md`) | L3 profile: `none`
- **Scope file:** `scope_gp2_5072_review.json` (R0, 0 token)

## 1. Verdict
**`REQUEST_CHANGES`** — S0: `0` | S1: `5` | S2: `3` | S3: `1`
> PR bổ sung luồng xuất Excel giao dịch chi hộ đối tác (`PartnerDisbursementTransExport`) đọc từ PostgreSQL `history-v2` kết hợp `payment-bills` (MongoDB), tách bạch clean giữa Processor, Pure functions, Query/Handler và Reader, không có lỗ hổng `S0` (read-only `SELECT`/`find`, không ghi DB hay chuyển tiền, đã mask `payer.name`). Tuy nhiên, bắt buộc **`REQUEST_CHANGES`** trước khi merge vào `develop` do **5 lỗi mức `S1`**: (1) truy vấn cứng 5 cột PostgreSQL của migration `011` chưa được merge vào `origin/develop` của `core-trans-proxy-history-service-v2`; (2) lọc `payerCode` luôn trả 0 dòng với giao dịch `payerType = USER`; (3) validator & builder khoảng ngày bỏ lọt `dateTo < dateFr`, lệch ngày biên `UTC+7` và rút cửa sổ `YYYY-MM-DD` về `0ms`; (4) `sheetName` tiếng Anh dài 44 ký tự vượt trần 31 ký tự của chuẩn OOXML/Excel; (5) thiếu chống Spreadsheet Formula Injection (`safeText`) trên dữ liệu chuỗi từ đối tác.

## 2. Scope (từ `scope.py`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `25 / 16 / 0` (9 modified, 16 added, 0 deleted) |
| LOC +/- | `+1623 / -6` |
| Layers touched | `data-transfers`, `domain`, `logics`, `models`, `test`, `root (package.json)` |
| `chokepoints_touched` | `none` |
| `god_files` (> `600`) | `none` (max `184` LOC tại `partner-disbursement-trans-export.pure.ts`) |
| `money_path` files | `10` |
| `layer_violations` | `0` |

## 3. Findings (xếp theo severity, mỗi finding 1 khối)

### [S1] `B-CON-12` / `B-CON-18` (`F-01`) — SQL truy vấn cứng 5 cột của migration `011` chưa có trên `origin/develop` của `core-trans-proxy-history-service-v2`
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:84-110` (tại commit `0a71749`) & `/Users/trainguyen/Documents/work/core-trans-proxy-history-service-v2/migrations/full_schema.sql:16-50` (`origin/develop` `5f8c379`)
- **Quote:**
  ```typescript
  function buildDisbursementWhere(criteria: IDisbursementCriteria, values: unknown[]): string {
  	const bind = bindTo(values);
  	const parts = [
  		"core.is_delete IS DISTINCT FROM TRUE",
  		`core.cd_flow = ${bind(CD_FLOW.DISBURSEMENT)}`,
  		`core.created_at >= ${bind(criteria.dateFr.toISOString())}::timestamptz`,
  		`core.created_at <= ${bind(criteria.dateTo.toISOString())}::timestamptz`
  	];
  	// ...
  	if (criteria.merchantTransIdPattern) {
  		parts.push(`core.merchant_trans_id COLLATE "C" ~* ${bind(approvedRegex(criteria.merchantTransIdPattern))}`);
  	}
  	if (criteria.connectorCode) { parts.push(`core.connector_code = ${bind(criteria.connectorCode)}`); }
  	if (criteria.senderPartyType) { parts.push(`core.sender_party_type = ${bind(criteria.senderPartyType)}`); }
  	if (criteria.payerMerchantIds) {
  		const ids = bind(criteria.payerMerchantIds);
  		parts.push(`(core.merchant_info_id = ANY(${ids}::text[]) OR core.sender_merchant_id = ANY(${ids}::text[]))`);
  	}
  ```
- **Vì sao:** Đối chiếu đầu bên kia (`core-trans-proxy-history-service-v2` `origin/develop` `5f8c379`), bảng `public.transaction_history` chỉ mới gồm migrations `002..010` + `012`, **chưa có** `011_transaction_history_classification.sql` (5 cột `cd_flow`, `merchant_trans_id`, `connector_code`, `sender_party_type`, `sender_merchant_id` hiện mới nằm ở nhánh `origin/feature/GP2-5067-disbursement-payer-testing` / `testing-1.12.0`). Nếu merge nhánh này vào `develop` khi DB `develop` chưa chạy migration `011` và bật `CLASSIFICATION_COLUMNS=true`, mọi job export sẽ crash với lỗi PostgreSQL `42703: column core.cd_flow does not exist` (hoặc xuất 0 bản ghi do `cd_flow IS NULL`).
- **Blast-radius:** Toàn bộ action `exportAsync` với `exportType = "PartnerDisbursementTransExport"` gọi từ `admin-portal-web` (`src/pages/partner-disbursement/list/index.tsx:35,251`).
- **Gợi ý sửa:** Khoá thứ tự rollout (chỉ merge/deploy sau khi `history-v2` merge migration `011` vào `develop` + bật `CLASSIFICATION_COLUMNS=true`), đồng thời bổ sung kiểm tra `information_schema.columns` một lần (tương tự `HAS_IDEMPOTENCY_KEY_SQL` trong `models/trans-his-pg/trans-his-pg.model.ts:47-49`) để báo lỗi cấu hình rõ ràng.
- **Gate:** `laya dg3 = ACCEPT` (`r3=0.8072`)

### [S1] `B-LOG-04` / `B-CON-04` (`F-02`) — Lọc theo `payerCode` (`Mã bên trả tiền`) luôn trả về 0 dòng đối với người dùng Ví GooPay (`payerType = USER`)
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/logics/export/trans-his/partner-disbursement-trans.export.ts:22-25` & `logics/export/trans-his/partner-disbursement-trans-export.pure.ts:124-126` & `domain/handlers/trans-his/disbursement-item.mapper.ts:78-87` (tại commit `0a71749`)
- **Quote:**
  ```typescript
  // logics/export/trans-his/partner-disbursement-trans.export.ts:22-25
  const toPayerMerchantFilter = (payerCode?: string): IMerchantFilter | null => {
      const merchantCode = payerCode?.trim();
      return merchantCode ? { merchantCode, isDelete: false } : null;
  };
  // domain/handlers/trans-his/disbursement-item.mapper.ts:83-86
  if (payer?.userId) {
    const name = pickFirstPresent(payer.userName, payer.name);
    return { type: PayerType.User, code: payer.userId, name };
  }
  ```
- **Vì sao:** Khi bên trả tiền là người dùng ví (`PayerType.User`), cột **Mã bên trả tiền (`payerCode`)** hiển thị `payer.userId` (ví dụ `"U01"`). Thế nhưng khi người dùng nhập mã đó vào bộ lọc `payerCode`, `toPayerMerchantFilter` chỉ tìm trong `MerchantModel` theo `merchantCode`; không có merchant khớp nên `toMatchIds(null)` gán `criteria.payerMerchantIds = []`, sinh điều kiện SQL `ANY('{}'::text[])` luôn bằng `FALSE`, làm rơi 100% giao dịch của ví cá nhân.
- **Blast-radius:** Bộ lọc `payerCode` trên màn `admin-portal-web/src/pages/partner-disbursement/list/index.tsx:200-205` (lưu ý `core-trans-proxy-history-service-v2` `logics/transHis.disbursement.logic.ts:211-218` ở nhánh `GP2-5067` cũng đang giả định tương tự — cần đồng bộ cả hai đầu).
- **Gợi ý sửa:** Khi `payerType === PayerType.User`, lọc theo `core.sender_customer_id` (hoặc tra `billIds` từ `payment-bills` theo `transactionParties.payer.userId`); khi không truyền `payerType`, kết hợp `OR` giữa `payerMerchantIds` và `userId`.
- **Gate:** `laya dg3 = FLAG (RESOLVED)` (`04_decisions_review-export-GP2-5072-2026-11-18.md`)

### [S1] `B-LOG-05` / `B-LOG-16` / `F-LOG-08` (`F-03`) — Validator & Builder khoảng ngày bỏ lọt `dateTo < dateFr`, làm lệch ngày biên `UTC+7`, và tạo cửa sổ `0ms` với chuỗi `YYYY-MM-DD`
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts:18-30` & `logics/export/trans-his/partner-disbursement-trans-export.pure.ts:132-140` (tại commit `0a71749`)
- **Quote:**
  ```typescript
  // partner-disbursement-trans-export.params.ts:23-30
  const dateFr = moment(params.dateFr, "YYYY-MM-DD").startOf("day");
  const dateTo = moment(params.dateTo, "YYYY-MM-DD").startOf("day");
  const dateCurrent = moment().startOf("day");
  if (dateCurrent.diff(dateFr, "days") > MAX_YEAR_DAYS_EXPORT) {
      return false;
  }
  return dateTo.diff(dateFr, "days") <= MAX_DAYS_EXPORT;

  // partner-disbursement-trans-export.pure.ts:136-139
  const criteria: IDisbursementCriteria = {
      dateFr: new Date(params.dateFr),
      dateTo: new Date(params.dateTo)
  };
  ```
- **Vì sao:** Ba lỗi thực tế đã được chứng minh bằng runtime probe (`EV-20261118T154133-3880`):
  1. **Ngược ngày (`dateTo < dateFr`) không bị chặn:** `dateTo.diff(dateFr, "days")` trả số âm (`-17 <= 31 === true`), trái với `partner-collection-trans-export.params.ts:26` (`dateDiff >= 0 && dateDiff <= MAX_DAYS_EXPORT`), khiến request lỗi vẫn vào queue sinh file rỗng.
  2. **Lệch biên `UTC+7`:** Frontend `admin-portal-web` (`NewProTable.tsx:496`) gửi `"2025-11-17T17:00:00.000Z"` cho mốc `18/11/2025 00:00:00+07:00`. Hàm `moment(params.dateFr, "YYYY-MM-DD")` cắt bỏ hậu tố timezone, đọc thành `2025-11-17` khiến container chạy `TZ=UTC` tính ra `366 > 365` ngày và chặn oan mốc 1 năm.
  3. **Cửa sổ `0ms` với `YYYY-MM-DD`:** `@IsDateString()` chấp nhận `"2026-11-18"` (chính unit test `partner-disbursement-trans.pure.test.ts:15-17` dùng định dạng này), nhưng `new Date("2026-11-18")` cho cả `dateFr` và `dateTo` đều là `2026-11-18T00:00:00.000Z` (`dateOnlyWindowMs = 0`), bỏ sót trọn 23h59m59.999s dữ liệu trong ngày `dateTo`.
- **Blast-radius:** Mọi request tới `PartnerDisbursementTransExport` (cả từ CMS lẫn API gọi trực tiếp).
- **Gợi ý sửa:** Chuẩn hóa parse ngày theo `UTC+7` (`moment(raw).utcOffset(7)`), kiểm tra `rangeDays >= 0 && rangeDays <= MAX_DAYS_EXPORT`, và mở rộng `startOf("day")` / `endOf("day")` theo `UTC+7` khi chuỗi đầu vào là `YYYY-MM-DD` không kèm giờ.
- **Gate:** `laya dg3 = ACCEPT` (`r3=0.863`) | `EV-20261118T154133-3880`

### [S1] `B-CON-17` (`F-04`) — Tên worksheet tiếng Anh (`44` ký tự) vượt giới hạn cứng `31` ký tự của chuẩn OOXML / Microsoft Excel
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/logics/export/trans-his/partner-disbursement-trans-export.defined.ts:29-32` & `logics/export/trans-his/partner-disbursement-trans-export.pure.ts:158-161` & `logics/processors/BaseExportProcessor.ts:178-179`
- **Quote:**
  ```typescript
  // partner-disbursement-trans-export.defined.ts:29-32
  export const FILE_NAME_SUFFIX: ILabel = {
      vi: "_Giao_Dich_Chi_Ho",
      en: "_Partner_Disbursement_Transactions"
  };
  // BaseExportProcessor.ts:178-179
  const sheetName = config.fileName[langCode] || "ExportData";
  const fileGenerator = new FileGenerator(jobId, sheetName, headers, this.context.broker.logger);
  ```
- **Vì sao:** `BaseExportProcessor` lấy trực tiếp `config.fileName[langCode]` làm tên worksheet truyền vào `workbookWriter.addWorksheet(sheetName)` (`FileGenerator.ts:46`). Khi `langCode = "en"`, chuỗi `18-11-2026_Partner_Disbursement_Transactions` dài **44 ký tự** (vượt giới hạn 31 ký tự của OOXML `CT_Sheet`, điều mà `partner-collection-trans-export.pure.ts:172` đã ghi chú rõ). Thực nghiệm trên `exceljs@4.4.0` (`EV-20261118T154133-3880`) xác nhận ExcelJS ghi nguyên chuỗi 44 ký tự vào `xl/workbook.xml`, làm Microsoft Excel cảnh báo file hỏng và bắt sửa chữa khi mở.
- **Blast-radius:** Toàn bộ người dùng CMS để ngôn ngữ tiếng Anh (`langCode = "en"`) khi tải file export chi hộ.
- **Gợi ý sửa:** Rút ngắn `FILE_NAME_SUFFIX.en` xuống tối đa 21 ký tự (ví dụ `"_Disbursement_Trans"` -> tổng 29 ký tự `<= 31`).
- **Gate:** `laya dg3 = ACCEPT` (`r3=0.9172`) | `EV-20261118T154133-3880`

### [S1] `B-SEC-07` (`F-05`) — Thiếu trung hòa Spreadsheet Formula Injection (`safeText`) trên các ô văn bản xuất ra `.xlsx`
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:55-69` & `logics/export/trans-his/partner-disbursement-trans-export.pure.ts:166-184` (tại commit `0a71749`)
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
          // ...
      ];
  };
  ```
- **Vì sao:** Khác với `partner-collection-trans-export.pure.ts:98-102,196-212` (đã bọc `safeText` cho mọi ô chuỗi), `transformRow` ở đây ghi thô `merchantTransId`, `merchantEmail`, `payer.code`, `transactionType`, v.v. vào Excel. Ngay cả `maskName("=CMD|' /C calc'!A0")` vẫn giữ nguyên ký tự đầu `=` (`"=***** /** c*******"`, biên lai `EV-20261118T154133-3880`), cho phép dữ liệu đối tác bắt đầu bằng `=`, `+`, `-`, `@`, `\t`, `\r`, `\n` kích hoạt công thức trên máy vận hành mở file.
- **Blast-radius:** Nhân viên vận hành mở file `.xlsx` chứa `merchantTransId` / `payer.name` / `transactionType` do merchant truyền sang.
- **Gợi ý sửa:** Bổ sung/tái sử dụng helper `safeText` (prefix `'` khi khớp `/^[=+\-@\t\r\n]/`) cho mọi ô text trong `transformRow`, bao gồm cả kết quả của `maskName(...)`.
- **Gate:** `laya dg3 = ACCEPT` (`r2=0.8837`, `r3=0.9465`) | `EV-20261118T154133-3880`

### [S2] `B-LOG-18` / `B-LOG-13` (`F-06`) — Lọc hậu kiểm `transactionType` làm sai lệch `totalRecords` (tiến độ %), thiếu giới hạn `chunkSize: 500` cho `$in` MongoDB, và có thể tràn trần `1,048,576` dòng của `.xlsx` ở chunk cuối
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/domain/handlers/trans-his/GetAllPartnerDisbursementTransExportHandler.ts:55-82,100-111` & `logics/export/trans-his/partner-disbursement-trans-export.pure.ts:151-164` (tại commit `0a71749`)
- **Quote:**
  ```typescript
  // GetAllPartnerDisbursementTransExportHandler.ts:61-64, 73-74, 110
  const [transResult, totalResult] = await Promise.all([
    this.transReader.findPage(criteria, cursor, limit),
    this.countOnFirstPage(criteria, cursor)
  ]);
  // ...
  const items = this.toItems(transPage.data, billsResult.unwrap(), transactionType);
  return ok({ data: items, nextCursor: transPage.nextCursor, total: totalResult.unwrap() });
  ```
- **Vì sao:** (1) `transReader.count(criteria)` đếm toàn bộ bản ghi trên PG chưa lọc `transactionType`, trong khi `toItems` lọc bỏ trên RAM khiến `processed / totalRecords` trong Redis progress lệch xa thực tế khi có filter `transactionType`. (2) `getConfig` không đặt `chunkSize: 500` như `partner-collection-trans-export.pure.ts:177`, khiến `BaseExportProcessor` dùng mặc định `5,000` và đẩy mảng tới `5,000` `billIds` vào mỗi câu `$in` của MongoDB `payment-bills`. (3) `BaseExportProcessor.ts:210,262-274` truyền nguyên `limit: chunkSize` và chỉ xét `processed < config.maxRecords` sau khi `writeRows`, nên ở trang áp chót quanh `1,048,575` dòng có thể ghi lố trần `1,048,576` dòng của sheet `.xlsx`.
- **Blast-radius:** Các job export khoảng ngày rộng có nhiều giao dịch hoặc có lọc `transactionType`.
- **Gợi ý sửa:** Đặt `chunkSize: 500` trong `getConfig()`, không gán `total` từ `count(criteria)` khi có hậu kiểm `transactionType` (hoặc tra trước `billIds`), và giới hạn số dòng ghi mỗi trang theo `maxRecords - processed`.
- **Gate:** `laya dg3 = ACCEPT` (`r3=0.8233`)

### [S2] `B-SEC-17` (`F-07`) — Nâng `@goopay/goopay-library` lên `^1.6.7` trong `package.json` nhưng bỏ quên cập nhật `package-lock.json` và `yarn.lock`
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/package.json:42-45` (tại commit `0a71749`) & `/Users/trainguyen/Documents/work/centralized-export-service/yarn.lock:250-256`
- **Quote:**
  ```json
    "dependencies": {
      "@goopay/goopay-library": "^1.6.7",
  ```
- **Vì sao:** Commit `0a71749` nâng `@goopay/goopay-library` từ `^1.1.9` lên `^1.6.7` (để lấy `@goopay/goopay-library/pkg` và `defined/biz-classification`), nhưng cả `package-lock.json` lẫn `yarn.lock` trong repo vẫn ghim `1.1.9` (`EV-20261118T154251-bdc8`). Dù `Dockerfile` hiện chạy `npm install --force` nên image vẫn kéo được bản mới, việc để lệch lockfile làm gãy `npm ci` / `yarn install --frozen-lockfile` và mất tính tất định của dependency tree.
- **Blast-radius:** Môi trường dev/CI của `centralized-export-service`.
- **Gợi ý sửa:** Cập nhật đồng bộ lockfile chuẩn của repo lên `@goopay/goopay-library@1.6.7+` (và dọn bớt lockfile dư thừa nếu repo chỉ dùng 1 package manager).
- **Gate:** `laya dg3 = ACCEPT` (`r3=0.6207`) | `EV-20261118T154251-bdc8`

### [S2] `B-LOG-17` / `B-LOG-05` (`F-08`) — Ép kiểu `Number(...)` thiếu kiểm tra `isSafeInteger` / `isFinite` ở `billIdSql`, `toBillKey`, `toAmount` và `status.split(",")` thiếu `trim()`
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:67-82` & `logics/export/trans-his/partner-disbursement-trans-export.pure.ts:79-84,104-108` (tại commit `0a71749`)
- **Quote:**
  ```typescript
  const isNumericText = (text: string): boolean => text.trim() !== "" && !Number.isNaN(Number(text));
  function billIdSql(billId: string, bind: Bind): string {
  	if (!isNumericText(billId)) {
  		return `${BILL_ID_TEXT_SQL}${bind(billId)})`;
  	}
  	const text = String(Number(billId));
  	return `(${BILL_ID_TEXT_SQL}${bind(text)}) OR ${BILL_ID_NUMBER_SQL} = ${bind(text)}::numeric)`;
  }
  ```
- **Vì sao:** `isNumericText` cho phép cả `"Infinity"` / `"1e400"` lọt vào nhánh `::numeric`, đồng thời `String(Number(billId))` làm mất chữ số hàng đơn vị nếu `billId` là chuỗi số `> Number.MAX_SAFE_INTEGER` (khác chuẩn `Number.isSafeInteger` tại `partner-collection-trans-export.pure.ts:44`). Tương tự, `toAmount` trả `NaN` nếu `value` không hợp lệ, và `params.status.split(",")` không `trim()` / `filter(Boolean)` khi có khoảng trắng sau dấu phẩy.
- **Blast-radius:** Truy vấn theo `billId`, `status` và render cột `Số tiền`.
- **Gợi ý sửa:** Kiểm tra `/^\d+$/.test(trimmed) && Number.isSafeInteger(Number(trimmed))` cho `billId`, fallback `EMPTY_AMOUNT` khi `!Number.isFinite(num)` trong `toAmount`, và `.map(s => s.trim()).filter(Boolean)` cho `statuses`.
- **Gate:** `laya dg3 = ACCEPT` (`r3=0.8987`)

### [S3] `B-DES-07` (`F-09`) — Gọi lặp `PartnerDisbursementTransExportPure.validate` ở cả lúc enqueue (`validate()`) và lúc worker thực thi (`buildConfig()`)
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/logics/export/trans-his/partner-disbursement-trans.export.ts:35-60` (tại commit `0a71749`)
- **Quote:**
  ```typescript
  protected validate(): void {
      const langCode = RequestHelper.getLangCode(this.context);
      PartnerDisbursementTransExportPure.validate(this.context.params, langCode);
  }
  // ...
  private async buildConfig(): AsyncResult<ExportConfig> {
      const langCode = RequestHelper.getLangCode(this.context);
      const params = PartnerDisbursementTransExportPure.validate(this.context.params, langCode);
  ```
- **Vì sao:** Nếu request hợp lệ được enqueue sát `23:59:59` của ngày thứ 365 lùi về trước, sang `00:00:01` hôm sau khi `ExportWorker` lấy job ra chạy `getConfig()`, `ExceedDateRangeValidator` so lại với `moment().startOf("day")` mới và đánh `FAILED` một job đã trả `QUEUED` cho người dùng.
- **Blast-radius:** Các job tạo sát nửa đêm với `dateFr` ở đúng biên 365 ngày.
- **Gợi ý sửa:** Ở bước worker `buildConfig()`, chỉ cần transform instance (`plainToInstance`) hoặc truyền mốc thời gian tạo job thay vì tính lại `moment().startOf("day")`.
- **Gate:** `laya dg3 = FLAG (RESOLVED)` (`04_decisions_review-export-GP2-5072-2026-11-18.md`)

## 4. Blast-radius tổng hợp
| Chokepoint / Contract | Thay đổi trong diff | Callers/Consumers phải kiểm | Trạng thái |
| :--- | :--- | :--- | :--- |
| PostgreSQL `public.transaction_history` (`trans-his-pg`) | Đọc trực tiếp `core.cd_flow`, `core.merchant_trans_id`, `core.connector_code`, `core.sender_party_type`, `core.sender_merchant_id` | `core-trans-proxy-history-service-v2/migrations/full_schema.sql:16-50` (`origin/develop` chưa có migration `011`) | **RISK (`S1` `F-01`)** |
| CMS Export API (`exportAsync` -> `PartnerDisbursementTransExport`) | Nhận filter màn hình Giao dịch chi hộ từ Frontend | `admin-portal-web/src/pages/partner-disbursement/list/index.tsx:35,162-253` & `NewProTable.tsx:496-497` | **RISK (`S1` `F-02`, `F-03`, `F-04`, `F-05`)** |
| MongoDB `payment-bills` (`PaymentBillModel`) | `PaymentBillReader.findDisbursementBills` gọi `.find({ _id: { $in: billIds } }).select(...).lean().exec()` | `models/payment-bill/payment-bill.model.ts:190-192` | **OK (cần hạ `chunkSize: 500` — `S2` `F-06`)** |
| MongoDB `merchants` (`MerchantModel`) | Tra cứu `GetMerchantQuery` cho `payerCode` và `merchantEmail` | `domain/handlers/merchant/GetMerchantHandler.ts:22`, `models/merchant/merchant.model.ts:62-64` | **RISK cho `payerType=USER` (`S1` `F-02`)** |
| Wiring `ModelRegistry` & `QueryHandlerFactory` | Đăng ký `PartnerDisbursementTransPgModel` vào `"trans-his-pg"` và `GetAllPartnerDisbursementTransExportQuery` | `data-transfers/main-process.ts:63-86`, `start.ts:271-307`, `logics/export.logic.ts:23-27`, `workers/ExportWorker.ts:24-29` | **OK** |

## 5. Gate (R5)
- Mode A `laya_gate.py run --stage dg0`: `06_laya_summary_dg0_20261118T154553.json` → `gate=PASS`; controls: `true=1`, `false=2`.
- Mode B `laya_gate.py review`: `06_laya_summary_dg3review_20261118T154750.json` → `gate=PASS`, rounds `1/3` (17/17 source files `ACCEPT`).
- Mode A `laya_gate.py run --stage dg3`: `06_laya_summary_dg3_20261118T154737.json` → `gate=PASS` (7 `ACCEPT` trực tiếp, 2 `FLAG` đã `resolve` kèm `REF:` tại `04_decisions_review-export-GP2-5072-2026-11-18.md`, 0 `BLOCK`); controls: `true=1`, `false=2`.
- Dropped (BLOCK ở R5 hoặc bác bỏ qua runtime probe): Giả thuyết `plainToInstance` ném `TypeError` trên getter-only `dateRuleCheck` trong `"use strict"` đã được chạy probe thực nghiệm (`EV-20261118T154251-bdc8`) xác nhận `strictGetterError: null` → **đã loại bỏ trước khi đưa vào report**.

## 6. Evidence
| EV | Kind | Lệnh | exit |
| :--- | :--- | :--- | :---: |
| `EV-20261118T154133-3880` | runtime | `node .../scratch/probe_gp2_5072.cjs` (kiểm chứng `reversedDateErrors=[]`, `utcBoundaryDiffDays=366`, `dateOnlyWindowMs=0`, `enSheetNameLength=44` trong `xl/workbook.xml`, `maskedFormulaName="=***** /** c*******"`) | 0 |
| `EV-20261118T154251-bdc8` | unit | `node .../scratch/probe_strict_and_lock.cjs` (kiểm chứng `strictGetterError=null` và `package.json="^1.6.7"` vs `yarn.lock="1.1.9"`) | 0 |

## 7. Không-finding đáng ghi (đã kiểm, OK)
- **`B-SEC-01` / `B-SEC-05` (SQL Injection & Hardcoded Secret):** Đã kiểm `models/trans-his-pg/partner-disbursement-trans-pg.model.ts:84-122` — toàn bộ tham số động đi qua `bindTo(values)` (`$1..$n`), regex qua `_.escapeRegExp` + `approvedRegex`, tên bảng từ hằng `DB_COLLECTION`, không nối chuỗi SQL thô, không lộ secret.
- **`B-SEC-02` / `F-SEC-01` (Masking PII & Số tài khoản):** Đã kiểm `partner-disbursement-trans-export.defined.ts:34-49` và `partner-disbursement-trans-export.pure.ts:55-69,166-184` — file xuất không lộ số tài khoản ngân hàng (`bankAccountNumber` chỉ đọc để xét boolean `hasBankDestination` xác định có hiển thị `connector` hay không), tên bên trả tiền được che bằng `maskName`.
- **`B-LOG-09` / `B-LOG-12` (Instance Isolation & Keyset Cursor):** Đã kiểm `ExportLogic.ts:44`, `ExportWorker.ts:175` (mỗi job khởi tạo instance `PartnerDisbursementTransExport` riêng nên `this.rowIndex` không bị race giữa các worker) và `partner-disbursement-trans-pg.model.ts:47,53,116-130` (keyset pagination theo `(core.created_at, core.id) < ($n::timestamptz, $m)` dùng `core.created_at::text` bảo toàn độ chính xác microsecond, không dùng `OFFSET`).
- **`B-CON-13` / `CHANNEL_LABELS` & `STATUS_LABELS`:** Đã kiểm chéo `admin-portal-web/src/constants/partner-disbursement.constant.ts:14-97` và `payment.constant.ts:1-23` — danh sách cột, nhãn trạng thái (`PENDING`, `PROCESSING`, `SUCCESS`, `FAILED`, `REJECTED`), nhãn kênh thanh toán và logic hiển thị `connector` khớp với List API v2 (`TransHisDisbursementLogic`).
