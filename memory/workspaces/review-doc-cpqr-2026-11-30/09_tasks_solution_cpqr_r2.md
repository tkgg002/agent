# Đề Xuất Hoàn Thiện Bản CPQR Mới Nhất (`(2).docx` 13:26) — Propose-Only

- **Workspace:** `review-doc-cpqr-2026-11-30` (Suffix: `cpqr_r2`)
- **Chế độ:** `audit-propose-only` (Chờ User duyệt trước khi chỉnh sửa `doc-cpqr.ini` hay tài liệu)
- **Tài liệu nguồn mới nhất:** [`source_doc_cpqr_1326.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md) (trích từ `Tai-lieu-tich-hop-thanh-toan-CPQR-goopay (2).docx`, 30-11 13:26)

## Phương Án Duy Nhất (Chốt Bản Sạch Để Phát Hành Cho Đối Tác)

Gửi đúng 3 nhóm vá gọn cho tác giả tài liệu CPQR (và cập nhật `doc-cpqr.ini` nếu User `APPROVE`):

1. **Vá ngay 2 điểm mới phát sinh ở bản `13:26` (P1 — bắt buộc trước khi gửi đối tác):**
   - **Xóa "trường ma" `partnerTransactionId` khỏi `Cancel-or-Refund` ở Mục 1.8 ([`:131`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L131)):** Sửa `Charge/Cancel: partnerTransactionId, reasonCode, reasonMessage` thành `Charge: partnerTransactionId, reasonCode, reasonMessage; Cancel-or-Refund: reasonCode, reasonMessage` (vì Response của `Cancel-or-Refund` ở `:333-341` không có `partnerTransactionId`), đổi cụm `"các trường con trỏ"` thành `"các trường có thể null"`, và bổ sung cụm `"khi xuất hiện trong API tương ứng"` cho câu `amount, currency, transactionTime, transactionStatus luôn có giá trị`.
   - **Xác nhận với code BE `/api/v1/cpqr/query` giá trị `amount` & `transactionTime` khi `NOT_FOUND`:** Bản `11:45` (`:409`) ghi trả về `0`, bản `13:26` (`:410`) đổi thành giá trị của lệnh `Cancel-or-Refund` — bắt buộc đối chiếu code BE để chốt đúng 1 hành vi thật.

2. **Vá 2 lỗi kỹ thuật P1 từ vòng 1 vẫn còn tồn đọng trong bản `13:26`:**
   - **Sửa công thức `GP-SIGN` lặp 3 header ở Mục 1.7 ([`:78-79`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L78-L79)):** Đổi thành *"`[pre-sign data]` nối liền các trường theo đúng thứ tự ghi ở dòng 'Chuỗi ký GP-SIGN' của từng API (mục 2) — đã bao gồm 3 header ở đầu và `bodySign` ở cuối, không nối lặp lại."*
   - **Chốt xung đột `PROCESSING` vs `114` ([`:348`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L348) vs [`:452`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L452)):** Ghi rõ Mục 3 ý 7 áp dụng cho 2 request `Charge` (hoặc 2 `Cancel-or-Refund`) song song, còn `Cancel-or-Refund` đụng `Charge` đang chạy trả `code = 1, compensationStatus = PROCESSING` theo Mục 2.4 (hoặc ngược lại theo code BE).

3. **Hoàn thiện đồng bộ văn bản (P2 — dọn sạch bản cuối):**
   - Bổ sung 3 mục bàn giao vào **Mục 1.5** ([`:49-56`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L49-L56)): *Giới hạn tần suất (Rate Limit)*, *Thời hạn tối đa gọi Cancel-or-Refund sau Charge SUCCESS*, và *Thời gian hỗ trợ truy vấn Query*.
   - Đồng bộ câu chữ đơn `0đ` và `Cancel-or-Refund` ở **Mục 1.8** ([`:126`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md#L126)) theo đúng cấu trúc Bảng Mục 4 (`:472-474`); cân nhắc tách khối `Lưu ý kỹ thuật khi tích hợp` (`:126-134`) ra thành tiểu mục riêng thay vì kẹp trong Mục 1.8.
   - Bổ sung JSON Sample cho `401 ERR_AUTH` và `422 VALIDATION_ERROR`; làm rõ retry `Resolve` (`:39` vs `:472-474`), mã `101`/`3001` (`:448`), `partnerTransactionId` trong Cancel (`:328`), và quy tắc khớp key optional (`null` vs omit) cho Request `bodySign` (`:72-75`).
