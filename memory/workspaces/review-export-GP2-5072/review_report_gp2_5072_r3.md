---
tier: Audit
suffix: gp2_5072_r3
verdict: APPROVE
supersedes: r2 (head 0a71749, STALE: nhánh có thêm 2 commit sau đó)
---

# Review Report — `gp2_5072_r3`

- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service` | **Range:** `origin/develop..origin/feature/GP2-5072-partner-disbursement-export` (`1857993..3ed03e0`), 3 commit, 26 file, +1859/-9
- **Ngày:** 2026-11-18 | **Agent:** Claude Sonnet 5.5 | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4) | L2 `fintech` | L3 none (repo không có `.agent-project.json` → finding layer = HYPOTHESIS)
- **Scope:** `scope_gp2_5072_r3.json` | **Khuôn đối chiếu:** `PartnerCollectionTransExport` (commit `11589aa`, develop)
- **REF viết tắt:** `WT3 = /private/var/folders/cv/45kqz9gj79g6jj4vr1kn9mmc0000gn/T/opencode/wt-r3` (worktree detached ở `3ed03e0`)

> **Lỗi quy trình của reviewer (thừa nhận):** r2 và cả phần "so khuôn" em làm sau đó đều chạy trên head `0a71749`. Em không `git fetch` lại trước khi báo verdict, trong khi tác giả đã đẩy `579e611` + `3ed03e0` (16:07) sửa chính các góp ý r2. Nhiều finding r2 vì vậy đã **lỗi thời**. Báo cáo này đọc lại từ `3ed03e0`.

## 1. Verdict
**`APPROVE`** theo luật của skill (S0=0, S1=0) — S0: `0` | S1: `0` | S2: `7` | S3: `5`

Em **không** thấy lỗi mất tiền hay lộ PII; SQL đều parameterized. Nhưng 7 S2 trong đó có 2 cái em khuyên **sửa trước khi merge** (R3-1 lọc `status` sai khi có khoảng trắng, đã chạy ra lỗi thật; R3-4 hằng số mã nghiệp vụ không có nguồn đối chiếu). Skill chỉ kéo vòng khi có S1, nên mức `APPROVE` ở đây là ngưỡng cơ học, không phải lời khuyên "merge ngay".

## 2. Scope
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `26 / 16 / 0` |
| LOC +/- | `+1859 / -9` |
| `chokepoints_touched` / `god_files` / `money_path` / `layer_violations` | `0 / 0 / 0 / 0` (không profile) |

## 3. Đã được sửa so với r2 (đối chiếu từng finding cũ)
| r2 | Trạng thái ở `3ed03e0` | Bằng chứng |
| :--- | :--- | :--- |
| F1 (5 cột migration `011`) | **Đã có guard**: `ensureClassificationColumns` kiểm `information_schema`, lỗi rõ ràng nếu thiếu | `WT3/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:16-23,169-185` |
| F2 (`goopay-library ^1.6.7` + lockfile cũ) | **Đã hoàn nguyên** `^1.1.9`, khớp `yarn.lock:250`; không còn import `pkg`/`biz-classification` | `git diff 0a71749 HEAD -- package.json`; `git grep` rỗng |
| F4 (`dateTo < dateFr`) | **Đã sửa** `days >= 0 && days <= MAX_DAYS_EXPORT` | `WT3/data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts:30-31` |
| F6 (`merchantTransId` non-ASCII) | **Đã sửa** `@Matches(/^[\x20-\x7e]*$/)`; probe: mọi ký tự ASCII in được sau `escapeRegExp` đều qua `approvedRegex` | `...params.ts:60`; `EV-20261118T164537-00a0` (`PROBE_BAD=[]`) |
| D2 (Result monad), D3 (DI trong factory), D4 (trùng timeout), D5 (processor không mỏng), `PaymentBillReader` | **Đã sửa**: handler `new Handler(mainProcess)`, ném lỗi thường, `QUERY_TIMEOUT_MS` export từ `trans-his-pg.query.ts`, processor 30 dòng | `QueryHandlerFactory.ts:158-161`; `partner-disbursement-trans.export.ts:1-30`; `trans-his-pg.query.ts` |
| T6 (không có integration test) | **Đã thêm**, chạy được (xem mục 6) | `EV-20261118T165041-e8fc` |
| F5 (`total` sai khi lọc `transactionType`) | **Đã xử lý**: không trả `total` khi có `transactionType` → progress dùng `maxRecords` | `GetAllPartnerDisbursementTransExportHandler.ts:34-43` |

## 4. Findings còn lại (S2, xếp theo mức ảnh hưởng)

### [S2] R3-1 `B-LOG-05` — `status` tách theo dấu phẩy nhưng không trim → lọc sai khi có khoảng trắng (VERIFIED chạy thật)
- **REF:** `WT3/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:149-151`
- **Quote:** `criteria.statuses = params.status.split(STATUS_SEPARATOR);`
- **Runtime:** `getConfig({status:"SUCCESS, FAILED"})` → `criteria.statuses = ["SUCCESS"," FAILED"]` (`EV-20261118T164246-607a`, `PROBE_STATUSES`). SQL `core.status = ANY($n)` sẽ không khớp `" FAILED"` → file thiếu dòng FAILED, **không báo lỗi**.
- **Khuôn:** `partner-collection-trans-export.pure.ts:64` `split(",").map(item => item.trim()).filter(Boolean)`. (Lưu ý: các export cũ `trans-his-export.pure.ts:50` cũng không trim; khuôn mới đã sửa.)
- **Gợi ý:** `.split(STATUS_SEPARATOR).map(s => s.trim()).filter(Boolean)`; test `"SUCCESS, FAILED"` hiện chỉ dùng chuỗi không có khoảng trắng (`partner-disbursement-trans.pure.test.ts:34,69`).
- **Gate:** `FLAG → resolved` kèm REF + probe.

### [S2] R3-2 `B-SEC` / `B-DES-07` — ô text không qua `safeText` (HYPOTHESIS)
- **REF:** `WT3/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:216-234` so với `partner-collection-trans-export.pure.ts:196-202`
- **Quote:** `item.merchantTransId ?? "", item.merchantEmail ?? "", item.payer.code ?? "", item.connector ?? "", item.transactionType ?? ""`
- **Runtime:** `transformRow` trả nguyên `"=HYPERLINK(\"http://x\")"`, `"+a@b"`, `"@x"`, `"-c"`, `"=1+1"` (`EV-20261118T164246-607a`, `PROBE_CELLS`). `merchantTransId`/`merchantEmail` do merchant nhập → ô bắt đầu bằng `=` đi vào file XLSX mà CS/Ops mở. ExcelJS ghi `t="str"` (không có `<f>`, `EV-20261118T151641-9ef6`) nên khả năng bị thực thi thấp, **chưa kiểm trên Excel thật**.
- **Gợi ý:** bọc các ô text bằng `safeText` như khuôn.

### [S2] R3-3 `B-DES-07` — tham số tìm kiếm không có `MinLength`
- **REF:** `WT3/data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts:58-61,74-76,83-85`; khuôn `partner-collection-trans-export.params.ts:46,47,55` `@MinLength(3, { message: "ERR_MIN_LENGTH_3" })`
- **Vì sao:** `merchantTransId` đi vào `core.merchant_trans_id COLLATE "C" ~* $n` (`model.ts:102-103`); 1 ký tự là hợp lệ → quét rộng trong khoảng ngày tối đa. Khuôn đặt `MinLength(3)` có chú thích lý do này.
- **Gợi ý:** `MinLength(3)` cho `merchantTransId`, `merchantEmail`, `payerCode`.

### [S2] R3-4 `B-CON-11` — mã nghiệp vụ là chuỗi cứng, không có nguồn đối chiếu (HYPOTHESIS)
- **REF:** `WT3/domain/queries/trans-his/partner-disbursement-trans.defined.ts:7-14`
- **Quote:** `DISBURSEMENT_CD_FLOW = "DISBURSEMENT"`, `[PayerType.Merchant]: "MERCHANT"`, `[PayerType.User]: "WALLET_USER"`
- **Vì sao:** r2 các hằng này lấy từ thư viện (`PARTY_TYPE`, `CD_FLOW`); bản mới thay bằng chuỗi cứng. Em đã tìm trong mọi repo trên máy (trừ `node_modules`): **không có file nguồn nào** định nghĩa `cd_flow = DISBURSEMENT` hay `WALLET_USER` (chỉ có test và `COLLECTION` của khuôn thu hộ, `partner-collection-trans-export.pure.ts:28` có chú thích nguồn "OPS_SCREENS of the admin portal gateway"). Integration test tự seed `cdFlow: "DISBURSEMENT"` nên **không thể** xác nhận giá trị này khớp với cái v2 ghi thật. Nếu sai, export chạy ra file rỗng mà không lỗi.
- **Gợi ý:** ghi nguồn (file:line của writer v2 hoặc gateway) cạnh các hằng, như khuôn.
- **Giới hạn:** em chưa đọc được writer của v2 cho `cd_flow` nên không khẳng định sai, chỉ nói **chưa kiểm chứng được**.

### [S2] R3-5 `B-DES-07` — handler tự đọc payment-bill thay vì dùng hook sub-query có sẵn
- **REF:** `WT3/domain/handlers/trans-his/GetAllPartnerDisbursementTransExportHandler.ts:46-61`
- **Quote:** `this.mainProcess.models.PaymentBillModel.find({ _id: { $in: billIds } })`
- **Khuôn:** `BaseExportProcessor.ts:219-234` (`subQueryClass`/`buildSubQueryParams`/`mergeData`) + `GetPaymentBillExportAuxiliaryHandler`. Phía PR không dùng hook; không có giới hạn kích thước `$in` ngoài `limit` của trang (mặc định `chunkSize` 5000, xem R3-10).
- **Giảm nhẹ:** đã bỏ `PaymentBillReader` riêng; còn lại là một chỗ đọc `PaymentBillModel` trong handler.

### [S2] R3-6 `B-DES-03` — model SQL riêng sao chép SELECT/FROM của `TransHisPgModel`, không dùng whitelist
- **REF:** `WT3/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:28-57,90-116` so với `WT3/models/trans-his-pg/trans-his-pg.model.ts` (`SELECT_SQL`)
- **Vì sao:** hai khối `SELECT_SQL`/`FROM_SQL` giống nhau 24 dòng, chỉ khác cột `cursorCreatedAt` (`diff` a.sql/b.sql). Khuôn thu hộ thêm cột vào `TEXT_COLUMNS` (`trans-his-pg.query.ts:98-99`) và dùng chung `TransHisPgModel`; PR chỉ sửa `trans-his-pg.query.ts` để export `QUERY_TIMEOUT_MS`. Thêm cột vào `transaction_history` giờ phải sửa 2 chỗ.
- **Gate:** `FLAG → resolved` kèm REF + diff.

### [S2] R3-7 `B-DES-01` — tầng `models/` import ngược `domain/queries` (còn sót từ D1)
- **REF:** `WT3/models/trans-his-pg/partner-disbursement-trans-pg.model.ts:3-8`
- **Quote:** `import { IDisbursementCriteria } from "../../domain/queries";` / `from "../../domain/queries/trans-his/disbursement.contracts"`
- **Vì sao:** VERIFIED `git grep "domain/" origin/develop -- models` = 0 kết quả; PR thêm 3 import. `logics/export` → `domain/handlers` đã hết. Mức độ vừa phải vì `domain/queries` là DTO thuần, nhưng `logics` cũng import `domain/queries` (khuôn làm vậy), còn `models` thì chưa có tiền lệ.

## 5. S3
- **R3-8 `G3` — integration test bị `skipIf` theo biến môi trường chưa nối vào đâu:** `WT3/test/integration/partner-disbursement-trans-export.integration.test.ts:65` `describe.skipIf(!pgUrl)`; `PARTNER_DISBURSEMENT_PG_IT_URL` không xuất hiện trong `package.json`, `README`, file `.env*`, CI (grep rỗng). `vitest run` mặc định bỏ qua 4 test này (`4 skipped`). Khuôn thu hộ dùng Mongo in-memory, không cần biến.
- **R3-9 `B-DES-07` — `REQUIRED_MODELS` cứng:** `partner-disbursement-trans.export.ts:24-27` trả `["PartnerDisbursementTransPgModel","PaymentBillModel","MerchantModel"]` (khuôn: `[...transHisModelNames(), "PaymentBillModel"]`). Đã có chú thích lý do luôn Postgres → **chấp nhận được**, chỉ ghi nhận.
- **R3-10 — không khai báo `chunkSize`:** `getConfig` (`pure.ts:195-214`) không đặt; mặc định 5000 (`BaseExportProcessor.ts:169`); khuôn `chunkSize: 500`.
- **R3-11 `B-DES-14` — file mapper/constants đặt trong `domain/queries/trans-his/`:** develop chỉ có `*Query.ts` + `index.ts` ở `domain/queries` (VERIFIED `git ls-tree`); PR thêm `disbursement-item.mapper.ts`, `disbursement.contracts.ts`, `partner-disbursement-trans.defined.ts` và 1 `*.defined.ts` ở `logics/export/trans-his/`.
- **R3-12 `F-LOG-01` — `toAmount` ép `Number(String(value))` không kiểm NaN:** `pure.ts:123-128` (như r2-F7, không đổi).

## 6. Evidence (chạy thật ở head `3ed03e0`)
| EV | Lệnh | Kết quả |
| :--- | :--- | :--- |
| `EV-20261118T163603-5c86` | `vitest run` (domain, processors, pure, trans-his-pg, integration) | **146 passed, 4 skipped**; 3 file fail: `GetAllExportJobsHandler`, `GetAllPaymentBillExportHandler`, `GetAllTransHisExportHandler` do import module không tồn tại. Các module này **cũng không có trên `origin/develop`** (`git cat-file` báo thiếu) → lỗi có sẵn, không do PR. (Receipt ghi exit=0 là của wrapper bash; exit thật in trong output.) |
| `EV-20261118T163605-ac0d` | `tsc --noEmit -p tsconfig.build.json` | exit **0**, không lỗi (khác r2: lúc đó fail vì `goopay-library`) |
| `EV-20261118T164246-607a` | probe `getConfig`/`transformRow` | `statuses=["SUCCESS"," FAILED"]`, `chunkSize=undefined`, ô `=…`/`+…`/`@…` không được vô hiệu |
| `EV-20261118T164537-00a0` | probe `approvedRegex` trên ký tự ASCII in được | `PROBE_BAD=[]`; độ dài tới 1024 vẫn qua |
| `EV-20261118T165021-8388` | integration trên Postgres với migration `011` của nhánh **GP2-5154** | fail: `column "connector_code" does not exist` |
| `EV-20261118T165041-e8fc` | integration trên Postgres 16 (docker) với migration `011` của nhánh **GP2-5067** | **4/4 passed**: lọc đúng cột, keyset phân trang không lặp/sót, xuất `.xlsx` thật |

> Postgres docker đã được xoá sau khi chạy; probe test đã xoá khỏi worktree.

## 7. Ghi chú quan sát
- **Hai bản migration `011` khác nhau ở v2:** nhánh `GP2-5154` chỉ thêm 6 cột (không có `sender_merchant_id`, `connector_code`, `merchant_trans_id`); nhánh `GP2-5067` thêm 8 cột. PR cần bản GP2-5067. Guard của PR sẽ ném lỗi rõ ràng nếu môi trường chạy nhầm bản (đã thấy ở `EV-…8388`). `origin/main` và `origin/develop` của v2 chưa có `011`. Đây là **điều kiện triển khai**, không phải bug trong PR.
- Cursor keyset `(created_at, id)` khớp `ORDER BY core.created_at DESC NULLS LAST, core.id DESC` (`model.ts:59,124`); `created_at` nullable ở schema v2 (`002_…sql:14`). Test phân trang đã pass trên Postgres thật, nhưng em **chưa kiểm** trường hợp trang kế tiếp bắt đầu từ hàng `created_at` NULL.
- Dropped (không đủ bằng chứng): finding r2 về thụt dòng `payment-bill.reader.ts` (file đã bị xoá), comment "score: 3.0", import vòng qua barrel.
- Gate: `06_laya_summary_dg3_20261118T165613.json` → `NEEDS_RESOLUTION` (2 FLAG: R3-1, R3-6) → `resolve` kèm REF → `PASS`. Ở vòng r3 engine tin được, khác lần r2-template (UNVALIDATED). Mode B `review` **không chạy** ở r3.
