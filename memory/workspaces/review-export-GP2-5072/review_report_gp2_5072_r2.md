---
tier: Audit
suffix: gp2_5072_r2
verdict: REQUEST_CHANGES
supersedes: review r1 (head c1f36d3 đã bị force-push)
---

# Review Report — `gp2_5072_r2`

- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service` | **Range:** `origin/develop..origin/feature/GP2-5072-partner-disbursement-export` (`1857993..0a71749`)
- **Ngày:** 2026-11-18 | **Agent:** Claude Sonnet 5.5 | **Mode:** Propose-Only (không sửa source, không checkout working tree, không push)
- **Rules nạp:** L1 base(4) | L2 packs: `fintech` | L3 profile: none (repo không có `.agent-project.json` → finding layer = HYPOTHESIS)
- **Scope file:** `scope_gp2_5072_r2.json` (R0, 0 token) | **Khuôn đối chiếu (Design):** `PartnerCollectionTransExport`, commit `11589aa` trên `develop`
- **REF viết tắt:** `WT = /private/var/folders/cv/45kqz9gj79g6jj4vr1kn9mmc0000gn/T/opencode/wt-gp2-5072` (worktree detached ở head `0a71749`)
- **Lưu ý r1 → r2:** sau `git fetch origin`, head bị **force-push** `c1f36d3 → 0a71749` và develop tiến `3eef807 → 1857993`. Kết quả r1 (38 test pass) chỉ đúng cho `c1f36d3`, **không** áp dụng cho head hiện tại.

## 1. Verdict
**`REQUEST_CHANGES`** — S0: `0` | S1: `2` | S2: `14` | S3: `3`

Không có finding mất tiền hay lộ PII; SQL đều parameterized, quét secret sạch. Hai S1 quyết định verdict: (F1) export này **luôn đọc Postgres** và dùng 5 cột của migration `011` (v2) chưa có ở `main`/`develop` của v2, trong khi khuôn thu hộ đi qua công tắc `TRANS_HIS_EXPORT_SOURCE` (mặc định `mongo`); (F2) nâng `goopay-library` lên `^1.6.7` nhưng lockfile còn 1.1.9. Phần còn lại chủ yếu là **lệch khuôn có sẵn** (mục 3B, 3C).
> **Lịch sử chỉnh sửa:** lần đầu Design lens chỉ chọn vài mã trong checklist chung. Đã làm lại theo khuôn `PartnerCollectionTransExport` (mục 3C). Em từng hạ F1 xuống S2 với lý do "develop đã phụ thuộc migration `011`" — **sai**, vì trên develop phụ thuộc đó chỉ có khi `TRANS_HIS_EXPORT_SOURCE=postgres`; đã khôi phục S1.

## 2. Scope (từ `scope.py`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `25 / 16 / 0` |
| LOC +/- | `+1623 / -6` |
| Layers touched | n/a (không profile) |
| `chokepoints_touched` | none |
| `god_files` (> 600) | none |
| `money_path` files | `10` |
| `layer_violations` | `0` |

## 3. Findings

### [S1] `B-CON-11` / `B-CON-12` — luôn đọc PG với 5 cột của migration `011` (v2), không theo công tắc nguồn dữ liệu
- **REF:** `/private/var/folders/cv/45kqz9gj79g6jj4vr1kn9mmc0000gn/T/opencode/wt-gp2-5072/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:84-104` (head `0a71749`)
- **Quote:**
  ```
  `core.cd_flow = ${bind(CD_FLOW.DISBURSEMENT)}`,
  ...
  if (criteria.connectorCode) { parts.push(`core.connector_code = ${bind(criteria.connectorCode)}`); }
  if (criteria.senderPartyType) { parts.push(`core.sender_party_type = ${bind(criteria.senderPartyType)}`); }
  ```
  và dòng 104: `core.sender_merchant_id = ANY(...)`; dòng 96: `core.merchant_trans_id`
- **Vì sao:** 5 cột (`cd_flow`, `sender_party_type`, `sender_merchant_id`, `connector_code`, `merchant_trans_id`) do migration `011` của `core-trans-proxy-history-service-v2` thêm (REF: `memory/workspaces/review-export-GP2-5072/ref_v2_migration_011_GP2-5067.sql:46-54`, bản sao từ `origin/feature/GP2-5067-disbursement-payer-testing` @ `266d945`). VERIFIED: `origin/main` và `origin/develop` của v2 **không có** file `011_`; `migrations/full_schema.sql:17-50` không có cột nào trong số này. Chưa có guard kiểu `information_schema` như `TransHisPgModel` làm với `idempotency_key`. Theo chính chú thích migration (`:6-7`), 5 cột đầu **không backfill** → hàng cũ `cd_flow` NULL, export có thể rỗng âm thầm. Test model chỉ assert chuỗi SQL trên mock pool (`test/unit/trans-his-pg/partner-disbursement-trans-pg.model.test.ts:61-62`), nên không thể bắt lỗi này.
- **Blast-radius:** `domain/QueryHandlerFactory.ts:160-165` đăng ký handler vô điều kiện; mọi job export chi hộ trên môi trường chưa chạy migration `011` sẽ lỗi `column ... does not exist` hoặc trả file rỗng.
- **Gợi ý sửa:** ghi rõ thứ tự triển khai (migration `011` + `CLASSIFICATION_COLUMNS=true` trước khi bật export), thêm guard kiểm tra cột như `HAS_IDEMPOTENCY_KEY_SQL`, và chặn merge tới khi GP2-5067/5154 vào `main` của v2.
- **Gate:** `laya dg3 = ACCEPT` (F1) và `FLAG → resolved` (F1B, kèm REF migration) | `EV`: không (không có Postgres thật để chạy; **HYPOTHESIS** về hành vi runtime, VERIFIED về schema).

### [S1] `B-SEC-17` / `B-LOG-21` — nâng `goopay-library` nhưng lockfile cũ, build không tái lập
- **REF:** `/private/var/folders/cv/45kqz9gj79g6jj4vr1kn9mmc0000gn/T/opencode/wt-gp2-5072/package.json:43` và `.../yarn.lock:250-252`
- **Quote:**
  ```
  "@goopay/goopay-library": "^1.6.7",
  "@goopay/goopay-library@^1.1.9":
    version "1.1.9"
  ```
- **Vì sao:** code mới import `@goopay/goopay-library/pkg` (handler `:1`, reader `:1`, export `:2`, model `:3`) và `.../defined/biz-classification` (defined `:1`, model `:2`). Bản cài sẵn là `1.1.9` và **không có** hai subpath này → `tsc` báo 6 lỗi `TS2307`, vitest 8/8 file fail. Em **không** xác minh được 1.6.7 có export chúng (registry `npm.goopay.vn` trả 403; repo `package` là 1.2.0 cũng không có). `.gitlab-ci.yml:9-12` chỉ `echo "Unit testing is required"`, nên CI không phát hiện.
- **Blast-radius:** toàn bộ build/test của service; `Dockerfile` dùng `npm install --force` nên sẽ kéo bản mới và che lỗi lockfile.
- **Gợi ý sửa:** commit lockfile khớp 1.6.7, xác nhận 1.6.7 export `pkg` và `defined/biz-classification`, và chạy `vitest` + `tsc` thật trước khi merge.
- **Gate:** `laya dg3 = ACCEPT` | `EV-20261118T145709-4ad4` (vitest exit=1), `EV-20261118T145711-d058` (tsc exit=2).

### [S2] `B-DES-03` / `B-DES-07` — registry model ngầm, không theo helper của nguồn dữ liệu
- **REF:** `.../logics/export/trans-his/partner-disbursement-trans.export.ts:20,52`
- **Quote:** `const REQUIRED_MODELS = ["PartnerDisbursementTransPgModel", "PaymentBillModel", "MerchantModel"];`
- **Vì sao:** processor dùng `[...transHisModelNames(), "PaymentBillModel"]` (`partner-collection-trans.export.ts:25-28`). Giảm nhẹ: kết nối `trans-his-pg` luôn được tạo (`defined/app-setting.ts:35-43`), nên chưa gây lỗi runtime; đây là lệch pattern.
- **Gate:** `laya dg3 = FLAG → resolved` (REF + giảm nhẹ).

### [S2] `B-LOG-05` / `B-DES-07` — validator khoảng ngày chấp nhận `dateTo < dateFr`
- **REF:** `.../data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts:29`
- **Quote:** `return dateTo.diff(dateFr, "days") <= MAX_DAYS_EXPORT;`
- **Vì sao:** thiếu kiểm tra `>= 0`; bản thu hộ có (`partner-collection-trans-export.params.ts`: `dateDiff >= 0 && dateDiff <= MAX_DAYS_EXPORT`). Runtime: `dateFr=-1d, dateTo=-10d → ACCEPTED`. Hậu quả: job chạy ra file rỗng thay vì báo lỗi.
- **Gate:** `laya dg3 = ACCEPT` | `EV-20261118T150455-e473` (exit=0).

### [S2] `B-LOG-18` — `transactionType` lọc sau khi đọc trang, `total` không phản ánh
- **REF:** `.../domain/handlers/trans-his/GetAllPartnerDisbursementTransExportHandler.ts:74,110`
- **Quote:** `return ok({ data: items, nextCursor: transPage.nextCursor, total: totalResult.unwrap() });` / `return items.filter(item => DisbursementItemMapper.matchesTransactionType(item, transactionType));`
- **Vì sao:** `transactionType` nằm ở Mongo (`payment-bill`) nên không đẩy xuống SQL được; `total` (đếm trang đầu) lớn hơn số dòng thực → % tiến độ sai (`BaseExportProcessor.ts:213-214,267`). Cursor vẫn đúng vì `toNextCursor` tính trên số dòng trước khi lọc.
- **Gate:** `laya dg3 = ACCEPT`.

### [S2] `B-LOG-05` — `merchantTransId` có ký tự ngoài ASCII làm job lỗi
- **REF:** `.../models/trans-his-pg/trans-his-pg.regex.ts:14-15`
- **Quote:** `if (/[^\x09-\x0d\x20-\x7e]/.test(value)) { throw new Error("Invalid transaction history regex"); }`
- **Vì sao:** `approvedRegex` được gọi từ `partner-disbursement-trans-pg.model.ts:96`. Runtime: `"ĐƠN-1" → THROW`. Người dùng lọc theo mã có dấu sẽ thấy job fail thay vì lỗi validate sớm.
- **Gate:** `laya dg3 = ACCEPT` | `EV-20261118T150550-c0ec` (exit=0).

### [S3] `F-LOG-01` — `toAmount` ép số tiền sang `number` JS, không kiểm NaN
- **REF:** `.../logics/export/trans-his/partner-disbursement-trans-export.pure.ts:79-84`
- **Quote:** `return Number(String(value));`
- **Vì sao:** claim đúng nguyên văn nhưng engine vòng trusted trả `NO (0.13)` và em không chứng minh được tác động (NUMERIC do `trans-his-pg.mapper` chuyển). **Hạ S3**, không tính vào verdict.
- **Gate:** `laya dg3 = FLAG → resolved (hạ S3)`.

## 3B. Findings Design / Pattern (addendum, lens R3 — `B-DES-*`)
> L3 profile = none → các finding về layer là `HYPOTHESIS`. Bằng chứng "develop không làm vậy" là VERIFIED qua `git grep origin/develop`. REF tại `WT=/private/var/folders/cv/45kqz9gj79g6jj4vr1kn9mmc0000gn/T/opencode/wt-gp2-5072` (head `0a71749`). Gate: `06_laya_summary_dg3_20261118T153623.json` (D6 `FLAG → resolved`, còn lại `ACCEPT`).

### [S2] `B-DES-01` / `B-DES-02` — tầng `models/` và `logics/` import ngược vào `domain/handlers/`
- **REF:** `WT/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:6-10`, `WT/models/payment-bill/payment-bill.reader.ts:1-4`, `WT/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:4-8`
- **Quote:** `import { IDisbursementTransDocument } from "../../domain/handlers/trans-his/disbursement-item.mapper";` / `import { IDisbursementBillReader } from "../../domain/handlers/trans-his/GetAllPartnerDisbursementTransExportHandler";`
- **Vì sao:** interface của reader (`IDisbursementTransReader`, `IDisbursementBillReader`), mapper và hằng `*.defined` nằm trong thư mục handler, nên model (persistence) và logic export phải phụ thuộc ngược vào file handler. VERIFIED: trên `origin/develop` có **0** import `domain/handlers` từ `models/` và **0** từ `logics/export/`. Hệ quả: đổi handler kéo theo đổi model, và có rủi ro import vòng.
- **Gợi ý sửa:** đưa interface + `*.defined` + mapper về một nơi trung lập (ví dụ `domain/queries/trans-his/` hoặc `data-transfers/`), để handler/model/logic cùng phụ thuộc vào đó.

### [S2] `B-DES-03` — "sáng tác pattern mới": Result monad `AsyncResult`/`fromAsync`/`err`
- **REF:** `WT/domain/handlers/trans-his/GetAllPartnerDisbursementTransExportHandler.ts:1-9`, `WT/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:3`, `WT/models/payment-bill/payment-bill.reader.ts:1`, `WT/logics/export/trans-his/partner-disbursement-trans.export.ts:2`
- **Quote:** `import { AsyncResult, join, ok } from "@goopay/goopay-library/pkg";`
- **Vì sao:** VERIFIED: `origin/develop` có **0** chỗ import `goopay-library/pkg` ở mã nguồn (không tính test). Canonical gần nhất `GetAllTransHisExportPgHandler.ts:1-45` trả thẳng `{data, nextCursor, total}` và ném lỗi theo cách cũ. PR đưa kiểu lỗi mới vào 4 file, và chính nó kéo theo việc nâng `goopay-library` lên `^1.6.7` (finding F2). Cũng vậy với `defined/biz-classification` (develop: 0 chỗ dùng).
- **Gợi ý sửa:** nếu team muốn chuyển sang Result, làm bằng PR riêng + ADR; còn PR này nên theo khuôn canonical (`mainProcess` + ném lỗi) để không phải đổi phiên bản thư viện.

### [S2] `B-DES-10` — wiring handler rải rác, khác canonical
- **REF:** `WT/domain/QueryHandlerFactory.ts:159-165`
- **Quote:** `const disbursementBillReader = new PaymentBillReader(mainProcess.models.PaymentBillModel);` / `new GetAllPartnerDisbursementTransExportHandler(mainProcess.models.PartnerDisbursementTransPgModel, disbursementBillReader)`
- **Vì sao:** các handler nhận `mainProcess` trong constructor (`GetAllTransHisExportPgHandler.ts:10`) và lấy model lúc `execute`. Ở đây factory tự dựng `PaymentBillReader` và đọc `mainProcess.models.*` ngay lúc đăng ký, trước khi model chắc chắn đã có (xem F1/F3). Đây là điểm khởi tạo thứ hai ngoài `main-process`.
- **Gợi ý sửa:** theo canonical `new Handler(mainProcess)`, resolve model trong `execute`; hoặc nếu giữ DI qua interface thì dựng reader trong `main-process.ts` rồi truyền vào.

### [S2] `B-DES-07` — trùng lặp helper truy vấn có timeout
- **REF:** `WT/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:15-16,164-167` so với `WT/models/trans-his-pg/trans-his-pg.model.ts:16,136-141`
- **Quote:** `const QUERY_TIMEOUT_MS = 300_000;` / `const config = { text, values, [QUERY_TIMEOUT_OPTION]: QUERY_TIMEOUT_MS } as QueryConfig;`
- **Vì sao:** copy hằng 300s và hàm `run` đặt `query_timeout` của `TransHisPgModel`; chỉ khác chữ ký (không có tham số `timeoutMs`). Hai nơi sẽ lệch nhau khi một bên đổi timeout.
- **Gợi ý sửa:** export hằng + helper dùng chung từ `trans-his-pg.query.ts` (đã được import ở dòng 12).
- **Gate:** `FLAG → resolved` (bản mới không phải copy nguyên văn).

### [S2] `B-DES-08` — processor không còn là "thin adapter"
- **REF:** `WT/logics/export/trans-his/partner-disbursement-trans.export.ts:56-90` so với `WT/logics/export/trans-his/partner-collection-trans.export.ts:1-31`
- **Quote:** `const query = new GetMerchantQuery(filter);` (dòng 80) trong processor; bản thu hộ mở đầu bằng `// Thin adapter - delegates to pure functions in export/trans-his` và chỉ gọi `PartnerCollectionTransExportPure.*`.
- **Vì sao:** processor làm thêm tra cứu merchant qua `queryBus` và ghép lỗi, vừa là adapter vừa chứa luồng I/O (nhiều hơn 1 lý do để đổi). Bản chuyển `queryExecutor` vào `getConfig` của pure để processor giữ mỏng.
- **Gợi ý sửa:** chuyển `findMerchantIds` vào module pure nhận `queryExecutor` như `PartnerCollectionTransExportPure.getConfig(params, langCode, queryExecutor)`.

**Đã soi, không có finding (Design):** `B-DES-04` (không đổi chữ ký public cũ; chỉ thêm 1 model vào `ModelRegistry`, test đã cập nhật), `B-DES-05` (processor được thêm bằng 1 class + registry, không thêm `if/else` vào lõi), `B-DES-06` (không god-file, file lớn nhất 213 dòng, scope `god_files = none`), `B-DES-09` (không gắn mock vào struct production; reader/handler dùng interface + constructor), `B-DES-16/17` (diff này không có migration; index nằm ở v2, xem F1). Quy ước thụt dòng khớp từng sibling (model dùng tab như `trans-his-pg.model.ts`, pure dùng 4 space như bản thu hộ, handler 2 space như `GetAllTransHisExportPgHandler`) → không đưa vào finding.

## 3C. Đối chiếu với khuôn có sẵn `PartnerCollectionTransExport` (commit `11589aa`, lens R3)
> Khuôn: commit `11589aa` thêm export thu hộ trong cùng domain trans-his, cùng đợt GP2-5081. Nó gồm: params, `*.pure.ts`, `*.export.ts` mỏng, 1 handler phụ trợ `GetPaymentBillExportAuxiliaryHandler`, mở rộng whitelist `trans-his-pg.query.ts`, đăng ký ở `QueryHandlerFactory`/`logics/index.ts`, test unit + integration. Bảng so từng lớp (khuôn → PR):

| Lớp | Khuôn thu hộ (`develop`) | PR chi hộ (`0a71749`) | Kết luận |
| :--- | :--- | :--- | :--- |
| Chọn nguồn dữ liệu | Dùng chung `GetAllTransHisExportQuery`; `QueryHandlerFactory.ts:166-172` chọn handler Mongo/PG theo `TRANS_HIS_EXPORT_SOURCE`; `getRequiredModelName` = `[...transHisModelNames(), "PaymentBillModel"]` | Handler riêng luôn đọc PG; `REQUIRED_MODELS` cứng `PartnerDisbursementTransPgModel` | lệch → F1, F3 |
| Truy vấn PG | Mở rộng whitelist `TEXT_COLUMNS` (`trans-his-pg.query.ts:98-99`) rồi dùng filter kiểu Mongo | Model riêng tự viết SQL (`partner-disbursement-trans-pg.model.ts:84-110`); không đụng `trans-his-pg.query.ts` | lệch → T1 |
| Làm giàu dữ liệu (payment-bill) | Hook `subQueryClass`/`buildSubQueryParams`/`mergeData` + `GetPaymentBillExportAuxiliaryQuery` (`BaseExportProcessor.ts:219-234`) | Handler tự gọi `billReader.findDisbursementBills` + `PaymentBillReader` mới | lệch + trùng → T2 |
| Processor | Adapter mỏng, `getConfig(params, langCode, queryExecutor)` | Processor tự tra merchant qua `queryBus` | lệch → D5 |
| Params | `MinLength(3)` cho trường tìm kiếm; validator `dateDiff >= 0` | Không `MinLength`; validator không chặn `dateTo < dateFr` | lệch → T5, F4 |
| Ô xuất | Mọi ô text qua `safeText` | Không dùng `safeText` | lệch → T4 |
| `chunkSize` | `500` (mỗi chunk 1 truy vấn `$in`) | không khai báo → mặc định 5000 | lệch → T3 |
| Test | unit + `test/integration/partner-collection-trans-export.integration.test.ts` + `trans-his-pg.integration.test.ts` | 8 file unit, **0** integration (VERIFIED `git diff --name-only \| grep -c test/integration` = 0) | lệch → T6 |
| Layer/import | `models/` và `logics/export/` không import `domain/handlers` (develop: 0) | 3 file `models/` + `logics/` import `domain/handlers` | lệch → D1 |
| Kiểu lỗi | ném lỗi như các handler hiện có (`GetAllTransHisExportPgHandler.ts`) | Result monad từ `goopay-library/pkg` (develop: 0 chỗ dùng) | lệch → D2 |
| Wiring | `new Handler(mainProcess)` (`QueryHandlerFactory.ts:140`) | factory tự dựng reader (`:160-165`) | lệch → D3 |
| Đặt tên file | hằng nằm đầu file `*.pure.ts`; không file `*.defined.ts` nào dưới `logics/export` (develop: 0) | thêm `partner-disbursement-trans-export.defined.ts` và `domain/handlers/trans-his/partner-disbursement-trans.defined.ts` | lệch → T7 |

> **Gate cho 7 claim T1–T7:** `06_laya_summary_dg3_20261118T162546.json` → `gate=UNVALIDATED`, `trusted_rounds=[]`: engine không phân biệt được claim thật với control (3 control_false cũng bị trả `CORRECT` ở vòng r1). Theo quy tắc, kết luận ở đây dựa trên **code đọc trực tiếp** (REF + quote bên dưới), không dựa vào engine.

### [S2] T1 — SQL tự viết, bỏ qua whitelist `trans-his-pg.query.ts` (`B-DES-03`)
- **REF:** `WT/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:84-110` so với `WT/models/trans-his-pg/trans-his-pg.query.ts:84-99`
- **Quote:** `` `core.cd_flow = ${bind(CD_FLOW.DISBURSEMENT)}` `` / `` `core.connector_code = ${bind(criteria.connectorCode)}` ``; khuôn thêm `"cdFlow": "core.cd_flow"` vào `TEXT_COLUMNS`.
- **Vì sao:** khuôn đưa cột vào bảng whitelist duy nhất (header của file nói rõ "Only the shapes the exports build are accepted"). PR không đụng file đó (`git diff origin/develop...HEAD -- models/trans-his-pg/trans-his-pg.query.ts` rỗng) và dựng SQL ở model thứ hai, nên có 2 nơi định nghĩa cột `transaction_history`.
- **Gợi ý sửa:** thêm `connector_code`, `sender_party_type`, `sender_merchant_id`, `merchant_trans_id` vào whitelist và dùng chung `TransHisPgModel`, như khuôn đã làm cho `cdFlow`/`bizType`.

### [S2] T2 — làm giàu payment-bill trong handler thay vì hook sub-query, trùng handler phụ trợ có sẵn (`B-DES-07`)
- **REF:** `WT/domain/handlers/trans-his/GetAllPartnerDisbursementTransExportHandler.ts:84-98`, `WT/models/payment-bill/payment-bill.reader.ts:17-29`
- **Quote:** `const billsResult = await this.billReader.findDisbursementBills(billIds);` / `this.paymentBills.find({ _id: { $in: billIds } })`
- **Vì sao:** `develop` đã có `GetPaymentBillExportAuxiliaryHandler` đọc `PaymentBillModel` bằng `_id: {$in: billIds}` và được `BaseExportProcessor` gọi qua `subQueryClass`. PR thêm `PaymentBillReader` mới làm đúng việc đó với danh sách field khác (`DISBURSEMENT_BILL_FIELDS`), nên hai đường đọc payment-bill song song.
- **Gợi ý sửa:** mở rộng `GetPaymentBillExportAuxiliaryQuery` (thêm field `merchantInfo.email`, `transactionParties.*`) và dùng 3 hook `subQueryClass`/`buildSubQueryParams`/`mergeData`; bỏ `PaymentBillReader`.

### [S2] T4 — không dùng `safeText` cho ô text (`B-SEC` + `B-DES-07`)
- **REF:** `WT/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:166-184` so với `.../partner-collection-trans-export.pure.ts:98-102,196-212`
- **Quote:** `item.merchantTransId ?? "",` / `item.merchantEmail ?? "",` / `item.connector ?? "",`; khuôn: `safeText(item.merchantTransId)`
- **Vì sao:** khuôn bọc mọi ô text bằng `safeText` (chặn ô bắt đầu `= + - @`). Probe `EV-20261118T151641-9ef6` cho thấy ExcelJS ghi các ô này thành `t="str"` và không có thẻ `<f>`, nhưng chưa kiểm trên Excel thật (**HYPOTHESIS**). Dù tác động chưa chứng minh, bản thu hộ đã chọn phòng thủ, bản này bỏ.
- **Gợi ý sửa:** import và dùng `safeText` cho các ô text.

### [S2] T5 — trường tìm kiếm không giới hạn độ dài tối thiểu (`B-DES-07`)
- **REF:** `WT/data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts:56-90` so với `.../partner-collection-trans-export.params.ts:45-55`
- **Quote:** `@IsOptional() @IsString() public merchantTransId?: string;`; khuôn: `@MinLength(3, { message: "ERR_MIN_LENGTH_3" })` kèm chú thích "a shorter pattern scans too much".
- **Vì sao:** `merchantTransId` ở PR đi vào regex `~*` trên `core.merchant_trans_id` (`model.ts:96`), một ký tự cũng hợp lệ → quét rộng.
- **Gợi ý sửa:** thêm `MinLength(3)` cho `merchantTransId`, `merchantEmail`, `payerCode` như khuôn.

### [S2] T6 — không có test tích hợp trên Postgres thật (`G3`/`G5`)
- **REF:** `WT/test/unit/trans-his-pg/partner-disbursement-trans-pg.model.test.ts:1-65`
- **Quote:** `expect(config.text).toContain("core.cd_flow = $1");`
- **Vì sao:** test chỉ chạy trên pool giả và kiểm đoạn chuỗi SQL, nên không bắt được lỗi cột không tồn tại (F1). Khuôn kèm `test/integration/partner-collection-trans-export.integration.test.ts` và mở rộng `trans-his-pg.integration.test.ts`. PR: 0 file integration.
- **Gợi ý sửa:** thêm integration test chạy trên Postgres có migration `011` cho đường chi hộ.

### [S3] T3 — không khai báo `chunkSize`
- **REF:** `WT/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:151-164` so với `.../partner-collection-trans-export.pure.ts:176-178`
- **Quote:** khuôn: `// <= 500 ids per $in of the per-chunk order lookup` / `chunkSize: 500,`; PR: chỉ `maxRecords: XLSX_MAX_DATA_ROWS`.
- **Vì sao:** mặc định `5000` (`BaseExportProcessor.ts:169`) → mỗi chunk một truy vấn `$in` tới 5000 id. Chưa chứng minh gây lỗi, nên S3.

### [S3] T7 — thêm 2 file `*.defined.ts`, không có tiền lệ (`B-DES-14`)
- **REF:** `WT/logics/export/trans-his/partner-disbursement-trans-export.defined.ts:1-76`, `WT/domain/handlers/trans-his/partner-disbursement-trans.defined.ts:1-23`
- **Vì sao:** VERIFIED `git ls-tree -r origin/develop logics/export | grep -c '\.defined\.ts'` = 0; khuôn để hằng ở đầu `*.pure.ts`. Chỉ là quy ước đặt tên.

**Đã soi, không có finding (Design):** `B-DES-04` (không đổi chữ ký public cũ; chỉ thêm 1 model vào `ModelRegistry`, test đã cập nhật), `B-DES-05` (thêm bằng 1 class + registry, không thêm `if/else` vào lõi), `B-DES-06` (không god-file, file lớn nhất 213 dòng), `B-DES-09` (không gắn mock vào struct production), `B-DES-16/17` (diff không có migration; index nằm ở v2, xem F1). Thụt dòng khớp từng sibling (model dùng tab như `trans-his-pg.model.ts`, pure 4 space như bản thu hộ).

## 4. Blast-radius tổng hợp
| Contract | Thay đổi trong diff | Phải kiểm | Trạng thái |
| :--- | :--- | :--- | :--- |
| Schema PG `transaction_history` (service v2) | 5 cột mới được đọc | migration `011` đã chạy + `CLASSIFICATION_COLUMNS=true` | **RISK** |
| `ModelRegistry["trans-his-pg"]` | thêm `PartnerDisbursementTransPgModel` | `health-check.logic.ts:29-30` liệt kê tên model; test `trans-his-pg.connection.test.ts:92` đã cập nhật | OK |
| `QueryHandlerFactory` | đăng ký handler vô điều kiện | `domain/QueryHandlerFactory.ts:160-165` | OK (xem F1) |
| `goopay-library` | `^1.1.9 → ^1.6.7` | lockfile, subpath `pkg`, `defined/biz-classification` | **RISK** |

## 5. Gate (R5)
| Lượt | File | Kết quả |
| :--- | :--- | :--- |
| Mode A, F1–F7 | `06_laya_summary_dg3_20261118T152536.json` | `NEEDS_RESOLUTION` (3 FLAG: F1B, F3, F7) → `resolve` kèm REF → `PASS` |
| Mode B `review` (`--max-rounds 3`) | `06_laya_summary_dg3review_20261118T152614.json` | `PASS`, mọi file `APPROVE` (không bắt được F1/F2; chỉ là tín hiệu phụ) |
| Mode A, Design D1–D7 | `06_laya_summary_dg3_20261118T153623.json` | `NEEDS_RESOLUTION` (1 FLAG: D6) → `resolve` → `PASS` |
| Mode A, đối chiếu khuôn T1–T7 | `06_laya_summary_dg3_20261118T162546.json` | **`UNVALIDATED`** (engine không tách được control) → kết luận bằng code |
- Dropped (không đủ bằng chứng): (a) `// score: 3.0` trong `getConfig` — grep không ra, là ghi nhớ sai từ r1; (b) thụt dòng của `payment-bill.reader.ts` — khớp quy ước handler anh em; (c) import vòng qua barrel `../index` — khuôn cũng import như vậy (`partner-collection-trans.export.ts:5`).

## 6. Evidence
| EV | Kind | Lệnh | exit |
| :--- | :--- | :--- | :---: |
| `EV-20261118T145709-4ad4` | unit | `npx vitest run` (8 file của PR) | 1 |
| `EV-20261118T145711-d058` | unit | `npx tsc --noEmit -p tsconfig.build.json` | 2 |
| `EV-20261118T150455-e473` | unit | probe validator (`dateTo<dateFr`, 32 ngày) | 0 |
| `EV-20261118T150550-c0ec` | unit | probe `approvedRegex` | 0 |
| `EV-20261118T151641-9ef6` | unit | probe ExcelJS (ô bắt đầu `=`, `+`, `@`) | 0 |

> Hai EV đầu fail do môi trường (`goopay-library` 1.1.9, registry trả 403), **không** có biên lai test PASS cho head `0a71749`. Test r1 (38 pass) thuộc `c1f36d3`.

## 7. Không-finding đáng ghi (đã kiểm, OK)
- `B-SEC-05/06`: mọi giá trị đi qua `bind(...)` (`partner-disbursement-trans-pg.model.ts:86-110`); tên bảng lấy từ hằng `DB_COLLECTION`.
- `B-SEC-01/02`: quét secret trên toàn diff sạch; tên người trả được che (`maskName`, `...pure.ts:55-69`).
- `B-SEC-07`: `merchantTransId` đi qua `_.escapeRegExp` (`...pure.ts:93`) trước `approvedRegex`.
- Formula injection: ExcelJS ghi các ô `=…`/`+…`/`@…` thành chuỗi, không có thẻ `<f>` (`EV-20261118T151641-9ef6`). Chưa kiểm trên Excel thật; việc thiếu `safeText` được ghi ở T4 (mục 3C).
- `B-LOG-12`: cursor keyset `(created_at, id)` + `ORDER BY` khớp (`...model.ts:112-121`), `nextCursor` tính trước khi lọc `transactionType`.
- `B-CON-13`: không thêm route mới; `exportType` đi qua registry `logics/index.ts` như `PartnerCollectionTransExport`.
- Phạm vi: `maxRecords: 1_048_575` (`...pure.ts:162`) khớp giới hạn dòng XLSX.

## 8. Ghi chú quan sát (không gate, không tính verdict)
- `dateFr/dateTo` dạng chỉ có ngày (`"2026-11-30"`) được `new Date(...)` hiểu là 00:00 UTC (probe `EV-20261118T150455-e473`: `dateTo=2026-11-30T00:00:00.000Z`), nên ngày cuối bị loại nếu FE gửi date-only; bản thu hộ làm giống vậy. **HYPOTHESIS**: cần xác nhận FE gửi ISO đầy đủ.
- `chunkSize`: xem T3 (mục 3C).
