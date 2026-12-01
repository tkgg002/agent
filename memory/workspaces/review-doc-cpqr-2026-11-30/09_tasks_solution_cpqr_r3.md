# Đề Xuất Hoàn Thiện Bản Cập Nhật CPQR 01-12-2026 (`cpqr_r3`) — Propose-Only

- **Workspace:** `review-doc-cpqr-2026-11-30` (Suffix: `cpqr_r3`)
- **Bản kiểm toán:** [`source_doc_cpqr_20261201.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_20261201.md) (bản mới 01-12-2026)

## Phương Án Duy Nhất (Vá Nhanh Trước Khi Gửi Đối Tác)

Bản cập nhật ngày 01-12-2026 đã xử lý sạch lỗi "trường ma" `partnerTransactionId` ở `Cancel-or-Refund` (`:131`) và đồng bộ vế gọi lại `Charge` cho đơn `0đ` ở Mục 1.8 (`:126`). Chỉ cần vá thêm đúng 3 điểm ngắn sau để đạt bản sạch hoàn chỉnh:

1. **Bổ sung quy tắc ngưỡng tối thiểu `AMOUNT_BELOW_MINIMUM` ngay tại Mục 2.3 (`:203`):** Thêm 1 câu cạnh đoạn `TRANSFER_AMOUNT_EXCEEDED`: *"Số tiền thanh toán tối thiểu (áp dụng khi `amount > 0`, ngoại trừ đơn hàng 0đ) do GooPay cấu hình theo merchant (mặc định 2.000đ); thấp hơn mức tối thiểu → `code = 1`, `transactionStatus = FAILED`, `reasonCode = AMOUNT_BELOW_MINIMUM`."* — tránh bẫy khoảng `1đ–1.999đ` khi áp mã giảm giá.
2. **Vá 02 lỗi P1 còn sót từ vòng 1:**
   - **Mục 1.7 (`:78-79`):** Sửa công thức `[pre-sign data]` để không lặp 3 header `GP-MERCHANT-CODE + GP-API-KEY + GP-TIMESTAMP` vốn đã có sẵn trong dòng `"Chuỗi ký GP-SIGN"` của cả 4 API (`:161, :206, :321, :396`).
   - **Mục 2.4 (`:348`) vs Mục 3 (`:452`):** Làm rõ `Cancel-or-Refund` chạm `Charge` đang xử lý trả `PROCESSING` (`:348`), còn `114` (`:452`) áp dụng cho request trùng loại cùng `orderId` đang chạy song song (hoặc chốt theo code BE).
3. **Xác nhận BE & hoàn thiện nhẹ (P2):** Xác nhận code BE `/api/v1/cpqr/query` khi `NOT_FOUND` đúng là trả `amount` & `transactionTime` của lệnh `Cancel-or-Refund` (khác bản `11:45` từng ghi `0`); bổ sung danh sách bàn giao ở Mục 1.5 (`:49-55`: hạn mức tối thiểu/tối đa, Rate Limit, thời hạn hủy/hoàn, thời gian truy vấn Query) và thêm JSON Sample cho `401`/`422`.
