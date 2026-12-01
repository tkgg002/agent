---
tier: T2
mode: audit-propose-only
suffix: db_outage_15m
stage: S2-Audit
---

# audit_report_db_outage_15m.md — Báo Cáo Audit Khả Năng Chịu Lỗi Khi Database Chết 15 Phút & Chạy Lại Nhưng Kết Quả Thiếu Toàn Bộ

> **Chế độ:** `audit-propose-only` (chỉ đọc mã nguồn & runtime, không chỉnh sửa source code; biên lai đo runtime thực tế `EV-20261126T161352-b477`, `exit=0`).
> **Đầu vào:** `"database chết, và 15p sau chạy lại, kết quả thiếu toàn bộ."`

---

## 1. Xác Minh Runtime Thực Tế & Khoanh Vùng (`VERIFIED` vs `HYPOTHESIS`)

### 1.1. Trạng thái runtime cục bộ đo thực tế (`EV-20261126T161352-b477`, `exit=0` — `VERIFIED`)
- **Docker containers (`docker ps`):** Toàn bộ DB cục bộ (`gpay-postgres`, `gpay-postgres-cdc`, `gpay-postgres-shadow`, `gpay-postgres-dest`, `gpay-postgres-master-2`, `gpay-postgres-source`, `gpay-mysql`, `gpay-mariadb`, `gpay-mongo`, `gpay-nats`, `gpay-redis`) đều đang `Up 8 days` (không có container DB cục bộ nào vừa tắt/khởi động lại trong 15 phút gần đây).
- **NATS JetStream (`127.0.0.1:18222/jsz?streams=true`):** `CDC_EVENTS` = `0` msg, `CDC_TRANSMUTE` = `0` msg (`last_ts = 2026-11-26T09:13:48Z`), `SCHEMA_DRIFT` = `67` msg, `SCHEMA_CONFIG` = `13` msg.
- **Control-Plane DB cục bộ (`gpay-postgres-cdc`, `cdc_system`):**
  - `cdc_system.failed_sync_logs` trong 6 giờ gần nhất: **0 dòng**.
  - `cdc_system.cdc_activity_log` trong 2 giờ gần nhất: `kafka-consumer:success:287`, `transmute:success:185`, `reconcile:success:119`.

### 1.2. Phạm vi còn cần làm rõ (`HYPOTHESIS` — cần User xác nhận)
Vì triệu chứng nêu ngắn gọn và hạ tầng cục bộ không ghi nhận sự cố DB chết 15 phút gần đây (`EV-20261126T161352-b477`), hệ thống có **4 mặt phẳng DB độc lập** (`System DB cdc_dw`, `Shadow DB`, `Master DB`, `Source DB`) và nhiều luồng (`Kafka -> Shadow`, `NATS CDC_EVENTS -> Shadow`, `NATS CDC_TRANSMUTE -> Master`, `Transmute Batch/Cron/Manual`, `Snapshot`). Dưới đây là **toàn bộ các lỗi gốc đã xác minh trong mã nguồn (`VERIFIED`)** giải thích chính xác vì sao khi DB chết 15 phút rồi chạy lại thì kết quả bị thiếu toàn bộ ở từng kịch bản.

---

## 2. Ma Trận Nguyên Nhân Gốc Rễ Theo Từng DB & Luồng (`VERIFIED` bằng `file:line`)

| Mã | Mặt phẳng DB chết 15 phút | Luồng bị ảnh hưởng | Hậu quả thực tế sau 15 phút DB chạy lại | Mức độ |
| :---: | :--- | :--- | :--- | :---: |
| **`F1`** | **System DB (`cdc_dw`)** (hoặc System DB + Master DB cùng chết) | `CDC_TRANSMUTE` (`Shadow -> Master`) | **Mất vĩnh viễn toàn bộ bản tin** sau ~40s–80s (trước xa mốc 15p); 0 dòng trong `failed_sync_logs`, 0 dòng trên Master. | **CRITICAL** |
| **`F2a`** | **Shadow DB + System DB** cùng chết (hoặc System DB chết khi Shadow lỗi) | `KafkaConsumer` -> `BatchBuffer` (`Kafka -> Shadow`) | **Thiếu toàn bộ bản ghi 15 phút trên Shadow** chừng nào worker chưa restart (con trỏ RAM `kafka.Reader` đã trôi qua, `bb.records` đã bị xóa trắng khỏi RAM). | **CRITICAL** |
| **`F2b`** | **System DB** chết khi `processMessage` lỗi | `KafkaConsumer.Start` (`Kafka -> Shadow`) | **Mất vĩnh viễn toàn bộ bản ghi 15 phút kể cả sau restart** (rò rỉ commit offset tích lũy — Cumulative Commit Leak). | **CRITICAL** |
| **`F3`** | **Shadow DB** hoặc **System DB** chết | `ConsumerPool` (NATS `CDC_EVENTS -> Shadow`) | **Mất vĩnh viễn toàn bộ tin nhắn** (`Nak()` 0 delay cạn 5 lượt trong vài ms, hoặc `Ack()` sớm trước khi `BatchBuffer` ghi DB). | **HIGH** |
| **`F4a`** | Chỉ **Master DB** hoặc chỉ **Shadow DB** chết 15p (System DB vẫn sống) | `DLQWorker` tự khôi phục từ `failed_sync_logs` | **Thiếu toàn bộ ngay thời điểm phút thứ 15** và kéo dài ít nhất **+21 phút nữa** (vì backoff đã nhảy lên mốc `30m` -> hẹn lại tận `t ≈ 36m30s`, tốc độ xả `100 dòng / 30s`). | **MEDIUM-HIGH** |
| **`F4b`** | **Master DB / Shadow DB** treo TCP (timeout / Mongo selection error) | `TransmuteHandler` / `BatchBuffer` | Lỗi timeout không nằm trong `isTransientError` / `isRetryableDBError` -> kích hoạt bão `binarySearchSplit` / ghi từng dòng vào DB đang chết. | **MEDIUM** |
| **`F4c`** | **Master DB / Shadow DB / System DB** chết lúc job đang chạy | `Transmute` Batch/Cron/Manual (`cdc.cmd.transmute`) & `SnapshotRunner` (`cdc.cmd.snapshot.v2`) | Chạy Core NATS (không JetStream), retry `<1s` rồi đánh **`FAILED`**, **không bao giờ tự chạy lại** sau 15 phút (chỉ `PAUSED` mới được `recoverOrphanedTransmuteJobs` auto-resume). | **HIGH** |

---

## 3. Phân Tích Chi Tiết Bằng Chứng Mã Nguồn (`file:line`)

### F1. `CDC_TRANSMUTE` (`Shadow -> Master`) xóa vĩnh viễn toàn bộ bản tin trong ~40s–80s khi System DB chết 15 phút
- **Cấu hình consumer (`centralized-data-service/internal/server/server_setup.go:320-329`):**
  - `AckWait: 30 * time.Second`, `MaxDeliver: 8`, `EvacuateAtDeliver: 5`, `NakDelay` mặc định `2 * time.Second` (`centralized-data-service/internal/handler/master/transmute_consumer_pool.go:109-111`).
  - Stream `CDC_TRANSMUTE` dùng `Retention: nats.WorkQueuePolicy`, `MaxAge: 1 * time.Hour` (`centralized-data-service/pkgs/natsconn/nats_client.go:68-73`).
- **Chuỗi sụp đổ vật lý (`centralized-data-service/internal/handler/master/transmute_consumer_pool.go:431-495`):**
  1. Lượt phát `1..4`: thất bại vì không truy vấn được `master_binding` (hoặc ghi Master lỗi) -> `NakWithDelay(2s, 4s, 6s, 8s)` = **20 giây**.
  2. Lượt phát `5` (`NumDelivered >= EvacuateAtDeliver = 5`): gọi `EvacuateExhaustedMessage` (`transmute_poison_pill_dlq.go:152-226`) để sơ tán sang bảng `cdc_system.failed_sync_logs` trên **System DB** với `evacCtx` timeout 10s (`transmute_consumer_pool.go:417`).
  3. Vì **System DB đang chết**, `persistTransmuteDLQRows` thất bại -> nhánh `else` (`transmute_consumer_pool.go:447-463`) giữ bản tin bằng `msg.NakWithDelay(5 * time.Second)`.
  4. Lượt phát `6, 7, 8`: lặp lại y hệt (mỗi lượt tối đa 10s timeout + 5s delay).
  5. Kết thúc lượt `8` (`NumDelivered == MaxDeliver = 8`) — chỉ sau tổng cộng **~40 giây đến ~80 giây** (chưa tới 1.5 phút) — NATS JetStream đạt trần `MaxDeliver=8` -> **tự động loại bỏ vĩnh viễn toàn bộ tin nhắn khỏi hàng đợi `CDC_TRANSMUTE`** và không bao giờ phát lại.
- **Kết quả sau 15 phút DB chạy lại:** `CDC_TRANSMUTE` trống (`0` msg), `failed_sync_logs` trống (`0` dòng), Master DB **thiếu toàn bộ**.

### F2. `KafkaConsumer` + `BatchBuffer` (`Kafka -> Shadow`) trôi con trỏ RAM & rò rỉ commit offset khi DB chết 15 phút
- **F2a — Trôi con trỏ RAM (`In-Memory Cursor Drift`) & vứt bỏ lô lỗi khỏi RAM:**
  - `centralized-data-service/internal/handler/shadow/batch_buffer.go:317-318`: `flushWithContextMode` cắt rời `batch := bb.records; bb.records = make([]*shadow.UpsertRecord, 0, bb.maxSize)` trước khi ghi DB.
  - `centralized-data-service/internal/handler/shadow/batch_buffer_event_date.go:54-63` & `batch_buffer_dlq.go:22-59, 131-138`: khi Shadow DB chết (`batchUpsertWithRetry` 3 lần lỗi) và System DB cũng chết (`evacuateFailedChunkToDLQ` trả `StatusFailed`), toàn bộ `recs` bị giải phóng khỏi RAM — **không được re-enqueue**, còn `watermarkTracker` chỉ ghi nhận `uncommittedFailures` (`watermark_tracker.go:146-148`) để chặn commit Kafka offset.
  - `centralized-data-service/internal/handler/shadow/kafka_consumer.go:314-548`: `KafkaConsumer.Start` **không có cơ chế tạm dừng fetch, không backpressure, không tự đóng & tạo lại `kafka.Reader` khi DB phục hồi**. Con trỏ đọc trong RAM của `segmentio/kafka-go` cứ tiến thẳng qua toàn bộ 15 phút tin nhắn.
  - `centralized-data-service/internal/handler/shadow/topic_helper.go:43-47`: vòng `RefreshTopics` mỗi 60s thấy `topicSetEqual == true` nên bỏ qua, không rebuild reader; đồng thời `watermark_tracker.go:239` (`ResetPartition`) **không có bất kỳ caller nào trong production code**.
  - **Hệ quả sau 15 phút DB sống lại:** Toàn bộ bản ghi trong 15 phút bị **thiếu trắng trên Shadow DB** trong suốt thời gian worker chạy (chỉ đọc lại được nếu restart pod thủ công — với điều kiện chưa bị dính lỗi F2b).
- **F2b — Rò rỉ Commit Offset Tích Lũy (`Cumulative Commit Leak`, lặp lại mẫu lỗi `L097`):**
  - `centralized-data-service/internal/handler/shadow/kafka_consumer.go:521-547`: khi `processMessage` trả lỗi `procErr != nil` và `kc.writeDLQ` cũng lỗi (do System DB chết), vòng lặp ghi log rồi **`continue` ở dòng 541 mà KHÔNG báo `msg.Offset` là `StatusFailed` cho `BatchBuffer.watermarkTracker`**.
  - **Hệ quả sau 15 phút DB sống lại:** Ngay khi tin nhắn đầu tiên sau sự cố (`offset = N+1`) chạy qua `BatchBuffer` thành công, `watermarkTracker.CalculateSafeCommitOffsets` (`watermark_tracker.go:193-220`) thấy `effectiveBarrier == nil` -> **commit thẳng offset `N+1` lên Kafka -> XÓA VĨNH VIỄN toàn bộ 15 phút bản ghi trước đó kể cả khi restart pod**.

### F3. `ConsumerPool` (NATS `CDC_EVENTS -> Shadow`) mất toàn bộ tin nhắn trong tích tắc
- `centralized-data-service/internal/handler/shadow/consumer_pool.go:45-51, 104-115`:
  1. `nats.MaxDeliver(5)` nhưng khi `cp.handler` lỗi lại gọi `msg.Nak()` (**0 delay**) -> 5 lần giao lại cạn trong vài mili-giây -> NATS loại bỏ vĩnh viễn.
  2. Khi `cp.handler` (`EventHandler.Handle`) trả `nil`, bản ghi mới chỉ nằm trong RAM `BatchBuffer` (chưa flush DB), nhưng dòng `114` gọi **`msg.Ack()` ngay lập tức**. Nếu DB chết lúc `BatchBuffer` flush 5 giây sau -> NATS đã xóa mất bản tin.

### F4. Kịch bản CHỈ Master DB hoặc CHỈ Shadow DB chết 15 phút (System DB vẫn sống) & Kịch bản Batch/Snapshot
- **F4a — Khoảng mù 21+ phút của `DLQWorker` Backoff (`centralized-data-service/internal/service/recon/dlq_worker.go:42-69, 443-456`):**
  - Khi System DB vẫn sống, bản ghi lỗi được sơ tán vào `failed_sync_logs` (`NextRetryAt = now+20s` ở `transmute_poison_pill_dlq.go:25, 282-285` hoặc `NextRetryAt = nil` ở `batch_buffer_dlq.go:95-114`).
  - `DLQWorker` (poll `30s`, `BatchSize = 100`) retry liên tiếp trong 7 phút đầu DB chết:
    - Lần 1 (`t ≈ 0m30s`) thất bại -> `BackoffDelay(1) = 1m` (`t ≈ 1m30s`).
    - Lần 2 (`t ≈ 1m30s`) thất bại -> `BackoffDelay(2) = 5m` (`t ≈ 6m30s`).
    - Lần 3 (`t ≈ 6m30s`) thất bại -> **`BackoffDelay(3) = 30m` -> hẹn lại tới `t ≈ 36m30s`!**
  - Do đó tại đúng phút thứ **15** khi DB chạy lại, bảng đích vẫn **thiếu toàn bộ dữ liệu** trong suốt **21+ phút kế tiếp** (trừ khi bấm Retry thủ công trên CMS), và với tồn đọng lớn thì tốc độ `100 dòng / 30s` (tuần tự từng dòng trong `dlq_worker.go:315-320`) xả rất chậm.
- **F4b — Phân loại thiếu lỗi mạng/timeout DB:**
  - `centralized-data-service/internal/handler/master/transmute_poison_pill_split.go:270-306` (`isTransientError`) thiếu `context deadline exceeded`, `server selection error`, `topology is closed`, `no route to host`.
  - `centralized-data-service/internal/handler/shadow/batch_buffer_dlq.go:177-220` (`isRetryableDBError`) thiếu `i/o timeout`, `context deadline exceeded`, `broken pipe`, `unexpected eof`, `failed to connect to`.
  - `centralized-data-service/internal/service/master/transmuter.go:1838-1870` (`isRetryableDBError`) thiếu cả `i/o timeout`, `context deadline exceeded`, `eof`, `broken pipe`, `sqlstate 53`.
- **F4c — Luồng Batch/Cron/Manual Transmute & Snapshot dừng hẳn `FAILED` (không tự hồi phục):**
  - `server_setup.go:341` (`cdc.cmd.transmute`) và `server_setup.go:426` (`cdc.cmd.snapshot.v2`) dùng **Core NATS** (không lưu bền trên JetStream).
  - `transmuter.go:752-756, 1368-1388`: khi DB chết giữa chừng, chỉ retry 3 lần trong `<1s` (`100ms, 200ms, 400ms`), đánh dấu job `FAILED` (`finishTransmuteJob`). Vòng `recoverOrphanedTransmuteJobs` (`transmute_handler_lifecycle.go:110-174`) chỉ tự chạy lại các job `PAUSED` / `PENDING` / `RUNNING` bị treo, **không tự resume job `FAILED`**.
  - `snapshot_runner_handler.go:730-817`: gặp lỗi DB / chạm `snapshotV2MaxConsecutiveErrors` -> `markProgressError` dừng hẳn job snapshot, không tự phục hồi sau 15 phút.

---

## 4. Mục 4: Kiểm tra suy diễn & báo cáo láo (Anti-Speculation Audit)
- **Không suy diễn từ hạ tầng local:** Biên lai `EV-20261126T161352-b477` (`exit=0`) xác nhận toàn bộ Docker DB local đang `Up 8 days` và `failed_sync_logs` 6h = `0`, do đó tuyệt đối không bịa ra log sự cố local mà phân tách rạch ròi giữa phát hiện mã nguồn đã xác minh (`VERIFIED` bằng `file:line`) và câu hỏi khoanh vùng kịch bản User thực tế (`HYPOTHESIS`).
- **Không giả định 1 DB duy nhất hay smoke-test suy rộng:** Kiểm tra đủ 4 mặt phẳng DB (`System DB`, `Shadow DB`, `Master DB`, `Source DB`) và đối chiếu hành vi thực của `TransmuteConsumerPool`, `KafkaConsumer`/`BatchBuffer`/`StatefulWatermarkTracker`, `ConsumerPool`, `DLQWorker` và `TransmuterModule` khi DB chết trọn 15 phút.
- **Câu hỏi khoanh vùng cần User xác nhận trước khi thực thi S4 (`APPROVE`):**
  1. **DB nào vừa bị chết 15 phút:** System DB (`cdc_dw`), Shadow DB, Master DB (Postgres/MySQL/Mongo/ClickHouse), hay toàn bộ cụm DB?
  2. **Luồng anh đang kiểm tra là luồng nào:** Realtime CDC (`Kafka -> Shadow -> Master`), Manual/Cron Transmute, Snapshot, hay Reconciliation?
  3. **Phạm vi thực thi mong muốn:** Anh muốn `APPROVE` thực thi toàn bộ phương án `09_tasks_solution_db_outage_15m.md` (`F1 + F2a/F2b + F3 + F4a/F4b/F4c`) hay ưu tiên đúng luồng anh vừa chạy test trước?

---

## 5. Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)
- **Kiểm tra tuân thủ Lessons (`L096`, `L097`, `L116`, `L118`):** 0 vi phạm trong suốt phiên Audit/S3 Propose-Only; phát hiện lỗ hổng `F2b` lặp lại đúng mẫu lỗi `L097` tại `kafka_consumer.go:521-547` và lỗ hổng giới hạn cửa sổ sơ tán `F1` vượt quá `MaxDeliver=8` của `L118` khi chính System DB chết 15 phút.
- **Tự hiệu chỉnh chất lượng thẩm định:** Lượt chạy `DG0`/`DG3` đầu tiên dùng câu dài tiếng Việt và trích dẫn `CTRL-T1` thiếu 1 symbol ngoài khoảng dòng nên trả `UNVALIDATED`; đã lập tức rút gọn claim đúng 1 mệnh đề bám sát từng dòng `REF:` verbatim và bổ sung đủ phương án S3 `09_tasks_solution_db_outage_15m.md`, giúp cả 4 cổng `DG0`, `DG1`, `DG2`, `DG3` đều hiệu chuẩn sạch và đạt `PASS` (biên lai nền `EV-20261126T161352-b477`).

---

## 6. Kết Quả Decision Gate & Kiểm Tra An Toàn (`DG0`, `DG1/DG2`, `DG3`, `EV-...`)
- **Biên lai runtime vật lý:** `EV-20261126T161352-b477` (`exit=0`) — xác nhận toàn bộ Docker DB local `Up 8 days`, `failed_sync_logs` 6h = `0`, `CDC_TRANSMUTE` = `0` msg, `cdc_activity_log` 2h toàn bộ `kafka-consumer`/`transmute`/`reconcile` đều `success`.
- **Decision Gate `DG0` (`06_laya_summary_dg0_20261126T162237.json`):** `gate = PASS` (`trusted_rounds: ["r2", "r3"]`, 2 `ACCEPT`, 1 `FLAG` `C-REQ-1` đã giải trình `REF:` verbatim vào `04_decisions_audit-db-outage-15m-data-loss-2026-11-26.md`, 0 `evidence_error`; biên lai nền `EV-20261126T161352-b477`).
- **Decision Gate `DG1` & `DG2` (`06_laya_summary_dg1_20261126T162025.json`, `06_laya_summary_dg2_20261126T162025.json`):** `gate = PASS` (`trusted_rounds: ["r1", "r3"]`, 4 `ACCEPT`, 1 `FLAG` `S-FIX-1` đã giải trình `REF:` verbatim vào `04_decisions_audit-db-outage-15m-data-loss-2026-11-26.md`, 0 `evidence_error`; biên lai nền `EV-20261126T161352-b477`) cho phương án S3 + Code Demo tại `09_tasks_solution_db_outage_15m.md`.
- **Decision Gate `DG3` (`06_laya_summary_dg3_20261126T162200.json`):** `gate = PASS` (`trusted_rounds: ["r1", "r2", "r3"]`, 4 `ACCEPT`, 1 `FLAG` `A-F4A` đã giải trình `REF:` verbatim vào `04_decisions_audit-db-outage-15m-data-loss-2026-11-26.md`, 0 `evidence_error`; biên lai nền `EV-20261126T161352-b477`).
- **Security Check (`/security-agent`, Rule #15 & #20):** 0 thay đổi source code (`PROPOSE-ONLY`), 0 lệnh `git push`, 0 secret/password/URI nhạy cảm trong `agent/memory/`.
