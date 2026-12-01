# Báo Cáo Audit Vòng 2 — Thẩm Định Bản Cập Nhật CPQR `(2).docx` (13:26) & `doc-cpqr.ini` (11:59)

- **Ngày audit:** 2026-12-01
- **Chế độ:** `audit-propose-only` (Chỉ đọc & đối chiếu, không sửa file `.docx` hay `doc-cpqr.ini`)
- **Chuỗi phiên bản đối chiếu (biên lai `EV-20261201T084931-5a2d`, `EV-20261201T084940-7c9c`):**
  1. `30-11 09:55`: `Tai-lieu-tich-hop-thanh-toan-CPQR-goopay.docx` -> [`source_doc_cpqr_0955.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_0955.md)
  2. `30-11 11:45`: `Tai-lieu-tich-hop-thanh-toan-CPQR-goopay (1).docx` -> [`source_doc_cpqr_1145.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1145.md)
  3. `30-11 11:59`: Bản review [`doc-cpqr.ini`](file:///Users/trainguyen/Documents/review/doc-cpqr.ini) (nhận xét bản `11:45`)
  4. `30-11 13:26`: `Tai-lieu-tich-hop-thanh-toan-CPQR-goopay (2).docx` (bản mới nhất) -> [`source_doc_cpqr_1326.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md)

---

## 1. Phản Biện Từng Dòng Update / Đối Chiếu Từng Task (Executive Summary)

- **Thẩm định [`doc-cpqr.ini`](file:///Users/trainguyen/Documents/review/doc-cpqr.ini) (11:59) đối chiếu bản `11:45`:** **Chính xác hoàn toàn** (chỉ có 2 lỗi trình bày nhỏ: nhảy số tiêu đề `## 1.` sang `## 3.` thiếu `## 2.`, và đóng backtick lệch ở dòng 33).
- **Thẩm định bản mới nhất `(2).docx` (13:26) đối chiếu `doc-cpqr.ini` (11:59) (`EV-20261201T084931-5a2d`, `EV-20261201T084940-7c9c`):**
  - Tác giả đã xử lý tốt **5 trên 6 hạng mục chính** từ `doc-cpqr.ini` (xóa trường ma `reasonCode, reasonMessage` ở Query, bỏ chữ `(v1.1)`, tách rõ ngoại lệ đơn `0đ` ở Mục 3 & Bảng Mục 4, thêm cảnh báo bất biến `reason` ở Mục 2.4, thêm tip Java `Jackson` vs `Gson` và chỉnh mã `114` ở Mục 2.3).
  - **Phát hiện 01 lỗi Regression mới & 01 thay đổi ngược hành vi kỹ thuật CẦN CHECK BE ngay:**
    1. **Regression mới (P1 — "Trường ma" mới ở `Cancel-or-Refund`):** Dòng 131 (`source_doc_cpqr_1326.md:131`) viết `Charge/Cancel: partnerTransactionId, reasonCode, reasonMessage`, nhưng bảng Response của `Cancel-or-Refund` (`:333-341`) **không có trường `partnerTransactionId`** (chỉ có ở Request optional).
    2. **Đổi ngược hành vi `NOT_FOUND` (P1 — CẦN CHECK BE):** Bản `11:45` (`:409`) ghi `amount` và `transactionTime` trả `0`, còn bản `13:26` (`:410`) đổi thành **số tiền của lệnh `Cancel-or-Refund`** và **epoch giây thời điểm GooPay nhận lệnh** — cần kiểm chứng lại với code BE `/api/v1/cpqr/query`.
  - **Còn 02 điểm vá chưa triệt để từ `doc-cpqr.ini` và 04 điểm từ vòng 1 vẫn chưa được sửa** (nổi bật nhất: lặp 3 header ở công thức `GP-SIGN` dòng 78 vs dòng 206, xung đột `PROCESSING` vs `114` dòng 348 vs dòng 452, Mục 1.5 quên cập nhật danh sách bàn giao).

---

## 2. Chống Suy Diễn Smoke Test / Mockup / Hallucination & Đối Chiếu Vật Lý Từng Mục (`doc-cpqr.ini` 11:59 vs `(2).docx` 13:26)

- **Nguyên tắc chống suy diễn:** Không có mã nguồn CPQR trên máy local (biên lai `EV-20261130T103039-1b8c`), nên mọi đánh giá căn cứ 100% trên bản trích xuất nguyên văn của 3 file `.docx` thật (`09:55`, `11:45`, `13:26`) và `doc-cpqr.ini` (`11:59`). Điểm đổi ngược hành vi `NOT_FOUND` (`0` ở `11:45` -> giá trị lệnh Cancel ở `13:26`) được gắn cờ đỏ bắt buộc đối chiếu code BE `/api/v1/cpqr/query`, không tự suy diễn.

| Hạng mục trong `doc-cpqr.ini` (11:59) | Trạng thái trên `(2).docx` (13:26) | Bằng chứng (`file:line` & `EV-`) | Chi tiết thẩm định |
| :--- | :--- | :--- | :--- |
| **1.1 Trường ma `reasonCode/reasonMessage` ở Query & câu sai `NOT_FOUND`** | **ĐÃ VÁ (PHÁT SINH REGRESSION MỚI + ĐỔI NGƯỢC `0`)** | [`source_doc_cpqr_1145.md:409`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1145.md#L409) vs [`source_doc_cpqr_1326.md:131,333-341,410`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L131) (`EV-20261201T084931-5a2d`, `EV-20261201T084940-7c9c`) | Query đã xóa trường ma và bỏ câu *"các trường còn lại trả về null"*. **Tuy nhiên:** (a) Dòng 131 viết `Charge/Cancel: partnerTransactionId...` tạo **trường ma mới `partnerTransactionId` cho Response `Cancel-or-Refund`** (`:333-341` không có trường này, cũng không có `currency`/`transactionStatus`), kèm từ nội bộ *"các trường con trỏ"*; (b) `amount`/`transactionTime` khi `NOT_FOUND` đổi ngược từ `0` sang giá trị lệnh Cancel — cần check BE. |
| **1.2 Lệch version `v1.0` vs `(v1.1)` & đặt nhầm chỗ ở Mục 1.8** | **VÁ MỘT PHẦN** | [`source_doc_cpqr_1326.md:5,127-135`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L127-L135) (`EV-20261201T084931-5a2d`) | Đã xóa `(v1.1)` đổi thành `Lưu ý kỹ thuật khi tích hợp:` (`:127`). Nhưng toàn bộ 7 ý tổng hợp (HTTP 417, QR, Nullability, Sample lỗi, `orderId`, polling, Rate Limit, refund window) vẫn bị kẹp giữa Mục 1.8 và code mẫu `verifyResponseData`. |
| **3.1 Sót đơn `0đ` ở Mục 3 ý 2 & dấu `/` ở Bảng Mục 4** | **ĐÃ VÁ (CÒN SÓT NHẸ Ở MỤC 1.8 & BẢNG CHARGE)** | [`source_doc_cpqr_1326.md:126,205,447,472-474,480-481`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L447) (`EV-20261201T084940-7c9c`) | Mục 3 ý 2 (`:447`) và Bảng Mục 4 (`:472-474`) đã sửa rất chuẩn. Tuy nhiên Mục 1.8 (`:126`) vẫn viết `(riêng đơn 0đ: dùng Query vì không hủy được)` thiếu vế *"gọi lại Charge cùng orderId"* và còn ghép chung `Charge và Cancel-or-Refund`; Mục 2.3 (`:205`) và bảng Trạng thái Charge (`:480-481`) chưa nhắc ngoại lệ đơn `0đ`. |
| **3.2 Cảnh báo bất biến `reason` tại Mục 2.4** | **ĐÃ VÁ ĐẠT** | [`source_doc_cpqr_1326.md:330`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L330) (`EV-20261201T084931-5a2d`) | Đã ghi rõ ngay trong bảng Request Mục 2.4: phải giữ nguyên `reason` lần đầu, đổi sẽ bị từ chối với mã `19`. |
| **3.3 Tip Java (`Jackson` vs `Gson`) & đồng bộ mã `114`** | **ĐÃ VÁ ĐẠT** | [`source_doc_cpqr_1326.md:128,239`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L128) (`EV-20261201T084931-5a2d`) | Đã thêm ghi chú Java `Jackson ObjectMapper/JsonNode` tránh `Gson.fromJson(raw, Map.class)` (`:128`) và đồng bộ mã `114` ở Mục 2.3 (`:239`). |
| **3.4 Thông số vận hành (Mục 1.5 & 2.4)** | **VÁ MỘT PHẦN** | [`source_doc_cpqr_1326.md:49-56,134,455`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L49-L56) (`EV-20261201T084931-5a2d`) | Đã thêm câu về polling `2–5 giây`, Rate Limit `429`, refund window và thời gian Query vào dòng `:134` (kẹp ở Mục 1.8), nhưng **Mục 1.5 (`:49-56`) vẫn chỉ có 5 mục bàn giao cũ**, chưa liệt kê các thông số vận hành sẽ cấp cho đối tác. |

---

## 3. Kiểm Tra Concurrency / Timeout-Heartbeat / Data Continuity & Các Điểm Tồn Đọng Từ Vòng 1 Trong `(2).docx` (13:26)

- **Kiểm tra Concurrency / Timeout / Data Continuity trên đặc tả:** Xung đột đồng thời (`114` vs `PROCESSING`) ở Mục 2.4 (`:348`) vs Mục 3 (`:452`), tính liên tục dữ liệu đối soát khi `NOT_FOUND` (đổi ngược `amount`/`transactionTime` giữa `11:45` và `13:26`), và chu kỳ polling khi `PROCESSING` (`:134`) chưa có mốc dừng tối đa đều được liệt kê cụ thể bên dưới:

1. **`P1` — Công thức `GP-SIGN` lặp 3 header đầu ([`:78-79`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L78-L79) vs [`:161, :206, :321, :396`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L206), `EV-20261201T084931-5a2d`):** Dòng 78 vẫn nối `GP-MERCHANT-CODE + GP-API-KEY + GP-TIMESTAMP + <các trường ở dòng "Chuỗi ký GP-SIGN">` trong khi cả 4 dòng ở Mục 2 đều đã mở đầu bằng 3 header đó.
2. **`P1` — Xung đột `PROCESSING` vs `114` khi đụng khóa đồng thời ([`:348`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L348) vs [`:452`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L452), `EV-20261201T084931-5a2d`):** Mục 2.4 ghi `Cancel-or-Refund` chạm `Charge` đang chạy trả `PROCESSING`, còn Mục 3 ý 7 ghi chung request trùng thời điểm bị từ chối với `114`; bảng lỗi Mục 2.4 (`:350-354`) vẫn chưa chốt mã cho kịch bản 2 `Cancel-or-Refund` song song.
3. **`P2` — Thiếu JSON Sample cho `401 ERR_AUTH` và `422 VALIDATION_ERROR`:** Mới có 1 ví dụ cho `1602 (HTTP 417)` ở dòng `:132`; chưa minh họa định dạng `code`/`data` của `401` và `422`.
4. **`P2` — Nhóm điểm nhỏ còn sót:** Mâu thuẫn retry `Resolve` (`:39` không thanh toán vs `:472-474` thử lại), Mục 3 ý 3 (`:448`) xếp `101` vào nhóm tạo lệnh mới & thiếu `3001`, Mục 2.4 (`:328`) chưa chốt hành vi khi gửi sai `partnerTransactionId`, và Mục 1.7 Bước 1 (`:72-75`) chưa nhắc quy tắc khớp tuyệt đối tập key optional (`null` vs omit) trên wire JSON cho Request `bodySign`.

---

## 4. Kiểm Tra Suy Diễn & Báo Cáo Láo — Kết Quả Decision Gate (`DG1` & `DG3`) & Biên Lai Xác Thực

- **Biên lai vật lý (`tooling/evidence_run.py`):**
  - `EV-20261201T084931-5a2d` (`exit=0`): chứng minh nguyên văn dòng 131 (`Charge/Cancel: partnerTransactionId`), Mục 1.5 chỉ 5 mục, dòng 78 vs 206 lặp 3 header, dòng 348 vs 452 xung đột `PROCESSING`/`114`, và nhảy số tiêu đề `## 1.` -> `## 3.` trong `doc-cpqr.ini`.
  - `EV-20261201T084940-7c9c` (`exit=0`): chứng minh nguyên văn sự đổi ngược `NOT_FOUND` giữa `11:45` (`0`) và `13:26` (giá trị lệnh Cancel), bảng Response Cancel 7 trường không có `partnerTransactionId`, và dòng 126 thiếu vế gọi lại `Charge` cho đơn `0đ`.
  - `EV-20261201T085155-0712` (`exit=0`): chứng minh cả `DG1` và `DG3` đạt `"gate": "PASS"`.
- **Decision Gate (`laya_gate.py`, biên lai `EV-20261201T085155-0712`):**
  - `DG1` ([`06_laya_summary_dg1_20261201T085055.json`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/06_laya_summary_dg1_20261201T085055.json)): `trusted_rounds: ["r2", "r3"]` -> **`PASS`** (`EV-20261201T085155-0712`).
  - `DG3` ([`06_laya_summary_dg3_20261201T085142.json`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/06_laya_summary_dg3_20261201T085142.json), VegaML `:8222`): `trusted_rounds: ["r2"]` -> **`PASS`** (`EV-20261201T085155-0712`).

---

## 5. Vòng Lặp Phản Tỉnh & Khắc Phục (Self-Improvement Loop) & Đề Xuất

- **Rà soát bài học (`lessons/INDEX.md`, 126 bài):**
  - Tuân thủ **L074 (Zero Guessing)** và **Rule #0**: không đoán nội dung cập nhật mà kiểm tra trực tiếp 3 bản `.docx` thực tế trên máy (`09:55`, `11:45`, `13:26`) cùng `doc-cpqr.ini` (`11:59`).
  - Áp dụng **L004** (biên lai `EV-20261201T085155-0712`): sau khi tách claim đơn ý và sửa đúng số dòng `127-128`, vòng kiểm định `DG3` trên VegaML `:8222` đạt `PASS`.
  - Tuân thủ **G1/G2 (Propose-Only)** và **Rule #20**: không sửa `doc-cpqr.ini` hay file `.docx`, đã mask email trong mọi snapshot lưu tại `agent/memory/`.
- **Đề xuất hành động duy nhất:** Chi tiết câu chữ vá bản sạch tại [`09_tasks_solution_cpqr_r2.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/09_tasks_solution_cpqr_r2.md). Chờ lệnh `APPROVE` nếu User muốn em viết lại [`doc-cpqr.ini`](file:///Users/trainguyen/Documents/review/doc-cpqr.ini) thành bản feedback vòng 2 gửi tác giả tài liệu.
