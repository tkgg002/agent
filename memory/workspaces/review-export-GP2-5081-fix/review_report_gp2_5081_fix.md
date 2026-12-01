# Review Report — `gp2_5081_fix`

- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service` | **Range:** `origin/develop..origin/feat/GP2-5081-stt-transid-columns` (`10dfef8..28a2c8e`)
- **Ngày:** 2026-11-25 | **Agent:** Claude Sonnet 5.5 | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4) | L2 packs: `fintech` | L3 profile: none (repo không có `.agent-project.json`)
- **Scope file:** `scope_gp2_5081_fix.json` (R0, 0 token)
- **Trạng thái head:** fetch lúc 09:09:35 và lại lúc 09:16:26 | head `28a2c8e` | **còn mới, chưa merge vào develop** (`merge-base --is-ancestor` = NOT_MERGED). Head 1 commit (`uyen.phuong`, 2026-11-20), không có commit nào của develop mà head thiếu.
- **Lưu ý ref:** user gõ `--head feat/GP2-5081-stt-transid-columns` (không `origin/`); đã đối chiếu `git branch -a`, nhánh đúng là `origin/feat/GP2-5081-stt-transid-columns`.

## 0. Design Verdict (R3.0)
**`ON-PATTERN`** — khuôn: `PartnerDisbursementTransExport` @ `e83a6c1` (develop, 2026-11-19), cùng họ với `TransHisCollectionExport` / `InternalTransferExport`. Lệnh tìm: `git log origin/develop -S'rowIndex,' -- logics/export/trans-his/` và `git grep -n "STT\|rowIndex"` trên worktree base.

| Lớp | Khuôn dùng | Diff dùng | Lệch? | REF khuôn / REF diff |
| :--- | :--- | :--- | :---: | :--- |
| Cột STT | cột đầu `{vi:"STT"}` + `rowIndex` ở phần tử đầu | cột đầu `{vi:"STT",en:"NO."}` + `rowIndex` | ✘ | `partner-disbursement-trans-export.pure.ts:217,255` / `partner-collection-trans-export.pure.ts:155,199` |
| Bộ đếm hàng | adapter `private rowIndex = 0` + `++this.rowIndex` | không đổi adapter (đã có sẵn) | ✘ | `partner-disbursement-trans.export.ts:8,22` / `partner-collection-trans.export.ts:8,22` |
| Mã giao dịch | `safeText(item.transId)` | `safeText(item.transId)` | ✘ | `partner-disbursement-trans-export.pure.ts:258` / `partner-collection-trans-export.pure.ts:200` |
| Nguồn dữ liệu | `SELECT_FIELDS` có `transId` | không đổi, `transId: 1` đã có | ✘ | `partner-collection-trans-export.pure.ts:15` |
| Đăng ký | không đổi | không đổi | ✘ | — |
| Test | unit + integration xlsx thật | cập nhật cùng cấu trúc, thêm 1 test STT | ✘ | `partner-collection-trans.pure.test.ts:233` |

- Số đo: file mới `0 / 0` | LOC `+53/−36` (không có lớp mới) | điểm mở rộng có sẵn bị bỏ qua: `none`.

## 1. Verdict
**`APPROVE`** — S0: 0 | S1: 0 | S2: 1 | S3: 1
> Diff nhỏ, đúng khuôn, STT/Mã giao dịch được ghi đúng vị trí ở cả header, `transformRow` và test. Không có lỗi logic, bảo mật hay contract trong repo. Còn một điểm cần chủ PR xác nhận ngoài repo (F1) và một nit ở test (F2). S2/S3 chỉ ghi nhận, không kéo vòng.

## 2. Scope (từ `scope.py`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `3 / 0 / 0` |
| LOC +/- | `+53 / −36` |
| Layers touched | none (không có manifest) |
| `chokepoints_touched` | none |
| `god_files` | none |
| `money_path` files | 2 (`partner-collection-trans-export.pure.ts`, integration test) |
| `layer_violations` | 0 |

## 3. Findings

### [S2] `B-CON-xx` — Cột cũ của file xuất dịch sang phải 2 vị trí (F1)
- **REF:** `/private/var/folders/cv/45kqz9gj79g6jj4vr1kn9mmc0000gn/T/opencode/wt-5081/logics/export/trans-his/partner-collection-trans-export.pure.ts:154-172`
- **Quote:**
  ```
  { vi: "STT", en: "NO." },
  { vi: "Mã giao dịch", en: "Transaction ID" },
  { vi: "Loại giao dịch đối tác", en: "Partner Transaction Type" },
  ```
- **Vì sao:** chèn 2 cột đầu làm mọi cột cũ lệch +2 (Loại giao dịch đối tác 0→2, Lý do thất bại 14→16). Đây là thay đổi chủ ý theo tên nhánh, nhưng nếu có người/hệ thống đọc file theo chỉ số cột thì sẽ đọc sai.
- **Blast-radius:** trong repo không có consumer nào đọc file theo chỉ số (đã grep `PartnerCollectionTransExport` ở head: chỉ adapter `partner-collection-trans.export.ts`, `logics/index.ts:63,129`, `logics/export/index.ts:58`). Ngoài repo (cdc-cms-web, admin-portal-gateway) **chưa kiểm** → `HYPOTHESIS`. Comment dòng 153 vẫn ghi "Same columns and order as the export template of UC02"; em không có tài liệu UC02 nên **không xác minh được** template mới có STT + Mã giao dịch ở đầu hay không.
- **Gợi ý sửa:** chủ PR xác nhận template UC02 (STT, Mã giao dịch đứng đầu) và không có bên đọc theo chỉ số; không cần đổi code.
- **Gate:** `laya dg3 = ACCEPT` (06_laya_summary_dg3_20261125T091711.json) | `EV-20261125T091012-3e46` (xlsx thật 17 cột).

### [S3] `B-LOG-nit` — Integration test chỉ kiểm `Mã giao dịch` là truthy (F2)
- **REF:** `/private/var/folders/cv/45kqz9gj79g6jj4vr1kn9mmc0000gn/T/opencode/wt-5081/test/integration/partner-collection-trans-export.integration.test.ts:304`
- **Quote:**
  ```
  expect(r1[1]).toBeTruthy();
  ```
- **Vì sao:** ở file `.xlsx` thật, nếu cột ghi nhầm giá trị khác (`_id`, transId của hàng khác) test vẫn qua. Giá trị chính xác chỉ được so với `transId` ở nhánh gọi `transformRow` trực tiếp (dòng 234).
- **Blast-radius:** chỉ test.
- **Gợi ý sửa:** so với transId thật của bản ghi đầu tiên (đã có sẵn dữ liệu seed trong test).
- **Gate:** `laya dg3 = FLAG → resolved` bằng `REF:` (04_decisions_review-export-GP2-5081-fix.md).

## 4. Blast-radius tổng hợp
| Contract | Thay đổi | Phải kiểm | Trạng thái |
| :--- | :--- | :--- | :--- |
| Layout file xlsx `PartnerCollectionTransExport` | +2 cột đầu, 15→17 cột | consumer đọc theo chỉ số ngoài repo | RISK (chưa xác minh, xem F1) |
| `SELECT_FIELDS` | không đổi (`transId` đã có, `:15`) | — | OK |
| `BaseExportProcessor` hooks / `ExportWorker.ts:206` | không đổi; mỗi job `new ProcessorClass` nên `rowIndex` reset về 0 | — | OK |
| 3 export `trans-his` khác | không đụng | — | OK |

## 5. Gate (R5)
- Mode B `laya_gate.py review`: `06_laya_summary_dg3review_20261125T091729.json` → `gate=PASS`, round 1 `APPROVE` (0.6738).
- Mode A `laya_gate.py run --stage dg3`: `06_laya_summary_dg3_20261125T091711.json` → ban đầu `NEEDS_RESOLUTION` (1 FLAG: F2/test-weak) → sau `resolve` kèm `REF:` → `gate=PASS`.
- Dropped: `none`.

## 6. Evidence
| EV | Kind | Lệnh | exit |
| :--- | :--- | :--- | :---: |
| `EV-20261125T090959-a726` | unit | `vitest run test/unit/pure/partner-collection-trans.pure.test.ts` → 29/29 pass | 0 |
| `EV-20261125T091012-3e46` | integration | `vitest run --config vitest.integration.config.ts …partner-collection-trans-export.integration.test.ts` (MongoDB in-memory + SAGA + xlsx thật) → 10/10 pass | 0 |
| `EV-20261125T091336-1cd0` | unit (probe) | 1 instance, 3 chunk × 500 hàng → STT 1..1500 liên tục, không trùng; instance mới → 1 | 0 |
| `EV-20261125T091754-25d4` | unit | `eslint` 2 file đã đổi | 0 |
| `EV-20261125T091015-7486` / `EV-20261125T091041-e3d2` | unit | `tsc --noEmit`: head **105 lỗi / 22 file**, base **105 lỗi / 22 file** (đều do `test/**` và config, 0 lỗi ở file đổi) | 2 / 2 |
| `EV-20261125T091018-0507` / `EV-20261125T091044-f641` | unit | `vitest run` toàn suite: base 426 test / 31 fail, head 427 test / 31 fail, **cùng 16 file fail** (thêm 1 test mới, pass) | 1 / 1 |

> Exit khác 0 ở `tsc` và `vitest run` toàn suite là **lỗi có sẵn trên develop**, không do diff (số lỗi và danh sách file fail trùng khớp base). Không dùng làm căn cứ cho PR này.

## 7. Không-finding đáng ghi (đã kiểm, OK)
- `B-LOG` thứ tự cột ↔ phần tử mảng: `…pure.ts:154-172` khớp 1-1 với `…pure.ts:198-216` (17/17), test khẳng định cả hai.
- `B-LOG` STT qua nhiều chunk: `BaseExportProcessor.ts` gọi `transformRow` từng item trong mọi chunk, adapter giữ `rowIndex` theo instance (`partner-collection-trans.export.ts:8,22`); probe `EV-…1cd0` xác nhận liên tục. `ExportWorker.ts:206` tạo processor mới mỗi job nên không rò STT giữa các job.
- `B-SEC` formula injection: `transId` đi qua `safeText` (`…pure.ts:200`), cùng đường với các cột text khác.
- `B-LOG` `transId` luôn có mặt: `SELECT_FIELDS.transId = 1` (`:15`), PG mapper bắt buộc `transId` là string (`trans-his-pg.mapper.ts:134`).
- `B-DES` đường lỗi điểm mở rộng: diff không đụng `subQueryClass/mergeData`; không thêm hook mới nên không có đường lỗi mới cần chạy.
- Nit không đếm: header en `"NO."` (collection) vs `"No."` (disbursement, `…disbursement…pure.ts:217`) — không đồng nhất chữ hoa, không ảnh hưởng chạy.
