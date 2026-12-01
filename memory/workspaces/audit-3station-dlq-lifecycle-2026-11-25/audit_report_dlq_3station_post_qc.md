---
tier: T2
mode: audit-propose-only
suffix: dlq_3station_post_qc
verdict: REQUEST_CHANGES
---

# Báo cáo Kiểm toán Phản biện Gắt gao Sau Thực thi (`audit_report_dlq_3station_post_qc.md`)

- **Workspace:** `audit-3station-dlq-lifecycle-2026-11-25` | **Ngày kiểm toán:** `2026-11-26`
- **Chế độ:** **Read-Only / Propose-Only (`L034`, `L053`)** — chưa chỉnh sửa bất kỳ dòng source code nào trên 3 repo.
- **Kết luận QC (`Verdict`):** **`REQUEST_CHANGES` (KHÔNG NÊN COMMIT NGAY)** — phát hiện **`2` lỗi `P0`**, **`1` vi phạm bất biến kiến trúc `S0` (`CP-1`)**, **`5` lỗi `P1`**, **`2` thiếu sót kiến trúc/phạm vi (`S1`)**, và **`3` điểm suy diễn / mâu thuẫn trong báo cáo & bộ test trước đó**.
- **Hồ sơ Decision Gate `DG3`:** [`06_laya_summary_dg3_20261126T092949.json`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/audit-3station-dlq-lifecycle-2026-11-25/06_laya_summary_dg3_20261126T092949.json) (`3 ACCEPT` trực tiếp + `4 FLAG` đã đối chiếu `REF:` tuyệt đối -> cổng `DG3` hợp lệ).

---

## 0. Bảng Tóm tắt Toàn bộ Phát hiện (`QC-01` .. `QC-13`)

| Mã | Mức độ | Repo / Thành phần | Tóm tắt Sai phạm / Thiếu sót (Gắn `file:line`) | Loại |
| :--- | :---: | :--- | :--- | :--- |
| **`QC-01`** | **`P0`** | `centralized-data-service` | `DLQExecutor` **biến sự kiện DELETE (`op='d'`) thành UPSERT sống lại** (`cols["_deleted"] = false` tại `dlq_executor_helpers.go:153`, `IsDelete: false` tại `:187`, không rẽ nhánh delete tại `dlq_executor.go:448-477`). | Bug dữ liệu |
| **`QC-02`** | **`P0`** | `cdc-cms-service` + `centralized-data-service` | `GetDailyFlow` sai trực tiếp so với plan `09_tasks_solution:130`: (a) dùng `==` thay vì `>=` (`activity_log_read_repo_gorm.go:465`) làm **3 trong 4 ngày `CẢNH BÁO` giả (`2026-11-20`, `2026-11-18`, `2026-11-16`) vẫn còn nguyên**; (b) `kafka_consumer.go:457` & `batch_buffer.go:471` không ghi `record_id` vào `cdc_activity_log.details` khiến `dlq_daily` (`L341-363`) **đếm đúp `2`** khi chưa xử lý và **không bao giờ gỡ `CÓ LỆCH`** khi đã `resolved`; (c) `NOT EXISTS` (`L352-362`) thiếu khóa ngày -> che mất lỗi mới cùng `record_id` ở ngày sau. | Bug nghiệp vụ & Lệch plan |
| **`QC-08`** | **`S0`** | `centralized-data-service` | `dlq_helper.go:45-46` dùng **`routes[0]`** sau `ResolveSourceRoutes` — vi phạm trực tiếp bất biến **`CP-1`** trong `review_profile.md:22` (*"1→N shadow cấm `routes[0]`"*). | Kiến trúc `S0` |
| **`QC-03`** | **`P1`** | `centralized-data-service` | `dlq_executor_helpers.go:75-85` (`resolveShadowDB`) **nuốt lỗi `connMgr.GetShadowDB` và rơi im về `defaultShadowDB`/`e.db`** (ghi nhầm DB khi custom Shadow DB trục trặc); `resolveShadowTarget` (`L65-70`) fallback bỏ lọc `shadow_schema` (trỏ nhầm pipeline trùng tên bảng `L088`). | Bug routing `F7` |
| **`QC-04`** | **`P1`** | `centralized-data-service` | **Double-masking & lệch `_hash`**: `failed_sync_logs.raw_json` đã bị mask lúc ghi (`batch_buffer_logs.go:30`, `dlq_helper.go:71`), nhưng `dlq_executor.go:429-433` lại đưa tiếp vào `DynamicMapper.MapData` (mask lần 2 hỏng HMAC/AES) và tính `CalculateHash` trên bản đã mask (lệch với `event_handler.go:363` tính trên bản gốc). | Bug dữ liệu / OCC |
| **`QC-05`** | **`P1`** | `centralized-data-service` + `cdc-cms-service` | **3 lỗ hổng Concurrency/Lease:** (a) `recon_sysops_handler.go:162` tính `row.RetryCount + 1` trên RAM Go + thiếu guard `resolved` + không gia hạn lease > `2m`; (b) `dlq_worker.go:229,235,314` thiếu per-row timeout (rủi ro chạy chồng sau `5m`), dùng `now` cũ, bỏ qua cột `max_retries` từng dòng, `refreshStuckGauge` full scan mọi partition; (c) `reconciliation_handler_retry.go:44-95` + `nats_command_bus.go:173`: client gửi lại cùng `Idempotency-Key` sau lỗi `Dispatch` bị cache `K1:mark` -> bỏ qua `ClaimForManualRetry`; bỏ qua lỗi revert (`_, _`); `dead_letter` kẹt `retrying` nếu Core NATS rớt. | Concurrency / Lease |
| **`QC-06`** | **`P1`** | `centralized-data-service` | (a) `transmute_poison_pill_dlq.go:42-52` gọi DB `masterBindingRepo.GetByID` rồi vứt bằng **`_ = mb`** và gán tên bảng Master vào `target_table`; (b) `dlq_helper.go:125-127` lấy `msg.Time.UnixMilli()` làm `source_ts_ms` khi JSON hỏng -> vô hiệu hóa chốt chặn `F9` (`source_ts_ms <= 0`); (c) `batch_buffer_dlq.go:87-90` & `batch_buffer_logs.go:39-42` bỏ trống `SourceDB` và gán nhầm `SourceTable = targetTable`; (d) `failed_sync_log_repo.go:30-59` TOCTOU race & thiếu `created_at` Partition Pruning. | Bug write-path |
| **`QC-07`** | **`P1`** | `cdc-cms-web` | `DataIntegrity.tsx:140-174,389,517`: đổi dropdown sang `resolved` làm thẻ KPI đầu trang `Lỗi đồng bộ` nhảy sang đếm số bản ghi đã xử lý; cột lỗi chỉ hiện `error_message` (ẩn `last_error` lần retry mới nhất); còn 3 lỗi eslint cũ từ `HEAD` (`L121,130,165`). | Bug UI |
| **`QC-09`** | **`S1`** | `centralized-data-service` + `cdc-cms-service` | **Lệch tầng Clean Layered (`review_profile.md:8,33`)**: `dlq_executor.go` / `dlq_worker.go` (`service`) và `batch_buffer_dlq.go` / `dlq_helper.go` (`handler`) bắn thẳng Raw SQL xuống `failed_sync_logs` bỏ qua `FailedSyncLogRepo`; gói chết `internal/handler/dlq/` và hàm chết `dlq_worker.go:294`, `failed_sync_log_repo.go:76` vẫn còn trong repo; 2 repo cùng ghi `failed_sync_logs`. | Kiến trúc `S1` |
| **`QC-10`** | **`S1`** | `09_tasks_solution` vs `08_tasks` | Hạng mục `Bulk Retry` và `Resolve/Ignore` nêu tại `09_tasks_solution:125` chưa được làm nhưng `08_tasks` vẫn tick `[x]` toàn bộ mà không ghi chú hoãn/cắt phạm vi. | Lệch tài liệu |
| **`QC-11`** | **`S1`** | Bộ Integration Tests | **Suy diễn vượt phạm vi test thật (`L066`)**: `dlq_v2_postgres_integration_test.go:286-292` chạy với `dynamicMapper = nil`, `masking = nil`, `connMgr = nil`, `js = nil` và fake `recordingTransmuteRunner` (nếu `nats.Connect` lỗi thì im lặng bỏ qua assert trigger); `reconciliation_handler_dlq_v2_test.go:33-65` dùng `testCommandBus` không có idempotency cache; `activity_log_dlq_v2_test.go:60-97` chỉ test ca `5564 == 5564` và `transmute_poison_pill`. | Suy diễn test |
| **`QC-12`** | **`S1`** | `audit_report_dlq_3station_audit.md` | **Mâu thuẫn nội tại tài liệu**: dòng `L22-L100` vẫn khẳng định 6 file Nhóm C (`FailedSyncLogsTab.tsx`, `server_setup_http.go`, ...) tồn tại và mọi file `< 600` LOC — trái ngược hoàn toàn với Section 7 (`L113-L148`) và hiện trạng 3 repo sau Phương án 1. | Báo cáo lỗi thời |
| **`QC-13`** | **`S1`** | Quy trình S3 → S6 | Vi phạm `L027` (cũ `L026`, Code Demo ~103 dòng vs diff 44 file), bỏ sót đọc `review_profile.md` trước khi code (`L006`), và dính bẫy Tautological Integration Test (`L060`, `L066`). | Phản tỉnh quy trình |

---

## 1. [Line-by-Line Diff & Task Critique] Phân tích Chi tiết Từng Lỗi Kèm Bằng chứng `file:line`

### 1.1. `QC-01` (`P0`): `DLQExecutor` Làm Sống lại Bản ghi Đã Xóa (`op = 'd'`)
- [`dlq_timestamp_parser.go:35-43`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_timestamp_parser.go#L35-L43) giải nén `before` khi `opStr == "d"`, nhưng toàn bộ tầng thực thi phía sau **không hề có nhánh xử lý DELETE**:
  - [`dlq_executor_helpers.go:153`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_executor_helpers.go#L153): `cols["_deleted"] = false` (gán cứng!).
  - [`dlq_executor.go:448-477`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_executor.go#L448-L477): chỉ gọi `BuildUpsertSQLInSchema` hoặc `BuildInsertIfAbsentSQLInSchema`, không gọi soft-delete (`_deleted = true`) khi `r.Operation == "d" || r.Operation == "delete"`.
  - [`dlq_executor_helpers.go:187`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_executor_helpers.go#L187): `IsDelete: false` (gán cứng khi bắn sang Master!).

### 1.2. `QC-02` (`P0`): `GetDailyFlow` Sai Plan, Còn 3 Trong 4 Ngày `CẢNH BÁO` Giả & Không Gỡ Được `CÓ LỆCH` Cho Lỗi Shadow
- **Sai toán tử so sánh dòng DB vật lý:**
  - Kế hoạch [`09_tasks_solution_dlq_3station_audit.md:130`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/audit-3station-dlq-lifecycle-2026-11-25/09_tasks_solution_dlq_3station_audit.md#L130) yêu cầu so `(rec.Shadow.Written > rec.Master.Written) && (rec.Shadow.Written > rec.Master.Total)`.
  - Thực tế [`activity_log_read_repo_gorm.go:464-468`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go#L464-L468) viết `rec.Master.Written == rec.Shadow.Written`. Khi đối chiếu số thật của `order_updates_bvb`: `2026-11-20` (`5,405` vs `5,407`), `2026-11-18` (`3,878` vs `3,881`), `2026-11-16` (`4,394` vs `4,398`) đều có `Master.Written > Shadow.Written` nên `coalescedPhysicalMatch` trả **`false`**, giữ nguyên **`CẢNH BÁO` giả** cho 3 trong 4 ngày!
- **Đếm đúp & không tự gỡ `CÓ LỆCH` cho lỗi Shadow:**
  - [`kafka_consumer.go:457-461`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/kafka_consumer.go#L457-L461) và [`batch_buffer.go:471-476`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer.go#L471-L476) ghi `status='error'` vào `cdc_activity_log` **không kèm `record_id` trong `details`**.
  - Trong [`activity_log_read_repo_gorm.go:341-363`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go#L341-L363), nhánh `UNION ALL` sinh khóa `'act:' || e.id::text` (khác với `fs.record_id` của `fsl_scoped`) và câu `NOT EXISTS` so với `''` nên **luôn giữ lại dòng lỗi bất biến trong `cdc_activity_log`**: chưa resolve thì đếm thành `2`, đã resolve vẫn còn `1` (`CÓ LỆCH` không tự biến mất).
- **Che lỗi chéo ngày:** `NOT EXISTS` tại `L352-362` không ràng buộc `fs_res.day_str = e.day_str` (hay `fs_res.resolved_at >= e.started_at`).

### 1.3. `QC-03` (`P1`): Lỗ hổng Routing Database & Schema trong `DLQExecutor`
- [`dlq_executor_helpers.go:75-85`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_executor_helpers.go#L75-L85): `resolveShadowDB` trả `*gorm.DB` (không trả `error`). Nếu `connKey != ""` mà `e.connMgr.GetShadowDB(ctx, connKey)` lỗi kết nối, hàm **âm thầm rơi về `e.defaultShadowDB` (hoặc Control-Plane `e.db`)**, tự phá vỡ chính mục tiêu `F7`.
- [`dlq_executor_helpers.go:65-70`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_executor_helpers.go#L65-L70): `resolveShadowTarget` fallback bỏ điều kiện `shadow_schema = ?` khi không tìm thấy khớp schema, vi phạm cách ly đa schema cùng tên bảng (`L088`).

### 1.4. `QC-04` (`P1`): Double-Masking & Lệch `_hash`
- Cả 3 nhánh ghi Shadow DLQ đã mask `raw_json` trước khi ghi xuống `failed_sync_logs` ([`batch_buffer_logs.go:30`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_logs.go#L30), [`batch_buffer_dlq.go:93`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_dlq.go#L93), [`dlq_helper.go:71`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/dlq_helper.go#L71)).
- Khi retry, [`dlq_executor_helpers.go:145`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_executor_helpers.go#L145) gọi `e.dynamicMapper.MapData(ctx, bindingID, payload)` (vốn có gắn `maskingSvc` tại `server_setup.go:195`), gây **mask chồng lần 2** với các cột HMAC/AES; đồng thời [`dlq_executor.go:433`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_executor.go#L433) tính `utils.CalculateHash(payload)` trên dữ liệu đã mask, khác với [`event_handler.go:363`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/event_handler.go#L363) tính trên `data` chưa mask.

### 1.5. `QC-05` (`P1`): Concurrency, Lease, Timeout & Idempotency
- [`recon_sysops_handler.go:154-169`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/recon/recon_sysops_handler.go#L154-L169): không kiểm tra `row.Status == "resolved"`, không gia hạn lease từ `2m` (CMS) lên `5m`, và tính **`nextRetryCount := row.RetryCount + 1`** trên bộ nhớ Go rồi ghi đè `SET retry_count = ?` (không nguyên tử trong SQL).
- [`dlq_worker.go:204,229,235,314`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_worker.go#L204-L316): (i) `retryOne` chạy với `runCtx` không giới hạn thời gian (< `ClaimLease`); (ii) dùng `now` trước `ExecuteRow` làm `resolved_at` và mốc cộng backoff; (iii) bỏ qua cột `max_retries` từng dòng; (iv) `refreshStuckGauge` chạy `SELECT status, COUNT(*) FROM cdc_system.failed_sync_logs GROUP BY status` quét toàn bộ partition cũ mỗi 5 phút.
- [`reconciliation_handler_retry.go:44-95`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/api/recon/reconciliation_handler_retry.go#L44-L95) & [`nats_command_bus.go:167-175`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/messaging/nats_command_bus.go#L167-L175): nếu `Dispatch` lỗi rồi client gửi lại cùng `Idempotency-Key`, `K1:mark` bị short-circuit trả kết quả cache mà **không chạy lại `ClaimForManualRetry`** trong DB; lỗi từ `RevertFailedLogClaimCommand` bị vứt (`_, _`) nhưng HTTP 500 vẫn trả `"reverted_status": prevStatus`; bản ghi `dead_letter` (`retry_count == 5`) nếu rớt gói Core NATS `cdc.cmd.retry-failed` (`server_setup.go:497`) sẽ nằm ở `retrying` quá hạn lease vì `DLQWorker` lọc `retry_count < 5`.

### 1.6. `QC-06` (`P1`): Các Lỗi Ở 4 Nhánh Ghi DLQ
- [`transmute_poison_pill_dlq.go:42-52`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_poison_pill_dlq.go#L42-L52): gọi `h.masterBindingRepo.GetByID` rồi vứt kết quả bằng **`_ = mb`** -> khi `ShadowTable == ""`, rơi sang gán tên bảng Master vào `target_table` và bỏ trống `shadow_schema`.
- [`dlq_helper.go:125-127`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/dlq_helper.go#L125-L127): fallback sang `msg.Time.UnixMilli()` khi không parse được JSON -> tạo `source_ts_ms > 0` giả theo giờ broker, vô hiệu hóa chốt chặn `ON CONFLICT DO NOTHING` (`F9`).
- [`batch_buffer_dlq.go:87-90`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_dlq.go#L87-L90) & [`batch_buffer_logs.go:39-42`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_logs.go#L39-L42): bỏ trống `SourceDB`, gán `SourceTable = targetTable` (sai so với `09_tasks_solution:109`).
- [`failed_sync_log_repo.go:30-59`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/repository/shadow/failed_sync_log_repo.go#L30-L59): `CreateMasterPoisonPillDeduped` không nằm trong transaction / không có unique guard (TOCTOU giữa 10 worker JetStream) và thiếu điều kiện `created_at >= NOW() - ...` cho Partition Pruning.

### 1.7. `QC-07` (`P1`): Lỗi Hiển thị UI `DataIntegrity.tsx`
- [`DataIntegrity.tsx:140-174,517`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/DataIntegrity.tsx#L140-L174): `activeFailedTotal` dùng chung nguồn `failed` đang gắn với `failedStatusFilter`, nên khi lọc `resolved`, thẻ KPI `Lỗi đồng bộ` trên đầu trang đổi sang hiển thị số dòng đã xử lý.
- [`DataIntegrity.tsx:388-396`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/DataIntegrity.tsx#L388-L396): chỉ hiển thị `error_message`, ẩn `last_error` của các lần retry gần nhất.

---

## 2. [Anti-Smoke-Speculation & Runtime Trace] Kiểm toán Suy diễn & "Báo cáo Quá Sự thật" (`QC-11`, `QC-12`)

1. **Khẳng định vượt quá thực tế test (`QC-11`):**
   - Trong [`dlq_v2_postgres_integration_test.go:286-292`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/test/internal/service/dlq_v2_postgres_integration_test.go#L286-L292): `sharedExec` khởi tạo với `dynamicMapper = nil`, `masking = nil`, `connMgr = nil`, `js = nil` và fake `recordingTransmuteRunner` (`L65-L74`). Nói cách khác, bài test **chưa từng chạy qua `DynamicMapper`, `MaskingService`, `ConnectionManager`, `JetStream`, hay `TransmuterModule` thật** — dù [`audit_report_dlq_3station_audit.md:21,41`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/audit-3station-dlq-lifecycle-2026-11-25/audit_report_dlq_3station_audit.md#L21-L41) trình bày như đã kiểm chứng toàn chuỗi.
   - Trong [`activity_log_dlq_v2_test.go:60-97`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/system/activity_log_dlq_v2_test.go#L60-L97): bài test chỉ tự dựng mẫu `5564 == 5564` và `transmute_poison_pill`, bỏ qua mẫu thật `5407 > 5405` và lỗi Shadow không có `record_id` -> tạo ảo giác đã xử lý xong `F1b` & `F2`.
   - Trong [`reconciliation_handler_dlq_v2_test.go:33-65`](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/api/recon/reconciliation_handler_dlq_v2_test.go#L33-L65): `testCommandBus` không mô phỏng idempotency store của `natsCommandBus` -> bỏ lọt lỗi `Idempotency-Key` replay (`QC-05c`).
   - Kiểm tra trực tiếp DB local (`audit_live_daily_flow.go`): DB local không chứa pipeline `order_updates_bvb` (chỉ có 1 dòng unresolved `retrying/upsert` của bảng khác) -> chưa từng chạy nghiệm thu `GetDailyFlow` trên tập dữ liệu thực tế `order_updates_bvb` của môi trường staging/production.
2. **Mâu thuẫn nội tại trong báo cáo cũ (`QC-12`):**
   - Phần `L22-L100` của [`audit_report_dlq_3station_audit.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/audit-3station-dlq-lifecycle-2026-11-25/audit_report_dlq_3station_audit.md#L22-L100) vẫn liệt kê 6 file Nhóm C đã xóa (`FailedSyncLogsTab.tsx`, `server_setup_http.go`, `server_setup_dlq.go`, `recon_read_failed_logs_gorm.go`, `useFailedSyncLogs.ts`, `useReconActivity.ts`) là còn tồn tại và tuyên bố mọi file `< 600` LOC, mâu thuẫn với Section 7 (`L113-L148`).
3. **Điểm đã xác minh thực sự đúng (không suy diễn):**
   - `FailedLogRow` nhúng `reconmodel.FailedSyncLog` cùng trường `ShadowSchema` trùng tên: đã kiểm chứng thực tế bằng GORM + PostgreSQL rằng `outer.ShadowSchema` nhận giá trị bình thường (không có lỗi scan).
   - `reconciliation_handler_retry.go` import `internal/infra/messaging`: khớp mẫu chuẩn của hơn 10 handler khác trong `cdc-cms-service/internal/api/`.
   - `transmute_realtime_gate.go:23-41`: nhãn `"dlq-retry"` đi qua nhánh `default` và không bị chặn bởi `isRealtimePostIngestTrigger`.

---

## 3. [Concurrency / Timeout-Heartbeat / Data Continuity] Kiểm định 3 Trục Lỗi Hệ thống

| Trục kiểm định | Trạng thái sau QC | Các điểm hở còn sót cần đóng |
| :--- | :---: | :--- |
| **1. Concurrency / Multi-Worker** | **CHƯA ĐẠT** | `QC-05a` (`HandleRetryFailed` không gia hạn lease & tính `retry_count` trên RAM Go); `QC-05c` (replay cùng `Idempotency-Key` bỏ qua `ClaimForManualRetry`); `QC-06d` (`CreateMasterPoisonPillDeduped` TOCTOU giữa 10 worker JetStream). |
| **2. Timeout / Heartbeat / Shutdown** | **CHƯA ĐẠT** | `QC-05b` (`DLQWorker.retryOne` dùng `runCtx` vô thời hạn > `ClaimLease = 5m`, có thể chạy chồng 2 worker khi DB/Mongo chậm); `QC-05c` (`dead_letter` rớt Core NATS `cdc.cmd.retry-failed` không được thu hồi). |
| **3. Data Continuity / Watermark / OCC** | **CHƯA ĐẠT** | `QC-01` (DELETE `op='d'` bị biến thành UPSERT sống lại); `QC-03` (`resolveShadowDB` rơi im sang DB sai); `QC-04` (double-masking & sai `_hash` làm lệch OCC/Recon); `QC-06b` (`msg.Time` vô hiệu hóa chốt chặn `source_ts_ms <= 0`). |

---

## 4. [Architecture, Core Systems & Design Patterns] Đối chiếu `review_profile.md` & `.agent-project.json`

1. **Vi phạm `CP-1` (`S0` — [`review_profile.md:22`](file:///Users/trainguyen/Documents/work/agent/memory/global/project/data-hub/review_profile.md#L22)):** [`dlq_helper.go:45-46`](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/dlq_helper.go#L45-L46) chọn cứng `routes[0]`, làm rơi DLQ của các shadow route `1..N-1` trên pipeline fan-out `1 -> N`.
2. **Vi phạm ranh giới tầng `service > repository` (`S1` — [`review_profile.md:8`](file:///Users/trainguyen/Documents/work/agent/memory/global/project/data-hub/review_profile.md#L8)):** `DLQExecutor` & `DLQWorker` (`internal/service/recon/`) cùng `BatchBuffer` & `KafkaConsumer` (`internal/handler/shadow/`) truy vấn/cập nhật SQL thẳng lên `cdc_system.failed_sync_logs` thay vì tập trung trong `internal/repository/shadow/FailedSyncLogRepo`.
3. **Bất đối xứng Write-Owner (`S1` — [`review_profile.md:33-35`](file:///Users/trainguyen/Documents/work/agent/memory/global/project/data-hub/review_profile.md#L33-L35)):** `cdc_system.failed_sync_logs` thuộc write-owner `centralized-data-service`, nhưng `cdc-cms-service` cũng trực tiếp cập nhật `status`/`next_retry_at` mà `SysOpsHandler.HandleRetryFailed` lại không chia sẻ cùng lease protocol với `DLQWorker`.
4. **Dead Code tồn đọng:** Gói `internal/handler/dlq/` (`dlq_handler.go`, `dlq_state_machine.go` không còn caller nào ngoài binary build cũ), hàm `dlq_worker.go:294` (`buildRetryRawJSON`), và `failed_sync_log_repo.go:76` (`ListPending` chứa `'retry_pending'`).
5. **Điểm tuân thủ tốt:** Không sửa bất kỳ file nào trong danh sách `forbidden_ifelse_files` của `.agent-project.json`; giữ nguyên `INV-1/INV-2` (mở rộng qua `With*` và hàm mới); không nhúng closure mock `*Fn` vào struct production; không `git push`.

---

## 5. [Self-Improvement & Autonomous Self-Healing Loop] Phản tỉnh Quy trình & Bài học Áp dụng

- **3 gốc rễ sai lầm trong chu trình thực thi vừa qua:**
  1. **Vi phạm `L027` (cũ `L026`):** S3 chỉ show ~103 dòng Code Demo rồi S4 tự phình thành 44 file (bao gồm 6 file tự tách refactor). Đã phải tốn thêm 1 vòng Phương án 1 để dọn sạch.
  2. **Bỏ qua đọc L3 Project Profile (`review_profile.md`) trước khi thiết kế/code (`L006`):** Nếu đọc `review_profile.md` ngay ở S2/S3 sẽ không bao giờ viết `routes[0]` (vi phạm `CP-1`) và sẽ gom SQL của `failed_sync_logs` về đúng tầng `repository`.
  3. **Bẫy "Test Tự Biên Tự Diễn" (Tautological Integration Test — `L060`, `L066`):** Khi viết test tích hợp cho chính code mình vừa sửa, em đã vô tình dựng bộ fixture khớp đúng những nhánh mình vừa viết (`5564 == 5564`, `transmute_poison_pill`, `dynamicMapper = nil`, `recordingTransmuteRunner`), bỏ qua các ca thực tế trong chính bảng 14 ngày của User (`5407 > 5405`) và bỏ qua nhánh DELETE (`op='d'`) / lỗi Shadow thiếu `record_id`.
- **Kiểm tra chống trùng bài học (Rule #5):** Cả 3 gốc rễ trên đã được bao phủ trực tiếp bởi `L006`, `L027`, `L060`, `L066`, `L111` trong `lessons.md` (114 bài học hiện hữu) -> không chèn thêm bài học trùng lặp.

---

## 6. [QC, Security Gate & `/laya_router` DG3] Tổng hợp Kiểm định & Đề xuất Lộ trình Vá (Propose-Only)

- **Security Gate:** Không phát hiện secret/password/PII cứng trong diff hiện tại; lưu ý `QC-04` (double-masking trên bảng có `sensitive_fields`) cần được xử lý cẩn thận để không làm sai lệch dữ liệu mã hóa/hash trong Shadow DB.
- **Decision Gate `DG3` (`06_laya_summary_dg3_20261126T092949.json`):** `3` claim `ACCEPT` (`QC-02-DAILYFLOW`, `QC-08-CP1`, `QC-11-TESTSTUBS`) + `4` claim `FLAG` đã đối chiếu `REF:` trực tiếp (`QC-01-DELETE`, `QC-03-SHADOWDB`, `QC-05-SYSOPS`, `QC-06-POISONNOOP`) -> hồ sơ kiểm định `DG3` hợp lệ.
- **Đề xuất Thứ tự Vá Gọn (Chờ Anh chốt phạm vi — em sẽ trình Code Demo 1-1 đầy đủ theo `L027` trước khi sửa 1 dòng code nào):**
  1. **Gói Bắt buộc (`P0` + `S0` — Chặn hỏng dữ liệu & sai bảng 3 trạm):**
     - Vá **`QC-01`**: xử lý đúng nhánh `op == "d" || op == "delete"` trong `DLQExecutor` (soft-delete `_deleted = true` có OCC guard + bắn `IsDelete: true` sang Master).
     - Vá **`QC-02`**: sửa `rec.Master.Written >= rec.Shadow.Written` (`activity_log_read_repo_gorm.go:465`), ghi `"record_id"` trong `kafka_consumer.go:457` (và loại bỏ/scope đúng `cdc_activity_log` error đã có đại diện trong `failed_sync_logs` + khớp `day_str`).
     - Vá **`QC-08`** (`CP-1`): bỏ `routes[0]` trong `dlq_helper.go:45`, ghi DLQ đúng theo toàn bộ `routes` (1→N shadow).
  2. **Gói Độ tin cậy & Concurrency (`P1`):**
     - Vá **`QC-03`**: `resolveShadowDB` trả `(*gorm.DB, error)` cấm fallback sang DB khác khi `connKey != ""`; bỏ fallback mất `shadow_schema` trong `resolveShadowTarget`.
     - Vá **`QC-04`**: tránh double-masking khi replay (chỉ map/mask phần chưa mask hoặc ưu tiên re-fetch nguồn khi bảng có `sensitive_fields`, đồng nhất cách tính `_hash`).
     - Vá **`QC-05`**: `HandleRetryFailed` kiểm tra `resolved`, cộng `retry_count = retry_count + 1` nguyên tử trong SQL, gia hạn lease `5m`; `DLQWorker` đặt per-row timeout < `ClaimLease`, dùng `time.Now().UTC()` tại thời điểm kết thúc, tôn trọng `max_retries` từng dòng, thêm `created_at` pruning cho `refreshStuckGauge`; CMS bỏ dùng `Idempotency-Key` cache cho `MarkFailedLogRetryingCommand` và log/trả lỗi thật nếu revert fail.
     - Vá **`QC-06`**: sửa `_ = mb` trong `transmute_poison_pill_dlq.go:45` để truy ngược `shadow_schema`/`shadow_table` thật; bỏ fallback `msg.Time` giả trong `dlq_helper.go:125`; điền `SourceDB`/`SourceTable` đúng trong `batch_buffer_*`; thêm `created_at` pruning cho `CreateMasterPoisonPillDeduped`.
     - Vá **`QC-07`**: tách đếm KPI `Lỗi đồng bộ` luôn phản ánh `unresolved`, hiển thị `last_error || error_message` trên bảng `DataIntegrity.tsx`.
  3. **Gói Kiến trúc & Test Thật (`S1` — nếu anh muốn làm luôn hay tách PR sau):**
     - Gom Raw SQL `failed_sync_logs` vào `FailedSyncLogRepo`, xóa gói chết `internal/handler/dlq/`, bổ sung test thật cho `op='d'`, `5407 > 5405`, `DynamicMapper`, và `Idempotency-Key` replay.

---

## Phần II. Kết quả Thực thi S4 & S5 Final Adversarial Audit — Gói 3 (`2026-11-26`, Sau `APPROVE`)

> **Kết luận Sau Khi Vá:** **`PASS` 🟢** (xác chứng qua `EV-20261126T100911-8d1e`, `EV-20261126T100843-8a44`, `EV-20261126T100854-696b`, `EV-20261126T100858-c899`, `EV-20261126T100020-96e4`, `EV-20261126T100530-da48`, `EV-20261126T100533-1261`, `EV-20261126T100153-0737`, `EV-20261126T100535-ee80`, `EV-20261126T100956-53a5` và **DG3** `06_laya_summary_dg3_20261126T100705.json`) — Toàn bộ hạng mục trong phạm vi Gói 3 (`QC-01`..`QC-09`, `QC-11`, `QC-12`; `QC-10` tách rõ sang task UX riêng) đã thực thi khớp 1-1 theo [09_tasks_solution_dlq_3station_post_qc.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/audit-3station-dlq-lifecycle-2026-11-25/09_tasks_solution_dlq_3station_post_qc.md): **0 file production mới**, xóa **2 file chết** `internal/handler/dlq/*`, sửa đúng **14 file production + 4 file integration test hiện hữu**.

### 1. S5(a) Rà soát Diff từng dòng, `wc -l` & Security Scan
- **Tuân thủ `L028` (1-1 Parity) & Miễn trừ `< 600` LOC:**
  - `centralized-data-service` (xóa 2 file chết `internal/handler/dlq/{dlq_handler.go,dlq_state_machine.go}`, sửa 11 file production + 2 file test hiện hữu): toàn bộ file không miễn trừ đều `< 600` LOC (`failed_sync_log_repo.go`: 343, `master_binding_repo.go`: 245, `dlq_helper.go`: 255, `dlq_executor.go`: 525, `dlq_executor_helpers.go`: 262, `dlq_worker.go`: 400, `recon_sysops_handler.go`: 476); `server_setup.go` (618 LOC) thuộc miễn trừ của User.
  - `cdc-cms-service` (2 file production + 2 file test hiện hữu): `activity_log_read_repo_gorm.go`: 496 LOC, `reconciliation_handler_retry.go`: 116 LOC.
  - `cdc-cms-web` (1 file production): `DataIntegrity.tsx`: 680 LOC (thuộc miễn trừ của User), `eslint` 0 lỗi / 0 cảnh báo (`EV-20261126T100956-53a5`).
- **Bất biến & Vệ sinh Kiến trúc (`review_profile.md`):**
  - `routes[0]` tại `dlq_helper.go`: `0` kết quả (`CP-1` fan-out `1 → N` qua `resolveDLQTopicScopes`).
  - Tham chiếu `internal/handler/dlq`: `0` kết quả toàn repo.
  - Raw SQL `failed_sync_logs` tại `dlq_executor*.go` / `dlq_worker.go`: `0` câu SQL (gom trọn về `FailedSyncLogRepo`).
  - `INV-1` bảo toàn nguyên vẹn `FailedSyncLogRepo.ListPending` (`EV-20261126T100843-8a44`) & `DLQWorker.BuildRetryRawJSONForTest` (`EV-20261126T100854-696b`).
  - `INV-2` bảo toàn `DynamicMapper.MapData` và mở rộng qua `MapDataPreMasked`.
  - **Security Scan:** `SECURITY_SCAN_CLEAN` — 0 secret/password/PII hardcode, 0 `git push`.

### 2. S5(b) Phản biện Anti-Smoke-Test & Concurrency / Edge Cases (Self-Healing Trong Phiên)
Trong quá trình chạy test tích hợp trên PostgreSQL/NATS thật đã tự bắt & vá sạch **3 lỗi thật** trước khi đóng:
1. **`extractDLQSourceTsMs` gặp `unwrapAvroUnion` trên JSON 1 khóa `{"source":{"ts_ms":...}}`:** sau khi bỏ fallback `msg.Time` (`QC-06b`), test phát hiện `extractSourceTsMs` bị `unwrapAvroUnion` bóc nhầm map 1 khóa thành `float64` -> trả `0`. Đã vá trực tiếp tại `dlq_helper.go:152-172` (đọc `payload` nếu có + `src["ts_ms"]` trước khi fallback `extractSourceTsMs`), không dùng `msg.Time` (`EV-20261126T100858-c899`).
2. **`MarkManualRetryFailure` thiếu cast `?::timestamptz` trong phép cộng `+ INTERVAL`:** test PostgreSQL thật trên `HandleRetryFailed` bắt lỗi SQL parameter typing khiến nhánh lỗi rơi về fallback không cộng `retry_count`. Đã vá tại `failed_sync_log_repo.go:234` (`ELSE (?::timestamptz) + (CASE ...)`), xác chứng trên PG thật (`EV-20261126T100854-696b`).
3. **Wildcard NATS trong test (`cdc.cmd.transmute-shadow*` không khớp `cdc.cmd.transmute-shadow.core-fallback`):** phát hiện qua test `QC-01` (sửa sang `cdc.cmd.transmute-shadow.>`) giúp kiểm chứng thật sự sự kiện `IsDelete: true` & chặn bắn trigger khi `OCCSuperseded` (`EV-20261126T100854-696b`).

### 3. S5(c) Bảng Biên lai Vật lý `EV-...`
| Repo | Lệnh kiểm định | Biên lai `EV-...` | Kết quả |
| :--- | :--- | :--- | :---: |
| `centralized-data-service` | `go vet` trên toàn bộ 12 package thuộc phạm vi sửa & caller | `EV-20261126T100911-8d1e` | `exit=0` PASS |
| `centralized-data-service` | `go test -count=1` trên 11 package (`model/shadow`, `repository/shadow`, `repository/master`, `service/governance`, `service/shadow`, `service/recon`, `handler/shadow`, `handler/master`, `handler/recon`, `server`, `test/internal/repository`) | `EV-20261126T100843-8a44` | `exit=0` PASS |
| `centralized-data-service` | `go test -count=1 -v ./test/internal/service/... -run TestDLQ` (PG + NATS thật: `QC-01,03,04,05a,05b,06d` + `INV-1`) | `EV-20261126T100854-696b` | `exit=0` PASS |
| `centralized-data-service` | `go test -count=1 -v ./internal/handler/shadow/... -run TestShadowDLQWritePaths` (`CP-1` 1→N, `0` source_ts, `SourceDB/SourceTable`, `RawDataPreMasked`) | `EV-20261126T100858-c899` | `exit=0` PASS |
| `cdc-cms-service` | `go vet ./...` | `EV-20261126T100020-96e4` | `exit=0` PASS |
| `cdc-cms-service` | `go test -count=1 -v ./internal/infra/persistence/system/... -run TestGetDailyFlow_PostQC_CoalescedMasterExceedsShadowAndKafkaErrorDedup` | `EV-20261126T100530-da48` | `exit=0` PASS |
| `cdc-cms-service` | `go test -count=1 -v ./internal/infra/persistence/system/... -run TestGetDailyFlow_DLQResolvedHealExclusionAndCoalescedPhysicalMatch` | `EV-20261126T100533-1261` | `exit=0` PASS |
| `cdc-cms-service` | `go test -count=1 -v ./internal/api/recon/... -run TestCMSRetryFailedLog` (dùng `messaging.NewNATSCommandBus` + `cdc_jobs` thật) | `EV-20261126T100153-0737` | `exit=0` PASS |
| `cdc-cms-service` | `go test -count=1 ./internal/api/recon/... ./internal/infra/persistence/recon/... ./internal/app/commands/recon/... ./internal/app/queries/recon/...` | `EV-20261126T100535-ee80` | `exit=0` PASS |
| `cdc-cms-web` | `tsc -b && vite build && eslint src/hooks/useReconStatus.ts src/pages/DataIntegrity.tsx` | `EV-20261126T100956-53a5` | `exit=0` PASS |

> **Minh bạch về các lỗi có sẵn ngoài phạm vi & ranh giới dịch vụ đang chạy (`L048`, `L021`):**
> - Toàn bộ package và test nằm trong phạm vi DLQ / 3 trạm đều đã chạy xanh với biên lai phía trên (`EV-20261126T100911-8d1e` .. `EV-20261126T100956-53a5`).
> - Trên `centralized-data-service` full-suite (`EV-20261126T100156-714d`), có 2 unit test ngoài phạm vi DLQ bị lỗi sẵn từ trước (`TestListTransforms_Deterministic`, `TestTypeResolver_Validate_Whitelist`); đồng thời lúc `10:08` một phiên làm việc khác trên workspace đang sửa dở `internal/service/master/transmuter_batch_size_test.go:292` (ngoài phạm vi task này, em tuyệt đối không chạm vào).
> - Trên `cdc-cms-service` full-suite (`EV-20261126T100207-d913` & `EV-20261126T100150-36b1`), có 3 nhóm test ngoài phạm vi bị lỗi sẵn (`TestNatsClient_EnsureStreams_*`, `TestMasterConnection_Update`, `TestWorker_OK/TransportError`) và 1 test dữ liệu live (`TestGetDailyFlow_RealPostgres_ExportJobsPoisonPillAndMasterDeleted` ngày `2026-10-30`) do bảng `cdc_system.shadow_binding` trên DB local hiện rỗng cho `transaction_history_1` (`shadow_binding transaction_history_1: []`).
> - Theo `L021`, em không dừng hoặc khởi động lại tiến trình `cdc-worker` (`:8082`) / `cdc-cms` (`:8083`) của Anh; bản vá sẽ có hiệu lực khi Anh build và restart dịch vụ.

### 4. S5(e) Decision Gate & Definition of Done (`G1`–`G8`)
- **DG0:** `06_laya_summary_dg0_20261126T094622.json` (đạt cổng kiểm định S2.5)
- **DG1 + DG2:** `06_laya_summary_dg1_20261126T094710.json`, `06_laya_summary_dg2_20261126T094710.json` (đạt cổng kiểm định S3)
- **DG3 sau lần sửa cuối:** `06_laya_summary_dg3_20261126T100705.json` (`A-QC01-DELETE` ACCEPT, `A-QC05C-IDEM` ACCEPT; `A-QC05-ATOMIC`, `A-QC06B-TS` resolved kèm `REF:` & biên lai `EV-20261126T100854-696b`, `EV-20261126T100858-c899`)
- **Gates `G1`–`G8`:** `G1` (khớp 100% `01_requirements_dlq_3station_post_qc.md`), `G2` (Red→Green bắt 3 lỗi thật ở PG/NATS/Avro), `G3` (test tích hợp PG/NATS + build/eslint — `EV-20261126T100854-696b`, `EV-20261126T100956-53a5`), `G4` (concurrency lease + advisory lock + timeout `< lease` + `op='d'` OCC — `EV-20261126T100854-696b`), `G5` (regression 11 packages + `INV-1`/`INV-2` — `EV-20261126T100843-8a44`), `G6` (`GetDailyFlow` `5407 >= 5405` BALANCED & `DLQ` tự về `0` khi `resolved` — `EV-20261126T100530-da48`, `EV-20261126T100533-1261`), `G7` (S5 line-by-line + Security + `DG3` `06_laya_summary_dg3_20261126T100705.json`), `G8` (đầy đủ biên lai `EV-...` trong `audit_report_*` & `05_progress_*`).
