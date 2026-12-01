---
tier: T2
mode: propose-only
suffix: cdc_transmute_dlq_recovery
---

# 01_requirements_cdc_transmute_dlq_recovery.md — Kiểm tra & Thiết kế Khắc phục Lỗi DLQ `CDC_TRANSMUTE` Không Tự Khôi Phục, Thiếu Lưu Thông Báo Lỗi DLQ & Log Tiến Trình Khôi Phục

## 1. Yêu cầu từ User
> "CDC_TRANSMUTE vừa rồi có DLQ nhưng không tự khôi phục. kiểm tra lại cho anh, và ko giữ thông báo dql lỗi, cũng như log tiến trình khôi phục ?"

Chia thành 3 trục kiểm tra & đề xuất khắc phục (Propose-Only cho đến khi User `APPROVE`):
1. **Trục 1 — `CDC_TRANSMUTE` có DLQ nhưng không tự khôi phục:**
   - Kiểm tra cả trạng thái **runtime thực tế** (NATS JetStream stream `CDC_TRANSMUTE` / DLQ, tiến trình đang chạy, log runtime, bảng DB `cdc_system.failed_sync_logs` / `activity_logs` / `transmute_jobs`...) và **mã nguồn thực tế** tại `centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`.
   - Tìm nguyên nhân gốc rễ (Root Cause) vì sao sự kiện DLQ của `CDC_TRANSMUTE` không được tự động khôi phục (cả góc độ hạ tầng/runtime đang chạy bản build nào, NATS advisory/poison-pill flow, `DLQWorker`, `transmute_poison_pill_dlq.go`, `DLQExecutor`, lịch retry, điều kiện query/status/stage...).
2. **Trục 2 — Không giữ thông báo lỗi DLQ:**
   - Kiểm tra xem khi phát sinh DLQ ở `CDC_TRANSMUTE` (và các trạm khác), thông báo lỗi DLQ hiện đang được phát / lưu / hiển thị ở đâu (`failed_sync_logs`, `activity_logs`, notification/alert service, UI `DataIntegrity` / `SystemHealthPanels` / `TransmuteSchedules`...), và vì sao thông báo lỗi DLQ bị mất hoặc không được lưu giữ lại để theo dõi.
3. **Trục 3 — Không có log tiến trình khôi phục:**
   - Kiểm tra toàn bộ đường ghi log tiến trình khôi phục DLQ (structured application log, bảng `activity_logs` / bảng lịch sử retry / UI timeline & trạng thái từng bước claim → replay → resolved/dead_letter).

## 2. Ràng buộc Kỹ thuật (Technical Constraints trích từ Boot S0 & Lessons)
- **Propose-Only (Rule #1, #13, G2):** Tuyệt đối KHÔNG sửa bất kỳ dòng source code nào cho tới khi trình bày **đúng 1 phương án tối ưu** + **Code Demo 1-1** qua Decision Gate (`DG0` + `DG1` + `DG2`) và nhận lệnh `APPROVE` tường minh từ User.
- **Bằng chứng Vật lý (Rule #0, #9):** Mọi kết luận phải gắn `file:line` thật hoặc output runtime thật (DB read-only, NATS/log/ps read-only). Phân biệt rõ `VERIFIED` và `HYPOTHESIS`.
- **Ràng buộc từ `L115` (DLQ Lease Claim, Dispatch Rollback, DDL Parity & OCC Replay Guard):**
  - Nhận việc khôi phục phải dùng atomic lease claim + gia hạn lease + tăng `retry_count` trong SQL.
  - Phải đối chiếu DDL vật lý (`migrations/schema/...`) trước khi đề xuất cột/nhãn mới.
  - Bảo toàn dấu thời gian gốc cho cổng OCC chống ghi đè cũ; xử lý nhánh rollback khi dispatch lỗi.
- **Ràng buộc từ `L095` (JetStream FIFO, AckWait vs InProgress & Poison Pill Guard):**
  - Không làm kẹt FIFO / `AckWait` khi xử lý `CDC_TRANSMUTE` poison pill và retry; tách rõ cơ chế NAK/Term vs DLQ routing.
- **Bảo mật & An toàn (Rule #15, #20):** Không ghi secret/password/URI có credential vào `agent/memory/`; chỉ đọc DB/runtime (read-only), không dừng tiến trình đang chạy, không `git push`.
