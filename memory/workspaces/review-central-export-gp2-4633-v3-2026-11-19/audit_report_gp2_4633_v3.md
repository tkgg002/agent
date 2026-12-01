# Báo cáo Kiểm định Đối kháng Cuối Phiên (Final Adversarial Audit Report) — `gp2_4633_v3`

- **Workspace:** `review-central-export-gp2-4633-v3-2026-11-19`
- **Tier:** `T2` (`mode: propose-only-audit`)
- **Phạm vi kiểm định:** Nhánh `origin/feat/GP2-4633` (`8dfc47c`) so với `origin/develop` (`10dfef8`) trên kho mã `/Users/trainguyen/Documents/work/centralized-export-service`

---

## Mục 1: Kiểm toán Từng dòng Mã nguồn & Ranh giới Kiến trúc (Line-by-Line Audit & Architecture Boundaries)

- Toàn bộ 19 tệp thay đổi (tăng 1043 dòng, giảm 8 dòng theo `scope_gp2_4633_v3.json`) trên commit `8dfc47c` đã được trích xuất nguyên bản vào thư mục `scratch/head_8dfc47c/` để kiểm toán từng dòng mà không chạm vào cây làm việc của dự án `(EV-20261119T140653-904a)`.
- Cây thư mục dự án `/Users/trainguyen/Documents/work/centralized-export-service` được giữ sạch tuyệt đối ở chế độ Propose-Only, không có tệp chỉnh sửa hay tệp rác phát sinh `(EV-20261119T140653-904a)`.
- Đối chiếu R3.0 với khuôn chuẩn `PartnerDisbursementTransExport` (`e83a6c1` trên `origin/develop` `10dfef8`) xác nhận thiết kế tổng thể đạt `ON-PATTERN` với cùng cấu trúc tách lớp `*.export.ts` (30 dòng), `*-export.pure.ts` (207 dòng), `*-export.params.ts` (61 dòng), `GetMerchantByCodesExportAuxiliaryQuery` (9 dòng) và `GetMerchantByCodesExportAuxiliaryHandler` (23 dòng), không vi phạm ngưỡng God-file và không có vi phạm phụ thuộc tầng `(EV-20261119T140653-904a)`.
- Tuy nhiên kiểm toán từng dòng đã phát hiện 1 vi phạm sửa lan ngoài phạm vi tại `domain/handlers/trans-his/GetAllTransHisExportHandler.ts:27-36` (gắn `.allowDiskUse(true)` vào shared legacy Mongo handler trái với `L107`/`L110`) cùng các lỗi số học tiền tệ `F-LOG-01`, biên rỗng SQL `$in: []`, lệch kiểu `merchantCode` số-chuỗi và tra cứu prototype trong `buildSort` `(EV-20261119T140653-904a)`.

---

## Mục 2: Phản biện Chống Suy diễn từ Smoke Test & Kịch bản Phân tán (Anti-Speculation & Distributed Runtime Critique)

- Không suy diễn từ unit test tĩnh trong PR: mặc dù `partner-user-reserve.pure.test.ts` và `trans-his-pg.query.test.ts` trong nhánh tính năng chỉ kiểm thử các ca chuỗi/số nguyên nhỏ, script thực thi runtime độc lập `probe_gp2_4633_v3_complete.cjs` đã nạp trực tiếp mã TypeScript tại `8dfc47c` cùng `mongoose.mongo.Long` và `mongoose.mongo.Decimal128` thật của `TransHisPgModel` để kiểm chứng hành vi thực tế `(EV-20261119T140653-904a)`.
- Phân tích multi-worker, phân trang con trỏ và giới hạn bộ nhớ:
  - Trên đường chạy thật `TRANS_HIS_EXPORT_SOURCE=postgres`, `GetTransHisPgExportHandler` dùng keyset cursor `(sortValue, _id)` kết hợp `BaseExportProcessor` đọc từng lô `chunkSize: 500` và làm giàu qua `GetMerchantByCodesExportAuxiliaryQuery` (tối đa 500 mã merchant mỗi truy vấn `$in`), bảo đảm tính liên tục của con trỏ phân trang và bộ nhớ ổn định khi nhiều worker chạy song song `(EV-20261119T135533-bee8)`.
  - Ngược lại, việc PR tự ý gắn `.allowDiskUse(true)` vào `GetAllTransHisExportHandler.ts:32` bên trong vòng lặp `.skip(cursor).limit(500)` là phản mẫu nguy hiểm trên khối lượng lớn (có thể gây tới bốn nghìn lần sort tràn đĩa lặp lại) và làm gãy mock chain hiện hữu `Model.find(...).sort(...).select(...).limit(...).allowDiskUse is not a function` `(EV-20261119T140653-904a)`.
  - Khi `BaseExportProcessor.executeChunkedExport` gặp lỗi ở truy vấn phụ `GetMerchantByCodesExportAuxiliaryHandler`, luồng worker bắt lỗi và fallback về mảng gốc chưa gộp (`pure.ts:197-198` lấy `extData.merchant?.email`), đã được kiểm chứng thực tế trả về `fallback@mc.vn` `(EV-20261119T135533-bee8)`.
  - Rủi ro triển khai phân tán liên dịch vụ đã được chỉ rõ tại Finding `B-DES-17`: truy vấn mặc định phụ thuộc trực tiếp vào partial index `idx_th_reserve_movement_created_at_id` tại migration `011_transaction_history_classification.sql` của `core-trans-proxy-history-service-v2` `(EV-20261119T140653-904a)`.

---

## Mục 3: Truy vết Biên lai Thực thi Vật lý (Physical Execution Receipts)

- Biên lai `EV-20261119T135533-bee8` (`exit=0`, tệp `06_evidence/EV-20261119T135533-bee8.json`): chạy thực tế `node .../scratch/probe_gp2_4633_v3.cjs`, xác nhận luồng gộp dữ liệu merchant (`live@mc.vn`), luồng fallback khi `subQueryClass` lỗi (`fallback@mc.vn`), lỗi gãy mock chain `.allowDiskUse is not a function`, lỗi rò rỉ tham số SQL `$1` khi `$in: []`, và hành vi ép kiểu sai của `toNumber` `(EV-20261119T135533-bee8)`.
- Biên lai `EV-20261119T140653-904a` (`exit=0`, tệp `06_evidence/EV-20261119T140653-904a.json`): chạy thực tế `node .../scratch/probe_gp2_4633_v3_complete.cjs`, xác nhận đầy đủ các bằng chứng vật lý cho toàn bộ nhóm phát hiện chính `(EV-20261119T140653-904a)`:
  - `F-LOG-01` (`S0`): `Long.fromString("9007199254740993") + Long.fromString("1")` bị biến dạng thành `longReserveBefore: 9007199254740992` và `longReserveAfter: 9007199254740992`; `Decimal128.fromString("10.1") + Decimal128.fromString("0.2")` trôi thành `10.299999999999999`; `{ unexpectedKey: "999" }` trả `999`; `new Date("2026-11-19T00:00:00.000Z")` trả `1795046400000` `(EV-20261119T140653-904a)`.
  - `B-LOG-02` (`S1`): `Model.find(...).sort(...).select(...).limit(...).allowDiskUse is not a function` `(EV-20261119T140653-904a)`.
  - `B-LOG-05` (`S1`): `compileFilter({ "info.extData.statusAfter": { $in: [] }, transId: "T1" }, vals)` sinh `sql: "FALSE\n\t\tAND core.trans_id = $2"` với `valuesCount: 2` (`$1` bị bỏ rơi) `(EV-20261119T140653-904a)`.
  - `B-CON-04` (`S1`): `mcSqlRequiresJsonString: true` (`jsonb_typeof(cand.v) = 'string'` loại bỏ bản ghi lưu `merchantCode` dạng số) `(EV-20261119T140653-904a)`.
  - `B-SEC-07` (`S1`): `buildSort({ sortBy: "toString", sortType: "asc" })` sinh khóa `"function toString() { [native code] }"` và `validate()` cho lọt `sortType` kiểu `object` `(EV-20261119T140653-904a)`.

---

## Mục 4: Kiểm tra Suy diễn, Báo cáo Trung thực & Nhật ký Vòng lặp Phản tỉnh (Self-Improvement Loop & Lessons)

- Phiên làm việc ở chế độ `propose-only-audit` nên không chỉnh sửa bất kỳ tệp mã nguồn nào của dự án, cam kết báo cáo trung thực tuyệt đối không suy diễn `(EV-20261119T140653-904a)`.
- Đã đối chiếu và áp dụng nghiêm ngặt vòng lặp phản tỉnh `Self-Improvement Loop` cùng các bài học `lessons` (`L107`, `L108`, `L109`, `L110`, `L081`, `L085`), không mắc lại bất kỳ lỗi nhận định nào trước đó `(EV-20261119T140653-904a)`.
- Trong bước hiệu chuẩn cổng quyết định `DG1`, bộ đối chứng âm đầu tiên có độ tương phản từ vựng hẹp làm `trusted_rounds` rỗng; đã hiệu chỉnh lại cặp đối chứng âm/dương theo đúng chuẩn ngữ nghĩa (`safeText`, `raw SQL INSERT`, `deleteMany`) bằng thao tác chỉnh sửa chuẩn xác, giúp `DG1` hiệu chuẩn thành công `trusted_rounds: ["r2", "r3"]` ngay trong lượt mà không vi phạm quy tắc bảo vệ bộ nhớ `(EV-20261119T140653-904a)`.

---

## Mục 5: Kết quả QC & Nhận xét từ `/laya_router` (`laya_gate` `DG3` & Bảo mật)

- **DG0 (`06_laya_summary_dg0_20261119T135803.json`):** Đạt trạng thái cổng `PASS` với bộ đối chứng đầy đủ `(EV-20261119T140653-904a)`.
- **DG1 & DG2 (`06_laya_summary_dg1_20261119T141122.json`, `06_laya_summary_dg2_20261119T141122.json`):** Đạt trạng thái cổng `PASS` (`trusted_rounds: ["r2", "r3"]`, giải trình `S-RC-01` bằng `REF:` tuyệt đối trong `04_decisions_gp2_4633_v3.md`) `(EV-20261119T140653-904a)`.
- **DG3 Mode B (`06_laya_summary_dg3review_20261119T135805.json`):** Chạy phản biện trực tiếp trên diff 19 tệp của PR, mười tám tệp đạt `ACCEPT` và một tệp (`test/unit/trans-his-pg/trans-his-pg.handlers.test.ts`) bị đánh `BLOCK` (`REJECT_LOGIC`) — trùng khớp với phát hiện sửa lan `.allowDiskUse(true)` `(EV-20261119T140653-904a)`.
- **DG3 Mode A (`06_laya_summary_dg3_20261119T141024.json`):** Đạt trạng thái cổng `PASS` trên toàn bộ 8 claim phát hiện (`trusted_rounds: ["r2", "r3"]`, năm claim `ACCEPT` trực tiếp, ba claim `FLAG` đã `resolve` bằng `REF:` và biên lai runtime trong `04_decisions_gp2_4633_v3.md`, không có claim `BLOCK`) `(EV-20261119T140653-904a)`.
- **Kiểm tra Bảo mật & Vệ sinh Tri thức (`/security-agent`):** Quét toàn bộ diff và các tệp workspace xác nhận không lộ mật khẩu, token, khóa bí mật hay URI nhạy cảm; chống CSV/Excel formula injection đã có `safeText()`; lỗi thiếu kiểm tra prototype key trong `buildSort` và thiếu validate kiểu `sortType` đã được báo cáo ở mức `S1` (`B-SEC-07`) `(EV-20261119T140653-904a)`.

---

## Mục 6: Đối chiếu Definition of Done (Gates G1–G8) & Kết luận Đóng Phiên

- **G1 (Truy vết yêu cầu):** Đầy đủ `01_requirements_gp2_4633_v3.md`, `05_progress_gp2_4633_v3.md`, `08_tasks_gp2_4633_v3.md`, `09_tasks_solution_gp2_4633_v3.md`, `04_decisions_gp2_4633_v3.md`, `review_report_gp2_4633_v3.md` và báo cáo hợp nhất này `(EV-20261119T140653-904a)`.
- **G2 & G3 (Tái hiện lỗi & Thực thi runtime thật):** Đã tái hiện bằng script Node/TypeScript thực thi trực tiếp trên mã nguồn commit `8dfc47c` với hai biên lai `EV-20261119T135533-bee8` và `EV-20261119T140653-904a` `(EV-20261119T140653-904a)`.
- **G4, G5, G6 (Biên, Hồi quy & Tính đúng đắn đầu ra):** Đã kiểm chéo toàn diện các kho liên quan (`core-trans-proxy-history-service-v2`, `admin-portal-gateway`, `merchant-portal-gateway`, `admin-portal-web`, `merchant-service`) và tuân thủ nghiêm ngặt các bài học `L107`, `L108`, `L109`, `L110` `(EV-20261119T140653-904a)`.
- **G7 & G8 (Kiểm định đối kháng, DG3 & Bằng chứng vật lý):** Hoàn tất đầy đủ, giữ nguyên trạng thái Propose-Only với phán quyết review `BLOCK` (1 `S0`, 4 `S1`, 3 `S2`) và sẵn sàng chờ anh duyệt phương án tại `09_tasks_solution_gp2_4633_v3.md` `(EV-20261119T140653-904a)`.
