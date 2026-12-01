---
tier: T2
mode: propose-only
suffix: cdc_transmute_dlq_recovery
---

# 09_tasks_solution_cdc_transmute_dlq_recovery.md — Phân Tích Gốc Rễ & Phương Án Tối Ưu Khắc Phục Toàn Diện DLQ `CDC_TRANSMUTE`

## 1. Kết quả Điều tra Thực tế (S2 — Runtime & Codebase, `VERIFIED`)

### 1.1 Bằng chứng Runtime tại thời điểm kiểm tra (`2026-11-26 11:30–11:36 +07:00`)
- **NATS JetStream (`http://127.0.0.1:18222/jsz`):**
  - Hệ thống có 4 stream thực tế: `CDC_EVENTS`, `CDC_TRANSMUTE`, `SCHEMA_CONFIG`, `SCHEMA_DRIFT` — **KHÔNG có stream `CDC_DLQ`**.
  - Stream `CDC_TRANSMUTE` dùng `retention: workqueue`, consumer `transmute-shadow-consumer-v2` có `max_deliver: 5`, `ack_wait: 30s`, `delivered.consumer_seq = 8778` > `stream_seq = 8534` (tổng 244 lượt redeliver tích lũy).
- **PostgreSQL Control-Plane (`gpay-postgres-cdc` / `cdc_dw`):**
  - Bảng `cdc_system.failed_sync_logs` đã có đầy đủ schema DLQ V2 (`migration 105_alter_failed_sync_logs_dlq_v2` applied `2026-11-25 04:24:27+00`), **NHƯNG có 0 dòng mới trong ngày 25–26/11** (bản ghi gần nhất là `2026-11-12 11:16:54 +07:00`).
  - Bảng `cdc_system.cdc_activity_log` có **0 dòng** log tiến trình tự khôi phục DLQ (`operation ILIKE '%dlq%' OR '%retry%'`). Các lỗi transmute gần nhất là lỗi thuộc nhóm `isTransientError`: `id=176208` (`2026-11-26 11:31:37`, `failed to verify master table existence: context canceled`) và `id=174623` (`2026-11-25 16:54:03`, `get master db: ... failed to connect`).
  - Bảng `cdc_system.cdc_alerts` có **0 cảnh báo DLQ** (chỉ có `ReconDrift`, `InfrastructureDown`).

### 1.2 Tổng hợp 7 Nguyên nhân Gốc rễ (`F1..F7`) đối chiếu `file:line`

| ID | Trục vấn đề | Mức độ | Bằng chứng `file:line` | Nguyên nhân gốc rễ |
| :--- | :--- | :---: | :--- | :--- |
| **`F1`** | `CDC_TRANSMUTE` không tự khôi phục | **P0** | `centralized-data-service/internal/handler/master/transmute_consumer_pool.go:336-345,355-372`, `transmute_handler.go:159-186,665-670,757-769`, `transmute_poison_pill_split.go:202-214`, `transmute_realtime_gate.go:139-144` | Khi `CDC_TRANSMUTE` gặp lỗi tạm thời (`isTransientError`: mất kết nối Master DB, bảng Master chưa có, OOM 53200, deadlock, timeout/canceled), lỗi tra cứu metadata `resolveMasterTargets`, panic trong debouncer, hoặc bad payload: JetStream chỉ NAK 4 lần (`2s→4s→6s→8s` ≈ 20s) rồi chạm `MaxDeliver=5` và **`finalizeJetStreamMessage` gọi thẳng `_ = msg.Term()` xóa vĩnh viễn bản tin** khỏi WorkQueue stream mà **KHÔNG ghi 1 dòng nào vào `cdc_system.failed_sync_logs`**. Vì không có dòng trong `failed_sync_logs`, `DLQWorker` hoàn toàn không có gì để tự khôi phục! |
| **`F2`** | `CDC_TRANSMUTE` poison pill lặp thừa 5 lần & nuốt lỗi ghi DLQ | **P1** | `centralized-data-service/internal/handler/master/transmute_poison_pill_split.go:62-69`, `transmute_poison_pill_dlq.go:27-114` | Nhánh poison pill sau khi gọi `recordMasterPoisonPillDLQ` vẫn gọi `task.complete(poisonErr)` vô điều kiện → JetStream vẫn redeliver thêm 4 lần cả batch (gây 5 dòng `transmute_poison_pill` trùng trên `cdc_activity_log`) rồi mới `msg.Term()`. Đồng thời `recordMasterPoisonPillDLQ` nuốt lỗi DB (`void`), chỉ trích `SourceTs/RawData` khi `len(Events)==1`, và để trống `SourceDB`. |
| **`F3`** | `DLQWorker` poll quá chậm (`5m`), chưa hỗ trợ `master_transmute_dlq` & thiếu cơ chế đánh thức tức thì | **P1** | `centralized-data-service/internal/service/recon/dlq_worker.go:50-53`, `server_setup.go:304`, `dlq_executor.go:220-234` | `DLQWorkerConfig` mặc định `PollInterval = 5m` và không có `NotifyNewDLQ()` → bản ghi mới vào DLQ phải chờ tới 5 phút mới được thử lần 1, và sau backoff `1m` vẫn chờ 5 phút nữa. Ngoài ra `isMasterPoisonPillOp` chỉ nhận `master_poison_pill` / `transmute_poison_pill`, chưa nhận loại `master_transmute_dlq` cho bản tin sơ tán từ `CDC_TRANSMUTE`. |
| **`F4`** | Không giữ thông báo lỗi DLQ (mất sau 1h & không ghi `cdc_alerts`) | **P1** | `cdc-cms-service/internal/infra/observability/system_health_alerts.go:105-110,119-263`, `system_health_compute.go:104-125,161-167`, `system_health_queries.go:97-108`, `cdc-cms-web/src/pages/SystemHealth.tsx:487-489` | `ownedAlertNames` hoàn toàn không có rule cho DLQ; worker cũng không ghi lỗi DLQ vào `cdc_system.cdc_alerts`. Banner SystemHealth chỉ dựa vào `count_1h > 0` (tự biến mất sau 1 giờ dù DLQ còn tồn `failed`/`dead_letter`, đồng thời đếm nhầm cả dòng đã `resolved`), và FE **không hề gọi** `/api/alerts/active` hay `/api/alerts/history` dù backend đã có sẵn! |
| **`F5`** | Xóa mất `last_error` khi resolved & UI `DataIntegrity` ẩn/thiếu thông tin khôi phục | **P2** | `centralized-data-service/internal/repository/shadow/failed_sync_log_repo.go:172`, `cdc-cms-web/src/pages/DataIntegrity.tsx:162-187,394-472` | `MarkResolved` gán `last_error = NULL` xóa mất dấu vết lỗi lần thử cuối. `DataIntegrity.tsx` không so khớp `f.master_table` với `p.masterName` trong `filterLogsForActivePipelines` và không hiển thị `master_table`, `last_retry_at`, `next_retry_at`, `resolved_at`, `resolved_by`. |
| **`F6`** | Không có log tiến trình tự khôi phục trong `cdc_activity_log` | **P1** | `centralized-data-service/internal/service/recon/dlq_worker.go:72-85,226-342`, `internal/handler/recon/recon_sysops_handler.go:181,193`, `cdc-cms-web/src/pages/ActivityLog.tsx:48-62,105-136,169` | `DLQWorker` không có `ActivityLogger` — toàn bộ vòng đời claim → retry → backoff / resolved / dead_letter chỉ ghi ra stdout, **0 dòng** trong `cdc_system.cdc_activity_log`. Nhánh manual `HandleRetryFailed` chỉ ghi `retry-failed` không có `details` (`failed_log_id`, `record_id`, `retry_count`, `resolved_by`, `master_table`). |
| **`F7`** | Thiếu telemetry tiến trình `DLQWorker` & hiển thị stream `CDC_DLQ` giả trên `SystemHealth` | **P2** | `centralized-data-service/internal/server/server_setup.go:580-611`, `cdc-cms-service/internal/infra/observability/system_health_queries.go:190-197`, `cdc-cms-web/src/pages/SystemHealthBufferCards.tsx:186` | `/api/v1/internal/stats` chưa trả trạng thái `dlq_worker`; `queryFailedCount` chưa trả tách biệt `unresolved / dead_letter / retrying / resolved_24h` và `recent_dlq_recoveries`; `SystemHealthBufferCards` hiển thị stream `CDC_DLQ` không tồn tại trên NATS. |

---

## 2. Phương Án Tối Ưu Duy Nhất — Bản V2 (Đã Khóa Trọn Vẹn 5 Điểm `REQUEST_CHANGES`)

**Nguyên tắc thiết kế:** Tái sử dụng 100% 3 bảng chuẩn đã có trên Control-Plane (`cdc_system.failed_sync_logs`, `cdc_system.cdc_alerts`, `cdc_system.cdc_activity_log`) — **0 migration DDL mới**, tuân thủ nghiêm `L115`, `L117`, `L095`, `L026`/`L027` (1-1 Parity giữa Code Demo và diff S4), giới hạn `< 600` LOC trên mọi file mở rộng và **1 chủ sở hữu duy nhất** cho `cdc_alerts`.

### Bảng Chốt 5 Điểm `REQUEST_CHANGES`
1. **Điểm 1 [P0 — Write-Before-Ack an toàn tuyệt đối]:**
   - `ExhaustedMessageHook` trả về `error`; hàm bọc `evacuateExhaustedJetStreamMessage` tách ngữ cảnh `context.WithoutCancel(parentCtx)` kèm `context.WithTimeout(..., 10*time.Second)` nên không bị chết theo `context canceled` khi worker shutdown hay request timeout.
   - Tách 2 ngưỡng: ngưỡng sơ tán ở tầng ứng dụng **`EvacuateAtDeliver = 5`** thấp hơn trần **`MaxDeliver = 8`** của JetStream Consumer `transmute-shadow-consumer-v2` (đồng bộ động lên consumer hiện hữu qua `js.UpdateConsumer`).
   - Khi `meta.NumDelivered >= EvacuateAtDeliver` (nhịp 5..8) và `OnExhausted != nil`: **CHỈ gọi `msg.Ack()` khi `OnExhausted(...) == nil`** (lưu bền vững `failed_sync_logs` thành công); nếu `OnExhausted` trả lỗi (`cdc_dw` chập chờn) → **KHÔNG gọi `msg.Ack()` hay `msg.Term()`**, gọi `msg.NakWithDelay(max(delay, 5s))` để NATS tiếp tục redeliver ở các nhịp 6..8. Khi `OnExhausted == nil` (test cũ không gắn repo), giữ nguyên hành vi `_ = msg.Term()` tại `MaxDeliver` để tương thích ngược 100%.
2. **Điểm 2 [P0 — Toàn vẹn dữ liệu Master (Shadow-read + OCC) & 3 nhánh biên `F1`]:**
   - **Khóa cứng nguồn dữ liệu & OCC khi replay `master_transmute_dlq` / `master_poison_pill`:**
     - `DLQExecutor` (tách vào file mới `dlq_master_replay.go`) **TUYỆT ĐỐI KHÔNG** dùng `r.RawJSON` đã mask để ghi xuống Master. Thay vào đó, luôn gọi `TransmuterModule.Run(ctx, masterTable, []string{recordID}, "", "dlq-retry", masterBindingID)` đọc trực tiếp bản ghi gốc từ bảng **Shadow** (`fetchShadowBatch`).
     - **Vá lỗ hổng bypass OCC tại `transmuter.go:545`:** Đổi `runType == "full" || len(chunkIDs) > 0` thành `bypassOCC := runType == "full" || (len(chunkIDs) > 0 && runType != "dlq-retry")` → giữ nguyên cổng OCC `_source_ts` trên cả 4 Master engines (PostgreSQL, MongoDB, MySQL, ClickHouse). Đồng thời thêm bước kiểm tra strict OCC (0ms tolerance) trong `dlq_master_replay.go`: nếu Master đã có `_source_ts > shadowTs` (hoặc `res.OccSkipped > 0` với 0 ghi), trả về `ResolvedByOCCSuperseded` mà không ghi đè bản ghi mới `M2` trên Master!
   - **Nhánh biên 2a (`bad payload` — lỗi JSON unmarshal tại `transmute_handler.go:159`):** Ghi thẳng vào `failed_sync_logs` với **`status = 'dead_letter'`**, `error_type = 'transmute_bad_payload'`, `next_retry_at = NULL`, `retry_count = max_retries` (không bao giờ rơi vào vòng lặp auto-retry vô ích); chỉ `return nil` (ACK) khi ghi DB thành công, nếu ghi DB lỗi trả `err` để JetStream NAK.
   - **Nhánh biên 2b (Lỗi trước fan-out — `resolveMasterTargets` fail hoặc `len(failedReqs) == 0`):** `EvacuateExhaustedMessage` fallback giải mã trực tiếp `msg.Data`, thử gọi lại `resolveMasterTargets` một lần; nếu vẫn lỗi metadata thì ghi 1 dòng với `master_binding_id = NULL`, `master_table = ''`, giữ đủ `shadow_schema`, `shadow_table`, `record_id`, `source_ts_ms`, `event_date`. Phía `DLQExecutor` (`dlq_master_replay.go`) khi gặp `master_binding_id == 0 && master_table == ""` sẽ truy vấn **TOÀN BỘ** `master_binding` đang `is_active = TRUE AND schema_status = 'approved'` cho `(shadow_schema, shadow_table)` (không `LIMIT 1`!) và replay lần lượt tất cả Master targets; chỉ mark `resolved` khi mọi target đều thành công/superseded.
   - **Nhánh biên 2c (Debouncer gộp nhiều NATS message trong `debounce.go`):** Mỗi `msg` sở hữu 1 `shadowMsgTracker` độc lập; `EvacuateExhaustedMessage` giao tập ID của `failedReqs` với tập ID trích trực tiếp từ `msg.Data` (`msgAllowedIDs`) → chắc chắn chỉ sơ tán bản ghi của đúng `msg.Data` bị exhausted giao với đúng `MasterBindingID` bị lỗi. Tại `FailedSyncLogRepo.CreateMasterPoisonPillDeduped`: khử trùng lặp trên mọi operation master DLQ (`operation IN ('master_poison_pill','transmute_poison_pill','master_transmute_dlq')`) theo khóa `(COALESCE(shadow_schema,''), target_table, COALESCE(master_binding_id,0), record_id)` đang unresolved (`status IN ('pending','failed','retrying','dead_letter')`) — tránh nhân bản dòng DLQ!
3. **Điểm 3 [P1 — Một chủ sở hữu duy nhất cho `cdc_system.cdc_alerts`]:**
   - **BỎ HOÀN TOÀN** việc bắn `TransmuteDLQ` / `DLQDeadLetter` trực tiếp từ `centralized-data-service`. Worker chỉ ghi `cdc_system.failed_sync_logs` + `cdc_system.cdc_activity_log`.
   - Giao duy nhất **`cdc-cms-service` (`system_health_alerts.go`)** đối soát và quản lý trọn vòng đời (`Fire` + auto-`Resolve` + lưu lịch sử `/api/alerts/history`) cho 2 alert: `DLQUnresolvedBacklog` (`warning`, `component: "dlq"`) và `DLQDeadLetter` (`critical`, `component: "dlq"`).
4. **Điểm 4 [P1 — Chống bão retry & chống ngập `cdc_activity_log`]:**
   - Bỏ gọi `NotifyNewDLQ()` tức thì (0ms) cho nhánh `transmute_max_deliver` / `master_poison_pill`. Gán **`next_retry_at = now + 20s`** cho `transmute_max_deliver` (và `now + 15s` cho `master_poison_pill`) kết hợp `DLQWorker` `PollInterval = 30s` → có cửa sổ nguội 20–50s cho Master DB hồi phục mà không đốt `retry_count = 1` ngay mili-giây kế tiếp.
   - `DLQWorker` (tách helper mới `dlq_worker_activity.go`) **KHÔNG ghi 2 câu `cdc_activity_log` cho mỗi dòng đơn lẻ**. Thay vào đó, gom kết quả trong mỗi chu kỳ `RunOnce` theo nhóm **`(shadow_schema, source_table, target_table, master_table, master_binding_id)`** và ghi **đúng 1 dòng `cdc_activity_log` / nhóm / chu kỳ** (`operation = "dlq_auto_recover"`, kèm `total_processed`, `resolved`, `occ_superseded`, `retrying`, `dead_letter`, `sample_ids` tối đa 10 ID, `last_error`, `next_retry_at`, `duration_ms`).
5. **Điểm 5 [P2 — Governance `< 600` LOC, `L026` 1-1 Code Parity & UI]:**
   - Tách sẵn **4 file helper đơn trách nhiệm** ngay trong bản thiết kế này để mọi file mở rộng đều `< 600` LOC (và giảm `dlq_executor.go` từ 525→~465, `DataIntegrity.tsx` từ 680→~585):
     1. `[NEW]` `centralized-data-service/internal/service/recon/dlq_master_replay.go` (~165 LOC)
     2. `[NEW]` `centralized-data-service/internal/service/recon/dlq_worker_activity.go` (~110 LOC)
     3. `[NEW]` `cdc-cms-web/src/components/health/DLQRecoveryPanel.tsx` (~155 LOC)
     4. `[NEW]` `cdc-cms-web/src/components/recon/FailedSyncLogColumns.tsx` (~145 LOC)
   - Các file legacy vốn đã `> 600` LOC chỉ sửa tối thiểu đúng phần wiring (1–6 dòng): `transmute_handler.go` (+6), `transmuter.go` (+1), `server_setup.go` (+4), `useReconStatus.ts` (+4), `ReconPipelineGrid.tsx` (+1).
   - **UI:** Đã kiểm chứng `grep` trên `SystemHealth*.tsx` xác nhận `CDC_EVENTS` **chưa có thẻ nào khác** → thay `['CDC_TRANSMUTE', 'CDC_COMMANDS', 'CDC_DLQ']` bằng `['CDC_TRANSMUTE', 'CDC_EVENTS']` (0 trùng lặp) kèm chú thích DLQ lưu ở PostgreSQL `failed_sync_logs`. Tại `FailedSyncLogColumns.tsx` (dùng bởi `DataIntegrity.tsx`), với các dòng `status === 'resolved'` nhưng vẫn giữ `last_error`, hiển thị rõ tag/nhãn **`Lỗi trước khi khôi phục`** màu xám/cam nhạt (không hiển thị đỏ như đang lỗi).

---

## 3. Danh Mục File & Ngân Sách LOC (1-1 Parity Cho S4 — `L026`/`L027`)

| Repo | File | Hiện tại | Dự kiến sau S4 | Phân loại |
| :--- | :--- | :---: | :---: | :--- |
| `centralized-data-service` | `internal/handler/master/transmute_consumer_pool.go` | 411 | ~455 | `< 600` ✅ |
| `centralized-data-service` | `internal/handler/master/transmute_handler_lifecycle.go` | 351 | ~385 | `< 600` ✅ |
| `centralized-data-service` | `internal/handler/master/transmute_poison_pill_dlq.go` | 135 | ~310 | `< 600` ✅ |
| `centralized-data-service` | `internal/handler/master/transmute_poison_pill_split.go` | 302 | ~308 | `< 600` ✅ |
| `centralized-data-service` | `internal/handler/master/transmute_handler.go` | 831 | ~837 | Legacy wiring-only (+6 LOC) |
| `centralized-data-service` | `internal/service/master/transmuter.go` | 1869 | ~1870 | Legacy OCC 1-line fix (+1 LOC) |
| `centralized-data-service` | `internal/repository/shadow/failed_sync_log_repo.go` | 343 | ~365 | `< 600` ✅ |
| `centralized-data-service` | `internal/service/recon/dlq_executor.go` | 525 | ~465 | `< 600` ✅ (giảm 60 LOC) |
| `centralized-data-service` | **[NEW]** `internal/service/recon/dlq_master_replay.go` | 0 | ~165 | `< 600` ✅ |
| `centralized-data-service` | `internal/service/recon/dlq_worker.go` | 400 | ~465 | `< 600` ✅ |
| `centralized-data-service` | **[NEW]** `internal/service/recon/dlq_worker_activity.go` | 0 | ~110 | `< 600` ✅ |
| `centralized-data-service` | `internal/handler/recon/recon_sysops_handler.go` | 476 | ~505 | `< 600` ✅ |
| `centralized-data-service` | `internal/server/server_setup.go` | 618 | ~622 | Legacy wiring-only (+4 LOC) |
| `cdc-cms-service` | `internal/infra/observability/system_health_queries.go` | 229 | ~285 | `< 600` ✅ |
| `cdc-cms-service` | `internal/infra/observability/system_health_compute.go` | 188 | ~215 | `< 600` ✅ |
| `cdc-cms-service` | `internal/infra/observability/system_health_alerts.go` | 293 | ~330 | `< 600` ✅ |
| `cdc-cms-service` | `internal/infra/persistence/system/activity_log_list_clear_gorm.go` | 234 | ~236 | `< 600` ✅ |
| `cdc-cms-web` | `src/hooks/useReconStatus.ts` | 686 | ~690 | Legacy interface-only (+4 LOC) |
| `cdc-cms-web` | `src/hooks/useSystemHealth.ts` | 75 | ~115 | `< 600` ✅ |
| `cdc-cms-web` | **[NEW]** `src/components/health/DLQRecoveryPanel.tsx` | 0 | ~155 | `< 600` ✅ |
| `cdc-cms-web` | `src/pages/SystemHealth.tsx` | 512 | ~524 | `< 600` ✅ |
| `cdc-cms-web` | `src/pages/SystemHealthPanels.tsx` | 568 | ~585 | `< 600` ✅ |
| `cdc-cms-web` | `src/pages/SystemHealthBufferCards.tsx` | 214 | ~218 | `< 600` ✅ |
| `cdc-cms-web` | **[NEW]** `src/components/recon/FailedSyncLogColumns.tsx` | 0 | ~145 | `< 600` ✅ |
| `cdc-cms-web` | `src/pages/DataIntegrity.tsx` | 680 | ~585 | **Giảm xuống `< 600`** ✅ |
| `cdc-cms-web` | `src/pages/ActivityLog.tsx` | 335 | ~348 | `< 600` ✅ |
| `cdc-cms-web` | `src/components/ReconPipelineGrid.tsx` | 1719 | ~1720 | Legacy wiring-only (+1 LOC) |

---

## 4. Code Demo 1-1 Đầy Đủ — Bản V2 (Chờ `APPROVE` trước khi thực thi — `L027`)

### 4.1 `centralized-data-service`

#### (1) `internal/handler/master/transmute_consumer_pool.go`
```go
type ExhaustedMessageHook func(ctx context.Context, msg *nats.Msg, failedReqs []TransmuteRequest, causeErr error) error

type deliveryPolicy struct {
	AckWait           time.Duration
	MaxDeliver        int
	EvacuateAtDeliver int
	NakDelay          time.Duration
	WorkerID          int
	Logger            *zap.Logger
	OnExhausted       ExhaustedMessageHook
}

func (p deliveryPolicy) effectiveEvacuateAt() int {
	if p.EvacuateAtDeliver > 0 {
		return p.EvacuateAtDeliver
	}
	return p.MaxDeliver
}

type TransmuteConsumerPoolConfig struct {
	StreamName        string
	ConsumerName      string
	FilterSubject     string
	WorkerCount       int
	AckWait           time.Duration
	MaxDeliver        int
	EvacuateAtDeliver int
	NakDelay          time.Duration
	WatchdogInterval  time.Duration
	OnExhausted       ExhaustedMessageHook
}
```
Trong `NewTransmuteConsumerPool`:
```go
	if cfg.MaxDeliver <= 0 {
		cfg.MaxDeliver = 5
	}
	if cfg.EvacuateAtDeliver > 0 && cfg.OnExhausted != nil && cfg.MaxDeliver <= cfg.EvacuateAtDeliver {
		cfg.MaxDeliver = cfg.EvacuateAtDeliver + 3
	}
```
Trong `ensureSubscribedLocked` (đồng bộ `MaxDeliver` trên consumer sống mà không xóa consumer):
```go
	} else if info != nil && (info.Config.MaxAckPending != maxAckPending || info.Config.MaxDeliver != p.cfg.MaxDeliver) {
		updatedCfg := info.Config
		updatedCfg.MaxAckPending = maxAckPending
		updatedCfg.MaxDeliver = p.cfg.MaxDeliver
		if updatedInfo, upErr := p.js.UpdateConsumer(p.cfg.StreamName, &updatedCfg); upErr == nil {
			info = updatedInfo
		}
	}
```
Trong `processMessage` & `finalizeJetStreamMessageWithTargets`:
```go
func evacuateExhaustedJetStreamMessage(parentCtx context.Context, msg *nats.Msg, failedReqs []TransmuteRequest, causeErr error, policy deliveryPolicy) error {
	if policy.OnExhausted == nil || msg == nil {
		return nil
	}
	baseCtx := parentCtx
	if baseCtx == nil {
		baseCtx = context.Background()
	}
	evacCtx, cancel := context.WithTimeout(context.WithoutCancel(baseCtx), 10*time.Second)
	defer cancel()
	return policy.OnExhausted(evacCtx, msg, failedReqs, causeErr)
}

func finalizeJetStreamMessage(msg *nats.Msg, hErr error, policy deliveryPolicy) {
	finalizeJetStreamMessageWithTargets(context.Background(), msg, nil, hErr, policy)
}

func finalizeJetStreamMessageWithTargets(parentCtx context.Context, msg *nats.Msg, failedReqs []TransmuteRequest, hErr error, policy deliveryPolicy) {
	if msg == nil {
		return
	}
	meta, err := msg.Metadata()
	if hErr != nil {
		evacAt := policy.effectiveEvacuateAt()
		if err == nil && evacAt > 0 && meta.NumDelivered >= uint64(evacAt) {
			if policy.OnExhausted != nil {
				if evacErr := evacuateExhaustedJetStreamMessage(parentCtx, msg, failedReqs, hErr, policy); evacErr == nil {
					if policy.Logger != nil {
						policy.Logger.Warn("transmute message evacuated to DLQ -> acking from WorkQueue",
							zap.String("subject", msg.Subject),
							zap.Uint64("delivered", meta.NumDelivered),
							zap.Int("evacuate_at", evacAt),
							zap.Error(hErr),
						)
					}
					_ = msg.Ack()
					return
				} else {
					if policy.Logger != nil {
						policy.Logger.Error("transmute DLQ evacuation failed -> keeping message via NakWithDelay (NO Ack/Term)",
							zap.String("subject", msg.Subject),
							zap.Uint64("delivered", meta.NumDelivered),
							zap.Int("max_deliver", policy.MaxDeliver),
							zap.Error(evacErr),
						)
					}
					nakDelay := 5 * time.Second
					if policy.NakDelay > nakDelay {
						nakDelay = policy.NakDelay
					}
					_ = msg.NakWithDelay(nakDelay)
					return
				}
			}
			// Legacy / test mode without OnExhausted hook: terminate at MaxDeliver.
			if policy.MaxDeliver > 0 && meta.NumDelivered >= uint64(policy.MaxDeliver) {
				if policy.Logger != nil {
					policy.Logger.Error("poison pill message exhausted max_deliver, terminating",
						zap.String("subject", msg.Subject),
						zap.Uint64("delivered", meta.NumDelivered),
						zap.Int("worker_id", policy.WorkerID),
						zap.Error(hErr),
					)
				}
				_ = msg.Term()
				return
			}
		}
		// Nhánh NakWithDelay cho các lượt thử < EvacuateAtDeliver
		delay := policy.NakDelay
		if delay <= 0 {
			delay = 2 * time.Second
		}
		if err == nil && meta.NumDelivered > 1 {
			delay = time.Duration(meta.NumDelivered) * delay
		}
		if policy.Logger != nil {
			policy.Logger.Warn("transmute task handler failed, nak with delay",
				zap.String("subject", msg.Subject),
				zap.Int("worker_id", policy.WorkerID),
				zap.Duration("nak_delay", delay),
				zap.Error(hErr),
			)
		}
		_ = msg.NakWithDelay(delay)
		return
	}
	_ = msg.Ack()
}
```
Và guard đầu `processMessage`:
```go
	if err == nil && p.cfg.MaxDeliver > 0 && meta.NumDelivered > uint64(p.cfg.MaxDeliver) {
		if policy.OnExhausted != nil {
			if evacErr := evacuateExhaustedJetStreamMessage(ctx, msg, nil, fmt.Errorf("exceeded max_deliver (%d/%d)", meta.NumDelivered, p.cfg.MaxDeliver), policy); evacErr == nil {
				_ = msg.Ack()
				return
			}
			_ = msg.NakWithDelay(5 * time.Second)
			return
		}
		_ = msg.Term()
		return
	}
```

#### (2) `internal/handler/master/transmute_handler_lifecycle.go` & `transmute_handler.go`
- Trong `shadowMsgTracker`: thêm `parentCtx context.Context` và `failedReqs []TransmuteRequest`; `newShadowMsgTrackerWithContext(ctx, msg, targetCount, policy)` (giữ nguyên wrapper `newShadowMsgTracker` cho tương thích); thêm `completeTargetTask(req TransmuteRequest, err error)` gọi `finalizeJetStreamMessageWithTargets(t.parentCtx, t.msg, failedReqs, finalErr, t.policy)`.
- Tại `transmute_handler.go` (chỉ +6 dòng wiring):
  - Dòng `159-162` (bad payload):
    ```go
    if err := json.Unmarshal(msg.Data, &req); err != nil {
        observability.Ctx(ctx, h.logger).Warn("transmute-shadow: bad payload", zap.Error(err))
        if dlqErr := h.recordBadTransmutePayloadDLQ(ctx, msg.Subject, msg.Data, err); dlqErr != nil {
            return fmt.Errorf("persist bad transmute payload to dead_letter: %w", dlqErr)
        }
        return nil
    }
    ```
  - Dòng `198, 216-221`: dùng `newShadowMsgTrackerWithContext(ctx, msg, len(masterTargets), policy)` và trong `onDone` gọi `tracker.completeTargetTask(targetReq, taskErr)`.

#### (3) `internal/handler/master/transmute_poison_pill_dlq.go` & `transmute_poison_pill_split.go`
```go
const (
	OperationMasterPoisonPill    = "master_poison_pill"
	OperationMasterTransmuteDLQ  = "master_transmute_dlq"
	ErrorTypeTransmuteMaxDeliver = "transmute_max_deliver"
	ErrorTypeTransmuteBadPayload = "transmute_bad_payload"
	transmuteDLQCooldown         = 20 * time.Second
	poisonPillDLQCooldown        = 15 * time.Second
)

func (h *TransmuteHandler) recordMasterPoisonPillDLQ(
	ctx context.Context,
	masterTable string,
	task NatsMsgTask,
	isolatedIDs []string,
	errMsg string,
) bool {
	if h.failedSyncLogRepo == nil || len(isolatedIDs) == 0 {
		return false
	}
	err := h.persistTransmuteDLQRows(ctx, masterTable, task.Req, isolatedIDs, OperationMasterPoisonPill, OperationMasterPoisonPill, errMsg, poisonPillDLQCooldown)
	return err == nil
}

func (h *TransmuteHandler) recordBadTransmutePayloadDLQ(
	ctx context.Context,
	subject string,
	rawData []byte,
	unmarshalErr error,
) error {
	if h.failedSyncLogRepo == nil {
		return nil
	}
	now := time.Now().UTC()
	safeRaw := sanitizeCorruptPayloadJSON(rawData)
	errMsg := governance.SanitizeFreeformText("bad transmute-shadow payload: "+unmarshalErr.Error(), 2000)
	row := &shadowmodel.FailedSyncLog{
		TargetTable:  "cdc_transmute_bad_payload",
		SourceTable:  "cdc_transmute_bad_payload",
		RecordID:     fmt.Sprintf("bad-payload-%d", now.UnixNano()),
		Operation:    OperationMasterTransmuteDLQ,
		RawJSON:      safeRaw,
		ErrorMessage: errMsg,
		ErrorType:    ErrorTypeTransmuteBadPayload,
		KafkaTopic:   firstNonEmpty(subject, "cdc.cmd.transmute-shadow"),
		EventDate:    shadowmodel.ResolveEventDateHCM(0, now),
		RetryCount:   5,
		MaxRetries:   5,
		Status:       "dead_letter",
		NextRetryAt:  nil,
		CreatedAt:    now,
	}
	writeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if err := h.failedSyncLogRepo.Create(writeCtx, row); err != nil {
		metrics.DLQWriteFail.Inc()
		return err
	}
	if h.activity != nil {
		entry := h.activity.Start("transmute_dlq", row.TargetTable, "cdc-transmute-consumer")
		h.activity.FailWithDetails(entry, errMsg, 1, map[string]interface{}{
			"dlq_operation": OperationMasterTransmuteDLQ,
			"error_type":    ErrorTypeTransmuteBadPayload,
			"status":        "dead_letter",
			"subject":       row.KafkaTopic,
		})
	}
	return nil
}

func (h *TransmuteHandler) EvacuateExhaustedMessage(
	ctx context.Context,
	msg *nats.Msg,
	failedReqs []TransmuteRequest,
	causeErr error,
) error {
	if h.failedSyncLogRepo == nil {
		return nil
	}
	if msg == nil {
		return fmt.Errorf("cannot evacuate nil message")
	}
	errMsg := "CDC_TRANSMUTE message exhausted delivery threshold"
	if causeErr != nil && causeErr.Error() != "" {
		errMsg = fmt.Sprintf("CDC_TRANSMUTE exhausted delivery threshold: %s", causeErr.Error())
	}

	// Giải mã msg.Data để xác định tập ID hợp lệ thuộc CHÍNH bản tin này (chống lẫn khi debounce gộp nhiều msg)
	parsedMsg, allowedIDs := parseTransmuteShadowMsgForEvacuation(msg.Data)
	if len(failedReqs) == 0 {
		failedReqs = h.buildFallbackRequestsFromParsedMsg(ctx, parsedMsg)
	}
	if len(failedReqs) == 0 {
		return fmt.Errorf("no evacuation target derived from CDC_TRANSMUTE payload")
	}

	var firstErr error
	for _, req := range failedReqs {
		ids := intersectRecordIDs(collectRequestRecordIDs(req), allowedIDs)
		if len(ids) == 0 {
			ids = collectRequestRecordIDs(req)
		}
		if len(ids) == 0 {
			ids = []string{fmt.Sprintf("msg-%d", time.Now().UTC().UnixNano())}
		}
		if err := h.persistTransmuteDLQRows(ctx, req.MasterTable, req, ids, OperationMasterTransmuteDLQ, ErrorTypeTransmuteMaxDeliver, errMsg, transmuteDLQCooldown); err != nil {
			metrics.DLQWriteFail.Inc()
			if firstErr == nil {
				firstErr = err
			}
			continue
		}
		if h.activity != nil {
			entry := h.activity.Start("transmute_dlq", firstNonEmpty(req.MasterTable, req.ShadowTable, "cdc.cmd.transmute-shadow"), firstNonEmpty(req.TriggeredBy, "cdc-transmute-consumer"))
			h.activity.FailWithDetails(entry, errMsg, int64(len(ids)), withShadowScope(req, map[string]interface{}{
				"master_binding_id": req.MasterBindingID,
				"source_ids":        capSampleIDs(ids, 10),
				"total_ids":         len(ids),
				"dlq_operation":     OperationMasterTransmuteDLQ,
				"cooldown_seconds":  int(transmuteDLQCooldown.Seconds()),
				"subject":           msg.Subject,
			}))
		}
	}
	return firstErr
}
```
Trong `persistTransmuteDLQRows`:
- Dùng `context.WithoutCancel(ctx)` + timeout 5s mỗi lần thử (tối đa 2 lần thử lại nhanh 100ms/300ms khi DB chập chờn).
- Map `eventsByID[ev.SourceID] = ev` cho mọi phần tử của `req.Events` (bảo toàn `SourceTsMs`, `EventDate`, `RawJSON` đã mask chỉ phục vụ hiển thị audit trên UI — **KHÔNG** dùng để replay Master!).
- Gán `nextRetry := now.Add(cooldown); row.NextRetryAt = &nextRetry` (20s cho `transmute_max_deliver`, 15s cho `master_poison_pill`).
- Trả về `error` nếu bất kỳ dòng nào ghi DB thất bại (chống mất dữ liệu!).
- **KHÔNG** ghi vào `cdc_alerts` từ worker (Single Alert Owner = `cdc-cms-service`).
- Tại `transmute_poison_pill_split.go:62-69`:
```go
		persisted := h.recordMasterPoisonPillDLQ(ctx, masterTable, task, isolatedIDs, errMsg)
		poisonErr := fmt.Errorf("%s", errMsg)
		h.replyErr(ctx, task.Msg, task.Req.CorrelationID, "poison_pill_isolated")
		h.publishCompleted(ctx, task.Req, master.TransmuteResult{}, poisonErr, "")
		if persisted {
			task.complete(nil)
		} else {
			task.complete(poisonErr)
		}
		return
```

#### (4) `internal/service/master/transmuter.go` (chỉ 1 dòng tại L545)
```go
				// Giữ cổng OCC _source_ts cho nhánh dlq-retry để bản ghi cũ không bao giờ ghi đè bản ghi mới hơn trên Master
				bypassOCC := runType == "full" || (len(chunkIDs) > 0 && runType != "dlq-retry")
				batchRes = t.processBatch(ctx, masterRow, rules, shadowRows, strat, rc, bypassOCC)
```

#### (5) `internal/repository/shadow/failed_sync_log_repo.go`
- `MarkResolved`: bỏ `, last_error = NULL` để giữ lại bằng chứng lỗi cuối trước khi khôi phục.
- `CreateMasterPoisonPillDeduped`:
  - Khóa dedup trên mọi master DLQ operations: `Where("operation IN ('master_poison_pill', 'transmute_poison_pill', 'master_transmute_dlq')")` theo `(COALESCE(shadow_schema,''), target_table, COALESCE(master_binding_id, 0), record_id)` với `status IN ('pending','failed','retrying','dead_letter')`.
  - Nếu dòng unresolved đã tồn tại (`existingID > 0`), không tạo trùng; nếu chưa tồn tại thì `tx.Create(log)` (giữ nguyên `log.NextRetryAt` nếu caller đã đặt cooldown).

#### (6) `internal/service/recon/dlq_executor.go` & **[NEW]** `internal/service/recon/dlq_master_replay.go`
- Trong `dlq_executor.go` (giảm từ 525 → ~465 LOC):
  ```go
  func (e *DLQExecutor) ExecuteRow(ctx context.Context, r shadow.FailedSyncLog) (string, error) {
      if isMasterTransmuteDLQOp(r.Operation, r.ErrorType) {
          return e.TryApplyMasterTransmuteWithOutcome(ctx, r)
      }
      return e.TryApplyShadowWithOCCGuard(ctx, r)
  }

  // Giữ nguyên wrapper TryApplyMasterTransmute(ctx, r) error để tương thích ngược mọi caller/test cũ (INV-1).
  func (e *DLQExecutor) TryApplyMasterTransmute(ctx context.Context, r shadow.FailedSyncLog) error {
      _, err := e.TryApplyMasterTransmuteWithOutcome(ctx, r)
      return err
  }
  ```
- Trong **[NEW] `internal/service/recon/dlq_master_replay.go`** (~165 LOC):
  ```go
  func isMasterTransmuteDLQOp(op, errType string) bool {
      op = strings.TrimSpace(op)
      errType = strings.TrimSpace(errType)
      return op == "master_poison_pill" ||
          op == "transmute_poison_pill" ||
          op == "master_transmute_dlq" ||
          errType == "master_poison_pill" ||
          errType == "transmute_max_deliver"
  }

  // TryApplyMasterTransmuteWithOutcome replays a Master DLQ record strictly from
  // the unmasked canonical Shadow table via TransmuterModule.Run (runType="dlq-retry",
  // OCC enabled) — NEVER writes masked failed_sync_logs.RawJSON to Master.
  // Supports multi-master resolution when master_binding_id/master_table is empty
  // (e.g. pre-fanout evacuation), and enforces strict OCC against newer Master rows.
  func (e *DLQExecutor) TryApplyMasterTransmuteWithOutcome(ctx context.Context, r shadow.FailedSyncLog) (string, error) {
      if e == nil || e.transmuter == nil {
          return "", fmt.Errorf("master transmuter not configured on DLQExecutor")
      }
      if strings.EqualFold(strings.TrimSpace(r.ErrorType), "transmute_bad_payload") {
          return "", fmt.Errorf("unrecoverable bad transmute payload (manual inspection required)")
      }
      recordID := strings.TrimSpace(r.RecordID)
      if recordID == "" {
          return "", fmt.Errorf("master DLQ row missing record_id")
      }

      targets, err := e.resolveMasterReplayTargets(ctx, r)
      if err != nil {
          return "", err
      }
      if len(targets) == 0 {
          return "", fmt.Errorf("cannot resolve active master target(s) for failed_sync_logs id=%d", r.ID)
      }

      allSuperseded := true
      var errs []string
      for _, tgt := range targets {
          // Strict OCC pre-check (0ms tolerance) nếu DLQ có source_ts_ms > 0 và Master đã có _source_ts > incomingTs
          if r.SourceTsMs != nil && *r.SourceTsMs > 0 {
              if superseded := e.isMasterStrictlyNewerThanShadowOrDLQ(ctx, tgt, recordID, *r.SourceTsMs); superseded {
                  continue
              }
          }
          res, runErr := e.transmuter.Run(ctx, tgt.MasterFQN, []string{recordID}, "", "dlq-retry", tgt.MasterBindingID)
          if runErr != nil {
              errs = append(errs, fmt.Sprintf("%s#%d: %v", tgt.MasterFQN, tgt.MasterBindingID, runErr))
              allSuperseded = false
              continue
          }
          if strings.TrimSpace(res.ActiveGate) != "" {
              errs = append(errs, fmt.Sprintf("%s#%d blocked by gate: %s", tgt.MasterFQN, tgt.MasterBindingID, res.ActiveGate))
              allSuperseded = false
              continue
          }
          if res.TypeErrors > 0 {
              errs = append(errs, fmt.Sprintf("%s#%d reported %d type_errors", tgt.MasterFQN, tgt.MasterBindingID, res.TypeErrors))
              allSuperseded = false
              continue
          }
          if !(res.OccSkipped > 0 && res.Inserted == 0 && res.Updated == 0 && res.Deleted == 0) {
              allSuperseded = false
          }
      }
      if len(errs) > 0 {
          return "", fmt.Errorf("master transmute retry failed: %s", strings.Join(errs, "; "))
      }
      if allSuperseded {
          return ResolvedByOCCSuperseded, nil
      }
      return ResolvedByDLQWorker, nil
  }
  ```
  - `resolveMasterReplayTargets`: nếu `r.MasterBindingID > 0` hoặc `r.MasterTable != ""` trả về đúng 1 target đó; nếu cả 2 rỗng (nhánh lỗi trước fan-out) thì query **TẤT CẢ** `master_binding` có `mb.is_active = TRUE AND mb.schema_status = 'approved'` nối với `shadow_binding` theo `(shadow_schema, shadow_table)` (hỗ trợ cả `mb.shadow_binding_id = sb.id` và `multi_shadow`).

#### (7) `internal/service/recon/dlq_worker.go` & **[NEW]** `internal/service/recon/dlq_worker_activity.go`
- `dlq_worker.go`:
  - `applyDefaults()`: `PollInterval = 30 * time.Second`.
  - Bổ sung `activity *governance.ActivityLogger`, `WithActivityLogger`, và `GetStats() DLQWorkerStats` (`Running`, `InFlight`, `PollIntervalSec`, `LastPollAt`, `LastRecoveryAt`, `TotalResolved`, `TotalRetrying`, `TotalDeadLetter`).
  - **KHÔNG** ghi `cdc_alerts` (giao duy nhất cho `cdc-cms-service`).
  - Trong `RunOnce`: tạo `agg := newDLQCycleActivityAggregator()`, thu thập kết quả từng `retryOne` vào `agg.Record(...)`, cuối chu kỳ gọi `agg.Flush(w.activity)` (ghi đúng 1 dòng `cdc_activity_log` cho mỗi nhóm `(shadow_schema, source_table, target_table, master_table, master_binding_id)` trong chu kỳ!). Nếu `reaped > 0` dòng quá hạn lease bị chuyển `dead_letter`, gọi `flushReapedDeadLetterActivity(w.activity, reaped)` ghi 1 dòng tổng hợp.
- **[NEW] `internal/service/recon/dlq_worker_activity.go`** (~110 LOC):
  ```go
  type dlqActivityGroupKey struct {
      ShadowSchema    string
      SourceTable     string
      TargetTable     string
      MasterTable     string
      MasterBindingID int64
  }
  // Gom theo (source_table, master_table) trong mỗi lượt poll -> chỉ 1 INSERT vào cdc_activity_log / nhóm / chu kỳ!
  // Details gồm: total_processed, resolved, occ_superseded, retrying, dead_letter,
  // shadow_schema, shadow_table, source_table, master_table, master_binding_id,
  // sample_ids (<=10), next_retry_at (earliest), duration_ms.
  ```

#### (8) `internal/handler/recon/recon_sysops_handler.go` & `internal/server/server_setup.go`
- `recon_sysops_handler.go`: `HandleRetryFailed` ghi `activityLogger.Start("retry-failed", actTarget, "cms-manual")` → `Complete` / `FailWithDetails` kèm đầy đủ `details` (`failed_log_id`, `record_id`, `operation`, `shadow_schema`, `shadow_table`, `master_table`, `resolved_by`, `outcome`).
- `server_setup.go` (+4 dòng wiring):
  - `dlqWorker.WithActivityLogger(activityLogger)`
  - `TransmuteConsumerPoolConfig`: `EvacuateAtDeliver: 5`, `MaxDeliver: 8`, `OnExhausted: transmuteHandler.EvacuateExhaustedMessage`
  - `/api/v1/internal/stats`: `"dlq_worker": dlqWorker.GetStats()`.

---

### 4.2 `cdc-cms-service`

#### (9) `internal/infra/observability/system_health_queries.go`
- Giữ nguyên `count_24h`, `count_1h` (tương thích ngược) và bổ sung query partition-pruned 30 ngày trả về `unresolved_count`, `failed_count`, `retrying_count`, `dead_letter_count`, `resolved_24h_count`, `transmute_dlq_unresolved` và `recent_dlq_recoveries` (15 dòng gần nhất từ `cdc_activity_log` với `operation IN ('dlq_auto_recover', 'retry-failed', 'transmute_dlq', 'transmute_poison_pill')`).

#### (10) `internal/infra/observability/system_health_compute.go` & `system_health_alerts.go`
- `computeAlerts`: ưu tiên cảnh báo từ `dead_letter_count > 0` (`critical`) và `unresolved_count > 0` (`warning`), chỉ fallback `count_1h > 0` nếu trường mới chưa có.
- `system_health_alerts.go` (**chủ sở hữu duy nhất của `cdc_alerts` cho DLQ**): thêm `"DLQDeadLetter"` (`critical`, `labels: {"component": "dlq"}`) và `"DLQUnresolvedBacklog"` (`warning`, `labels: {"component": "dlq"}`) vào `ownedAlertNames` và `detectConditions(snap)` — tự động `Fire` khi tồn đọng, tự động `Resolve` khi sạch tồn đọng và lưu lại toàn bộ lịch sử qua `/api/alerts/history`!

#### (11) `internal/infra/persistence/system/activity_log_list_clear_gorm.go`
- Thêm `'transmute_dlq'`, `'dlq_auto_recover'` vào nhánh scope master tại dòng `217-218`.

---

### 4.3 `cdc-cms-web`

#### (12) `src/hooks/useReconStatus.ts` (+4 dòng) & `src/hooks/useSystemHealth.ts`
- `FailedLog`: thêm `last_retry_at?: string | null`, `resolved_at?: string | null`, `resolved_by?: string | null`, `master_binding_id?: number | null`.
- `useSystemHealth.ts`: thêm `usePersistentAlerts()` gọi `GET /api/alerts/active` và `GET /api/alerts/history?limit=20`.

#### (13) **[NEW]** `src/components/health/DLQRecoveryPanel.tsx` + `SystemHealth.tsx`, `SystemHealthPanels.tsx`, `SystemHealthBufferCards.tsx`
- `DLQRecoveryPanel.tsx` (~155 LOC): gồm 2 component gọn:
  - `PersistentAlertsSection`: kết hợp cảnh báo realtime từ snapshot + cảnh báo bền vững từ `cdc_alerts` (Active + tab Lịch sử đã xử lý từ `/api/alerts/history` để không mất dấu thông báo lỗi DLQ).
  - `DLQRecoveryProgressCard`: hiển thị trạng thái `dlq_worker` (`poll_interval_sec`, `in_flight`, `total_resolved`, `total_retrying`, `total_dead_letter`) và bảng `recent_dlq_recoveries` gần nhất.
- `SystemHealth.tsx` (~524 LOC): render `<PersistentAlertsSection />` trong mục `Cảnh báo`.
- `SystemHealthPanels.tsx` (~585 LOC): cập nhật thẻ KPI DLQ (`DLQ Tồn / Dead Letter` + `24h resolved`) và gắn `<DLQRecoveryProgressCard />`.
- `SystemHealthBufferCards.tsx` (~218 LOC): thay `['CDC_TRANSMUTE', 'CDC_COMMANDS', 'CDC_DLQ']` bằng `['CDC_TRANSMUTE', 'CDC_EVENTS']` (đã xác nhận không trùng thẻ `CDC_EVENTS` ở bất kỳ nơi nào khác trên `SystemHealth`) + ghi chú nhỏ DLQ lưu tại PostgreSQL `failed_sync_logs`.

#### (14) **[NEW]** `src/components/recon/FailedSyncLogColumns.tsx` + `DataIntegrity.tsx`, `ActivityLog.tsx`, `ReconPipelineGrid.tsx`
- `FailedSyncLogColumns.tsx` (~145 LOC): tách `filterFailedLogsForActivePipelines` (khớp thêm `f.master_table` với `p.masterName`) và `buildFailedSyncLogColumns` ra khỏi `DataIntegrity.tsx` (kéo `DataIntegrity.tsx` từ 680 → **~585 LOC `< 600`**!).
  - Hiển thị rõ `master_table`, lỗi gốc (`error_message`), và với dòng đã `resolved` nhưng còn `last_error` hiển thị rõ tag **`Lỗi trước khi khôi phục`** (màu trung tính, tránh hiểu nhầm bản ghi vẫn đang lỗi!).
  - Cột **Tiến trình khôi phục**: `retry_count / max_retries`, `next_retry_at`, `last_retry_at`, `resolved_at`, `resolved_by`.
- `ActivityLog.tsx` & `ReconPipelineGrid.tsx`: thêm tag/bộ lọc `transmute_dlq`, `dlq_auto_recover`, `retry-failed`.

---

## 5. Kế hoạch Kiểm chứng Sau `APPROVE` (S4–S5)
1. **Unit + Real PostgreSQL / NATS JetStream tests trên `centralized-data-service`:**
   - **Test 1 (Write-Before-Ack & Decoupled Threshold 5 vs 8):** Giả lập `cdc_dw` lỗi khi sơ tán ở lượt 5 → xác nhận KHÔNG `Ack/Term`, NATS redeliver lượt 6 → `cdc_dw` lên lại → sơ tán thành công và `Ack()` sạch khỏi `CDC_TRANSMUTE`; xác nhận ngữ cảnh cha bị `cancel` (`context.WithoutCancel`) không làm fail sơ tán!
   - **Test 2 (Shadow-Read + Strict OCC Replay):** Chèn dòng `master_transmute_dlq` với `RawJSON` đã mask (`***`) + `source_ts_ms = 1000`; bảng Master đã có `M2` (`source_ts = 1500`) → `DLQExecutor` không ghi đè `M2` và trả `dlq-occ-superseded`; trường hợp Master chưa có `M2` → đọc bản ghi gốc từ Shadow ghi lên Master thành công (KHÔNG dùng `RawJSON` đã mask!), chuyển `resolved` và **giữ nguyên `last_error`**.
   - **Test 3 (3 Nhánh biên F1):** (a) `bad payload` → ghi thẳng `status='dead_letter'`, `DLQWorker` không retry; (b) lỗi trước fan-out (`master_binding_id = NULL`, `master_table = ''`) với 1 Shadow → 2 Master → `DLQExecutor` tự resolve và replay đủ cả 2 Master; (c) debounce gộp 2 NATS message → chỉ sơ tán đúng ID của message bị exhausted và dedup không tạo dòng trùng.
   - **Test 4 (Cooldown 20s + Batched Activity Log):** Sơ tán `transmute_max_deliver` đặt `next_retry_at = now + 20s` (chưa bị poll ngay ở `t=0`); khi poll batch 20 dòng cùng `(source_table, master_table)` → ghi đúng **1 dòng** `dlq_auto_recover` vào `cdc_activity_log` kèm thống kê & `sample_ids`.
   - **Test 5 (Backward Compatibility):** Chạy lại `TestTransmuteShadowTask_RealPostgres_NakRetryAndMaxDeliverOnMissingTable` + toàn bộ `go test ./...`.
2. **Real PostgreSQL tests trên `cdc-cms-service`:** Kiểm chứng `queryFailedCount`, `computeAlerts`, `detectConditions` (`DLQDeadLetter` & `DLQUnresolvedBacklog` tự fire và tự resolve sạch trong `cdc_alerts`, lưu lịch sử ở `/api/alerts/history`).
3. **Frontend checks trên `cdc-cms-web`:** `npx tsc -b`, `npx vite build`, `npx eslint` sạch 0 lỗi/cảnh báo trên mọi file mới và sửa.
4. **S5 Adversarial Audit:** Đo `wc -l` thực tế mọi file thay đổi, chạy `evidence_run.py` lấy biên lai `EV-...` và chạy `DG3` (Mode A + Mode B `review`) sau lần sửa cuối.

---

## 6. Bổ Sung S5 Self-Healing (Phát Hiện Từ Line-by-Line `git diff` Audit)
1. **Chặn double-finalization khi stopping tại `transmute_handler_lifecycle.go:252-261` (`HandleTransmuteTask`):**
   - Kiểm tra `td := h.getOrCreateDebouncer(debouncerKey); if td == nil { return fmt.Errorf("transmute handler is stopping") }` **TRƯỚC** khi khởi tạo `newShadowMsgTrackerWithContext`, tránh gọi `tracker.completeTargetTask` rồi trả lỗi khiến `processMessage` gọi `finalizeJetStreamMessageWithTargets` lần thứ 2 (và tránh tạo goroutine heartbeat thừa lúc shutdown).
2. **Khử trùng lặp banner cảnh báo tại `src/components/health/DLQRecoveryPanel.tsx` (`PersistentAlertsSection`):**
   - Trong tab `Đang hoạt động`, trích xuất `component` từ `labels` của các alert bền vững đang active (`/api/alerts/active`) và lọc bỏ các mục trùng `component` ở `snapshotAlerts` (như `dlq`, `debezium`, `reconciliation`) để không hiện 2 banner trùng lặp cho cùng 1 sự cố DLQ, đồng thời vẫn giữ nguyên các cảnh báo snapshot không có trong `cdc_alerts` (PG OOM, NATS backlog, worker unreachable).
3. **Vá lỗ hổng biên `M1 → M2 → M3` khi dedup + strict OCC (`failed_sync_log_repo.go` & `dlq_master_replay.go`):**
   - Khi dedup tìm thấy dòng unresolved, nâng `source_ts_ms = GREATEST(COALESCE(source_ts_ms, 0), ?)`; `isMasterStrictlyNewerThanShadowOrDLQ` đối chiếu thêm `readCurrentShadowSourceTs` để không bỏ sót `M3` mới hơn trên Shadow.

---

## 7. Gói Khắc Phục Post-S4 QC (`QC-1..QC-7` — Đã Được User `APPROVE`)

1. **`QC-1` [P0 — `alerts: null` ẩn tab Lịch sử cảnh báo]:**
   - `cdc-cms-service/internal/infra/observability/system_health_compute.go:20`: đổi `var alerts []map[string]any` → `alerts := make([]map[string]any, 0)` để JSON luôn là `[]`, không bao giờ `null`.
   - `cdc-cms-web/src/pages/SystemHealth.tsx:461-463`: tách `<PersistentAlertsSection />` ra `<Card size="small" title="Cảnh báo">` độc lập khỏi `HealthSection` để tab "Lịch sử cảnh báo" (`/api/alerts/history`) không bao giờ biến mất kể cả khi snapshot trả `null` hoặc lỗi.
2. **`QC-2` [P0 — Bảo toàn ngân sách timeout 10s trong vòng lặp & giữ heartbeat]:**
   - `centralized-data-service/internal/handler/master/transmute_poison_pill_dlq.go`: tách `context.WithTimeout(context.WithoutCancel(baseCtx), 10*time.Second)` đúng 1 lần ở ranh giới vào (`evacuateExhaustedJetStreamMessage`, `recordMasterPoisonPillDLQ`, `recordBadTransmutePayloadDLQ`); bên trong `persistTransmuteDLQRows` bỏ hoàn toàn `context.WithoutCancel`, kế thừa trực tiếp `baseCtx`, giới hạn mỗi lần ghi `context.WithTimeout(baseCtx, 3*time.Second)`, dừng vòng lặp khi `baseCtx.Err() != nil` và backoff bằng `select` trên `baseCtx.Done()`.
   - `centralized-data-service/internal/handler/master/transmute_handler_lifecycle.go:360`: đổi `close(t.stopCh)` → `defer close(t.stopCh)` trong `completeTargetTask` để `msg.InProgress()` tiếp tục duy trì `AckWait` trong suốt quá trình sơ tán DLQ.
3. **`QC-3` [P1 — Fail-closed trên lỗi truy vấn `failed_sync_logs`]:**
   - `cdc-cms-service/internal/infra/observability/system_health_queries.go:120-252`: bắt `dlqQueryErr := db.Raw(...).Scan(&dlqRow).Error`; nếu lỗi thì đặt `res["dlq_query_error"] = true` (không phát zero giả, vẫn giữ nguyên `oom_count_*`, `active_snapshots`, `active_transmutes`).
   - `cdc-cms-service/internal/infra/observability/system_health_compute.go:161-185` & `system_health_alerts.go:80-95`: khi `dlq_query_error == true`, phát cảnh báo snapshot warning về lỗi truy vấn DLQ và bỏ qua bước auto-resolve đối với `DLQDeadLetter` & `DLQUnresolvedBacklog`.
4. **`QC-4` [P1 — SQL enrichment `enrichmentFromClause` & badge Drawer]:**
   - `cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go:60`: bổ sung `'transmute_dlq', 'dlq_auto_recover'` vào `WHERE al.operation IN (...)`.
   - `cdc-cms-web/src/components/ReconPipelineGrid.tsx:1204`: bổ sung nhãn `<Tag>` cho `transmute_dlq` (`DLQ`) và `dlq_auto_recover` (`AUTO RECOVER`).
5. **`QC-5` [P1 — Real PostgreSQL Shadow + Master OCC Integration Tests]:**
   - Viết integration test dùng bảng Shadow thật + bảng Master thật + `ConnectionManager` thật (`connMgr != nil`) + `TransmuterModule` thật trên `gpay-postgres-cdc:5433` (dọn sạch bằng `t.Cleanup`) chứng minh trực tiếp: `M1` vs Master `M2` (`dlq-occ-superseded` không ghi đè `M2`), `M1→M2→M3` (đọc Shadow chưa mask lên Master, giữ `last_error`), và `transmuter.go:545` (`bypassOCC == false` cho `"dlq-retry"`).
6. **`QC-6` [P1 — Chống byte NUL `\x00` vỡ `JSONB`]:**
   - `centralized-data-service/internal/handler/master/transmute_poison_pill_dlq.go:487-494`: chuẩn hóa `strings.ToValidUTF8` + xóa `\x00` trong `sanitizeCorruptPayloadJSON` trước khi `json.Marshal`, kèm test PostgreSQL thật với byte `\x00\xff`.
7. **`QC-7` [P2 — 4 điểm vận hành & UX]:**
   - `transmute_consumer_pool.go:234`: ghi `Warn` khi `js.UpdateConsumer` trả lỗi; `SystemHealth.tsx:418`: nút Làm mới invalidate thêm `['persistent-alerts-active']` & `['persistent-alerts-history']`; `FailedSyncLogColumns.tsx:237`: ẩn nút Thử lại cho `transmute_bad_payload`; `transmute_poison_pill_dlq.go:117,193`: chuyển `Start+FailWithDetails` sang `h.activity.Quick(...)`.
