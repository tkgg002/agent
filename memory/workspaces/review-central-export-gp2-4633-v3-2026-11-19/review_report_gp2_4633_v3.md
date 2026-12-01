# Review Report — `gp2_4633_v3`

- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service` | **Range:** `origin/develop..origin/feat/GP2-4633` (`10dfef8..8dfc47c`)
- **Ngày:** `2026-11-19` | **Agent:** `Gemini 4 Carbon (Medium)` | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4: `design.md`, `logic.md`, `security.md`, `contract.md`) | L2 packs: `fintech.md` | L3 profile: `.agent-project.json` (auto-inferred, `review.profile: none`)
- **Scope file:** `scope_gp2_4633_v3.json` (R0, 0 token)

- **Trạng thái head:** `fetch lúc 2026-11-19T14:05:06+07:00` | head `8dfc47c` | `còn mới (origin/develop = 10dfef8, origin/feat/GP2-4633 = 8dfc47c)`

## 0. Design Verdict (R3.0, đứng đầu, bắt buộc)
**`ON-PATTERN`** — khuôn: `PartnerDisbursementTransExport @ e83a6c1` trên `origin/develop` (`10dfef8`) (tìm bằng: `git -C /Users/trainguyen/Documents/work/centralized-export-service log -n 5 --oneline origin/develop -- logics/export/`)
| Lớp | Khuôn dùng | Diff dùng | Lệch? | REF khuôn / REF diff |
| :--- | :--- | :--- | :---: | :--- |
| nguồn dữ liệu | `...transHisModelNames(), "MerchantModel"` (cắt một chiều sang `TransHisPgModel` khi `TRANS_HIS_EXPORT_SOURCE=postgres`) | `...transHisModelNames(), "MerchantModel"` | ✘ | `logics/export/partner-disbursement-trans.export.ts:13-15` / `scratch/head_8dfc47c/logics/export/trans-his/partner-user-reserve.export.ts:11-13` |
| truy vấn | `GetAllTransHisExportQuery(buildFilter, buildSort, SELECT_FIELDS)` + `chunkSize: 500`, `maxRecords: 2_000_000` | `GetAllTransHisExportQuery(buildFilter, buildSort, SELECT_FIELDS)` + `chunkSize: 500`, `maxRecords: 2_000_000` (nhưng sửa lan `.allowDiskUse(true)` vào shared legacy handler) | ✔ (1 sửa lan ngoài phạm vi) | `logics/export/partner-disbursement-trans-export.pure.ts:137-177` / `scratch/head_8dfc47c/logics/export/trans-his/partner-user-reserve-export.pure.ts:133-173` & `scratch/head_8dfc47c/domain/handlers/trans-his/GetAllTransHisExportHandler.ts:32` |
| làm giàu | Hook chuẩn `BaseExportProcessor`: `subQueryClass` + `buildSubQueryParams` ($\le 500$ mã/chunk) + `mergeData` | Hook chuẩn `BaseExportProcessor`: `GetMerchantByCodesExportAuxiliaryQuery` + `buildSubQueryParams` + `mergeData` | ✘ | `logics/export/partner-disbursement-trans-export.pure.ts:141-155` / `scratch/head_8dfc47c/logics/export/trans-his/partner-user-reserve-export.pure.ts:135-145` |
| validate | `validateParams(ParamsClass, params, langCode)` + `@ValidatorConstraint` kiểm `dateDiff >= 0 && dateDiff <= MAX_DAYS_EXPORT` | `validateParams(PartnerUserReserveExportParams, ...)` + `ExceedDateRangeValidator` (thiếu decorator validate kiểu trên `sortType`) | ✘ | `data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts:16-62` / `scratch/head_8dfc47c/data-transfers/params/trans-his/partner-user-reserve-export.params.ts:15-61` |
| xuất | Tách `*.export.ts` mỏng + `*-export.pure.ts` (`transformRow`, `safeText` chống CSV/Excel formula injection, tên sheet $\le 31$ ký tự) | Tách `partner-user-reserve.export.ts` (30 dòng) + `partner-user-reserve-export.pure.ts` (207 dòng) | ✘ | `logics/export/partner-disbursement-trans.export.ts:1-31` / `scratch/head_8dfc47c/logics/export/trans-his/partner-user-reserve.export.ts:1-30` |
| đăng ký | Đăng ký tại `ExportProcessorFactory`, `QueryHandlerFactory`, barrel `index.ts` (`params`, `queries`, `handlers`, `export`) | Đăng ký đồng bộ tại đủ 6 điểm wiring | ✘ | `logics/processors/ExportProcessorFactory.ts:53` / `scratch/head_8dfc47c/logics/processors/ExportProcessorFactory.ts:55` |
| test | Unit `*.pure.test.ts` + query/handler test + integration test Excel thật qua `ExportExcelHelper` | Có `partner-user-reserve.pure.test.ts` + `trans-his-pg.query.test.ts` + `partner-user-reserve-export.integration.test.ts` (nhưng integration test chưa chạy qua `TransHisPgModel`) | ✔ (thiếu test nhánh PG) | `test/integration/partner-disbursement-trans-export.integration.test.ts:105` / `scratch/head_8dfc47c/test/integration/partner-user-reserve-export.integration.test.ts:51-62` |
- Số đo: file mới theo lớp `diff 8 / khuôn 8` | LOC `diff +1043 / khuôn +989` (`1.05 lần`) | điểm mở rộng có sẵn bị bỏ qua: `none`

## 1. Verdict
**`BLOCK`** — S0: `1` | S1: `4` | S2: `3` | S3: `0`
> Kiến trúc tổng thể của `PartnerUserReserveExport` đạt **`ON-PATTERN`** (bám đúng khuôn `PartnerDisbursementTransExport`, giữ chuẩn streaming `chunkSize: 500` + `subQueryClass` + `transHisModelNames()`). Tuy nhiên PR bị **`BLOCK`** bởi 1 lỗi `S0` thuộc Fintech Pack (`F-LOG-01`: tính số dư trước/sau biến động bằng số thực IEEE-754 `Number` làm trôi số thập phân trên `Decimal128`, làm mất biến động trên `Long > 2^53 - 1` của `TransHisPgModel`, và mở bọc mù `Object.values(value)[0]` / ép `Date` thành số tiền) cùng 4 lỗi `S1` thực tế đã chứng minh bằng runtime (`EV-20261119T140653-904a`): sửa lan `.allowDiskUse(true)` vào shared legacy Mongo handler (`L110`), rò rỉ tham số SQL `$1` không có placeholder khi `$in: []` trong `jsonStringSql`, mâu thuẫn kiểu số/chuỗi `info.extData.merchantCode` trên Postgres, và tra cứu prototype `SORTABLE[params.sortBy]` gây nổ `TransHisPgUnsupportedError`.

## 2. Scope (từ `scope.py`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `19 / 8 / 0` |
| LOC +/- | `+1043 / -8` |
| Layers touched | `data-transfers/params`, `domain/queries`, `domain/handlers`, `logics/export`, `logics/processors`, `models/trans-his-pg`, `utils`, `test` |
| `chokepoints_touched` | `none` (chạm shared handlers/query builder: `GetAllTransHisExportHandler.ts`, `trans-his-pg.query.ts`, `ExportProcessorFactory.ts`, `QueryHandlerFactory.ts`) |
| `god_files` (> `god_file_loc`) | `none` |
| `money_path` files | `7` (`GetAllTransHisExportHandler.ts`, `partner-user-reserve-export.pure.ts`, `partner-user-reserve.export.ts`, `trans-his-pg.query.ts`, `partner-user-reserve-export.integration.test.ts`, `partner-user-reserve.pure.test.ts`, `trans-his-pg.handlers.test.ts`) |
| `layer_violations` | `0` |

## 3. Findings (xếp theo severity, mỗi finding 1 khối)

### [S0] `F-LOG-01` — Tính toán số dư khoản đảm bảo bằng số thực IEEE-754 `Number` và mở bọc mù `Object.values(value)[0]` (`root_cause`: `float64_money_arithmetic_and_blind_object_coercion_in_toNumber`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v3-2026-11-19/scratch/head_8dfc47c/logics/export/trans-his/partner-user-reserve-export.pure.ts:103-125`
- **Quote:**
  ```ts
  export const toNumber = (value: unknown): number | null => {
      const raw = _.isPlainObject(value) ? Object.values(value as object)[0] : value;
      if (raw === null || raw === undefined || typeof raw === "boolean" || Array.isArray(raw)) { return null; }
      const normalized = typeof raw === "string" ? raw.trim() : raw;
      if (normalized === "") { return null; }
      const parsed = Number(normalized);
      return Number.isFinite(parsed) ? parsed : null;
  };
  ...
  export const reserveBalance = (item: any): { before: number | null; after: number | null } => {
      const release = item.transType === TRANS_TYPE_RELEASE;
      const before = toNumber(release ? item.info?.senderBalance : item.info?.receiverBalance);
      const amount = toNumber(item.value);
      if (before === null || amount === null || item.status !== STATUS_SUCCESS) {
          return { before, after: null };
      }
      return { before, after: release ? before - amount : before + amount };
  };
  ```
- **Vì sao:** Vi phạm trực diện `F-LOG-01 (S0)` (`rules/review/packs/fintech.md:20`) và `B-LOG-05`. `TransHisPgModel` (`models/trans-his-pg/trans-his-pg.numeric.ts:27-30`, `trans-his-pg.mapper.ts:10`) chủ đích giữ nguyên instance BSON `Long` (khi vượt `Number.MAX_SAFE_INTEGER`) và `Decimal128` để bảo toàn độ chính xác tiền tệ, nhưng `toNumber` ép qua `Number(normalized)` rồi cộng/trừ float64 (`before - amount` / `before + amount`): thực chứng runtime (`EV-20261119T140653-904a`) cho thấy `Decimal128("10.1") + Decimal128("0.2")` trôi thành `10.299999999999999`, còn `Long("9007199254740993") + Long("1")` cho ra `before = 9007199254740992, after = 9007199254740992` (mất hoàn toàn biến động `1`). Ngoài ra `Object.values(value)[0]` rút mù giá trị đầu tiên của bất kỳ plain object nào (`{ unexpectedKey: "999" } -> 999`) thay vì chỉ nhận khóa EJSON chuẩn (`$numberInt`, `$numberLong`, `$numberDouble`, `$numberDecimal`), và không chặn `Date` (`new Date("2026-11-19T00:00:00.000Z") -> 1795046400000`).
- **Blast-radius:** Cột `Hạn mức khoản đảm bảo` (`pure.ts:184, 201`), `Số dư trước biến động` (`pure.ts:180, 202`) và `Số dư sau biến động` (`pure.ts:180, 203`) của báo cáo đối soát vận hành `PartnerUserReserveExport`.
- **Gợi ý sửa:** Thay `toNumber` + phép tính float64 bằng hàm giải mã tường minh BSON (`Int32`, `Long`, `Double`, `Decimal128`) & EJSON (`$numberInt`, `$numberLong`, `$numberDouble`, `$numberDecimal`), từ chối `Date`/object lạ, và cộng/trừ bằng số học thập phân cố định trên `BigInt` (xem Code Demo mục `3.1` trong `09_tasks_solution_gp2_4633_v3.md`).
- **Gate:** `laya dg3 = FLAG -> RESOLVED (PASS)` | `EV-20261119T140653-904a`

### [S1] `B-LOG-02` — Sửa lan ngoài phạm vi thêm `.allowDiskUse(true)` vào shared legacy Mongo handler `GetAllTransHisExportHandler.ts` (`root_cause`: `out_of_scope_legacy_mongo_handler_allowDiskUse_in_skip_loop`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v3-2026-11-19/scratch/head_8dfc47c/domain/handlers/trans-his/GetAllTransHisExportHandler.ts:27-36`
- **Quote:**
  ```ts
    // allowDiskUse: a sort by value / status past the 100MB in-memory limit of MongoDB spills to disk instead of failing the job
    let findQuery = Model.find(filter)
      .sort(sortWithTieBreaker)
      .select(select)
      .limit(limit)
      .allowDiskUse(true);

    if (cursor && cursor > 0) {
      findQuery = findQuery.skip(cursor);
    }
  ```
- **Vì sao:** Vi phạm `B-LOG-02` (tổ hợp sort spill ra đĩa trong vòng lặp `.skip(cursor)`), `B-DES-12` và Lesson `L110` / `L107`. Thứ nhất, cờ `TRANS_HIS_EXPORT_SOURCE` đã cutover một chiều sang `postgres`, nên sửa shared legacy Mongo handler là hoàn toàn ngoài phạm vi UC04. Thứ hai, đặt `.allowDiskUse(true)` bên trong vòng lặp phân trang `skip(cursor).limit(500)` tối đa `2_000_000` bản ghi sẽ kích hoạt tới `4_000` lần external disk sort $>100\text{MB}$ lặp lại trên MongoDB nếu gọi với sort không có index (`value`, `status`). Thứ ba, thay đổi này làm gãy mock chain hiện có tại `test/unit/domain/handlers/GetAllTransHisExportHandler.test.ts:15-24` (`Model.find(...).sort(...).select(...).limit(...).allowDiskUse is not a function` — chứng minh tại `EV-20261119T140653-904a`) và bị Laya Mode B (`dg3review`) đánh `BLOCK` (`REJECT_LOGIC`).
- **Blast-radius:** Toàn bộ 6 export processor dùng chung `GetAllTransHisExportQuery` (`TransHisExport`, `MerchantTransExport`, `PartnerCollectionTransExport`, `PartnerDisbursementTransExport`, `PartnerPaygateTransExport`, `PartnerUserReserveExport`) và bộ test `test/unit/domain/handlers/GetAllTransHisExportHandler.test.ts:15-24`.
- **Gợi ý sửa:** Revert `domain/handlers/trans-his/GetAllTransHisExportHandler.ts` về đúng bản `origin/develop` (`10dfef8`) và xóa test `allowDiskUse(true)` đi kèm tại `test/unit/trans-his-pg/trans-his-pg.handlers.test.ts:50-75`.
- **Gate:** `laya dg3 = PASS` & `laya review (Mode B) = BLOCK (bắt trúng lỗi PR)` | `EV-20261119T140653-904a`

### [S1] `B-LOG-05` — `jsonStringSql` gọi `candidates(..., bind)` trước khi kiểm tra `$in: []`, làm rò rỉ tham số SQL `$1` không có placeholder (`root_cause`: `jsonStringSql_premature_bind_before_empty_in_guard`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v3-2026-11-19/scratch/head_8dfc47c/models/trans-his-pg/trans-his-pg.query.ts:305-314`
- **Quote:**
  ```ts
  	const from = candidates(`payload.${column}`, segments, bind);
  	if (name === "$in") {
  		// strings only, as for "eq": the stored value is a JSON string, a number would have to match a string
  		const texts = listOf(key, operand).map(item => (typeof item === "string"
  			? textOf(key, item)
  			: refuse("unsupported_value", `value of "${shown(key)}" (strings are expected)`)));
  		return texts.length === 0
  			? "FALSE"
  			: `EXISTS (SELECT 1 FROM ${from} AS cand(v) WHERE jsonb_typeof(cand.v) = 'string' AND (cand.v #>> '{}') = ANY(${bind(texts)}::text[]))`;
  	}
  ```
- **Vì sao:** Vi phạm `B-LOG-05` (biên rỗng `[]` làm hỏng invariant `placeholders(sql) === values.length`). Dòng `305` gọi `candidates(..., bind)` đẩy jsonpath `'$."extData"."statusAfter"[*]'` vào mảng `values` (`$1`) **trước** khi dòng `311` kiểm tra `texts.length === 0` và trả chuỗi tĩnh `"FALSE"` (ngược với `jsonInSql` dòng `357` và `jsonMixedInSql` dòng `389`). Thực chứng `EV-20261119T140653-904a`: `compileFilter({ "info.extData.statusAfter": { $in: [] }, transId: "T1" }, vals)` sinh `sql = "FALSE\n\t\tAND core.trans_id = $2"` với `vals.length = 2` (`$1` mồ côi), khiến PostgreSQL ném lỗi tham số bind (`SQLSTATE 08P01` / `42P18`). Unit test tại `test/unit/trans-his-pg/trans-his-pg.query.test.ts:51-53` chỉ kiểm `.sql` mà bỏ sót `expect(compiled.values).toEqual([])`.
- **Blast-radius:** Shared SQL compiler `models/trans-his-pg/trans-his-pg.query.ts` dùng cho toàn bộ truy vấn `TransHisPgModel.getPage` / `countDocuments` / `find` khi có điều kiện `$in: []` trên `JSON_STRING_PATHS`.
- **Gợi ý sửa:** Trong nhánh `if (name === "$in")`, kiểm tra `if (texts.length === 0) { return "FALSE"; }` trước khi gọi `candidates(\`payload.${column}\`, segments, bind)` và bổ sung assert `values` vào `trans-his-pg.query.test.ts:51-53`.
- **Gate:** `laya dg3 = FLAG -> RESOLVED (PASS)` | `EV-20261119T140653-904a`

### [S1] `B-CON-04` — Mâu thuẫn hợp đồng kiểu dữ liệu `info.extData.merchantCode` giữa `merchantCodeOf` (chấp nhận số) và bộ lọc Postgres `JSON_STRING_PATHS` (`jsonb_typeof = 'string'`) (`root_cause`: `extData_merchantCode_number_vs_json_string_filter_mismatch`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v3-2026-11-19/scratch/head_8dfc47c/models/trans-his-pg/trans-his-pg.query.ts:141-145`
- **Quote:**
  ```ts
  	// UC04 (partner user reserve export): the filters on info.extData
  	"info.extData.reserveId": { column: "info", segments: ["extData", "reserveId"], operators: ["eq"] },
  	"info.extData.merchantCode": { column: "info", segments: ["extData", "merchantCode"], operators: ["eq"] },
  	"info.extData.partnerUserId": { column: "info", segments: ["extData", "partnerUserId"], operators: ["eq"] },
  	"info.extData.statusAfter": { column: "info", segments: ["extData", "statusAfter"], operators: ["$in"] },
  ```
- **Vì sao:** Vi phạm `B-CON-04` và `B-LOG-05`. Ngay trong `partner-user-reserve-export.pure.ts:49-50` (`/** The merchant code of a row, as text: info.extData.merchantCode may be stored as a number */`) và unit test `partner-user-reserve.pure.test.ts:184` (`info: { extData: { merchantCode: 77 } }`), tác giả xác nhận `extData.merchantCode` có thể được lưu kiểu số (`77` -> EJSON `{"$numberInt":"77"}` trong cột JSONB `payload.info` của PostgreSQL). Thế nhưng việc đăng ký `info.extData.merchantCode` vào `JSON_STRING_PATHS` (`jsonStringSql` dòng `317`: `WHERE jsonb_typeof(cand.v) = 'string'`) khiến mọi truy vấn export có filter `merchantCode: "77"` trên Postgres loại bỏ 100% các bản ghi lưu `merchantCode` dạng số, lệch kết quả so với list API `core-trans-proxy-history-service-v2` (dùng toán tử text `#>> '{extData,merchantCode}'`).
- **Blast-radius:** Bộ lọc `merchantCode` của `PartnerUserReserveExport` khi chạy trên nguồn chuẩn `TRANS_HIS_EXPORT_SOURCE=postgres` (`logics/export/trans-his/partner-user-reserve-export.pure.ts:63` -> `models/trans-his-pg/trans-his-pg.query.ts:143, 317`).
- **Gợi ý sửa:** Tách `info.extData.merchantCode` sang bộ biên dịch chấp nhận cả JSON string lẫn canonical integer EJSON (`$numberInt` / `$numberLong`) như Code Demo mục `3.3` trong `09_tasks_solution_gp2_4633_v3.md`.
- **Gate:** `laya dg3 = PASS` | `EV-20261119T140653-904a`

### [S1] `B-SEC-07` — `buildSort` tra cứu `SORTABLE[params.sortBy]` không chặn `Object.prototype` và `PartnerUserReserveExportParams.sortType` thiếu validator kiểu (`root_cause`: `unown_property_lookup_in_buildSort_and_untyped_sortType_param`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v3-2026-11-19/scratch/head_8dfc47c/logics/export/trans-his/partner-user-reserve-export.pure.ts:84-94`
- **Quote:**
  ```ts
  const SORTABLE: Record<string, string> = { createdAt: "createdAt", value: "value", status: "status", transId: "transId" };

  export const buildSort = (params: any): object => {
      const field = params?.sortBy ? SORTABLE[params.sortBy] : undefined;
      if (field && !isEmptyValue(params?.sortType)) {
          const type = String(params.sortType).trim().toLowerCase();
          const asc = type === "asc" || type === "ascend" || type === "1";
          return { [field]: asc ? 1 : -1 };
      }
      return { createdAt: -1 };
  };
  ```
- **Vì sao:** Vi phạm `B-SEC-07` (input ở biên API/queue chưa kiểm whitelist/kiểu chặt) và `B-LOG-05`. `sortBy` trong `partner-user-reserve-export.params.ts:53` chỉ có `@IsString()`, nên chuỗi `"toString"`, `"valueOf"`, `"constructor"` hợp lệ qua `validate()` lúc đẩy job vào queue; tới khi worker chạy `buildSort`, `SORTABLE["toString"]` kế thừa `Object.prototype.toString` (khác với `trans-his-pg.sort.ts:144` dùng `Object.prototype.hasOwnProperty.call`) và trả về `{ "function toString() { [native code] }": 1 }` (`EV-20261119T140653-904a`), làm `TransHisPgModel` ném `TransHisPgUnsupportedError` khiến job fail thay vì fallback `{ createdAt: -1 }`. Đồng thời dòng `54` của `partner-user-reserve-export.params.ts` khai báo `@IsOptional() public sortType?: string | number;` không có bất kỳ validator kiểu nào, cho phép payload `sortType: { nested: true }` lọt qua `validate()` (`EV-20261119T140653-904a`).
- **Blast-radius:** Endpoint tạo job export (`ExportLogic.validateExportParams` -> `PartnerUserReserveExport.validate`) và tiến trình nền `ExportWorker` khi xử lý job `PartnerUserReserveExport`.
- **Gợi ý sửa:** Kiểm tra `Object.prototype.hasOwnProperty.call(SORTABLE, params.sortBy)` trong `buildSort` và gắn `@Validate(IsSortTypeValidator)` lên `PartnerUserReserveExportParams.sortType`.
- **Gate:** `laya dg3 = PASS` | `EV-20261119T140653-904a`

### [S2] `B-LOG-04` — `GetMerchantByCodesExportAuxiliaryHandler` bỏ sót `isDelete: false`, `mergeData` thiếu `.trim()` khóa `merchantCode`, và `transformRow` thiếu fallback `extData.merchant?.merchantEmail` (`root_cause`: `merchant_auxiliary_lookup_soft_delete_and_fallback_drift`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v3-2026-11-19/scratch/head_8dfc47c/domain/handlers/merchant/GetMerchantByCodesExportAuxiliaryHandler.ts:17-21`
- **Quote:**
  ```ts
        const merchants = await this.mainProcess.models.MerchantModel.find({ merchantCode: { $in: query.merchantCodes } })
            .select({ merchantCode: 1, merchantEmail: 1, name: 1 })
            .lean()
            .exec();
        return { data: merchants || [] };
  ```
- **Vì sao:** Vi phạm `B-LOG-04` (nhất quán soft-delete) và `B-CON-04` (lệch nhẹ hợp đồng với `merchant-service` & list API). `merchant-service` (`logics/merchant.logic.ts:724-727`) và khuôn `PartnerDisbursementTransExport` (`logics/export/partner-disbursement-trans-export.pure.ts:144`) đều lọc `isDelete: false` khi tra cứu merchant; bên cạnh đó `mergeData` (`pure.ts:140`) dùng `String(merchant.merchantCode)` không `.trim()` dù `merchantCodeOf` có `.trim()`, và `transformRow` (`pure.ts:197`) chỉ fallback `extData.merchant?.email` mà thiếu `extData.merchant?.merchantEmail` (trong khi list API `core-trans-proxy-history-service-v2:logics/transHis.reserveMovement.logic.ts:65` đọc `merchant?.merchantEmail ?? merchant?.email`).
- **Blast-radius:** Cột `Tài khoản merchant` và `Tên merchant` của `PartnerUserReserveExport`, cùng bất kỳ export processor nào sau này tái sử dụng `GetMerchantByCodesExportAuxiliaryQuery`.
- **Gợi ý sửa:** Bổ sung `isDelete: false` vào `MerchantModel.find(...)`, `.trim()` khóa `merchantCode` trong `mergeData`, và fallback `extData.merchant?.merchantEmail || extData.merchant?.email` tại `transformRow`.
- **Gate:** `laya dg3 = PASS` | `EV-20261119T135533-bee8`

### [S2] `B-DES-17` — Phụ thuộc thứ tự rollout vào partial index `idx_th_reserve_movement_created_at_id` thuộc migration `011` của `core-trans-proxy-history-service-v2` (`root_cause`: `cross_service_migration_011_index_rollout_dependency`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v3-2026-11-19/scratch/head_8dfc47c/logics/export/trans-his/partner-user-reserve-export.pure.ts:53-57`
- **Quote:**
  ```ts
  export const baseFilter = (): Record<string, any> => ({
      transType: { $in: [TRANS_TYPE_RESERVE, TRANS_TYPE_RELEASE] },
      // a deleted row (isDelete true) is not a movement; a missing or null flag is kept (same as the collection export)
      isDelete: { $ne: true }
  });
  ```
- **Vì sao:** Vi phạm `B-DES-17` / `B-CON-12` (thứ tự rollout schema/index liên dịch vụ). Trên `origin/develop` của `core-trans-proxy-history-service-v2` (`migrations/001_init_transaction_history.sql` / `full_schema.sql:108-111`), index mặc định `idx_th_manager_list_default` có mệnh đề partial `WHERE sys_trans IS DISTINCT FROM TRUE`, mà `baseFilter()` của UC04 không lọc `sysTrans`. Index chuyên biệt `idx_th_reserve_movement_created_at_id` (`WHERE trans_type IN ('PARTNER_RESERVE', 'PARTNER_RESERVE_RELEASE') AND is_delete IS DISTINCT FROM TRUE`) nằm ở `migrations/011_transaction_history_classification.sql:63-65` (commit `9bd6dab`, hiện mới trên `testing-1.13.0`, chưa vào `origin/develop`). Nếu deploy `GP2-4633` trước khi chạy migration `011` trên PostgreSQL đích sẽ gây sequential scan toàn bảng `public.transaction_history`.
- **Blast-radius:** Hiệu năng PostgreSQL `public.transaction_history` khi chạy job `PartnerUserReserveExport` trên môi trường staging/production.
- **Gợi ý sửa:** Ràng buộc cứng thứ tự triển khai: đảm bảo migration `011_transaction_history_classification.sql` của `core-trans-proxy-history-service-v2` (cùng nhánh ghi `statusAfter`/`reserveLimit` `GP2-4632`) được chạy trước khi release `GP2-4633`.
- **Gate:** `laya dg3 = PASS`

### [S2] `B-LOG-20` — Thiếu kiểm thử wiring & integration cho đường chạy thật `TRANS_HIS_EXPORT_SOURCE=postgres` của `PartnerUserReserveExport` (`root_cause`: `missing_postgres_source_integration_and_wiring_test_for_uc04`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v3-2026-11-19/scratch/head_8dfc47c/test/integration/partner-user-reserve-export.integration.test.ts:51-62`
- **Quote:**
  ```ts
  const makeMainProcess = (rows: any[], merchants: any[]): any => {
      ...
      return { models: { TransHisModel, MerchantModel } };
  };
  ```
- **Vì sao:** Vi phạm `B-LOG-20` (thiếu test cho nhánh thực thi chính trên production). Production chạy một chiều với `TRANS_HIS_EXPORT_SOURCE=postgres` (`L107`), nhưng `partner-user-reserve-export.integration.test.ts` chỉ dựng `TransHisModel` (nhánh Mongo cũ) chứ không đi qua `TransHisPgModel` như khuôn `partner-disbursement-trans-export.integration.test.ts:105`, và `test/unit/trans-his-pg/trans-his-pg.handlers.test.ts:83-120` kiểm wiring `TRANS_HIS_EXPORT_SOURCE=postgres` cho `PartnerCollectionTransExport` & `PartnerDisbursementTransExport` nhưng bỏ quên `PartnerUserReserveExport`.
- **Blast-radius:** Độ phủ kiểm thử hồi quy của `PartnerUserReserveExport` trên đường đọc PostgreSQL (`TransHisPgModel` + `GetTransHisPgExportHandler`).
- **Gợi ý sửa:** Thêm `PartnerUserReserveExport` vào khối test `TRANS_HIS_EXPORT_SOURCE=postgres` trong `trans-his-pg.handlers.test.ts` và bổ sung kịch bản chạy qua `TransHisPgModel` (kèm dữ liệu `Long`/`Decimal128` và `merchantCode` kiểu số/chuỗi) trong `partner-user-reserve-export.integration.test.ts`.
- **Gate:** `laya dg3 = FLAG -> RESOLVED (PASS)`

> Mỗi finding ở mục 3 đã khai `root_cause` độc lập; cùng `root_cause` = **1** finding.

## 4. Blast-radius tổng hợp
| Chokepoint / Contract | Thay đổi trong diff | Callers/Consumers phải kiểm | Trạng thái |
| :--- | :--- | :--- | :--- |
| `domain/handlers/trans-his/GetAllTransHisExportHandler.ts:28-36` | Thêm `.allowDiskUse(true)` trong vòng lặp `skip(cursor)` | 6 processor dùng `GetAllTransHisExportQuery` + `test/unit/domain/handlers/GetAllTransHisExportHandler.test.ts:15-24` | **RISK (`S1` — cần revert)** |
| `models/trans-his-pg/trans-his-pg.query.ts:141-145, 305-314` | Mở rộng `JSON_STRING_PATHS` cho 4 trường `info.extData.*` và nhánh `$in` trong `jsonStringSql` | `TransHisPgModel.getPage` / `countDocuments` / `find` cho toàn bộ export `trans-his` trên Postgres | **RISK (`S1` — lỗi `$in: []` leak `$1` & lệch kiểu số `merchantCode`)** |
| Hợp đồng API Gateway & FE (`exportType = "PartnerUserReserveExport"`) | Thêm `PartnerUserReserveExport` + `PartnerUserReserveExportParams` | `admin-portal-gateway` (`centralizedExport.logic.ts` proxy pass-through), `admin-portal-web` (`79f746a8:src/pages/partner-user-reserve/list/index.tsx` truyền `dateFr`, `dateTo`, `reserveId`, `partnerUserId`, `merchantCode`, `status`, `statusAfter`, `sortBy`, `sortType`) | **RISK (`S1` khi `sortBy` không thuộc whitelist chuẩn hoặc `sortType` sai kiểu; các tên tham số filter khớp 100%)** |
| Hợp đồng DB `core-trans-proxy-history-service-v2` (`public.transaction_history`) | Đọc `PARTNER_RESERVE` / `PARTNER_RESERVE_RELEASE` + `payload.info.extData` + `Decimal128`/`Long` | Migration `011_transaction_history_classification.sql` (`idx_th_reserve_movement_created_at_id`) & `GP2-4632` (`statusAfter`, `reserveLimit`) | **RISK (`S0` sai số học `Number` & `S2` thứ tự rollout migration `011`)** |

## 5. Gate (R5)
- Mode B `laya_gate.py review`: `06_laya_summary_dg3review_20261119T135805.json` → `gate=BLOCK` (`18` files `ACCEPT`, `1` file `BLOCK`/`REJECT_LOGIC` tại `test/unit/trans-his-pg/trans-his-pg.handlers.test.ts` — khớp chính xác lỗi thêm `.allowDiskUse(true)`), rounds `3/3`.
- Mode A `laya_gate.py run --stage dg3`: `06_laya_summary_dg3_20261119T141024.json` → `gate=PASS` (`trusted_rounds=["r2","r3"]`, `5` `ACCEPT` trực tiếp + `3` `FLAG` đã `resolve` bằng bằng chứng `REF:` & `EV-20261119T140653-904a`, `0` `BLOCK`); controls: `true=1`, `false=2`.
- Dropped (BLOCK ở R5, REF sai sau 1 lần kiểm lại): `none` (các ghi chú ngoài phạm vi diff như cơ chế đọc `idempotency_key` có sẵn trên `origin/develop` đã được loại ngay trước R5 theo Rule 5B vì diff không sửa vào `trans-his-pg.mapper.ts`/`model.ts`).

## 6. Evidence
| EV | Kind | Lệnh | exit |
| :--- | :--- | :--- | :---: |
| `EV-20261119T135533-bee8` | runtime | `node .../scratch/probe_gp2_4633_v3.cjs` (kiểm chứng happy path + fallback lỗi `subQueryClass` + `.allowDiskUse` gãy mock + `$in: []` leak `$1` + `toNumber` quirks) | 0 |
| `EV-20261119T140653-904a` | runtime | `node .../scratch/probe_gp2_4633_v3_complete.cjs` (kiểm chứng đầy đủ `Long > 2^53-1` mất biến động `1`, `Decimal128` trôi `10.299999999999999`, `Date`/`Object` lạ lọt `toNumber`, `buildSort("toString")` trả function key, `sortType` object lọt `validate()`, và `merchantCode` `jsonb_typeof = 'string'`) | 0 |

## 7. Không-finding đáng ghi (đã kiểm, OK)
- `L107` (`TRANS_HIS_EXPORT_SOURCE` one-way cutover sang `postgres`): đã kiểm `logics/export/trans-his/partner-user-reserve.export.ts:12` — dùng `...transHisModelNames()` chuẩn xác, không yêu cầu thêm nhánh tương thích ngược cho Mongo.
- `L108` & `L109` (`chunkSize: 500` + `subQueryClass` streaming): đã kiểm `logics/export/trans-his/partner-user-reserve-export.pure.ts:135-145, 171` và `logics/processors/BaseExportProcessor.ts:65-210` — giữ đúng kiến trúc stream từng lô 500 dòng vào Excel với bộ nhớ cố định và tối đa 500 mã merchant mỗi truy vấn `$in`.
- `B-SEC-02` / `F-SEC-04` (PII `sender.phone`, `sender.fullName` không mask trong file Excel): đã kiểm chéo `core-trans-proxy-history-service-v2` (`af7d093:logics/transHis.reserveMovement.logic.ts:122-123`), `admin-portal-web` (`79f746a8:src/pages/partner-user-reserve/list/index.tsx:96-111` dùng `<MaskableField>` bật/tắt xem đầy đủ cho Ops) và các export anh em (`trans-his-export.pure.ts:119-121`, `trans-his-collection-export.pure.ts:115`, `customer-export.pure.ts:81-83`) — xuất đầy đủ SĐT/họ tên cho nghiệp vụ vận hành đối soát là hành vi chủ đích của hệ thống.
- `B-SEC-03` (CSV/Excel Formula Injection): đã kiểm `logics/export/trans-his/partner-user-reserve-export.pure.ts:97-100, 189-205` — mọi cột chuỗi đều bọc qua `safeText()` thêm dấu `'` cho tiền tố `= + - @ \t \r \n`.
- `B-CON-03` (Tên sheet Excel $\le 31$ ký tự): đã kiểm `logics/export/trans-his/partner-user-reserve-export.pure.ts:167-168` — cả bản tiếng Việt (`DD-MM-YYYY_Bien_dong_dam_bao`, 28 ký tự) và tiếng Anh (`DD-MM-YYYY_Reserve_movements`, 28 ký tự) đều nằm dưới giới hạn 31 ký tự của ExcelJS.
