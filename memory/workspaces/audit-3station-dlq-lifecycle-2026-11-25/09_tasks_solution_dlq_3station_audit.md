---
tier: T2
mode: audit-propose-only
suffix: dlq_3station_audit
---

# 09_tasks_solution_dlq_3station_audit.md — Báo cáo Audit Bảng Đối soát 3 Trạm, Vòng đời DLQ, Cơ chế Retry & Phương án Khắc phục Tối ưu

> **Workspace:** `audit-3station-dlq-lifecycle-2026-11-25` | **Tier:** `T2` | **Chế độ:** `Audit Propose-Only` (Chưa chỉnh sửa bất kỳ dòng source code nào — dừng chờ lệnh `APPROVE`).
> **Ràng buộc Kỹ thuật áp dụng (`Boot S0`):** `L088` (Scope đủ `shadow_schema` + `shadow_table` ở mọi chặng báo cáo), `L091` (JetStream `AckWait` vs `InProgress`, `MaxDeliver` & `msg.Term()`), `L092` (Verify-Before-Commit / Verify-Before-Resolve — cấm đóng trạng thái hoàn tất trước khi ghi DB đích thành công), `L096` (Đồng nhất trục thời gian & tách biệt luồng Stream với luồng Heal/Snapshot).

---

## Phần I. Giải phẫu Số liệu Bảng "Thống kê đối soát 3 trạm & DLQ theo ngày" (`shadow_banvietbank_connector_service.order_updates_bvb`)

### 1. Nguồn dữ liệu vật lý của Bảng 3 Trạm
- **Frontend:** [`ReconDailyFlowModal.tsx`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/components/ReconDailyFlowModal.tsx#L59-L294) gọi `GET /api/reconciliation/daily-flow` ([`useReconStatus.ts`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/hooks/useReconStatus.ts#L642-L672)).
- **Backend SQL:** [`ActivityLogReadRepo.GetDailyFlow`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go#L166-L439) tổng hợp hoàn toàn từ **2 bảng**:
  1. `cdc_activity_log` (`CTE act_daily`, dòng `261–309`): Cấp số liệu cho Khối 1 (`Snapshot`), Khối 2 (`Kafka CDC`), Khối 3 (`DB Shadow`), Khối 4 (`DB Master`), và cột `5.1 DLQ / Lỗi` (`dlq_count`).
  2. `cdc_system.cdc_reconciliation_report` (`CTE recon_daily`, dòng `310–322`): Cấp số liệu cho cột `5.2 Lệch thiếu`, `5.3 Lệch stale`, `5.4 Đã heal`.
  - **Điểm mấu chốt:** Bảng 3 trạm **không truy vấn** bảng `cdc_system.failed_sync_logs` hay `cdc_system.snapshot_dlq`.

### 2. Giải thích từng Bất thường trên Bảng 14 ngày của `order_updates_bvb`

| Hiện tượng trên bảng | Dữ liệu thực tế | Nguyên nhân gốc rễ (`VERIFIED` kèm `file:line`) |
| :--- | :--- | :--- |
| **#1. Ngày `2026-11-25`: Master (`575 Ops / 575 dòng DB`) > Kafka & Shadow (`572 Ops / 572 dòng DB`), kèm `Đã heal = 4`** | Kafka: `572` \| Shadow: `572` \| Master: **`575`** (`+3`) \| Đã heal: **`4`** | **Finding F1a (`P1` — Rò rỉ luồng Heal vào cột Stream Master):** Khi thực thi Heal Segment B (`Shadow -> Master`), [`ExecuteHealHandler.executeHealSegB`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/recon/recon_execute_heal_segb.go#L69-L90) bắn NATS `cdc.cmd.transmute` với `triggered_by = "execute-heal-b"` và chỉ truyền `_source_ids` (không có `events` mang `SourceTs`), nên `event_date` rơi về ngày thực thi Heal `2026-11-25` ([`transmute_event_date_split.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_event_date_split.go#L26-L39)). Tuy nhiên câu SQL `GetDailyFlow` ([`activity_log_read_repo_gorm.go`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go#L290-L299)) chỉ lọc `triggered_by NOT IN ('snapshot', 'snapshot-hook', 'admin', 'manual', 're-sync', 'resync')` — **bỏ sót `'execute-heal-b'`, `'recon-heal'`, `'auto-resume'`**. Hệ quả: các bản ghi cũ được Heal bù trong ngày `2026-11-25` bị cộng dồn vào cột *"4. GHI VÀO DB MASTER (Từ CDC Stream)"*, làm Master vọt lên `575 > 572`. |
| **#2. Ngày `2026-11-25` (`DLQ = 5`, `Missing = 0`, `Đã heal = 4`) và `2026-11-19` (`DLQ = 4`) đóng đinh `CÓ LỆCH` suốt 14 ngày** | DLQ: `5` (25/11) & `4` (19/11) \| Missing: `0` \| Stale: `0` \| ĐÁNH GIÁ: **`CÓ LỆCH`** | **Finding F1b (`P1` — Đếm log lỗi lịch sử bất biến thay vì DLQ tồn đọng):** Cột `DLQ / Lỗi` đếm `status = 'error'` trong `cdc_activity_log` ([`activity_log_read_repo_gorm.go`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go#L300-L305)), và dòng `407` gán cứng `if rec.Recon.DLQ > 0 \|\| rec.Recon.Missing > 0 { rec.Status = "DRIFT" }`. Vì `cdc_activity_log` là nhật ký sự kiện bất biến, dù bản ghi đã được retry hoặc `Đã heal = 4` (`missing = 0`), `dlq_count` không giảm về `0`, khiến ngày đó và dòng `TỔNG CỘNG` bị ghim đỏ `CÓ LỆCH` suốt 14 ngày. |
| **#3. Ngày `2026-11-22`, `20`, `18`, `16`: Shadow `(dòng DB)` khớp vật lý với Master `(dòng DB)` nhưng bị gắn nhãn `CẢNH BÁO`** | VD `22/11`: Kafka `5,566` \| Shadow `5,566 Ops (5,564 dòng DB)` \| Master `5,564 Ops (5,564 dòng DB)` -> **`CẢNH BÁO`** | **Finding F2 (`P1` — Cảnh báo giả `WARNING` do so Ops thô với Ops sau gộp trùng):** Khi Kafka bắn nhiều sự kiện cùng `_source_id` trong 1 mẻ (hoặc không đổi `_hash`), Shadow gộp trùng qua `dedupByConflictKey` ([`batch_buffer.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer.go#L587)) và cổng OCC `_hash IS DISTINCT FROM EXCLUDED._hash` ([`schema_adapter.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/shadow/schema_adapter.go#L753)), nên ghi **`5,564` dòng DB vật lý**. Master cũng ghi đủ **`5,564` dòng DB vật lý**. Nhưng [`activity_log_read_repo_gorm.go`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go#L384-L410) gán cứng `rec.Shadow.Total = row.KafkaTotal` (`5,566`) rồi kiểm tra `rec.Shadow.Total (5,566) > rec.Master.Total (5,564)` -> bật cờ `isMasterIncomplete = true` -> báo **`CẢNH BÁO` giả**! Ngược lại ngày `21/11` (`Shadow 5,046 dòng DB`, `Master 5,047 Ops` do 2 event trùng `_source_id` đi qua 2 mẻ debounce NATS rời nhau nên cả hai cùng tăng `res.Inserted++` tại [`transmuter_events_batch.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter_events_batch.go#L69-L79)) thì `5,047 > 5,047` là `false` nên báo `CÂN BẰNG`. |

---

## Phần II. Khi DLQ Xuất hiện Thì Nó Đi Đâu? (Bản đồ 4 Đường DLQ Phân mảnh)

Hiện tại hệ thống tách dữ liệu lỗi thành **4 luồng rời rạc** (kèm 1 module không được nối dây):

| Chặng phát sinh lỗi | Khi nào xảy ra | Dữ liệu lỗi đi về đâu (`VERIFIED`) | Khoảng trống kiến trúc hiện tại |
| :--- | :--- | :--- | :--- |
| **1. Kafka Consumer Parse / Validate** (`Kafka -> Worker`) | Lỗi giải mã JSON/Avro, bản tin khác Delete không có `after`, hoặc lỗi `schema_validator` ([`kafka_consumer.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/kafka_consumer.go#L438-L526)). | **(a)** Ghi `status='error'`, `operation='kafka-consumer'`, `target_table=msg.Topic` vào `cdc_system.cdc_activity_log` (`:448-452`).<br>**(b)** Ghi vào **`cdc_system.failed_sync_logs`** (`status='pending'` nếu `schema_drift`/`missing_required`, ngược lại `'failed'`, `max_retries=5` tại [`dlq_helper.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/dlq_helper.go#L19-L55)).<br>**(c)** Không commit offset Kafka (`:522-525`). | `act.Start("kafka-consumer", msg.Topic, ...)` lưu `target_table = msg.Topic` không kèm `details.shadow_schema`, dễ trượt bộ lọc `GetDailyFlow` (`activity_log_read_repo_gorm.go:188,198`). |
| **2. BatchBuffer Ghi DB Shadow** (`Worker -> Shadow PG`) | Lỗi SQL không phục hồi sau 3 lần retry tại chỗ, hoặc lỗi ràng buộc dữ liệu từng dòng khi fallback tuần tự ([`batch_buffer_event_date.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_event_date.go#L54-L64), [`batch_buffer.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer.go#L660-L705)). | **(a)** Ghi `status='error'`, `operation='kafka-consumer'` (có `shadow_schema`, `event_date`) vào `cdc_system.cdc_activity_log` (`:471-476`).<br>**(b)** Sơ tán sang **`cdc_system.failed_sync_logs`** (`evacuateFailedChunkToDLQ` tại [`batch_buffer_dlq.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_dlq.go#L63-L123) hoặc `writeFailedSyncLog` tại `:125-143`, `status='failed'`). Đánh dấu `StatusDLQ` để tiến watermark Kafka (trừ lỗi cạn tài nguyên DB thì giữ `StatusFailed`). | `writeFailedSyncLog` ([`batch_buffer_logs.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_logs.go#L8-L19)) không điền `KafkaTopic`, `ShadowSchema`, `MaxRetries`. Bảng `failed_sync_logs` cũng chưa lưu `shadow_schema` trực tiếp. |
| **3. Transmute Ghi DB Master** (`Shadow -> JetStream -> Master DB`) | Batch ghi Master gặp bản ghi lỗi dữ liệu (Poison Pill), thuật toán chia đôi nhị phân cô lập ra đúng 1 `_source_id` ([`transmute_poison_pill_split.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_poison_pill_split.go#L22-L69)). | **(a)** Ghi `operation='transmute_poison_pill'`, `status='error'`, `details={poison_pill: true, source_ids: [...]}` vào **`cdc_system.cdc_activity_log`** (`:53-61`).<br>**(b)** JetStream redeliver 5 lần rồi gọi **`msg.Term()` xóa vĩnh viễn khỏi stream `CDC_TRANSMUTE`** ([`transmute_consumer_pool.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_consumer_pool.go#L361-L371)). | **Finding F4 (`P1` — Hố đen DLQ Master):** **Không ghi** vào `cdc_system.failed_sync_logs`! Dữ liệu lỗi chặng Master hoàn toàn vắng mặt trong bảng DLQ, chỉ đợi Recon Segment B phát hiện `missing`/`stale` để chạy Heal bù sau đó. |
| **4. Snapshot V2** (`Mongo/SQL -> Shadow`) | Lỗi marshal/apply tài liệu khi chạy Snapshot V2 không ở chế độ `strict` ([`snapshot_runner_handler.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/orchestration/snapshot_runner_handler.go#L788-L808)). | Ghi vào bảng riêng **`cdc_system.snapshot_dlq`** ([`063_create_snapshot_dlq.sql`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/migrations/schema/core/063_create_snapshot_dlq.sql#L3-L12)). | **Bảng mồ côi:** Hàm đọc [`SnapshotDLQRepo.GetPendingByProgress`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/repository/recon/snapshot_dlq_repo.go#L29-L36) không được gọi ở đâu; không có worker retry và không có API/UI CMS. |
| *(Module chết)* `DLQHandler` & NATS `cdc.dlq` | Khởi tạo tại [`server_setup.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/server/server_setup.go#L197-L199). | Biến `dlqHandler` không được truyền cho bất kỳ consumer/handler nào; subject `cdc.dlq` không có bất kỳ subscriber nào lắng nghe. | **Dead Wiring** gây nhầm lẫn khi bảo trì. |

---

## Phần III. Cơ chế Retry của DLQ Là Gì? (Phát hiện 2 Lỗi `P0` ở Worker Retry Nền)

Hệ thống hiện có **3 tầng Retry tự động + 1 tầng Retry/Heal chủ động**:

1. **Tầng 1 — Retry Tức thời Trong Bộ nhớ (In-Place Transient Retry):**
   - **Shadow (`BatchBuffer.batchUpsertWithRetry`, [`batch_buffer_dlq.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_dlq.go#L23-L61)):** Thử tối đa `3 lần` cho lỗi kết nối/deadlock/OOM PostgreSQL (`08*`, `53*`, `40001`, `40P01`, `57P*`, `57014`).
   - **Master (`upsertWithRetry`, [`transmuter_events_batch.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter_events_batch.go#L40-L59)):** Thử tối đa `4 lần` (`1 + 3 retries`, backoff `100ms -> 200ms -> 400ms`) cho lỗi DB tạm thời.
2. **Tầng 2 — Retry Cấp Broker (NATS JetStream Redelivery):**
   - **Stream `CDC_TRANSMUTE` ([`server_setup.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/server/server_setup.go#L308-L320), [`transmute_consumer_pool.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_consumer_pool.go#L355-L392)):** `AckWait = 30s` (được `shadowMsgTracker` gia hạn `msg.InProgress()` mỗi `5s` tối đa `35m` tại [`transmute_handler_lifecycle.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_handler_lifecycle.go#L276-L303)), `MaxDeliver = 5`. Khi lỗi gọi `msg.NakWithDelay(2s * NumDelivered)` (`2s, 4s, 6s, 8s`); chạm lần 5 gọi `msg.Term()`.
3. **Tầng 3 — Background Poll Worker Quét Bảng `cdc_system.failed_sync_logs` (`Finding F3 — P0 CRITICAL`):**
   - Trong source code tồn tại **2 worker cùng nhắm tới bảng `failed_sync_logs`**:
     - [`recon.DLQWorker`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_worker.go#L155-L374): Quét mỗi `5m` (`FOR UPDATE SKIP LOCKED`, `MaxRetries = 5`, backoff `1m -> 5m -> 30m -> 2h -> 6h -> dead_letter`), giải mã `raw_json` (hoặc đọc lại MongoDB) rồi thực thi **`schemaAdapter.BuildUpsertSQL` ghi trực tiếp vào DB Shadow**. **Nhưng `NewDLQWorker` không được khởi tạo trong `server_setup.go` (Dead Code)!**
     - [`handlerdlq.DLQStateMachine`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/dlq/dlq_state_machine.go#L89-L320): Là worker **đang được gắn trong `server_setup.go`** ([`server_setup.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/server/server_setup.go#L200-L201), chu kỳ `5m`, `BatchSize = 100`, `MaxRetries = 3`, lịch backoff `1m -> 5m -> 30m -> 2h -> 6h -> dead_letter`), nhưng mang **2 lỗi `P0`**:
       - **Lỗi `F3a` (Bắn nhầm Kafka Topic vào Core NATS & Đóng khống `status = 'resolved'`):** Tại [`dlq_state_machine.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/dlq/dlq_state_machine.go#L234-L250), worker lấy `subject := row.KafkaTopic` (vốn là tên Kafka topic, hoặc rỗng thì gán `cdc.dlq` không có consumer) rồi gọi **`sm.nats.Conn.PublishMsg(msg)` (Core NATS fire-and-forget)**. Vì `PublishMsg` trên Core NATS chỉ đẩy gói tin ra TCP buffer mà không cần subscriber hay xác nhận ghi DB, `publishErr` bằng `nil` ngay tức khắc -> dòng `249` cập nhật **`SET status='resolved'` dù bản ghi chưa được ghi vào DB Shadow** (vi phạm bài học `L092`)!
       - **Lỗi `F3b` (Kẹt vĩnh viễn ở trạng thái `'retrying'`):** Câu `SELECT` ở dòng `157` lấy `status IN ('pending','failed','retrying')`, nhưng câu `UPDATE` khóa dòng ở dòng `217` chỉ lọc `WHERE id=? AND status IN ('pending','failed')`! Mọi bản ghi đã chuyển sang `'retrying'` ở lần thử thứ 1 đều nhận `RowsAffected == 0` -> `replayStatusSkipped` ở mọi chu kỳ sau, **kẹt vĩnh viễn ở `status = 'retrying'` và không bao giờ sang `dead_letter`**!

---

## Phần IV. CMS Quản lý DLQ Như Thế Nào? (Hiện trạng & 5 Khoảng trống Quản trị)

### 1. Những gì CMS Hiện Có
- **API trên `cdc-cms-service`:**
  - `GET /api/failed-sync-logs` ([`router.go`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/router/router.go#L340) -> [`recon_read_repo_gorm.go`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/recon/recon_read_repo_gorm.go#L505-L525)): Phân trang bảng `cdc_system.failed_sync_logs` lọc theo `target_table`, `status`, `error_type`.
  - `POST /api/failed-sync-logs/:id/retry` ([`router.go`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/router/router.go#L197) -> [`reconciliation_handler_retry.go`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/api/recon/reconciliation_handler_retry.go#L12-L60)): Bắn lệnh NATS `cdc.cmd.retry-failed` xuống [`SysOpsHandler.HandleRetryFailed`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/recon/recon_sysops_handler.go#L76-L149) để `BuildUpsertSQL` trực tiếp vào `shadowDB`.
- **UI trên `cdc-cms-web`:**
  - Trang **Toàn vẹn dữ liệu -> Tab `Lỗi đồng bộ`** ([`DataIntegrity.tsx`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/DataIntegrity.tsx#L96-L575)): Hiển thị danh sách lỗi và nút `Thử lại` cho từng dòng.
  - Modal **Thống kê đối soát 3 trạm & DLQ theo ngày** ([`ReconDailyFlowModal.tsx`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/components/ReconDailyFlowModal.tsx#L176-L208)) & Drawer **Activity Log** ([`ReconPipelineGrid.tsx`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/components/ReconPipelineGrid.tsx#L485)): Hiển thị số đếm lỗi từ `cdc_activity_log` và gắn tag `POISON PILL`.

### 2. Năm Khoảng trống (Gaps) Khiến CMS Chưa Quản trị Được DLQ Toàn diện
1. **Finding F5 (`P1` — Ẩn `dead_letter`, `pending`, `retrying` trên UI):** [`DataIntegrity.tsx`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/DataIntegrity.tsx#L96) gọi cứng `useFailedLogs(200, 'failed')` và dòng `422` chỉ hiện nút `Thử lại` khi `record.status === 'failed'`. Các bản ghi ở `pending`, `retrying`, và đặc biệt là **`dead_letter`** (bản ghi chết sau khi hết trần retry) bị ẩn hoàn toàn trên màn hình CMS. Cộng thêm việc `DLQStateMachine` tự đóng thành `resolved` mỗi 5 phút, tab `Lỗi đồng bộ` thường xuyên hiện `(0)`.
2. **Đứt gãy số liệu giữa Bảng 3 Trạm và Tab `Lỗi đồng bộ`:** Bảng 3 trạm báo `DLQ / Lỗi = 9` (đọc `cdc_activity_log`, gồm cả `transmute_poison_pill`), nhưng mở tab `Lỗi đồng bộ` (đọc `failed_sync_logs`) lại không thấy 9 bản ghi này (do `transmute_poison_pill` không ghi `failed_sync_logs` và lỗi Shadow bị `DLQStateMachine` tự đóng).
3. **Finding F6 (`P1` — Race Condition ở `RetryFailedLog` & thiếu `_hash`/`_source_ts` khi Retry thủ công):** [`reconciliation_handler_retry.go`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/api/recon/reconciliation_handler_retry.go#L35-L47) gọi `h.bus.Dispatch(ctx, cmd)` (async NATS) **trước**, rồi mới gọi `MarkRetrying` (`UPDATE status='retrying' WHERE id=?` không kiểm tra trạng thái hiện tại ở [`failed_sync_log_repo_gorm.go`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/recon/failed_sync_log_repo_gorm.go#L80-L89)). Nếu worker hoàn tất câu SQL 1 dòng trước khi `MarkRetrying` thực thi, dòng vừa `resolved` bị ghi đè ngược về `retrying` và kẹt lại! Ngoài ra [`recon_sysops_handler.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/recon/recon_sysops_handler.go#L134) đang truyền `hash = ""` và `sourceTsMs = 0` khi upsert lại vào Shadow.
4. **Thiếu thao tác Vận hành DLQ chuyên sâu:** Chưa có Drawer xem `raw_json` / `kafka_topic` / `partition` / `offset` / `last_error`, chưa có bộ lọc theo `status` (`failed | pending | retrying | dead_letter | resolved`) và `pipeline`, chưa có **Bulk Retry** và nút **Bỏ qua / Đánh dấu Đã xử lý (`Ignore / Resolve`)** có lưu `resolved_by` + lý do audit.
5. **Chưa hỗ trợ Retry cho DLQ chặng Master (`transmute_poison_pill`):** `HandleRetryFailed` mới chỉ upsert vào `shadowDB`, chưa kích hoạt `cdc.cmd.transmute` cho bản ghi lỗi ở chặng `Shadow -> Master`.

---

## Phần V. Hậu kiểm Vòng 2 ("Tại sao V1 bị hở?") & Phương án Khắc phục Duy nhất Tối ưu V2 (Ánh xạ 1-1 `F1..F9`)

### V.0. Giải phẫu Nguyên nhân V1 Bị Hở & 3 Bẫy Ẩn Vật lý Vừa Phát hiện Thêm (`F7..F9`)

Khi tự phản biện lại toàn bộ Code Demo V1 đối chiếu từng dòng với DDL vật lý ([`010_partitioning.sql`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/migrations/schema/partitioning/010_partitioning.sql#L27-L50)), bộ dựng SQL ([`schema_adapter.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/shadow/schema_adapter.go#L345-L404), `:745-794`) và [`dlq_worker.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_worker.go#L155-L374), có **3 lỗi tư duy gốc rễ** khiến bản V1 bị hở (và ẩn chứa thêm **3 bẫy nổ ngầm `F7..F9`** trong chính `DLQWorker` gốc):

1. **Tin mù vào khung `recon.DLQWorker` có sẵn mà không phản biện Concurrency & Target DB (`Lỗi A` + `Finding F7 — P0`):**
   - Trong [`dlq_worker.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_worker.go#L162-L207): câu `SELECT ... FOR UPDATE SKIP LOCKED` chạy ngoài transaction nên nhả khóa ngay sau khi `Scan(&rows)` xong; câu `UPDATE` ở dòng `198` không kiểm tra `(next_retry_at IS NULL OR next_retry_at <= ?)` và không đặt lease `next_retry_at = now + leaseTTL`, đồng thời cộng `retryCount := r.RetryCount + 1` trong bộ nhớ Go -> hở **chạy trùng đa worker / đụng CMS Retry**, **treo `retrying` khi OOM/crash**, và **lệch `retry_count`**.
   - **Bẫy ẩn `F7` (`P0` — Nhầm Control-Plane DB & Bảng Registry Cũ trong `DLQWorker.tryApply`):** Tại [`dlq_worker.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_worker.go#L274-L284) và `:358-373`, `DLQWorker` gốc đang truy vấn bảng legacy `cdc_table_registry` (không có `shadow_schema` V2), gọi `BuildUpsertSQL` (mặc định schema `public`, bỏ qua `DynamicMapper` cho các cột đã flatten) và thực thi thẳng trên **`w.db` (Control-Plane DB)** thay vì `shadowDB` / custom Shadow Connection từ `ConnectionManager`! Nếu kích hoạt nguyên trạng `DLQWorker` gốc, lệnh retry sẽ ghi nhầm vào schema `public` trên Control-Plane DB thay vì `shadow_banvietbank_connector_service.order_updates_bvb` trên Shadow DB!
2. **Bỏ qua đối chiếu DDL vật lý của `cdc_system.failed_sync_logs` (`Điểm khuyết 1 & 2` + `Finding F8 — P0`):**
   - Mở trực tiếp [`010_partitioning.sql`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/migrations/schema/partitioning/010_partitioning.sql#L27-L50) cho thấy:
     - Cột **`operation VARCHAR(10)`** (dòng `33`) chỉ dài tối đa **10 ký tự**! Bản V1 đề xuất ghi `operation = "transmute_poison_pill"` (`21` ký tự) sẽ gây lỗi PostgreSQL `SQLSTATE 22001 (value too long for type character varying(10))`.
     - Bảng `failed_sync_logs` **chưa hề có** các cột `shadow_schema`, `source_ts_ms`, `event_date`, `master_table`, `master_binding_id`, và được phân vùng theo tháng `PRIMARY KEY (id, created_at) PARTITION BY RANGE (created_at)` (dòng `49–50` — nếu `UPDATE WHERE id = ?` thiếu `created_at` sẽ quét toàn bộ các partition thay vì Partition Pruning).
     - Cả **3 nhánh ghi lỗi chặng Shadow** hiện tại đều làm rơi metadata: [`batch_buffer_logs.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_logs.go#L8-L19) thiếu `shadow_schema`, `KafkaTopic`, `KafkaPartition`, `KafkaOffset`, `source_ts_ms`, `event_date`, `MaxRetries`; [`batch_buffer_dlq.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_dlq.go#L75-L94) thiếu `shadow_schema`, `source_ts_ms`, `event_date`; [`dlq_helper.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/dlq_helper.go#L19-L55) chưa phân giải `shadow_schema` từ topic và thiếu `source_ts_ms`, `event_date`.
3. **Bỏ sót Nhánh Lỗi Bán phần (Partial Failure) & Hành vi Cổng OCC khi `sourceTsMs <= 0` (`Lỗi B` + `Điểm khuyết 3` + `Finding F9 — P0`):**
   - **Lỗi B (`RetryFailedLog`):** Đảo `MarkRetrying` lên trước `h.bus.Dispatch` nhưng thiếu lệnh hoàn tác (compensating rollback) khi `Dispatch` lỗi NATS, khiến bản ghi kẹt ở `retrying`. Thêm nữa, [`failed_sync_log_repo_gorm.go`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/recon/failed_sync_log_repo_gorm.go#L80-L89) tự cộng `retry_count + 1` ngay ở phía CMS trước khi worker chạy.
   - **Finding F9 (`P0` — Mất Cổng OCC & Ghi đè Dữ liệu Mới khi `sourceTsMs <= 0`):** Tại [`schema_adapter.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/shadow/schema_adapter.go#L391), `:709-715` và `:769-793`, hàm `buildOCCWhereClause(schema, qualifiedTable, sourceTsMs > 0)` **tắt hoàn toàn cổng kiểm tra thời gian `_source_ts < EXCLUDED._source_ts` khi `sourceTsMs <= 0`**, đồng thời gán `"_source_ts" = NULL`! Trong [`dlq_worker.go`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_worker.go#L328-L343), code chỉ ép kiểu `v.(string)` chuẩn `RFC3339Nano` (bỏ lọt hoàn toàn kiểu epoch ms `int64`/`float64` hoặc `$date` của MongoDB -> `srcTsMs = 0`). Nếu replay một bản ghi DLQ cũ có `srcTsMs == 0`, vì `_hash` cũ khác `_hash` mới đang nằm trong DB, PostgreSQL sẽ **ghi đè dữ liệu cũ đè bẹp dữ liệu mới hơn trên Shadow và xóa `_source_ts` về `NULL`**!

---

### V.1. Phương án Khắc phục Duy nhất Tối ưu V2 (Đã Khóa Kín Toàn bộ Lỗ hổng)

1. **Migration mở rộng DDL `cdc_system.failed_sync_logs` (`F8` + `Điểm khuyết 1 & 2`):**
   - Tạo migration mới mở rộng `ALTER TABLE cdc_system.failed_sync_logs ALTER COLUMN operation TYPE VARCHAR(50)` và `ADD COLUMN IF NOT EXISTS`: `shadow_schema VARCHAR(128)`, `source_ts_ms BIGINT`, `event_date VARCHAR(10)`, `master_table VARCHAR(200)`, `master_binding_id BIGINT`, kèm partial index trên `(status, next_retry_at) WHERE status IN ('pending', 'failed', 'retrying', 'dead_letter')`.
   - Vá đồng bộ cả **4 điểm ghi vào `failed_sync_logs`**:
     - `batch_buffer_logs.go`, `batch_buffer_dlq.go`, `dlq_helper.go`: điền đầy đủ `shadow_schema`, `source_db`, `source_table`, `kafka_topic/partition/offset`, `source_ts_ms`, `event_date = shadow.ResolveEventDateHCM(sourceTsMs, now)`, `max_retries = 5`.
     - `transmute_poison_pill_split.go` (`F4`): ghi bản ghi Poison Pill chặng Master vào `failed_sync_logs` với `operation = 'master_poison_pill'`, `shadow_schema`, `target_table = shadowTable`, `master_table`, `master_binding_id`, `source_ts_ms`, `event_date` (khử trùng lặp theo `(shadow_schema, target_table, master_binding_id, record_id)` đang chưa `resolved`).

2. **Cơ chế Lease-Claim Nguyên tử, Đúng `shadowDB` & Cổng OCC Chống Ghi Đè Cũ trong `DLQWorker` (`F3`, `F7`, `F9` + `Lỗi A` + `Điểm khuyết 3`):**
   - **Pre-flight & Cutoff Guard cho dữ liệu tồn đọng trên Production:** Khi khởi động `DLQWorker`, ghi log thống kê số lượng bản ghi tồn đọng theo `(status, source_ts_ms IS NOT NULL)` và áp dụng `MaxAutoReplayAge` (mặc định `72h`, cấu hình được): các bản ghi mồ côi lịch sử cũ hơn ngưỡng hoặc thiếu `source_ts_ms` từ thời `DLQStateMachine` cũ **không được tự động `DO UPDATE` đè lên DB**.
   - **Atomic Lease Claim trong SQL (`Lỗi A`):** Claim từng bản ghi bằng 1 lệnh `UPDATE ... RETURNING retry_count` duy nhất kèm `created_at = ?` (kích hoạt Partition Pruning), lọc `status IN ('pending', 'failed', 'retrying') AND (next_retry_at IS NULL OR next_retry_at <= ?)` và đặt ngay **`next_retry_at = now + LeaseDuration` (`5 phút`)**, **`retry_count = retry_count + 1`**. Nếu 2 worker hoặc CMS đụng nhau, chỉ đúng 1 bên nhận dòng trả về; nếu pod crash/OOM giữa chừng, sau `5 phút` lease tự hết hạn để chu kỳ sau thu hồi an toàn.
   - **Thực thi qua `MetadataRegistryService` + `DynamicMapper` + `ConnectionManager` + OCC Guard (`F7`, `F9`):**
     - Phân giải cấu hình V2 theo `(shadow_schema, target_table)` và lấy đúng kết nối `shadowDB` (giống `BatchBuffer.resolveDB`), chạy `DynamicMapper` sinh `MappedData` + tính `md5Hex` chuẩn.
     - **Bắt buộc bảo toàn `srcTsMs`:** ưu tiên `r.SourceTsMs` đã lưu trong `failed_sync_logs`; nếu bằng `0` thì trích xuất đa kiểu (`int64`, `float64`, `$date`, `RFC3339`) từ `raw_json`.
     - **Chốt chặn OCC tuyệt đối:**
       - Nếu `srcTsMs > 0`: chạy `BuildUpsertSQLInSchema` (cổng `OCC Time Guard` `_source_ts < EXCLUDED._source_ts` hoạt động). Nếu `Exec` không lỗi và `RowsAffected > 0` -> bắn `publishTransmuteTrigger` sang Master. Nếu `Exec` không lỗi nhưng `RowsAffected == 0` -> dòng trên Shadow đã có phiên bản mới hơn (`_source_ts >= srcTsMs`) hoặc trùng `_hash`, đánh dấu `resolved` (`resolved_by = 'dlq-occ-superseded'`) và **không bắn payload cũ** sang Master!
       - Nếu `srcTsMs <= 0` (bản ghi legacy thiếu timestamp): **tuyệt đối cấm chạy `DO UPDATE` không có OCC** — chỉ thực thi `INSERT ... ON CONFLICT DO NOTHING` (chỉ điền nếu bản ghi thực sự đang khuyết trên Shadow; nếu đã tồn tại dòng có sẵn trên Shadow thì giữ nguyên dòng mới trên Shadow và đánh dấu `resolved_by = 'dlq-existing-preserved'`).

3. **Hoàn tác Tức thì khi `Dispatch` Thất bại trên CMS `RetryFailedLog` (`F5`, `F6` + `Lỗi B`):**
   - `MarkRetrying` trên CMS sử dụng CAS + lease `2 phút`: `WHERE id = ? AND ((status IN ('pending', 'failed', 'dead_letter')) OR (status = 'retrying' AND next_retry_at <= NOW()))`, **không tự cộng `retry_count` ở CMS** (để worker quản lý thống nhất bộ đếm thực thi) và lưu lại `prevStatus := log.Status`.
   - Nếu `h.bus.Dispatch(ctx, cmd)` trả `derr != nil`, gọi ngay `RevertFailedLogClaimCommand` trả `status = prevStatus`, `next_retry_at = NOW()` để người vận hành bấm lại được ngay hoặc `DLQWorker` quét lại ở nhịp kế tiếp.
   - Nâng cấp `DataIntegrity.tsx` hiển thị đủ `pending | failed | retrying | dead_letter`, lọc theo trạng thái/pipeline, xem `raw_json` (đã mask PII), `Bulk Retry` và `Resolve/Ignore`.

4. **Chuẩn hóa `GetDailyFlow` khớp `event_date` & Dòng DB Vật lý (`F1`, `F2` + `Điểm khuyết 2`):**
   - Loại trừ `'execute-heal-b'`, `'recon-heal'`, `'heal'`, `'auto-resume'` khỏi cột *4. Master CDC Stream*.
   - CTE `fsl_daily` trên `cdc_system.failed_sync_logs` vừa lọc `created_at >= NOW() - ((? + 2) * INTERVAL '1 day')` (giữ Partition Pruning trên bảng phân vùng tháng), vừa gom nhóm theo **`COALESCE(NULLIF(f.event_date, ''), TO_CHAR(f.created_at AT TIME ZONE 'UTC' + (? * INTERVAL '1 minute'), 'YYYY-MM-DD'))`** và lọc đúng `(f.shadow_schema, f.target_table)` cho các dòng `f.status IN ('pending', 'failed', 'retrying', 'dead_letter')` -> khớp tuyệt đối trục `event_date` GMT+7 với `cdc_activity_log`, và tự động gỡ `CÓ LỆCH` khi các dòng lỗi đã `resolved`.
   - Sửa `isMasterIncomplete` so theo dòng vật lý `(rec.Shadow.Written > rec.Master.Written) && (rec.Shadow.Written > rec.Master.Total)`.

---

### Code Demo Đề xuất V2 (Đã Vá Triệt để Lỗi A, Lỗi B & 3 Điểm Khuyết)

```sql
-- Target: cdc-cms-service/migrations/schema/recon_dlq/105_alter_failed_sync_logs_dlq_v2.sql
ALTER TABLE cdc_system.failed_sync_logs
    ALTER COLUMN operation TYPE VARCHAR(50),
    ADD COLUMN IF NOT EXISTS shadow_schema     VARCHAR(128),
    ADD COLUMN IF NOT EXISTS source_ts_ms      BIGINT,
    ADD COLUMN IF NOT EXISTS event_date        VARCHAR(10),
    ADD COLUMN IF NOT EXISTS master_table      VARCHAR(200),
    ADD COLUMN IF NOT EXISTS master_binding_id BIGINT;

CREATE INDEX IF NOT EXISTS idx_fsl_active_lease
    ON cdc_system.failed_sync_logs (status, next_retry_at)
    WHERE status IN ('pending', 'failed', 'retrying', 'dead_letter');
```

```go
// Target: centralized-data-service/internal/service/recon/dlq_worker.go
const dlqClaimLease = 5 * time.Minute

func (w *DLQWorker) retryOne(ctx context.Context, r shadow.FailedSyncLog) {
	now := time.Now().UTC()
	leaseUntil := now.Add(dlqClaimLease)

	// 1. Atomic Lease Claim + cộng retry_count trực tiếp trong SQL + Partition Pruning qua created_at
	var claimed struct {
		RetryCount int `gorm:"column:retry_count"`
	}
	tx := w.db.WithContext(ctx).Raw(
		`UPDATE cdc_system.failed_sync_logs
		    SET status = 'retrying',
		        last_retry_at = ?,
		        next_retry_at = ?,
		        retry_count = retry_count + 1
		  WHERE id = ?
		    AND created_at = ?
		    AND status IN ('pending', 'failed', 'retrying')
		    AND (next_retry_at IS NULL OR next_retry_at <= ?)
		    AND retry_count < ?
		  RETURNING retry_count`,
		now, leaseUntil, r.ID, r.CreatedAt, now, w.cfg.MaxRetries,
	).Scan(&claimed)
	if tx.Error != nil || tx.RowsAffected == 0 {
		return
	}

	// 2. Thực thi ghi đích thật (Master Transmute hoặc Shadow Upsert có cổng OCC _source_ts)
	var applyErr error
	var resolvedBy = "dlq-worker"
	if r.Operation == "master_poison_pill" {
		applyErr = w.tryApplyMasterTransmute(ctx, r)
	} else {
		var outcome string
		outcome, applyErr = w.tryApplyShadowWithOCCGuard(ctx, r)
		if outcome != "" {
			resolvedBy = outcome
		}
	}

	// 3. Verify-Before-Resolve: chỉ đánh dấu resolved khi thực thi không lỗi (kèm created_at pruning)
	if applyErr == nil {
		w.db.WithContext(ctx).Exec(
			`UPDATE cdc_system.failed_sync_logs
			    SET status = 'resolved', resolved_at = ?, resolved_by = ?, next_retry_at = NULL, last_error = NULL
			  WHERE id = ? AND created_at = ?`,
			now, resolvedBy, r.ID, r.CreatedAt,
		)
		return
	}

	errMsg := truncate(applyErr.Error(), 2000)
	if claimed.RetryCount >= w.cfg.MaxRetries {
		w.db.WithContext(ctx).Exec(
			`UPDATE cdc_system.failed_sync_logs
			    SET status = 'dead_letter', last_error = ?, next_retry_at = NULL
			  WHERE id = ? AND created_at = ?`,
			errMsg, r.ID, r.CreatedAt,
		)
		return
	}
	w.db.WithContext(ctx).Exec(
		`UPDATE cdc_system.failed_sync_logs
		    SET status = 'retrying', next_retry_at = ?, last_error = ?
		  WHERE id = ? AND created_at = ?`,
		now.Add(BackoffDelay(claimed.RetryCount)), errMsg, r.ID, r.CreatedAt,
	)
}
```

```go
// Target: cdc-cms-service/internal/api/recon/reconciliation_handler_retry.go
prevStatus := log.Status
markCmd := recon.MarkFailedLogRetryingCommand{
	FailedLogID: log.ID,
	LeaseUntil:  time.Now().UTC().Add(2 * time.Minute),
	UpdatedBy:   user,
}
if _, merr := h.bus.Execute(markCtx, markCmd); merr != nil {
	return c.Status(409).JSON(fiber.Map{"error": merr.Error()})
}

res, derr := h.bus.Dispatch(ctx, cmd)
if derr != nil {
	revertCtx := messaging.WithMetadata(c.UserContext(), user, c.Get("X-Correlation-Id"), markIdem+":revert")
	_, _ = h.bus.Execute(revertCtx, recon.RevertFailedLogClaimCommand{
		FailedLogID:   log.ID,
		RestoreStatus: prevStatus,
		DispatchError: derr.Error(),
	})
	return c.Status(500).JSON(fiber.Map{"error": derr.Error()})
}
```

---

## Phần VI. Hồ sơ Kiểm định Decision Gate (`/laya_router`)
- **DG0 (`Pre-Plan Critique`):** Hồ sơ tại `06_laya_summary_dg0_20261125T094603.json`.
- **DG3 (`Audit Findings F1..F9`):** Hồ sơ tại `06_laya_summary_dg3_*.json`.
- **DG1/DG2 (`Solution & Code Demo V2`):** Hồ sơ tại `06_laya_summary_dg1_*.json`.
- **Trạng thái:** Đã nhận phê duyệt **Phương án 1** dọn sạch Nhóm C theo yêu cầu User (`2026-11-25T13:20`).

---

## Phần VII. Kế hoạch Dọn sạch Nhóm C (Phương án 1 — Miễn trừ ngưỡng 600 LOC cho 4 file cũ)

### 1. Phạm vi & Miễn trừ đã được User chốt
- **Miễn trừ `< 600` LOC:** Giữ nguyên cấu trúc file gốc cho 4 file cũ (`server_setup.go`, `recon_read_repo_gorm.go`, `useReconStatus.ts`, `DataIntegrity.tsx`); cấm tuyệt đối tách code không liên quan sang file mới.
- **Xóa sạch 6 file Nhóm C:**
  - `centralized-data-service`: xóa `internal/server/server_setup_http.go`, `internal/server/server_setup_dlq.go`; trả nguyên vẹn khối Fiber HTTP và nối dây `DLQExecutor` / `DLQWorker` trực tiếp trong `internal/server/server_setup.go`.
  - `cdc-cms-service`: xóa `internal/infra/persistence/recon/recon_read_failed_logs_gorm.go`; trả toàn bộ query về `internal/infra/persistence/recon/recon_read_repo_gorm.go`, chỉ bổ sung lọc multi-status và `shadow_schema` tại chỗ.
  - `cdc-cms-web`: xóa `src/hooks/useReconActivity.ts`, `src/hooks/useFailedSyncLogs.ts`, `src/components/recon/FailedSyncLogsTab.tsx`; khôi phục `src/hooks/useReconStatus.ts` (chỉ cập nhật `FailedLog` / `useFailedLogs` / `useRetryFailedMutation` tại chỗ) và `src/pages/DataIntegrity.tsx` (chỉ thêm `<Select>` lọc `pending | failed | retrying | dead_letter | resolved | all`, tag trạng thái và điều kiện nút `Thử lại` tại chỗ — không vẽ mới Drawer hay tách component).
- **Giữ nguyên:** Lõi Nhóm A + B (migration `105`, 4 nhánh ghi DLQ, `DLQExecutor` + `DLQWorker`, CMS retry rollback, `GetDailyFlow`), bản vá `json.Number` tại `schema_adapter_coerce.go`, và toàn bộ integration tests.

### 2. Code Demo 1-1 cho 4 File Gốc Sau Dọn Nhóm C
- **`centralized-data-service/internal/server/server_setup.go`:** Xóa import `handlerdlq` (`L24`) và block dead code `dlqHandler`/`DLQStateMachine` (`L194-202`), khởi tạo `dlqExecutor` + `dlqWorker` trực tiếp sau `transmuteHandler` (`L299`), nối `.WithDLQExecutor(dlqExecutor)` vào `signalOnlyHandler` (`L394`) & `sysOpsHandler` (`L473`), giữ nguyên 100% khối Fiber HTTP (`L545-605`).
- **`cdc-cms-service/internal/infra/persistence/recon/recon_read_repo_gorm.go`:** Giữ nguyên file gốc, chỉ cập nhật `failedLogsBase` (`L313-355`), `retryScopeQuery` (`L426-450`) thêm `COALESCE(NULLIF(f.shadow_schema, ''), sb.shadow_schema)` và các cột V2, cùng `ListFailedLogs` (`L505-551`) hỗ trợ multi-status phẩy & lọc `shadow_schema`.
- **`cdc-cms-web/src/hooks/useReconStatus.ts`:** Giữ nguyên toàn bộ file gốc (`useReconReport`, `usePipelineActivityLog`, `useDailyFlow`, ...), chỉ thêm `UNRESOLVED_DLQ_STATUS`, bổ sung field V2 trên `FailedLog`, đổi mặc định `useFailedLogs(pageSize = 200, status = UNRESOLVED_DLQ_STATUS)` (bỏ gửi param `status` khi `status === 'all'`) và invalidate `['failed-logs']`/`['daily-flow']` trong `useRetryFailedMutation`.
- **`cdc-cms-web/src/pages/DataIntegrity.tsx`:** Giữ nguyên toàn bộ cấu trúc file gốc, chỉ thêm `failedStatusFilter` state + `<Select>` lọc `pending | failed | retrying | dead_letter | resolved | all` ngay trên `<Table>` của tab `Lỗi đồng bộ`, cập nhật tag 5 trạng thái và mở nút `Thử lại` cho `pending | failed | dead_letter` và `retrying` đã hết lease (`next_retry_at <= now`).
