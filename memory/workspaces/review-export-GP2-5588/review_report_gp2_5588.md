# Review Report — `gp2_5588`

- **Repo:** `/Users/trainguyen/Documents/work/centralized-export-service` | **Range:** `origin/develop..origin/fix/GP2-5588-export-one-month-window` (`10dfef8..9b6bd85`)
- **Ngày:** `2026-11-23` | **Agent:** `Claude Sonnet 5.5` | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4) | L2 packs: `fintech` | L3 profile: `none` (repo không có `.agent-project.json`; mọi finding layer/chokepoint = `HYPOTHESIS`, hiện không có finding loại này)
- **Scope file:** `scope_gp2_5588.json` (R0, 0 token, `EV-20261123T224534-f164`)
- **Trạng thái head:** `fetch lúc 2026-11-23T22:56` | head `9b6bd85` | còn mới; PR **chưa merge** vào `develop` (`merge-base --is-ancestor` = NOT-MERGED). Nhánh backport `fix/...-testing-1.10.0` (`86a13f7`) có 5 file giống hệt (đã diff).
- **Phạm vi review:** diff 1 commit / 5 file (≤ 10) → 4 lens chạy tuần tự bởi Brain, không dùng sub-agent.

## 0. Design Verdict (R3.0)
**`ON-PATTERN`** — khuôn: validator `ExceedDateRangeValidator` riêng cho từng DTO trong `data-transfers/params/**` @ `e83a6c1` (commit gần nhất trên base thêm DTO có validator khoảng ngày: `partner-disbursement-trans-export.params.ts`). Tìm bằng: `git log -n3 origin/develop -- data-transfers/params/trans-his/partner-disbursement-trans-export.params.ts data-transfers/params/payment-bill/collection-disbursement-orders-export.params.ts`; `git grep -c "class ExceedDateRangeValidator" origin/develop -- data-transfers` (17 file).

| Lớp | Khuôn dùng | Diff dùng | Lệch? | REF khuôn / REF diff |
| :--- | :--- | :--- | :---: | :--- |
| validate tham số | class `ExceedDateRangeValidator` trong từng DTO, đếm ngày bằng `moment` + `MAX_DAYS_EXPORT` | giữ nguyên class trong từng DTO, đổi thân hàm sang helper chung | ✔ (cùng khuôn) | `data-transfers/params/trans-his/trans-his-export.params.ts:14-29` / `data-transfers/params/payment/payment-history-export.params.ts:15-28` |
| mã lỗi / thông điệp | key trong `VALIDATION_MESSAGES` | thêm key `EXCEED_ONE_MONTH_RANGE_EXPORT` | ✔ | `defined/validation-message.ts:36-39` / `defined/validation-message.ts:40-43` |
| helper dùng chung | `utils/*.helper.ts`, `utils/validator.ts` | file mới `utils/export-date-window.ts` (24 dòng) | ✔ (không có helper ngày trước đó) | `utils/validator.ts:7-32` / `utils/export-date-window.ts:1-24` |
| test | `test/unit/utils/*.test.ts` (vitest) | `test/unit/utils/export-date-window.test.ts` | ✔ | `test/unit/utils/validator.test.ts` / `test/unit/utils/export-date-window.test.ts:1-64` |
| nguồn dữ liệu / truy vấn / làm giàu / xuất / đăng ký | — | không chạm | n/a | — |

- Số đo: file mới theo lớp `diff 2 (helper + test) / khuôn 1` | LOC production `+79 -30` (test `+64`), không > 2× khuôn | điểm mở rộng có sẵn bị bỏ qua: **none** (việc kiểm khoảng ngày chỉ có ở validator từng DTO; PR tự gom phần logic vào 1 helper, hợp lý).

## 1. Verdict
**`APPROVE`** — S0: `0` | S1: `0` | S2: `3` | S3: `1`
> Fix đúng nguyên nhân gốc và đã được chứng minh Red→Green: trên `develop`, khoảng mặc định của FE `23/10→23/11` (giờ VN) bị từ chối "không quá 31 ngày" ở cả `PaymentBillExportParams` lẫn `PaymentHistoryExportParams` (`EV-20261123T225503-f5d3`); trên head cả hai chấp nhận (`EV-20261123T225314-89a6`). 8 test mới đều pass, tổng số test lỗi trước/sau đều là 31 (lỗi có sẵn, `EV-20261123T225348-6b1a`). Không có S0/S1. Gate Mode B báo `BLOCK` trên file test, em kiểm lại REF thì phần đúng là F2 (test phụ thuộc TZ máy), mức S2 → xem mục 5. Khuyến nghị xử lý F1 và F2 trước hoặc ngay sau khi merge.

## 2. Scope (từ `scope.py`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `5 / 2 / 0` |
| LOC +/- | `+109 / -30` |
| Layers touched | `none` (không có `layer_order` trong manifest) |
| `chokepoints_touched` | `none` |
| `god_files` (> 600) | `none` |
| `money_path` files | `1` (`test/unit/utils/export-date-window.test.ts`, khớp từ khoá, không chạm số tiền) |
| `layer_violations` | `0` |

## 3. Findings
### [S2] `B-LOG-02` / `B-LOG-03` — Cùng lỗi còn ở 6 validator anh em, chưa được sửa
- **root_cause:** lỗi "đếm 31×24 giờ / lấy phần ngày UTC" nằm ở bản sao validator trong từng DTO; PR chỉ sửa 2/8 bản có cùng mục đích.
- **REF:** `data-transfers/params/trans-his/trans-his-export.params.ts:21-24` @ `9b6bd85`
- **Quote:**
  ```
  const dateFrTemp = moment(new Date(params.dateFr), "YYYY-MM-DD");
  const dateToTemp = moment(new Date(params.dateTo), "YYYY-MM-DD");
  const dateDiff = moment.duration(dateToTemp.diff(dateFrTemp)).asDays();
  return dateDiff <= MAX_DAYS_EXPORT;
  ```
- **Vì sao:** VERIFIED bằng chạy thật `validateParams` với khoảng FE `23/10 00:00 VN → 23/11 23:59:59 VN` (hôm nay 23/11): `PaymentBillForCurrentMerchantExportParams`, `CollectionDisbursementOrdersExportParams`, `RefundRequestExportParams`, `RefundRequestForCurrentMerchantExportParams`, `TransHisExportParams`, `PartnerDisbursementTransExportParams` đều **REJECT** "Thời gian không quá 31 ngày." (`EV-20261123T225314-89a6`, `PROBE_E`). Hai DTO trong PR giờ báo "1 tháng", sáu DTO kia vẫn "31 ngày": cùng loại export, hai quy tắc, hai thông báo.
- **Blast-radius:** `payment-bill-for-current-merchant-export.params.ts:21-32`, `collection-disbursement-orders-export.params.ts:27-30`, `refund-request-export.params.ts:25`, `refund-request-for-current-merchant-export.params.ts:25`, `trans-his-export.params.ts:24`, `partner-disbursement-trans-export.params.ts:25`.
- **Gợi ý sửa:** xác nhận với PM/FE màn nào dùng chung khoảng mặc định "lùi 1 tháng" (`HYPOTHESIS`: em không đọc được FE ở repo này); nếu có thì thay thân validator bằng `isWithinOneCalendarMonth` như PR làm, hoặc tạo ticket riêng và ghi rõ phạm vi vào MR.
- **Gate:** `laya dg3 = PASS` (`DG3-F1-SIBLINGS`, `DG3-F1b-SIBLINGS`) | `EV-20261123T225314-89a6`

### [S2] `B-LOG-16` / `B-LOG-20` — `vnStartOfDay` và test của nó phụ thuộc múi giờ máy khi nhận `YYYY-MM-DD`
- **root_cause:** `moment(value)` đọc chuỗi ngày thuần theo giờ **máy chủ** rồi mới đổi sang UTC+7.
- **REF:** `utils/export-date-window.ts:6-8` và `test/unit/utils/export-date-window.test.ts:12-16` @ `9b6bd85`
- **Quote:**
  ```
  export const vnStartOfDay = (value: moment.MomentInput): moment.Moment =>
      moment(value).utcOffset(VN_UTC_OFFSET_MINUTES).startOf("day");
  ...
  expect(vnStartOfDay('2026-10-23').format('YYYY-MM-DD')).toBe('2026-10-23');
  ```
- **Vì sao:** VERIFIED: `TZ=Asia/Tokyo` cho `vnStartOfDay('2026-10-23')` = `2026-10-22` và test này fail (1 failed / 10 passed); `TZ=UTC` và `America/New_York` pass. Docstring (`:3`) nói "không theo giờ của server" nhưng nhánh date-only không đúng như vậy. Tác động production thấp: FE gửi ISO có offset, và hai đầu khoảng lệch cùng chiều nên kết quả `isWithinOneCalendarMonth` gần như không đổi; chỉ `isOlderThanOneYear` có thể lệch 1 ngày ở biên 365 ngày. Máy chủ chạy TZ nào là `HYPOTHESIS` (`Dockerfile` không đặt `TZ`).
- **Blast-radius:** `payment-bill-export.params.ts:20-21` (`isOlderThanOneYear`), `utils/export-date-window.ts:18-19`.
- **Gợi ý sửa:** parse chuỗi `YYYY-MM-DD` theo VN một cách tường minh (ví dụ `moment.utc(value)` rồi giữ ngày, hoặc `moment(value, "YYYY-MM-DD").utcOffset(420, true)`), và ghim `TZ` trong test (`vi.stubEnv`/`process.env.TZ`) hoặc thêm case chạy dưới 2 TZ.
- **Gate:** `laya dg3 = PASS` (`DG3-F2-TZ`, `DG3-F2b-TESTTZ`) | Mode B `BLOCK` trên file test (xem mục 5) | `EV-20261123T225314-89a6`

### [S2] `B-LOG-03` / `B-CON-04` — Thay "31 × 24 giờ" bằng "1 tháng theo lịch" làm đổi kết quả cho một số khoảng biên
- **root_cause:** thay đổi quy tắc nghiệp vụ, không phải bug cài đặt.
- **REF:** `utils/export-date-window.ts:17-24` @ `9b6bd85`
- **Quote:**
  ```
  return !from.isBefore(to.clone().subtract(1, "month"));
  ```
- **Vì sao:** VERIFIED bằng quét toàn bộ năm 2026 với biên ngày VN, so với quy tắc cũ của `PaymentHistoryExportParams` (`EV-20261123T225314-89a6`, `PROBE_A`): `215` khoảng trước bị chặn (32 ngày tính cả hai đầu) nay được xuất; `57` khoảng 30–31 ngày (ví dụ `30/01→01/03`, `31/01→01/03`) trước được xuất nay bị chặn, kèm thông báo mới "Thời gian không quá 1 tháng." Đây có vẻ là chủ ý của PR (khớp khoảng mặc định FE) nhưng người dùng đang dùng khoảng cuối tháng 1/cuối tháng 2 sẽ bị chặn mới.
- **Blast-radius:** `PaymentBillExportParams`, `PaymentHistoryExportParams` (chỉ hai DTO này gọi helper: `payment-bill-export.params.ts:33`, `payment-history-export.params.ts:22`).
- **Gợi ý sửa:** ghi rõ trong MR là thay đổi quy tắc có chủ ý, kèm xác nhận của PM; cân nhắc cho phép `max(31 ngày, 1 tháng theo lịch)` nếu không muốn chặn mới các khoảng 30–31 ngày.
- **Gate:** `laya dg3 = PASS` (`DG3-F3-BEHAV`) | `EV-20261123T225314-89a6`

### [S3] — Comment giải thích "trước đây" trong code
- `data-transfers/params/payment-bill/payment-bill-export.params.ts:16-19`: comment kể lịch sử lỗi (`Trước đây đọc bằng moment(...)`); nên chuyển vào mô tả MR/commit. Trong repo chưa có thói quen comment kiểu này.

## 4. Blast-radius tổng hợp
| Chokepoint / Contract | Thay đổi trong diff | Callers/Consumers phải kiểm | Trạng thái |
| :--- | :--- | :--- | :--- |
| Thông báo lỗi `EXCEED_DATE_RANGE_EXPORT` → `EXCEED_ONE_MONTH_RANGE_EXPORT` (hai DTO) | key mới trong `VALIDATION_MESSAGES` | `utils/validator.ts:25` đọc key từ `VALIDATION_MESSAGES`; FE nào đang so khớp chuỗi "31 ngày" (`HYPOTHESIS`, cần kiểm `admin-portal`) | OK (phía server) / HYPOTHESIS (FE) |
| `defined/response.code.json` (key `EXCEED_DATE_RANGE_EXPORT`, code 1104) | không cập nhật key mới | grep toàn repo (trừ `node_modules`, `dist`) không có code nào đọc file này | OK (không thấy consumer) |
| `PaymentBillExportParams` / `PaymentHistoryExportParams` | validator đổi quy tắc | `logics/export/payment-bill/payment-bill-export.pure.ts:6`, `logics/export/payment/payment-history-export.pure.ts:111-113` (chỉ gọi `validateParams`) | OK |
| 6 DTO anh em còn quy tắc cũ | không chạm | xem F1 | RISK (S2) |

## 5. Gate (R5)
- Mode B `laya_gate.py review`: `06_laya_summary_dg3review_20261123T225604.json` → `gate=BLOCK`, rounds `2/3`. 4/5 file `ACCEPT`; `test/unit/utils/export-date-window.test.ts` bị `BLOCK` (`REJECT_LOGIC`, confidence `0.0883`, `control_corrupted` cho cùng lựa chọn nên tín hiệu yếu). **Kiểm lại REF 1 lần bằng chạy thật:** test fail dưới `TZ=Asia/Tokyo` (F2) → phần này **đứng vững** (không thả), nhưng mức S2 vì chỉ ảnh hưởng máy có TZ đông hơn UTC+7. Ngoài ra không có lỗi logic nào khác ở file test: 8/8 pass dưới `UTC` (`EV-20261123T225314-89a6`) và `America/New_York` (chạy trực tiếp, chưa có biên lai); chưa chạy file test này riêng dưới `Asia/Ho_Chi_Minh`.
- Mode A `laya_gate.py run --stage dg3`: `06_laya_summary_dg3_20261123T225605.json` → `gate=PASS`; controls: `true=1`, `false=2`.
- Dropped: `none`.
- Ghi chú: verdict `APPROVE` tính theo severity (S2/S3 không kéo vòng, `SKILL.md` mục 6). Gate Mode B là tín hiệu tham khảo; nếu anh muốn coi `BLOCK` này là chặn merge thì chuyển F2 thành S1 (anh quyết định).

## 6. Evidence
| EV | Kind | Lệnh | exit |
| :--- | :--- | :--- | :---: |
| `EV-20261123T224534-f164` | unit | `scope.py --base origin/develop --head origin/fix/GP2-5588-export-one-month-window --pack fintech` | 0 |
| `EV-20261123T224700-341c` | unit | **không dùng**: lệnh bọc `bash -c` hỏng, không có kết quả test (exit 0 chỉ là của `bash`). 8/8 pass lấy từ lần chạy trực tiếp và từ `EV-...89a6` (`Tests 11 passed` = 8 + 3 probe dưới `TZ=UTC`) | 0 |
| `EV-20261123T225503-f5d3` | runtime | probe Red trên `develop`: cả 2 DTO REJECT khoảng FE mặc định | 0 |
| `EV-20261123T225314-89a6` | runtime | probe trên head: `PROBE_A` (quét 2026), `PROBE_E` (8 DTO), `PROBE_F`, chạy dưới `TZ=UTC` và `TZ=Asia/Tokyo` | 0 |
| `EV-20261123T225348-6b1a` | unit | `vitest run test/unit` trên `develop` và head: `31 failed` ở cả hai (14 file, lỗi có sẵn), `357→365 passed` | 0 |

> Lưu ý: `EV-...224642-65ec` (`npx` hỏng) và `EV-...224700-341c` (bọc `bash -c` hỏng) không có kết quả test, không dùng làm chứng cứ.

## 7. Không-finding đáng ghi (đã kiểm, OK)
- `B-SEC-*` / `F-*`: 4 lệnh grep 0-token (secret, `skip`, float trên tiền, log PAN/OTP) trên diff đều trả 0 dòng. Diff chỉ đụng validate khoảng ngày, không chạm đường tiền.
- `B-LOG-01`: có Red→Green thật (xem mục 1, `EV-...f5d3` / `EV-...89a6`).
- `B-LOG-19`: test dùng `validateParams` thật với DTO thật, không mock/closure giả; `vi.useFakeTimers` chỉ cố định `now()` (đúng `B-LOG-16`).
- `B-LOG-20`: có happy, biên (1 ngày dư mỗi đầu, kẹp cuối tháng `28/02→31/03`), lỗi (chặn 1 năm).
- Khoảng ngược (`dateTo < dateFr`) vẫn được chấp nhận ở cả hai DTO: **có sẵn từ trước**, không do PR (`PROBE_C` chạy trực tiếp trên head, chưa có biên lai; quy tắc cũ ở `trans-his-export.params.ts:21-24` cũng chỉ so `dateDiff <= MAX_DAYS_EXPORT` nên số âm vẫn qua); `PaymentHistoryExportParams` không có giới hạn 1 năm cũng có sẵn từ trước. Không đếm vào PR này.
- `B-CON-*`: không đổi kiểu/trường payload; `validateParams` chỉ đổi chuỗi thông báo. Nhánh backport `testing-1.10.0` có 5 file giống head.
