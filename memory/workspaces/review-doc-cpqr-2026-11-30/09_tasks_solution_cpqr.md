# Đề Xuất Chỉnh Sửa `doc-cpqr.ini` (Propose-Only)

- **Workspace:** `review-doc-cpqr-2026-11-30`
- **Chế độ:** `audit-propose-only` (Chờ User `APPROVE` trước khi chỉnh sửa `/Users/trainguyen/Documents/review/doc-cpqr.ini`)
- **Báo cáo đối chiếu đầy đủ:** [`audit_report_cpqr.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/audit_report_cpqr.md)

## Phương Án Duy Nhất (Ánh Xạ 1-1 Theo Phát Hiện Audit)

Giữ nguyên cấu trúc 3 nhóm (Nhóm A / Nhóm B / Nhóm C) của [`doc-cpqr.ini`](file:///Users/trainguyen/Documents/review/doc-cpqr.ini) và áp dụng đúng 2 cụm tinh chỉnh sau:

1. **Hiệu đính 4 điểm chính xác hóa ngay trong các mục đang có:**
   - **`A5` ([`doc-cpqr.ini:11`](file:///Users/trainguyen/Documents/review/doc-cpqr.ini#L11)):** Đổi cụm `chuẩn định dạng PEM trao đổi (PKCS#8 hay PKCS#1)` thành `chuẩn định dạng PEM trao đổi public key (X.509/SPKI -----BEGIN PUBLIC KEY----- hay PKCS#1 -----BEGIN RSA PUBLIC KEY-----)` vì `PKCS#8` là chuẩn cho Private Key.
   - **`A3` ([`doc-cpqr.ini:9`](file:///Users/trainguyen/Documents/review/doc-cpqr.ini#L9)):** Bổ sung chi tiết Mục 2.4 cũng thiếu ghi chú `null` cho cả `reasonCode` (không chỉ `reasonMessage`), và chỉnh cột Hệ quả cho chính xác theo từng ngôn ngữ: Java (`FAIL_ON_NULL_FOR_PRIMITIVES`) / C# (`System.Text.Json`) ném exception, còn Go (`encoding/json`) âm thầm gán `0` gây lệch dữ liệu & fail verify `data.bodySign`.
   - **`A7` ([`doc-cpqr.ini:13-15`](file:///Users/trainguyen/Documents/review/doc-cpqr.ini#L13-L15)):** Xóa 2 dòng trống chèn thừa trước dấu `|` để hết vỡ bảng Markdown.
   - **Câu mở đầu Nhóm A, B, C ([`:3, :21, :40`](file:///Users/trainguyen/Documents/review/doc-cpqr.ini#L3)) & `C4` ([`:45`](file:///Users/trainguyen/Documents/review/doc-cpqr.ini#L45)):** Nếu bản review chưa đối chiếu trực tiếp source code BE CPQR, đổi ngữ điệu khẳng định tuyệt đối (*"đúng như code đang chạy / không cần sửa BE / đã cố định trong v1.0"*) thành *"cần đối chiếu xác nhận với BE/Ops trước khi chốt bản v1.1"*, và gắn nhãn phần CDC nội bộ ở `C4` là *khuyến nghị cần kiểm tra ở tầng hệ thống nội bộ*.

2. **Bổ sung 4 phát hiện bỏ sót trên Tài liệu CPQR v1.0:**
   - **`A8` (từ `M1` — Mục 1.7 & Mục 2.2–2.5):** Công thức `[pre-sign data]` ở Mục 1.7 lặp 3 header `GP-MERCHANT-CODE + GP-API-KEY + GP-TIMESTAMP` đã có sẵn trong dòng `"Chuỗi ký GP-SIGN"` của cả 4 API; thiếu quy định chữ hoa/thường (`lowercase` vs case-insensitive) cho chuỗi Hex 64 ký tự của `GP-SIGN`.
   - **`A4` mở rộng (từ `M2` — Mục 2.4 vs Mục 3 ý 7):** Bổ sung mâu thuẫn trực tiếp khi `Cancel-or-Refund` chạm `Charge` đang xử lý: Mục 2.4 dòng 386 ghi trả `code = 1, compensationStatus = PROCESSING`, còn Mục 3 ý 7 dòng 492 ghi chung request trùng thời điểm cùng `orderId` trả `114`.
   - **`B1` mở rộng (từ `M3` — Mục 1.7–1.8):** Bổ sung quy tắc khớp tuyệt đối key optional (`null` vs omit) trên wire JSON cho Request `bodySign`, chuẩn hóa thứ tự sort key sang ASCII/UTF-16, cảnh báo Python `json.dumps` / PHP `json_encode`, và bẫy **DTO tĩnh làm rớt trường mới** khi GooPay mở rộng response `data`.
   - **`A9` (từ `M4` — Mục 1.3 Bước 3, Mục 2.2–2.5, Mục 3 ý 3, Mục 4):** Mâu thuẫn retry `Resolve` khi timeout/lỗi (`không thanh toán` vs `API khác: thử lại`); cả 4 API thiếu liệt kê `1108`, `2` trong dòng `"Lỗi chung"`; Mục 3 ý 3 gộp `101` vào nhóm tạo lệnh mới và thiếu `3001`; Mục 2.4 chưa định nghĩa xử lý khi gửi `partnerTransactionId` không khớp.

*(Chưa thay đổi file gốc; chờ xác nhận `APPROVE` từ User nếu muốn áp dụng vào `doc-cpqr.ini`.)*
