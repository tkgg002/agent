tier: T2
mode: propose-only-audit

# 01. Requirements — Audit `DEFAULT_BILL_LOOKUP_LIMIT = 1000` trong `GetPaymentBillExportAuxiliaryHandler.ts`

## 1. Mục tiêu (User Request)
- Kiểm tra toàn diện cơ chế `export const DEFAULT_BILL_LOOKUP_LIMIT = 1000;` trong `/Users/trainguyen/Documents/work/centralized-export-service/domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler.ts` cùng toàn bộ callers/consumers liên quan (`GetPaymentBillExportAuxiliaryQuery`, `PartnerCollectionTransExport`, `PartnerDisbursementTransExport`, `BaseExportProcessor`, `PaymentBillModel`).
- Đánh giá tính đúng đắn nghiệp vụ (data completeness), chi phí truy vấn MongoDB/PostgreSQL, sự đồng nhất với triết lý streaming `chunkSize: 500` của `centralized-export-service`, và đề xuất **1 giải pháp tối ưu duy nhất** kèm Code Demo (Propose-Only, chờ `APPROVE`).

## 2. Phạm vi Kiểm định
- **Repository chính:** `/Users/trainguyen/Documents/work/centralized-export-service` (`HEAD` trên `develop`: `10dfef8`)
- **Đối chiếu liên dịch vụ (Read-Only):**
  - `/Users/trainguyen/Documents/work/core-trans-proxy-history-service-v2` (`TransHisCollectionOpsLogic` trên `origin/feature/pnguyen/GP2-5069-ops-collection-trans`, migration `011`)
  - `/Users/trainguyen/Documents/work/payment-bill-service` (`getPaymentBillsOps`, `payment-bill.model.ts`)

## 3. Ràng buộc Thực thi (Technical Constraints từ `GEMINI.md` & Lessons)
- **TC-01 (G2 Propose-Only & Clean Working Tree):** Cấm sửa source code dự án khi chưa có `APPROVE` của anh; không `git push`.
- **TC-02 (Preserve Small-Chunk Streaming Over Capped Sync Pre-Filters — `L109`):** Tiến trình xuất tệp chạy nền đã có khung đọc phân trang cỡ lô nhỏ (`chunkSize: 500`) kết hợp truy vấn phụ theo khóa chính `_id` và hàm trộn `mergeData`; phản biện triệt để việc sao chép cơ chế tiền lọc áp trần `1000` từ list API đồng bộ gây mất dữ liệu và quét bảng `payment-bills`.
- **TC-03 (No Full-Table Scans on Large Databases — `L081`):** Không để truy vấn `$regex` không neo đầu (`unanchored`, `$options: "i"`) quét toàn bộ tập dữ liệu lịch sử bảng lớn `payment-bills`.
- **TC-04 (One-Way DB Migration Grounding — `L107`):** Nguồn `TRANS_HIS_EXPORT_SOURCE` của `centralized-export-service` đã cắt chuyển một chiều sang `postgres`; bám sát thực tế vận hành `TransHisPgModel` + `PaymentBillModel` (MongoDB).
- **TC-05 (Runtime Evidence & Decision Gates — `G3/G4/G7/G8`, `L047`, `L048`):** Chứng minh hành vi thực tế (truncation ở trần 1000, thứ tự trả về khi thiếu `.sort()`, Mongoose `_id: Number` cast safety trên `billIds`) bằng script probe độc lập qua `evidence_run.py` (`EV-...`), và chạy đầy đủ `laya_gate.py` (`dg0`, `dg1`, `dg3`) + `verify_governance.py`.
