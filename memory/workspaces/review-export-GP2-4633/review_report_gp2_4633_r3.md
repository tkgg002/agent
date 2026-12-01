# Review Report — `gp2_4633_r3`

- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service` | **Range:** `origin/develop..origin/feat/GP2-4633` (`10dfef8..8dfc47c`)
- **Ngày:** 2026-11-25 | **Agent:** Claude Sonnet 5.5 | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4) | L2 packs: `fintech` | L3 profile: `none` (repo không có `.agent-project.json` → Design finding về layer/chokepoint = `HYPOTHESIS`)
- **Scope file:** `scope_gp2_4633_r3.json` (R0, 0 token): 19 file, 8 file mới, +1043/-8, god_files=none, chokepoints=none, layer_violations=0, money_path=7

- **Trạng thái head: CHƯA XÁC MINH VỚI REMOTE.** `git fetch origin` lỗi `ssh: connect to host gitlab.goopay.vn port 22: Operation timed out` ở cả R0 lẫn trước R6. SHA `10dfef8` / `8dfc47c` là bản cache cục bộ (commit cuối của head: 2026-11-19T10:52:31+07:00). `git merge-base --is-ancestor head base` = `NOT_MERGED` (theo cache). Anh đã chọn tiếp tục với ref cục bộ.

## 0. Design Verdict (R3.0)
**`ON-PATTERN`** — khuôn: `PartnerCollectionTransExport` @ `11589aa` (GP2-5081, trên base). Tìm bằng: `git log --format='%h %ad %s' origin/develop -- logics/export/index.ts logics/index.ts domain/QueryHandlerFactory.ts` rồi `git show --stat 11589aa e83a6c1`. Khuôn thứ hai cùng họ: `e83a6c1` (GP2-5072).

| Lớp | Khuôn dùng | Diff dùng | Lệch? | REF khuôn / REF diff |
| :--- | :--- | :--- | :---: | :--- |
| nguồn dữ liệu / truy vấn | `GetAllTransHisExportQuery(filter, sort, SELECT_FIELDS)` | cùng query, filter `transType $in` + `isDelete $ne` | ✔ | `partner-collection-trans-export.pure.ts:131` / `partner-user-reserve-export.pure.ts:133` |
| làm giàu | hook per-chunk `subQueryClass/buildSubQueryParams/mergeData` | cùng hook, query mới tra `MerchantModel` theo `merchantCode` | ✔ | `partner-collection-trans-export.pure.ts:132-152` / `partner-user-reserve-export.pure.ts:134-145` |
| validate tham số | class-validator + `ExceedDateRange` | cùng cách | ✔ | `partner-collection-trans-export.params.ts` / `partner-user-reserve-export.params.ts:15-61` |
| ghi / xuất | adapter mỏng + `transHisModelNames()` | cùng | ✔ | `partner-collection-trans.export.ts:25-28` / `partner-user-reserve.export.ts:25-28` |
| đăng ký | `logics/index.ts`, `logics/export/index.ts`, `params/index.ts` | cùng 3 điểm | ✔ | `logics/index.ts` / `logics/index.ts` (+2) |
| Postgres source | thêm path vào `JSON_STRING_PATHS` | thêm 4 path `info.extData.*` + nhánh `$in` | ✔ | `trans-his-pg.query.ts:138-145` |
| test | pure + integration (Mongo memory) + unit pg | cùng 3 loại | ✔ | `test/unit/pure/partner-collection-trans.pure.test.ts` / `partner-user-reserve.pure.test.ts` |

- Số đo: file mới theo lớp `diff 8 / khuôn 8` | LOC src `358 / 460` (**0.78 lần**) | LOC test `685 / 802`. Điểm mở rộng có sẵn bị bỏ qua: `none` (không tìm thấy handler tra merchant theo `merchantCode` trên base: `GetMerchantExportAuxiliaryHandler` tra theo `merchantIds` nên không dùng lại được).

## 1. Verdict
**`APPROVE` (tạm thời, chưa xác minh head với remote)** — S0: 0 | S1: 0 | S2: 3 | S3: 0
> Diff đi đúng khuôn `11589aa`, nhỏ hơn khuôn, không chạm chokepoint, không vi phạm layer. Lint sạch, unit 127/127, integration Mongo 7/7. Lượt trước (r1/r2) bị `REQUEST_CHANGES` vì model bị ghi cứng `TransHisModel`; ở head này đã đổi sang `transHisModelNames()` (`partner-user-reserve.export.ts:27`), cổng ghi `ACCEPT`. Theo skill (mục 5B), verdict chỉ chốt khi fetch lại SHA khớp; fetch đang lỗi nên anh cần kiểm lại khi có mạng/VPN.

## 3. Findings
### [S2] B-DES-dup — `safeText` bị sao chép sang file thứ ba
- **root_cause:** helper dùng chung bị copy theo từng export thay vì đưa vào `utils`.
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/logics/export/trans-his/partner-user-reserve-export.pure.ts:96-100`
- **Quote:**
  ```
  export const safeText = (value: any): string => {
      const text = value === undefined || value === null ? "" : String(value);
      return /^[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
  };
  ```
- **Vì sao:** cùng thân hàm đã có ở `partner-collection-trans-export.pure.ts:99` và `partner-disbursement-trans-export.pure.ts:117`. `isEmptyValue`, `SORTABLE`, `buildSort` cũng nhân bản thành 3 bản. Khuôn gốc cũng làm vậy nên không tính là lệch khuôn.
- **Gợi ý sửa:** để PR riêng gom về một module `utils`, không bắt buộc cho PR này.
- **Gate:** `laya dg3 = FLAG` (chưa `resolve`).

### [S2] B-CON — `allowDiskUse(true)` thêm vào handler dùng chung của mọi export trans-his Mongo
- **root_cause:** thay đổi dùng chung nằm trong PR của một export riêng lẻ.
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/domain/handlers/trans-his/GetAllTransHisExportHandler.ts:27-32`
- **Quote:**
  ```
  let findQuery = Model.find(filter)
      .sort(sortWithTieBreaker)
      .select(select)
      .limit(limit)
      .allowDiskUse(true);
  ```
- **Vì sao:** ảnh hưởng mọi export dùng `GetAllTransHisExportQuery` khi `TRANS_HIS_EXPORT_SOURCE=mongo`. `find().allowDiskUse()` cần MongoDB server ≥ 4.4. **`HYPOTHESIS`**: không tìm thấy phiên bản Mongo production trong repo. Integration test dùng `mongodb-memory-server ^10.3.0` và đã chạy qua (EV `-39e5`), nên không chứng minh được server thật.
- **Blast-radius:** `QueryHandlerFactory.ts:162` (nhánh mongo). Nhánh postgres dùng handler khác, không bị ảnh hưởng.
- **Gợi ý sửa:** xác nhận phiên bản Mongo của môi trường chạy export trước khi merge.
- **Gate:** `laya dg3 = FLAG`.

### [S2] B-LOG-cov — Nhánh SQL `$in` mới trên JSON path của Postgres chưa chạy trên Postgres thật
- **root_cause:** test chỉ kiểm chuỗi SQL, test DB thật bị skip khi thiếu biến môi trường.
- **REF:** `/Users/trainguyen/Documents/work/centralized-export-service/test/integration/trans-his-pg.integration.test.ts:29`
- **Quote:** `describe.skipIf(!pgUrl)("trans-his postgres model on a real database", () => {`
- **Vì sao:** lượt chạy này `15 skipped` (EV `-39e5`). Nhánh mới ở `trans-his-pg.query.ts:306-313` chỉ được kiểm bằng `expect(sql).toContain("(cand.v #>> '{}') = ANY(")` (`trans-his-pg.query.test.ts`). Case UC04 thật ở `trans-his-pg.integration.test.ts:228-236` còn tự `return` nếu DB không có dữ liệu.
- **Gợi ý sửa:** chạy 1 lần với `TRANS_HIS_PG_IT_URL` trỏ DB test có dữ liệu `PARTNER_RESERVE` trước khi bật `TRANS_HIS_EXPORT_SOURCE=postgres`.
- **Gate:** không đưa vào cổng (không phải claim về code).

### Quan sát có bằng chứng chạy thật, không tính severity (xem Dropped)
`BaseExportProcessor` nuốt lỗi của sub-query: khi tra merchant lỗi, job vẫn báo `COMPLETED`, hai cột "Tài khoản merchant" và "Tên merchant" bị trống. Em đã chạy đường lỗi thật (làm `MerchantModel.find` ném lỗi): `statuses=["PROCESSING","PROCESSING","COMPLETED"] merchantCells=["MC_A",null,null]` (EV-20261125T092619-1da7). Hành vi này nằm ở framework (`BaseExportProcessor.ts:220-238`, không thuộc diff) và khuôn `PartnerCollectionTransExport` cũng như vậy.

## 4. Blast-radius tổng hợp
| Chokepoint / Contract | Thay đổi trong diff | Callers/Consumers phải kiểm | Trạng thái |
| :--- | :--- | :--- | :--- |
| `GetAllTransHisExportHandler` (Mongo) | thêm `allowDiskUse(true)` | mọi export trans-his khi source=mongo | RISK nhẹ (HYPOTHESIS, phiên bản Mongo) |
| `trans-his-pg.query.ts` `JSON_STRING_PATHS` | +4 path `info.extData.*`, nhánh `$in` | mọi export trans-his khi source=postgres | OK ở mức unit, chưa chạy DB thật |
| `QueryHandlerFactory` | đăng ký `GetMerchantByCodesExportAuxiliaryQuery` | chỉ export mới | OK |
| Gateway `exportType` | merchant-portal-gateway có allow-list (`export-type-mapping.ts:44-46`); admin-portal-gateway `authorization: true` | cần map `PartnerUserReserveExport` ở gateway nếu muốn mở cho portal | không có thay đổi gateway trong diff, các export anh em cũng không thấy mapping ở bản local |

## 5. Gate (R5)
- Mode B `laya_gate.py review`: `06_laya_summary_dg3review_20261125T102644.json` → `gate=PASS`, vòng 1/3.
- Mode A `laya_gate.py run --stage dg3`: `06_laya_summary_dg3_20261125T102628.json` → `gate=BLOCK` (2 ACCEPT, 3 FLAG, 2 BLOCK). Engine Vega `:8222`. Lượt đầu `T102514` tự rơi sang Laya `:8200` nên toàn bộ `UNVALIDATED` (không dùng); `T102541` có REF sai 2 claim (đã sửa, lưu bản trước tại `claims_dg3_gp2_4633_r3_v1_before_ref_fix.json`).
- **Dropped (BLOCK sau khi kiểm lại REF 1 lần):**
  - `R2-LOG-SUBQUERY-FAILURE-SWALLOWED`: engine từ chối, loại khỏi finding. Hành vi vẫn có bằng chứng chạy thật ở trên, nên ghi như quan sát.
  - `R2-LOG-SORT-ASCEND`: `buildSort` chấp nhận thêm giá trị `ascend` (`partner-user-reserve-export.pure.ts:88-91`); chỉ là lệch nhẹ so với khuôn, không có hậu quả, loại.
- `R3-DES-OFFPATTERN-UNUSED-HOOK` (`FLAG`): em tự bỏ vì Design Verdict là `ON-PATTERN`, claim không phải lỗi.
- Calibration: claim control (`CTRL-TRUE-1`, `CTRL-FALSE-1`, `CTRL-FALSE-2`) có trong file claims; mỗi batch chỉ có 1 `control_true` và 2 `control_false` (đủ yêu cầu tối thiểu).

## 6. Evidence
| EV | Kind | Lệnh | exit |
| :--- | :--- | :--- | :---: |
| `EV-20261125T092010-e639` | unit | `eslint` trên 4 file nguồn mới | 0 (sạch) |
| `EV-20261125T092020-1164` | unit | `vitest run` pure + trans-his-pg + QueryHandlerFactory + MerchantByCodes handler | 0 (8 file, 127/127) |
| `EV-20261125T092100-39e5` | integration | `vitest --config vitest.integration.config.ts` 2 file | 0 (7 passed, 15 skipped) |
| `EV-20261125T092619-1da7` | integration | đường lỗi merchant lookup (test tạm, đã xoá) | 0 (`COMPLETED`, merchant cells trống) |

EV không dùng làm bằng chứng: `EV-20261125T091950-279e`, `-369f` (`npx` không tìm thấy binary nên không chạy gì, dù exit=0); `EV-20261125T092010-35c3` (exit 1, do em truyền sai đường dẫn test cũ).

## 7. Không-finding đáng ghi (đã kiểm, OK)
- Model theo nguồn dữ liệu: `partner-user-reserve.export.ts:27` dùng `transHisModelNames()` (lỗi của r1/r2 đã sửa).
- CSV/Excel injection: `safeText` chặn `= + - @ \t \r \n`; integration test kiểm `'=1+1`.
- NoSQL injection: tham số được ép `String(...).trim()` (`partner-user-reserve-export.pure.ts:62-64`); nhánh Postgres chỉ nhận chuỗi (`refuse("unsupported_value")`).
- `isDelete: {$ne: true}` có trong `baseFilter` (`:53-57`), unit test pg xác nhận `core.is_delete IS DISTINCT FROM TRUE`.
- `merchantCode` lưu dạng số được ép chuỗi ở `merchantCodeOf` (`:50`), test `merchantCode: 77` pass.
- Worktree tạm dùng để chạy test: `/private/var/folders/cv/45kqz9gj79g6jj4vr1kn9mmc0000gn/T/opencode/wt-r5-4633` (detached HEAD `8dfc47c`).
