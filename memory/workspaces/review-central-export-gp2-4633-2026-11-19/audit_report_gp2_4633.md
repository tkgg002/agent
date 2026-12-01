# Audit Report (Tier T2 Consolidated) — `gp2_4633`

- **Workspace:** `review-central-export-gp2-4633-2026-11-19`
- **Repository:** `/Users/trainguyen/Documents/work/centralized-export-service`
- **Target Diff:** `origin/develop` (`10dfef8`) $\leftarrow$ `origin/feat/GP2-4633` (`b4ec926` / `7d9bcf1`)
- **Mode:** `propose-only-audit` (Không sửa source code dự án, không `git push`)
- **Final Verdict:** **`BLOCK`** (`S0 = 2`, `S1 = 1`, `S2 = 2`, `S3 = 0`) — biên lai kiểm chứng `EV-20261119T100227-4e3b`

---

## Mục 1: Phản biện từng dòng update / git diff & từng task (Line-by-Line Critique)

Đối chiếu từng dòng trên toàn bộ 14 tệp thay đổi của tính năng `GP2-4633` (`863 insertions(+), 1 deletion(-)` từ merge-base `3eef807`) và kết quả `git merge-tree` đối với `origin/develop` (`10dfef8`, đối chiếu cùng biên lai `EV-20261119T100227-4e3b`):
- `logics/export/trans-his/partner-user-reserve.export.ts` (`27` dòng): dòng 23 ghi cứng `return ["TransHisModel", "MerchantModel"]` thay vì `[...transHisModelNames(), "MerchantModel"]`.
- `domain/handlers/trans-his/GetAllPartnerUserReserveExportHandler.ts` (`78` dòng) & `domain/QueryHandlerFactory.ts` (`165` dòng): tạo handler riêng đọc thẳng MongoDB `TransHisModel`, phân trang `.skip(cursor)` thiếu tie-breaker `_id`, gộp truy vấn `MerchantModel` ngay trong handler thay vì tách qua `subQueryClass` của `BaseExportProcessor`.
- `logics/export/trans-his/partner-user-reserve-export.pure.ts` (`150` dòng): dòng 21 `isEmptyValue` thiếu `.trim()`; dòng 34 `params.status.split(",")` thiếu `.trim()` làm rơi kết quả khi ghép với `statusAfter`; dòng 63 `safeText` thiếu `\n`; dòng 67–72 `toNumber("   ")` trả về `0`; dòng 92–120 bỏ trống `chunkSize: 500`.
- `data-transfers/params/trans-his/partner-user-reserve-export.params.ts` (`60` dòng): dòng 23 `ExceedDateRangeValidator` thiếu `dateDiff >= 0`.
- Lịch sử nhánh `feat/GP2-4633`: chứa commit `b4ec926` (`Merge branch 'testing-1.10.0' into feat/GP2-4633`) và đang xung đột merge trên 4 tệp với `origin/develop` (`10dfef8`).
- Trạng thái repo `/Users/trainguyen/Documents/work/centralized-export-service`: `git status -s` sạch hoàn toàn.

---

## Mục 2: Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật

Kịch bản probe runtime (`EV-20261119T100227-4e3b`) chạy trực tiếp trên mã nguồn snapshot `origin/feat/GP2-4633` (transpile bằng `typescript` của repo, tái hiện từng lỗi trên class `PartnerUserReserveExport`, `PartnerUserReserveExportPure`, và `trans-his-pg.query.ts`):
- **Biên lai vật lý:** `EV-20261119T100227-4e3b` (`exit=0`)
- **Output (`EV-20261119T100227-4e3b`):**
  `PROBE_GP2_4633_REPRO_OK {"prereqErrorOnPgOnly":"Model Check Failed: Missing required models [TransHisModel]. Available models: [TransHisPgModel, MerchantModel]","pgUnsupportedKeyError":"trans-his postgres export: unsupported filter key \"info.extData.reserveId\"","invertedDateAccepted":true,"spacedStatusWithStatusAfter":[],"blankReserveIdFilter":"","blankBalanceToNumber":0,"lfFormulaUnescaped":true}`
- Không suy diễn từ test in-memory của nhánh (`partner-user-reserve-export.integration.test.ts` chỉ dựng `MongoMemoryServer` cho `TransHisModel`, không hề test với `TransHisPgModel` hay chế độ `TRANS_HIS_EXPORT_SOURCE=postgres`).

---

## Mục 3: Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity

- **Đứt gãy tính liên tục phân trang (`Data Continuity`):** Trong `GetAllPartnerUserReserveExportHandler.ts:31-34`, truy vấn `TransHis.find(filter).sort(sort).select(SELECT_FIELDS).limit(limit).skip(cursor)` không gắn tie-breaker `_id` vào `sort`. Khi nhiều biến động khoản đảm bảo có cùng `createdAt` (hoặc sort theo `status`/`value`), thứ tự tài liệu giữa các lần gọi `skip` không tất định, dẫn tới lặp dòng hoặc bỏ sót dòng giữa các chunk; đồng thời `skip` ở trang sâu làm tăng độ trễ luỹ tiến.
- **Chuẩn hoá theo kiến trúc streaming `chunkSize: 500` (`L109`):** Phương án tại `09_tasks_solution_gp2_4633.md` chuyển truy vấn chính sang `GetAllTransHisExportQuery` (sử dụng keyset pagination `(sort_val, core.id)` của `TransHisPgModel`) kết hợp `chunkSize: 500` và `subQueryClass: GetListMerchantByCodesQuery` + `mergeData`, đảm bảo bộ nhớ giới hạn và không lặp/sót dòng (`EV-20261119T100227-4e3b`).

---

## Mục 4: Kiểm tra suy diễn & báo cáo láo (Anti-Speculation & Honesty Check)

- Mọi phát hiện từ `F-01` tới `F-05` đều gắn `REF: path:line` vật lý, đối chiếu chéo với `core-trans-proxy-history-service-v2` (`af7d093`) và `admin-portal-gateway` (`ed784b9b`), kèm biên lai tái hiện thực tế `EV-20261119T100227-4e3b`.
- Không bắt lỗi giả về việc mask `sender.phone` / `sender.fullName` sau khi đã kiểm chứng trực tiếp commit `af7d093` bên `core-trans-proxy-history-service-v2` xác nhận API màn hình UC04 trả nguyên trường này theo thiết kế nghiệp vụ.
- Không có secret/PII ghi thô trong bộ nhớ workspace.

---

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons Check)

- Giữ nghiêm chế độ `propose-only-audit` (không sửa code dự án khi chưa có `APPROVE`), không vi phạm bất kỳ bài học nào trong `lessons/INDEX.md`.
- Áp dụng trực tiếp các bài học:
  - **`L107`:** Đặt trọng tâm vào nguồn `postgres` sau cutover một chiều `TRANS_HIS_EXPORT_SOURCE` — chính nhờ ràng buộc này đã phát hiện ngay lỗi `S0` đọc nhầm MongoDB `TransHisModel` của `feat/GP2-4633` (`EV-20261119T100227-4e3b`).
  - **`L108` & `L109`:** Thiết kế giải pháp giữ chuẩn streaming `chunkSize: 500` + `subQueryClass` + `mergeData`, không dùng trần pre-filter và không để rơi về `CHUNK_SIZE = 5000` với `skip`.

---

## Mục 6: Kết quả QC & nhận xét từ `/laya_router` (DG3)

Kết quả kiểm định Neural Decision Engine (`http://127.0.0.1:8200/v1/predict`, 0 LLM token, đối chiếu cùng bằng chứng runtime `EV-20261119T100227-4e3b`):
- **Cổng `DG0` (`EV-20261119T100227-4e3b`):** `06_laya_summary_dg0_20261119T100240.json` (`C-REQ-01` ACCEPT, `C-REALITY-01` ACCEPT, `C-CONTRA-01` resolved kèm `REF:` tại `04_decisions_gp2_4633.md`, trạng thái `PASS`).
- **Cổng `DG1` & `DG2` (`EV-20261119T100227-4e3b`):** `06_laya_summary_dg1_20261119T100508.json` & `06_laya_summary_dg2_20261119T100508.json` đạt `PASS` ngay lượt đầu (`S-RC-01`, `S-FIX-01`, `D-EDGE-01` đều `ACCEPT`).
- **Cổng `DG3` Mode A (`EV-20261119T100227-4e3b`):** `06_laya_summary_dg3_20261119T100509.json` đạt `PASS` ngay lượt đầu (`A-BLOCK-01`, `A-LOGIC-01`, `A-SEC-01` đều `ACCEPT`).
- **Cổng `DG3` Mode B (`EV-20261119T100227-4e3b`):** `06_laya_summary_dg3review_20261119T100512.json` đồng thuận hoàn toàn với kết quả audit khi đánh dấu `BLOCK` đúng vào `GetAllPartnerUserReserveExportHandler.ts` (`REJECT_REDUNDANT`) và `partner-user-reserve-export.pure.ts` (`REJECT_LOGIC`).
- **Deliverables đồng bộ trong workspace:** `01_requirements_gp2_4633.md`, `04_decisions_gp2_4633.md`, `05_progress_gp2_4633.md`, `08_tasks_gp2_4633.md`, `09_tasks_solution_gp2_4633.md`, `review_report_gp2_4633.md`, `audit_report_gp2_4633.md`, `scope_gp2_4633.json`.
