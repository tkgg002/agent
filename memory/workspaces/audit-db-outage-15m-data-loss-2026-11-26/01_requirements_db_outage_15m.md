---
tier: T2
mode: audit-propose-only
suffix: db_outage_15m
---

# 01_requirements_db_outage_15m.md — Audit Khả Năng Chịu Lỗi Khi Database Chết 15 Phút & Chạy Lại Nhưng Kết Quả Thiếu Toàn Bộ

## 1. Yêu cầu từ User
> "database chết, và 15p sau chạy lại, kết quả thiếu toàn bộ."

Phạm vi kiểm định (`audit-propose-only`, **CẤM sửa source code** cho tới khi User xác nhận kịch bản cụ thể & `APPROVE` ở pha S3):
1. **Kiểm tra trạng thái runtime thực tế** (Docker containers, NATS JetStream streams/consumers, tiến trình worker/CMS đang chạy, bảng `cdc_system.failed_sync_logs`, `cdc_system.cdc_activity_log`, `cdc_system.transmute_jobs` — chỉ đọc, không thay đổi trạng thái hệ thống).
2. **Audit toàn bộ mã nguồn `data-hub` (`centralized-data-service`, `cdc-cms-service`)** theo đủ **4 mặt phẳng Database** (`System DB cdc_dw`, `Shadow DB`, `Master DB`, `Source DB`) và các đường dẫn đồng bộ chính (`Kafka -> Shadow`, `NATS CDC_EVENTS -> Shadow`, `NATS CDC_TRANSMUTE -> Master`, `DLQWorker` tự khôi phục, `Transmute` batch/cron/manual, `Snapshot`), chứng minh bằng `file:line` chính xác nguyên nhân gây **"database chết, 15 phút sau chạy lại, kết quả thiếu toàn bộ"**.
3. **Phân biệt rạch ròi `VERIFIED` và `HYPOTHESIS`**, liệt kê câu hỏi làm rõ (DB nào chết, luồng nào, môi trường nào) để khoanh vùng đúng trước khi lập phương án sửa ở S3.

## 2. Ràng buộc Kỹ thuật (Technical Constraints trích từ Boot S0 & Lessons)
- **Propose-Only (Rule #1, #13, G2):** Tuyệt đối KHÔNG sửa source code trong phiên Audit này.
- **Bằng chứng Vật lý (Rule #0, #9):** Mọi kết luận phải gắn `file:line` thật hoặc output runtime thật.
- **Ràng buộc từ `L096` (JetStream FIFO, `AckWait` vs `InProgress` & Poison Pill Guard):** Đối chiếu `MaxDeliver`, `EvacuateAtDeliver`, `NakWithDelay`, `WorkQueuePolicy` khi DB sập dài hơn chu kỳ redelivery.
- **Ràng buộc từ `L097` (Kafka End-to-End Watermark & Verify-Before-Commit):** Kiểm tra rò rỉ commit offset tích lũy (Cumulative Commit Leak) giữa `KafkaConsumer.Start` và `BatchBuffer.watermarkTracker`, cũng như hiện tượng trôi con trỏ đọc trong RAM của `kafka.Reader`.
- **Ràng buộc từ `L118` (Fail-Safe Queue Evacuation, Single Alert Owner & Batched Recovery Logging):** Kiểm tra giới hạn của cơ chế sơ tán Write-Before-Ack khi chính System DB (`failed_sync_logs`) chết quá cửa sổ `MaxDeliver` (`EvacuateAtDeliver=5`, `MaxDeliver=8`).
- **Bảo mật & An toàn (Rule #15, #20):** Tuyệt đối KHÔNG ghi thô password, token, URI có mật khẩu vào `agent/memory/`; chỉ đọc DB/runtime (read-only), không dừng tiến trình, không `git push`.
