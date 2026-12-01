---
tier: T2
mode: propose-only
suffix: db_outage_15m
stage: S3
---

# 09_tasks_solution_db_outage_15m.md — Phương Án Kỹ Thuật Duy Nhất (Single Best Solution) & Code Demo Khắc Phục Mất/Thiếu Dữ Liệu Khi Database Chết 15 Phút

> **Trạng thái:** `PROPOSE-ONLY` — **chưa chỉnh sửa bất kỳ dòng source code nào**, chờ User xác nhận phạm vi DB/luồng và cấp lệnh `APPROVE`.
> **Ánh xạ 1-1** từ [audit_report_db_outage_15m.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/audit-db-outage-15m-data-loss-2026-11-26/audit_report_db_outage_15m.md) (`F1`, `F2a`, `F2b`, `F3`, `F4a`, `F4b`, `F4c`).

---

## 1. Ràng Buộc Kỹ Thuật (Technical Constraints từ Lessons & Kiến Trúc)
- **L096 (`JetStream FIFO, AckWait vs InProgress & Poison Pill Guard`):** Mở rộng cửa sổ chịu lỗi DB trên `CDC_TRANSMUTE` mà không làm tắc `AckWait`, giữ nguyên `EvacuateAtDeliver < MaxDeliver`, tách rõ lỗi DB chết với poison pill dữ liệu.
- **L097 (`Kafka End-to-End Watermark & Verify-Before-Commit`):** Tuyệt đối cấm commit Kafka offset vượt qua bản ghi lỗi (`F2b`), đồng thời phải dừng kéo và seek/rebuild `kafka.Reader` khi DB hồi để triệt tiêu trôi con trỏ RAM (`F2a`).
- **L118 (`Fail-Safe Queue Evacuation, Single Alert Owner & Batched Recovery Logging`):** Tách file helper SRP ngay từ thiết kế để không làm phình các file legacy (`kafka_consumer.go`, `batch_buffer.go`, `transmuter.go`, `server_setup.go`), không gắn mock closure `*Fn` lên struct production.
- **Zero Forbidden `if/else`:** Không thêm rẽ nhánh cứng theo loại engine DB trong danh sách `forbidden_ifelse_files` của `.agent-project.json`.

---

## 2. Phương Án Duy Nhất & Bản Đồ File Tác Động (Ngân Sách `< 600` LOC)

| Phát hiện | Phương án duy nhất | File tác động (Repo `centralized-data-service`) | LOC hiện tại → dự kiến |
| :---: | :--- | :--- | :---: |
| **`F4b`** | Hợp nhất bộ phân loại lỗi DB/mạng tạm thời (`PostgreSQL`, `MySQL`, `MongoDB`, `ClickHouse`, `context deadline exceeded`, `i/o timeout`, `dial backoff`, `EOF`) tại 1 nguồn sự thật dùng chung. | **[NEW]** `pkgs/database/transient_err.go`<br>`internal/handler/master/transmute_poison_pill_split.go`<br>`internal/handler/shadow/batch_buffer_dlq.go`<br>`internal/service/master/transmuter.go` | `0 → ~95`<br>`306 → ~290`<br>`220 → ~185`<br>`1870 → ~1845` (giảm) |
| **`F1`** | Nâng cửa sổ chịu chết System DB của `CDC_TRANSMUTE` lên **~55 phút**: giữ `EvacuateAtDeliver=5` nhưng nâng `MaxDeliver=60` (tự động `UpdateConsumer`), `CDC_TRANSMUTE MaxAge=4h`, và dùng backoff lùi mũ có trần `15s → 30s → 60s` khi sơ tán `failed_sync_logs` lỗi. Khi DB sống lại ở phút 15, nhịp phát kế tiếp (`≤60s`) ghi thẳng vào Master thành công (`msg.Ack()`). | `internal/server/server_setup.go`<br>`pkgs/natsconn/nats_client.go`<br>`internal/handler/master/transmute_consumer_pool.go` | `622 → 624` (wiring)<br>`145 → 145`<br>`517 → ~540` (`<600`) |
| **`F2a` + `F2b`** | (1) Vá `F2b`: ghi nhận `RecordFailure(tp, offset)` vào `watermarkTracker` ngay khi `processMessage` + `writeDLQ` cùng lỗi để chặn tuyệt đối Cumulative Commit Leak.<br>(2) Vá `F2a`: thêm mạch backpressure DB-Outage trong helper mới `kafka_consumer_recovery.go`: khi DB chết làm `BatchBuffer` trả `StatusFailed` hoặc `writeDLQ` lỗi, **đóng `kafka.Reader` tạm dừng fetch**, ping kiểm tra System DB + Shadow DB theo backoff `2s → 5s → 10s → 30s`; ngay khi DB sống lại thì gọi `bb.ResetWatermarkAll()` và mở lại `kafka.Reader` đọc lại chính xác từ offset an toàn đã commit trước sự cố. | **[NEW]** `internal/handler/shadow/kafka_consumer_recovery.go`<br>**[NEW]** `internal/handler/shadow/batch_buffer_recovery.go`<br>`internal/handler/shadow/watermark_tracker.go`<br>`internal/handler/shadow/kafka_consumer.go`<br>`internal/handler/shadow/batch_buffer.go` | `0 → ~120`<br>`0 → ~55`<br>`255 → ~285` (`<600`)<br>`957 → ~968` (wiring)<br>`763 → ~768` (wiring) |
| **`F3`** | Sửa `ConsumerPool` (`CDC_EVENTS`): nâng `MaxDeliver(60)`, đổi `msg.Nak()` thành `msg.NakWithDelay` lùi mũ (`2s..60s`), và chạy `postBatchFlush` (flush `BatchBuffer` xuống DB) **trước khi `msg.Ack()`** toàn bộ batch đã fetch. | `internal/handler/shadow/consumer_pool.go`<br>`internal/server/server_setup.go` | `163 → ~215` (`<600`)<br>chung wiring ở trên |
| **`F4a`** | Chỉnh `DLQWorker` `BackoffDelay` thành `1m → 2m → 5m → 10m → 15m` (mặc định `MaxRetries=8`, phủ **>60 phút** chịu lỗi mà không nhảy vọt lên `30m`), kèm helper `dlq_worker_recovery.go` lặp tối đa 10 mẻ/chu kỳ (tới `1,000` dòng / 30s) khi còn tồn đọng đến hạn. | **[NEW]** `internal/service/recon/dlq_worker_recovery.go`<br>`internal/service/recon/dlq_worker.go` | `0 → ~65`<br>`469 → ~495` (`<600`) |
| **`F4c`** | Khi `TransmuterModule.Run` có `jobID != ""` gặp lỗi DB tạm thời (`database.IsTransientDBError`), chuyển job sang `PAUSED` giữ nguyên checkpoint (`last_gpay_id`, `init_cursor`, `upd_cursor`) thay vì đóng chết `FAILED`, để vòng `recoverOrphanedTransmuteJobs` tự chạy tiếp sau khi DB hồi (tối đa 15 lần với cooldown tăng dần phủ >45 phút). | `internal/service/master/transmuter.go`<br>`internal/handler/master/transmute_handler_lifecycle.go` | đã trừ gọn ở trên<br>`368 → ~395` (`<600`) |

---

## 3. Code Demo Chi Tiết (Ánh Xạ 1-1 Cho Từng Khối)

### Demo 1 (`F4b`) — `pkgs/database/transient_err.go` (Nguồn Sự Thật Duy Nhất Cho Lỗi DB/Mạng Tạm Thời)
```go
package database

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"
)

// IsTransientDBError nhận diện tập lỗi hạ tầng/kết nối tạm thời trên mọi engine đích
// (PostgreSQL, MySQL, MongoDB, ClickHouse) để tránh nhầm thành poison pill dữ liệu.
func IsTransientDBError(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return true
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		if pgErr.Code == "23505" || pgErr.Code == "23503" {
			return false
		}
		if strings.HasPrefix(pgErr.Code, "08") || strings.HasPrefix(pgErr.Code, "53") {
			return true
		}
		switch pgErr.Code {
		case "40001", "40P01", "57P01", "57P02", "57P03", "57014", "55000", "55P03":
			return true
		}
	}
	msg := strings.ToLower(err.Error())
	for _, token := range []string{
		"connection refused", "connection reset", "connection closed", "conn closed",
		"database is closed", "driver: bad connection", "unexpected eof", "broken pipe",
		"dial tcp", "i/o timeout", "context deadline exceeded", "no route to host",
		"network is unreachable", "failed to connect to", "in dial backoff",
		"connection pool", "pool timeout", "too many clients", "remaining connection slots",
		"out of memory", "deadlock", "lock conflict", "server selection error",
		"topology is closed", "socket exception", "sqlstate 08", "sqlstate 53",
		"sqlstate 40p01", "sqlstate 40001", "sqlstate 57p01", "sqlstate 57p02",
		"sqlstate 57p03", "sqlstate 57014", "sqlstate 55p03",
	} {
		if strings.Contains(msg, token) {
			return true
		}
	}
	return false
}
```

### Demo 2 (`F1`) — `server_setup.go`, `nats_client.go` & `transmute_consumer_pool.go`
```go
// pkgs/natsconn/nats_client.go: DefaultTransmuteStreamConfig()
MaxAge: 4 * time.Hour, // đủ chịu outage DB kéo dài hơn 1h

// internal/server/server_setup.go: transmuteShadowPool config
MaxDeliver:        60, // ~55 phút chịu chết System DB khi backoff 15s->30s->60s
EvacuateAtDeliver: 5,  // khi System DB sống, vẫn sơ tán nhanh sau 5 nhịp

// internal/handler/master/transmute_consumer_pool.go:
func evacuationFailureNakDelay(numDelivered uint64, evacAt int, baseDelay time.Duration) time.Duration {
	if baseDelay < 15*time.Second {
		baseDelay = 15 * time.Second
	}
	attempt := int(numDelivered) - evacAt
	switch {
	case attempt <= 0:
		return baseDelay // 15s
	case attempt == 1:
		return 30 * time.Second
	default:
		return 60 * time.Second // cap 60s -> 55 lượt sau ~55 phút
	}
}
```
Tại `finalizeJetStreamMessageWithTargets` (`transmute_consumer_pool.go:457-462`), nhánh `evacErr != nil` thay cố định `5s` bằng:
```go
nakDelay := evacuationFailureNakDelay(meta.NumDelivered, evacAt, policy.NakDelay)
_ = msg.NakWithDelay(nakDelay)
return
```

### Demo 3 (`F2a` + `F2b`) — `watermark_tracker.go`, `batch_buffer_recovery.go` & `kafka_consumer_recovery.go`
```go
// internal/handler/shadow/watermark_tracker.go:
func (t *StatefulWatermarkTracker) RecordFailure(tp TopicPartition, offset int64) {
	if tp.Topic == "" || offset < 0 {
		return
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.uncommittedFailures[tp] == nil {
		t.uncommittedFailures[tp] = make(map[int64]struct{})
	}
	t.uncommittedFailures[tp][offset] = struct{}{}
	delete(t.completedPendingOffsets[tp], offset)
}

func (t *StatefulWatermarkTracker) HasUncommittedFailures() bool {
	t.mu.RLock()
	defer t.mu.RUnlock()
	for _, m := range t.uncommittedFailures {
		if len(m) > 0 {
			return true
		}
	}
	return false
}

func (t *StatefulWatermarkTracker) ResetAll() {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.uncommittedFailures = make(map[TopicPartition]map[int64]struct{})
	t.completedPendingOffsets = make(map[TopicPartition]map[int64]struct{})
	t.lastCommitted = make(map[TopicPartition]int64)
}
```
```go
// internal/handler/shadow/kafka_consumer_recovery.go:
// Khi writeDLQ lỗi (F2b) hoặc BatchBuffer có uncommittedFailures (F2a):
// 1. Ghi barrier offset lỗi vào BatchBuffer.MarkOffsetFailed(topic, partition, offset).
// 2. Đóng kafka.Reader hiện tại (ngưng trôi con trỏ RAM), lặp ping System DB + Shadow DB
//    với backoff 2s -> 5s -> 10s -> 30s cho tới khi DB phục hồi hoặc ctx.Done().
// 3. Reset watermarkTracker (ResetWatermarkAll) và rebuild kafka.Reader để Kafka phát lại
//    chính xác từ offset đã commit cuối cùng trước khi DB chết.
func (kc *KafkaConsumer) waitForDBRecoveryAndRewind(ctx context.Context, reason string) {
	kc.closeReadersForBackpressure()
	delays := []time.Duration{2 * time.Second, 5 * time.Second, 10 * time.Second, 30 * time.Second}
	for attempt := 0; ; attempt++ {
		if ctx.Err() != nil {
			return
		}
		if kc.isDBHealthy(ctx) {
			kc.resetWatermarkForRewind()
			_ = kc.ForceRefreshTopics(ctx)
			kc.logger.Info("kafka consumer resumed & rewound reader after DB recovery",
				zap.String("reason", reason), zap.Int("attempts", attempt))
			return
		}
		d := delays[len(delays)-1]
		if attempt < len(delays) {
			d = delays[attempt]
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(d):
		}
	}
}
```
Tại `kafka_consumer.go:521-543`:
```go
if dlqErr := kc.writeDLQ(ctx, msg, procErr); dlqErr != nil {
	kc.markOffsetFailedInBuffer(msg.Topic, msg.Partition, msg.Offset) // vá F2b
	metrics.DLQWriteFail.Inc()
	...
	kc.waitForDBRecoveryAndRewind(ctx, "kafka_dlq_write_failed") // vá F2a
	continue
}
```
Và ngay sau mỗi chu kỳ `FetchMessage` / đầu vòng lặp `default:`, kiểm tra `kc.hasUncommittedBufferFailures()` -> nếu `true` gọi `kc.waitForDBRecoveryAndRewind(ctx, "shadow_batch_uncommitted_failure")`.

### Demo 4 (`F3`) — `consumer_pool.go` (Write-Before-Ack & Delayed Redelivery)
```go
// internal/handler/shadow/consumer_pool.go:
// 1. PullSubscribe dùng nats.MaxDeliver(60) thay vì 5.
// 2. Sau khi xử lý 1 lô msgs đã fetch, nếu có postBatchFlush thì flush BatchBuffer xuống DB
//    TRƯỚC khi gọi msg.Ack() cho các tin nhắn hợp lệ; nếu flush lỗi -> NakWithDelay toàn bộ
//    các tin nhắn chưa Ack trong lô đó.
func consumerPoolNakDelay(numDelivered uint64) time.Duration {
	switch {
	case numDelivered <= 1:
		return 2 * time.Second
	case numDelivered == 2:
		return 5 * time.Second
	case numDelivered == 3:
		return 15 * time.Second
	case numDelivered == 4:
		return 30 * time.Second
	default:
		return 60 * time.Second
	}
}
```

### Demo 5 (`F4a` + `F4c`) — `dlq_worker.go`, `dlq_worker_recovery.go`, `transmuter.go`
```go
// internal/service/recon/dlq_worker.go:
func BackoffDelay(retryCount int) time.Duration {
	switch retryCount {
	case 1:
		return 1 * time.Minute
	case 2:
		return 2 * time.Minute
	case 3:
		return 5 * time.Minute
	case 4:
		return 10 * time.Minute
	default:
		return 15 * time.Minute // không nhảy vọt lên 30m/2h/6h trong cơn outage 15p
	}
}
// DLQWorkerConfig default MaxRetries = 8 (phủ >60 phút outage, phục hồi trong <=5-10p sau khi DB lên).
// Trong dlq_worker_recovery.go: vòng xả tối đa maxBatchesPerCycle = 10 (1,000 dòng/chu kỳ 30s)
// khi còn hàng đến hạn và tỷ lệ lỗi mẻ trước < 100% (tránh dập DB khi DB vẫn đang chết).
```
```go
// internal/service/master/transmuter.go (nhánh lastBatchErr != nil khi jobID != ""):
if lastBatchErr != nil {
	t.markRuntimeFailure(ctx, masterRow.ID, lastBatchErr)
	if jobID != "" && database.IsTransientDBError(lastBatchErr) {
		t.finishTransmuteJob(ctx, jobID, "PAUSED", totalRowsAffected, totalShadowRows, resumeErrNote, masterRow.ID)
		return res, lastBatchErr
	}
	t.finishTransmuteJob(ctx, jobID, "FAILED", totalRowsAffected, totalShadowRows, lastBatchErr.Error(), masterRow.ID)
	return res, lastBatchErr
}
```

---

## 4. Kế Hoạch Kiểm Thử Thực Tế Khi Được `APPROVE` (S4/S5)
1. **Unit + Real JetStream / Real Postgres Integration (`evidence_run.py`):**
   - `TestTransmuteConsumerPool_SystemDBOutage15m_BackoffAndDirectRecovery` (chứng minh sau nhiều lượt sơ tán lỗi không chạm `MaxDeliver=60`, khi DB hồi thì ghi thẳng Master + `Ack()` sạch WorkQueue).
   - `TestKafkaConsumer_DBOutage_NoCumulativeCommitLeak_And_RewindOnRecovery` (chứng minh `F2b` giữ barrier khi `writeDLQ` lỗi và `F2a` tạm dừng + rewind đọc lại đủ 100% offset khi DB lên).
   - `TestConsumerPool_FlushBeforeAck_And_DelayedNak` (chứng minh không `Ack()` sớm khi `BatchBuffer` flush DB lỗi).
   - `TestDLQWorker_Backoff15mRecovery_And_MultiBatchDrain` (chứng minh lịch backoff `1m→2m→5m→10m→15m` + xả liên hoàn nhiều mẻ).
   - `TestTransmuter_TransientDBError_PausesJobForAutoResume` (chứng minh job có `jobID` chuyển `PAUSED` giữ nguyên cursor thay vì chết `FAILED`).
2. **Governance & Security Gate:** `go build ./...`, `go vet ./...`, `go test ./... -count=1`, `DG3` Mode A + Mode B, `/security-agent`, `verify_governance.py`.
