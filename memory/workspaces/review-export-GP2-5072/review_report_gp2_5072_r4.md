---
tier: Audit
suffix: gp2_5072_r4
verdict: REQUEST_CHANGES
supersedes: r3 (head 3ed03e0, STALE: tác giả đẩy thêm 3 commit)
---

# Review Report — `gp2_5072_r4`

- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service` | **Range:** `1857993..11458f7`, 15 file, +989/−7 (r3: 26 file, +1859/−9)
- **Commit mới sau r3:** `fcbfdc9` "rebuild disbursement export on the partner collection export pattern", `af1544b` "neutralize masked payer names and keep unsafe bill ids as text", `11458f7` "filter transactionType per chunk instead of a capped order lookup" (Le Minh Tu, 11-18 17:03 → 11-19 09:03)
- **Ngày:** 2026-11-19 | **Mode:** Propose-Only | **Scope:** `scope_gp2_5072_r4.json` | **Khuôn:** `PartnerCollectionTransExport` (develop)
- **REF viết tắt:** `WT4 = /private/var/folders/cv/45kqz9gj79g6jj4vr1kn9mmc0000gn/T/opencode/wt-r4` (worktree detached ở `11458f7`)
- **Quy trình:** `git fetch origin` ngay trước R0 và lần nữa ngay trước verdict: head vẫn `11458f7`, develop vẫn `1857993`.

## 1. Verdict
**`REQUEST_CHANGES`** — S0: `0` | S1: `1` | S2: `3` | S3: `3`

Tác giả viết lại gần hết: bỏ handler/model/contracts/mapper riêng (~870 dòng), chuyển sang `GetAllTransHisExportQuery` + hook `subQueryClass/mergeData` đúng khuôn. Phần lớn finding r3 đã hết. Nhưng cách mới làm xuất hiện **1 lỗi S1 do chính bản viết lại gây ra**: bộ lọc `transactionType` nằm trong `mergeData`, mà `BaseExportProcessor` nuốt lỗi sub-query, nên khi sub-query lỗi file vẫn xuất ra **không có lọc**. Đã chạy thật ra lỗi.

## 2. Scope
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `15 / 6 / 0` (so với develop) |
| LOC +/- | `+989 / −7` |
| `chokepoints_touched` / `god_files` / `money_path` / `layer_violations` | `0 / 0 / 0 / 0` (không profile) |

## 3. Đối chiếu finding r3 → `11458f7`
| r3 | Trạng thái | Bằng chứng |
| :--- | :--- | :--- |
| R3-1 `status` không trim | **Đã sửa** | `WT4/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:79` `.map(item => item.trim()).filter(Boolean)` |
| R3-2 thiếu `safeText` | **Đã sửa** (cả tên đã mask) | `pure.ts:257-268` |
| R3-3 thiếu `MinLength(3)` | **CHƯA sửa** | xem R4-3 |
| R3-4 hằng nghiệp vụ không nguồn | **Phần lớn đã rõ**: `WALLET_USER` khớp v2 `origin/feature/GP2-5067-disbursement-payer-testing:logics/transHis.disbursement.logic.ts:11` (`PAYER_PARTY_TYPE_BY_TYPE`, USER→`WALLET_USER`). `cd_flow = DISBURSEMENT` chỉ có chú thích `OPS_SCREENS of the admin portal gateway` (`pure.ts:20`), em chưa mở được file gateway | |
| R3-5 handler tự đọc bill | **Đã sửa**: dùng `subQueryClass/buildSubQueryParams/mergeData`, mở rộng `GetPaymentBillExportAuxiliaryHandler` | `pure.ts:187-214`, `GetPaymentBillExportAuxiliaryHandler.ts:39-47` |
| R3-6 SQL sao chép | **Đã sửa**: không còn model riêng, thêm 5 cột vào whitelist `TEXT_COLUMNS` | `trans-his-pg.query.ts:97-106` |
| R3-7 models import domain | **Hết**: `models/` không còn import `domain/` | `git diff` chỉ chạm `trans-his-pg.query.ts` |
| R3-8 integration test không nối | **CHƯA sửa** | xem R4-5 |
| R3-9 `REQUIRED_MODELS` cứng | **Hết**: `[...transHisModelNames(), "PaymentBillModel", "MerchantModel"]` | `partner-disbursement-trans.export.ts:25-28` |
| R3-10 thiếu `chunkSize` | **Đã sửa** `chunkSize: 500` | `pure.ts:238` |
| R3-11 file đặt sai thư mục | **Hết** (file đã xóa) | |
| R3-12 `toAmount` thiếu NaN | **Hết** (`item.value ?? 0`, `pure.ts:259`) | |

## 4. Findings

### [S1] R4-1 `B-LOG` — lọc `transactionType` nằm trong `mergeData`; sub-query lỗi bị nuốt → xuất **không lọc** (VERIFIED chạy thật)
- **REF:** `WT4/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:199-214` và `WT4/logics/processors/BaseExportProcessor.ts:219-238`
- **Quote:** `return wantedTypes.size > 0 ? merged.filter(item => wantedTypes.has(item.transactionType)) : merged;` / `} catch (err) { this.context.broker.logger.error(\`Error executing sub-query for job ${jobId}\`, err); }`
- **Runtime:** seed thêm 1 giao dịch `billId: "abc"`, chạy cả SAGA với `transactionType=SETTLE` → log `Error executing sub-query for job job-probe`, file xlsx có **4 dòng** (`T-d9, T-d1, T-d2, T-d3`), cột `merchantTransId`/`payerCode`/`transactionType` **trống** ở mọi dòng. `T-d2` (loại `ADVANCE_SETTLE`) và `T-d9` (không có bill) lọt vào file. `EV-20261119T094153-5101`. Job vẫn `COMPLETED`.
- **Vì sao S1:** người dùng chọn lọc theo loại giao dịch đối tác, nhận file sai mà không có báo lỗi. Cũng xảy ra với **mọi lỗi tạm thời** của Mongo trong 1 chunk (timeout, mất kết nối), không cần dữ liệu lạ. Ở r3 lọc nằm trong handler nên lỗi sẽ làm job fail; bản viết lại làm mất tính chất đó. Khuôn thu hộ không bị vì nó chỉ **làm giàu** cột, không dùng hook để **lọc**.
- **Gợi ý sửa:** lọc `transactionType` ở bước chuẩn bị chứ không ở hook làm giàu, hoặc trong `mergeData` ném lỗi khi `bills` không đủ, hoặc để lỗi sub-query làm job fail khi `config` yêu cầu (cờ `subQueryRequired`).
- **Gate:** `FLAG → resolved` kèm REF + `EV-20261119T094153-5101`.

### [S2] R4-2 `B-LOG` — `toBillKey` đưa chuỗi không phải số vào `_id: {$in}` của `payment-bills` (`_id` là Number) → CastError cả chunk (VERIFIED)
- **REF:** `WT4/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:57-61` (commit `af1544b`)
- **Quote:** `return Number.isSafeInteger(asNumber) ? asNumber : billId;` — `models/payment-bill/payment-bill.model.ts:24` `_id: { type: Number, required: true, unique: true }`
- **Runtime:** mongoose 8 `find({_id:{$in:[101,"abc"]}}).cast()` → `CastError`; `"12345678901234567890"` được cast thành `12345678901234567000` (làm tròn). `0x10` → 16, `1e3` → 1000 (`Number()` chấp nhận). `EV-20261119T093555-24e1`.
- **Hệ quả:** 1 dòng có `info.billId` lạ làm cả chunk (500 dòng) mất cột làm giàu, và cùng R4-1 làm mất lọc. Commit nói "keep unsafe bill ids as text" nhưng nơi nhận là cột Number.
- **Gợi ý:** chỉ gửi id nguyên dương an toàn; id còn lại bỏ khỏi `$in` (dòng đó không có bill).

### [S2] R4-3 `B-DES-07` — tham số tìm kiếm không có `MinLength` (r3 R3-3, **chưa sửa**)
- **REF:** `WT4/data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts:43-58`; khuôn `WT4/data-transfers/params/trans-his/partner-collection-trans-export.params.ts:46,47,55`
- **Quote:** `@IsOptional() @IsString() @Matches(/^[\x20-\x7e]*$/, ...) public merchantTransId?: string;` vs khuôn `@MinLength(3, { message: "ERR_MIN_LENGTH_3" }) public merchantTransId?: string;`
- **Vì sao:** `merchantTransId` thành `core.merchant_trans_id COLLATE "C" ~* $n` (`trans-his-pg.query.ts:101,127`); 1 ký tự là hợp lệ và quét rộng cả khoảng ngày tối đa.
- **Gate:** `FLAG → resolved` kèm REF khuôn.

### [S2] R4-4 `B-CON` — bỏ guard cột migration `011`; PR không có migration và không kiểm cột (HYPOTHESIS về runtime production)
- **REF:** `WT4/models/trans-his-pg/trans-his-pg.query.ts:97-106`
- **Quote:** `"merchantTransId": "core.merchant_trans_id", "connectorCode": "core.connector_code", "sender.partyType": "core.sender_party_type", ...`
- **Vì sao:** ở r3 `ensureClassificationColumns` kiểm `information_schema` và báo lỗi rõ. Bản mới xóa guard (và cả model riêng), nên thiếu cột sẽ ra lỗi SQL `undefined column` giữa job. Migration 011 có 2 bản (GP2-5154 thiếu `connector_code`; GP2-5067 đủ 8 cột), `main`/`develop` của v2 chưa có. Chỉ có **bản GP2-5067** chạy được, em đã chạy lại integration test với bản này.
- **Gợi ý:** ghi điều kiện triển khai vào README/PR, hoặc kiểm cột 1 lần ở `getConfig` (như r3).
- **Gate:** dg3 `UNVALIDATED` (`06_laya_summary_dg3_20261119T095002.json`, engine không tách được control) → kết luận bằng code + `EV-20261118T165021-8388` (r3: cùng test fail trên migration GP2-5154).

### [S3] R4-5 — integration test `skipIf` và biến môi trường không nối vào đâu (r3 R3-8, chưa sửa)
- **REF:** `WT4/test/integration/partner-disbursement-trans-export.integration.test.ts:22,67`
- **Quote:** `const pgUrl = process.env.PARTNER_DISBURSEMENT_PG_IT_URL;` / `describe.skipIf(!pgUrl)(...)`
- **Runtime:** `vitest run` của em: `1 skipped (4 tests skipped)`; khi bật biến → 4/4 pass, `EV-20261119T092915-c983`. Chỉ có test này phát hiện được R4-1/R4-2 (unit test dùng mock).

### [S3] R4-6 `B-CON-11` — `cd_flow = DISBURSEMENT` chưa kiểm được với nguồn ghi (r3 R3-4, còn lại)
- **REF:** `WT4/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:20-21`
- **Quote:** `/** The screen "Giao dịch chi hộ": cdFlow DISBURSEMENT (OPS_SCREENS of the admin portal gateway) */`
- **Giới hạn:** `WALLET_USER` đã khớp v2; giá trị `DISBURSEMENT` em chưa thấy file gateway nên chưa khẳng định.

### [S3] R4-7 `B-DES` — `maxRecords: 2_000_000` > giới hạn dòng của xlsx; chế độ `mongo` không có guard (HYPOTHESIS)
- **REF:** `WT4/logics/export/trans-his/partner-disbursement-trans-export.pure.ts:239` và `WT4/logics/export/trans-his/partner-disbursement-trans.export.ts:25-28`
- **Quote:** `maxRecords: 2_000_000` / `return [...transHisModelNames(), "PaymentBillModel", "MerchantModel"];`
- **Vì sao:** r3 có `XLSX_MAX_DATA_ROWS = 1_048_575`, bản mới bỏ và theo khuôn (khuôn cũng 2_000_000). `FileGenerator.ts` ghi 1 sheet, không tách. Với `TRANS_HIS_EXPORT_SOURCE=mongo` (mặc định), filter dùng `connectorCode`, `merchantTransId`, `sender.partyType` là top-level mà schema `trans-his` không có → chưa kiểm được, khuôn thu hộ có cùng giả định với `cdFlow`.

## 5. Đã soi, không có finding
- `B-SEC`: SQL vẫn parameterized (`trans-his-pg.query.ts:259-285`), `$regex` đi qua `approvedRegex`; không có secret.
- Cursor keyset, phân trang: integration test `pages with the keyset cursor` pass trên PG thật.
- `tsc` exit 0 (`EV-20261119T092909-0264`). vitest: 125 pass, 4 skip, 3 file fail do module không tồn tại cả trên develop (`GetAllExportJobsHandler`, `GetAllPaymentBillExportHandler`, `GetAllTransHisExportHandler`) — `EV-20261119T092912-5a40`.

## 6. Dropped (không đủ bằng chứng)
- `R3-2` Excel thật có chạy công thức hay không: vẫn chưa kiểm, nhưng đã có `safeText` nên không còn finding.
- `XLSX` quá 1.048.576 dòng: chỉ HYPOTHESIS, gộp vào R4-7 (S3).
