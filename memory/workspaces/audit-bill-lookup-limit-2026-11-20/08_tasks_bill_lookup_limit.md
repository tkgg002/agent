# 08. Tasks — `bill_lookup_limit` (Propose-Only Audit)

## T1. S2 Investigate & Runtime Verification
- **Mô tả + Context:** Kiểm tra toàn bộ đường gọi `DEFAULT_BILL_LOOKUP_LIMIT = 1000` tại `domain/handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler.ts:7,20-34`, `domain/queries/payment-bill/GetPaymentBillExportAuxiliaryQuery.ts:5-17`, `logics/export/trans-his/partner-collection-trans-export.pure.ts:12,121-152`, đối chiếu với `logics/export/trans-his/partner-disbursement-trans-export.pure.ts:57-61,189-214`, `logics/processors/BaseExportProcessor.ts:208-275`, và `models/payment-bill/payment-bill.model.ts:24,65`.
- **Logs/Test:** Viết probe đọc-chỉ trong `scratch/` chạy qua `evidence_run.py` trên Mongoose + `MongoMemoryServer` của `centralized-export-service` để chứng minh vật lý: (1) mất dữ liệu thầm lặng khi có >1000 đơn lịch sử khớp chuỗi con `merchantTransId`; (2) `Bill.find({ _id: { $in: billIds } })` ném `CastError` làm rớt cả lô 500 dòng nếu `billIds` lọt chuỗi không phải số như `"x1"` trên `PaymentBillModel` thật (`_id: Number`).
- **Definition of Done:** Có biên lai `EV-...` xác thực 100% các phát hiện `VERIFIED`.

## T2. S2.5 Pre-Plan Critique (DG0) & S3 Single Optimal Solution (`09_tasks_solution`)
- **Mô tả + Context:** Chạy `laya_gate.py run --stage dg0`; thiết kế giải pháp tối ưu duy nhất theo triết lý streaming `chunkSize: 500` (Lesson `L109`) tại `09_tasks_solution_bill_lookup_limit.md` kèm Code Demo trên khung chat.
- **Logs/Test:** Chạy `laya_gate.py run --stage dg1` (gộp `S-*` + `D-*`) và `dg3` (Mode A + Mode B `review`).
- **Definition of Done:** `dg0`, `dg1`, `dg3` PASS; hoàn tất `audit_report_bill_lookup_limit.md` và `verify_governance.py --workspace audit-bill-lookup-limit-2026-11-20 --suffix bill_lookup_limit` đạt `PASSED`; dừng chờ User `APPROVE`.
