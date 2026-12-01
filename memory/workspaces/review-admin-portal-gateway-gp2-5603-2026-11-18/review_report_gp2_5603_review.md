# Review Report — `gp2_5603_review`

- **Repo:** `/Users/trainguyen/Documents/work/admin-portal-gateway` | **Range:** `origin/testing-1.12.0..origin/feature/GP2-5603-ops-order-trans` (`b72979e3..8997c6a9`, 1 commit, merge-base = base)
- **Ngày:** 2026-11-18 | **Agent:** Claude sonnet 5.5 | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4) | L2 packs: fintech | L3 profile: none (repo chưa có `.agent-project.json`)
- **Scope file:** `scope_gp2_5603_review.json` (R0, 0 token)

## 1. Verdict
**`REQUEST_CHANGES`** — S0: 0 | S1: 1 | S2: 2 | S3: 2
> Code gateway nhỏ, đúng pattern, có auth và không forward điều kiện của caller. Điểm quyết định là F1: action đích `opsGetOrderTrans` chưa có trong `testing-1.12.0` của service history-v2 (chỉ nằm trên nhánh feature đứng trên `testing-1.13.0`), nên route mới sẽ lỗi runtime nếu merge vào 1.12.0 mà service chưa lên cùng.

## 2. Scope (từ `scope.py`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `3 / 2 / 0` |
| LOC +/- | `+89 / -1` |
| Layers touched | không có profile -> không gắn layer |
| `chokepoints_touched` | none |
| `god_files` | none |
| `money_path` files | 0 (route chỉ chuyển tiếp, không tính tiền) |
| `layer_violations` | 0 |

## 3. Findings

### [S1] B-CON-05 / B-CON-18 — Action đích chưa tồn tại trong release 1.12.0 của service (lệch release train)  `VERIFIED`
- **REF:** `/Users/trainguyen/Documents/work/admin-portal-gateway/integrate-services/v2/ops/order-trans-route.ts:32-40`
- **Quote:**
  ```
  return ctx.call(
      `${collections.service}.opsGetOrderTrans`,
  ```
- **Đầu bên kia:** `git grep opsGetOrderTrans origin/testing-1.12.0 origin/testing-1.13.0` trong `core-trans-proxy-history-service-v2` -> không có kết quả. Action chỉ có ở `origin/feature/GP2-5603-ops-order-trans` (`start.ts:148`), nhánh này có parent `1d0fdc3` = merge của `testing-1.13.0`, tức đứng trên 1.13.0, không phải 1.12.0.
- **Vì sao:** Gateway nhắm `testing-1.12.0`, service nhắm 1.13.0. Merge gateway vào 1.12.0 trong khi history-v2 ở 1.12.0 thì route trả lỗi service/action not found. Lỗi chỉ ở route này, các route ops khác không bị ảnh hưởng, vì `ctx.call` chạy ở runtime chứ không ở lúc start.
- **Blast-radius:** CMS chi tiết đơn Thu/Chi hộ (UC01.R05/R06) trên môi trường testing 1.12.0.
- **Gợi ý sửa:** Chọn một trong hai: (a) retarget cả hai nhánh cùng một release (gateway cũng có `testing-1.13.0`/`1.14.0`); (b) giữ 1.12.0 thì phải đưa commit service `2a2c24d` vào 1.12.0 và deploy service trước gateway. Không nên để gateway lên trước.
- **Gate:** Mode B `PASS` (engine không bắt được lỗi liên repo, kết luận dựa vào `git grep`). Không có `EV-`.

### [S2] B-LOG-03 / B-SEC-11 — Route không áp điều kiện của màn Orders; bill bất kỳ đều truy vấn được  `VERIFIED` (code), `HYPOTHESIS` (tác động)
- **REF:** `.../integrate-services/v2/ops/order-trans-route.ts:22,35` so với `.../integrate-services/v2/ops/ops-routes.ts` (`screenAction`, `{ ...ctx.params, conditions: screen.conditions }`)
- **Quote:**
  ```
  const orders = screenOf(screens, ORDERS);          // chỉ dùng orders.path ở dòng 28
  billId: ctx.params._id,
  ```
- **Vì sao:** Route detail chuẩn `GET /orders/:_id` luôn gắn `bizDomain = TRANSFER_BIZ` (`screens.ts`, `COLLECTION_DISBURSEMENT_ORDERS.conditions`). Route mới chỉ dùng `orders.path`, không kiểm `_id` có thuộc màn Orders hay không, nên `/orders/<billId bất kỳ>/transactions` trả giao dịch của bill ngoài miền Thu/Chi hộ. Các điều kiện `cdFlow` của hai khối có thể làm kết quả rỗng với bill thường (HYPOTHESIS, chưa kiểm dữ liệu thật).
- **Gợi ý sửa:** Chấp nhận có chủ đích và ghi chú, hoặc để service kiểm bill thuộc `orders.conditions` (gateway gửi thêm `orderConditions`) trước khi trả giao dịch.
- **Gate:** Mode B `PASS`.

### [S2] B-CON-16 / B-SEC-10 — Quyền cho path mới chưa kiểm chứng  `HYPOTHESIS`
- **REF:** `.../middlewares/authorization.middleware.ts:13-16` (`ctx.meta.rest = ctx.action.rest` rồi `AUTH_SERVICE.authorize`)
- **Vì sao:** Gateway gọi authorize theo `rest.path`. Path `/ops/collection-disbursement/orders/:_id/transactions` là path mới; em chưa mở auth-service/seed phân quyền nên không xác nhận được đã khai báo. Nếu chưa, route trả 403 hoặc mở sai phạm vi.
- **Gợi ý sửa:** Kiểm auth-service (cần `REF:` phía kia) và đưa seed quyền vào checklist release.

### [S3] B-SEC-07 — `_id` đi thẳng thành `billId`, không validate ở gateway  `VERIFIED`
- **REF:** `.../order-trans-route.ts:35` — phía service `billId: {type: "any"}` (`core-trans-proxy-history-service-v2/start.ts:150`), rồi `Number(billId)` ở `logics/transHis.orderTrans.logic.ts` (`billIdVariants`).
- **Vì sao:** `_id` rỗng/khoảng trắng thành `Number(" ")=0` nên lọc `info.billId IN [0,"0"]`; id vượt 2^53 mất chính xác. Mức độ thấp vì `_id` đến từ path và bill id thực tế nhỏ.
- **Gợi ý sửa:** Chặn `_id` không khớp `^\d+$` (hoặc đúng định dạng bill) ở một trong hai đầu.

### [S3] B-LOG-20 — Test thiếu nhánh lỗi `collections.service !== disbursements.service`  `VERIFIED`
- **REF:** `.../order-trans-route.ts:25-27` — `test/ops-order-trans-route.test.cjs` chỉ test "thiếu screen" (dòng 40-43).
- **Gợi ý sửa:** Thêm 1 test cho nhánh ném lỗi khi hai screen khác service.

## 4. Blast-radius tổng hợp
| Contract | Thay đổi trong diff | Phía kia phải kiểm | Trạng thái |
| :--- | :--- | :--- | :--- |
| Moleculer `core-trans-proxy-history-service-v2.opsGetOrderTrans` | Gateway gọi với `{billId, collectionConditions, disbursementConditions}` | Service `start.ts:148-155` khớp 3 tham số (`any`, `object`, `object`) | Khớp tham số; **RISK** release (F1) |
| Response `{collectionTrans, disbursementTrans}` | Gateway chuyển tiếp nguyên trạng | `admin-portal-web`: chưa có nhánh/mã dùng 2 trường này trên máy | HYPOTHESIS: cần kiểm FE |
| HTTP route mới `GET .../orders/:_id/transactions` | Thêm route | Không trùng/đè route cũ (`:_id` chỉ khớp 1 segment); tên action không đụng `...OrdersList/Detail` | OK |
| Quyền auth-service theo `rest.path` | Path mới | auth-service seed | HYPOTHESIS (F3) |

## 5. Gate (R5)
- Mode B `laya_gate.py review`: `06_laya_summary_dg3review_20261118T154157.json` -> `gate=PASS` (3/3 file ACCEPT, vòng 1). Engine chỉ duyệt từng file, không thấy lỗi liên repo.
- Mode A `run --stage dg3`: **không chạy** trong lần review này (chưa dựng claims calibrated).
- Dropped: none.

## 6. Evidence
| EV | Kind | Lệnh | exit |
| :--- | :--- | :--- | :---: |
| — | — | `node --test test/ops-order-trans-route.test.cjs` ở worktree tạm | 1 (không chạy được) |

Test không chạy được vì `node_modules/goopay-library` cục bộ là `^1.0.1` (thiếu `defined/biz-classification`), trong khi base pin `npm:@goopay/goopay-library@1.6.2`. Đây là hạn chế môi trường, không phải lỗi của diff. Không có biên lai `EV-...`, nên em không khẳng định test PASS. Worktree tạm đã gỡ.

## 7. Không-finding đáng ghi (đã kiểm, OK)
- B-SEC-10: `order-trans-route.ts:29-30` có `authenticate: true` và `authorization: true`; start.ts gắn hook `before "*"` cho toàn service.
- B-SEC-05 / B-SEC-13: handler dựng object tham số cố định (`:34-38`), không spread `ctx.params`, nên caller không đưa được `conditions` giả (test dòng 26-39 xác nhận).
- B-DES-03/12: đúng khuôn `RestRoute` + `OPS_SCREENS`, `start.ts` chỉ đổi 1 dòng mixin, không refactor kèm. Fail-fast ngay khi khởi động nếu thiếu screen.
- B-CON-13: `:_id` khớp một segment, không đè `/orders/:_id`.
- Ngoài range (service): `MAX_ROWS = 100` cắt âm thầm nếu một đơn có hơn 100 giao dịch (`transHis.orderTrans.logic.ts`), cần PO xác nhận giới hạn.
