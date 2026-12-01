---
tier: T2
project: data-hub
suffix: transmute_batch_config
status: PROPOSED
created_at: 2026-11-26T09:37:00+07:00
---

# 09. Solution Design — Kiểm tra Kích thước Lô (Batch) Transmute & Bổ sung vào Config

## 1. Kết quả Kiểm tra Hiện trạng (S2 Investigate + DG0 PASS)

> **Lưu ý phản biện DG0:** Từ `"path"` trong câu hỏi (`"chạy transmute với path nhiêu record"`) được xác định là cách gọi/gõ nhầm của **`batch`** (kích thước lô bản ghi). Trong toàn bộ mã nguồn `centralized-data-service`, **chưa có bất kỳ cấu hình YAML/ENV nào chi phối kích thước lô của Transmute** — các trường `worker.batchSize` (dùng cho Shadow `BatchBuffer`) và `worker.transformChunkSize` (dùng cho `ScanHandler` & `BatchTransformHandler` trên tầng Shadow) **không hề được truyền** vào `TransmuterModule` hay `TransmuteHandler` (`internal/server/server_setup.go:153,230,242,284-292`).

Toàn bộ các ngưỡng số lượng record đang chạy thực tế trong pipeline Transmute đều bị **hardcode** như sau:

| # | Luồng / Thành phần | Vị trí (`file:line`) | Giá trị đang chạy | Đã có Config? | Ghi chú kỹ thuật |
| :---: | :--- | :--- | :---: | :---: | :--- |
| **F1** | **Batch / Full / Incremental / Manual / Cron / Multi-Shadow Catchup** (`TransmuterModule.Run`) | `internal/service/master/transmuter.go:42,151,389,587,1091-1092`; `transmuter_lifecycle.go:248,267`; `transmuter_multi_shadow_catchup.go:53,86` | **`2000` record / batch** | ❌ Hardcode | Chi phối `LIMIT ?` đọc Shadow, chia lô `onlySourceIDs`, quét cập nhật cũ `<= maxCursor`, multi-shadow catchup và `UpdateProgress`. |
| **F2** | **Realtime CDC Gom lô** (`TableDebouncer` trong `TransmuteHandler`) | `internal/handler/master/debounce.go:66,146`; `internal/handler/master/transmute_handler.go:599-602` | **`1000` event / batch** (hoặc **`500` NATS tasks**, `idle 100ms`, `max 1s`, `concurrency 1`) | ❌ Hardcode | Flush ngay khi `len(td.tasks) >= 500` hoặc `td.pendingEvents >= 1000`. Giữ cứng `concurrency=1`/bảng tránh deadlock `40P01`. |
| **F3** | **Realtime CDC Ghi Master** (`TransmuterModule.RunEvents` → `runEventBatches`) | `internal/service/master/transmuter_events_batch.go:40-72,190-192` | **`500` event / sub-batch** | ❌ Hardcode | **Phát hiện rủi ro:** `upsertWithRetry` gọi thẳng `t.bulkUpsertMaster` với toàn bộ `deduped` mà **chưa có guard chia nhỏ theo `60000 / keysCount`** như `processBatch` (`transmuter.go:1306`). Nếu mở config tăng >500 trên bảng nhiều cột (vd 40 cột × 2000 dòng = 80,000 params) sẽ vượt giới hạn `65,535` bind params của PostgreSQL/MySQL! |
| **F4** | **Tầng Config & Wiring** (`WorkerConfig`, YAML, ENV, K8s, Stats) | `config/config.go:143-157,271-279`; `config/config-*.yml`; `internal/server/server_setup.go:284-292,601-606`; `deployments/k8s/cdc-worker-deployment.yaml:104-110` | Không tồn tại key Transmute | ❌ Chưa có | Cần khai báo 3 key mới chuẩn `WorkerConfig` + `envBinds` + đồng bộ YAML/K8s + nối dây xuống `TransmuterModule` & `TransmuteHandler`. |

> **Các giới hạn an toàn hạ tầng KHÔNG nên gỡ cứng (giữ nguyên):**
> - `batch_buffer_fanout.go:20-21`: `maxTransmuteTriggerEvents = 200` / `512 KB` (bảo vệ dưới trần `1 MB max_payload` của NATS).
> - `transmuter.go:1306`: `batchInsertSize = 60000 / keysCount` (bảo vệ dưới trần `65,535` bind parameters của PostgreSQL/MySQL).
> - `transmute_handler.go:600`: `concurrencyLimit = 1` cho `TableDebouncer` (tránh deadlock `40P01` trên cùng master table).
> - `transmuter.go:626,1462` (`selectChunkSize = 10000`, `deleteChunkSize = 5000`): chunk nội bộ tối ưu câu lệnh `IN (...)`.

---

## 2. Phương án Tối ưu Duy nhất (Single Best Solution — Ánh xạ 1-1 `F1..F4`)

### 2.1. Ràng buộc Kỹ thuật từ Bài học & Review Profile
- **`INV-1` / `INV-2` (`review_profile.md`):** Bảo toàn 100% chữ ký các constructor hiện hữu (`NewTransmuterModule`, `NewTransmuteHandler`, `NewTableDebouncer`); mở rộng qua setter (`SetBatchSize`, `SetEventBatchSize`, `SetDebounceMaxEvents`, `SetMaxEventsPerBatch`) đặt tại các file `*_lifecycle.go` để không phình God-files (`transmuter.go`, `transmute_handler.go`).
- **`L094` (JetStream `AckWait` vs `InProgress` & FIFO):** Tách riêng batch size của luồng Batch/Full (`transmuteBatchSize`) với luồng Realtime CDC (`transmuteDebounceMaxEvents` & `transmuteEventBatchSize`), giữ nguyên `concurrencyLimit = 1` và thứ tự FIFO; fallback default an toàn (`2000` / `1000` / `500`) khi YAML cũ không khai báo (`0`), và fail-fast nếu cấu hình số âm (`< 0`).
- **`L095` / `L098`:** Áp dụng guard `60000 / keysCount` trong `runEventBatches` (`upsertWithRetry`) tương đồng hoàn toàn với `processBatch`, đảm bảo an toàn trên mọi target engine (PostgreSQL, MySQL, ClickHouse, MongoDB) và không phá vỡ logic fallback cô lập poison pill.

### 2.2. Ánh xạ Thay đổi 1-1 theo từng Phát hiện

| Finding | File thay đổi | Hành động cụ thể |
| :--- | :--- | :--- |
| **F4** | `config/config.go` | Thêm 3 trường vào `WorkerConfig`: `TransmuteBatchSize` (`transmuteBatchSize`, default `2000`), `TransmuteDebounceMaxEvents` (`transmuteDebounceMaxEvents`, default `1000`), `TransmuteEventBatchSize` (`transmuteEventBatchSize`, default `500`); thêm `envBinds` (`CDS_WORKER_TRANSMUTE_BATCH_SIZE`, `CDS_WORKER_TRANSMUTE_DEBOUNCE_MAX_EVENTS`, `CDS_WORKER_TRANSMUTE_EVENT_BATCH_SIZE`); thêm `applyWorkerDefaults(cfg)` và kiểm tra `< 0` trong `validateConfig(cfg)`. |
| **F4** | `config/config-{sample,local,local_dev,production}.yml`, `deployments/k8s/cdc-worker-deployment.yaml` | Khai báo tường minh 3 key trong mục `worker:` với đúng giá trị mặc định đang chạy (`2000`, `1000`, `500`) + thêm 3 ENV vào K8s Deployment manifest. |
| **F1** | `internal/service/master/transmuter.go`, `transmuter_lifecycle.go`, `transmuter_multi_shadow_catchup.go` | Dùng hằng `defaultTransmuteBatchSize = 2000`, `defaultTransmuteEventBatchSize = 500`; thêm trường `eventBatchSize int`; thêm `SetBatchSize` / `BatchSize` / `SetEventBatchSize` / `EventBatchSize` (thread-safe với `t.mu`) vào `transmuter_lifecycle.go`; thay mọi vị trí đọc `t.batchSize` bằng `t.BatchSize()`. |
| **F2** | `internal/handler/master/debounce.go`, `transmute_handler.go`, `transmute_handler_lifecycle.go` | Thêm trường `maxEventsPerBatch int` + `SetMaxEventsPerBatch(n int)` trên `TableDebouncer`; thêm trường `debounceMaxEvents int` + `SetDebounceMaxEvents(n int)` / `DebounceMaxEvents() int` trên `TransmuteHandler` (tại `transmute_handler_lifecycle.go`); cập nhật `getOrCreateDebouncer` truyền `maxEvents` xuống `td` và tự nới `maxTasks` bằng `maxEvents` khi user chủ động đặt `maxEvents > 1000` (tránh 1-event/task bị cắt sớm ở 500). |
| **F3** | `internal/service/master/transmuter_events_batch.go` | Thay ngưỡng cứng `500` ở dòng 190 bằng `eventBatchSize := t.EventBatchSize()`; bổ sung vòng chia sub-chunk theo `chunkLimit := 60000 / keysCount` trong `upsertWithRetry` để chống vượt giới hạn `65,535` bind params khi tăng config. |
| **F1–F4** | `internal/server/server_setup.go` | Nối dây `transmuter.SetBatchSize(...)`, `transmuter.SetEventBatchSize(...)`, `transmuteHandler.SetDebounceMaxEvents(...)` và hiển thị cả 3 thông số trong endpoint `/api/v1/internal/stats`. |

---

## 3. Code Demo (Minh họa Chi tiết trước khi Thực thi S4)

### 3.1. `config/config.go` — Struct `WorkerConfig`, `envBinds`, defaults & validation
```go
const (
	DefaultTransmuteBatchSize         = 2000
	DefaultTransmuteDebounceMaxEvents = 1000
	DefaultTransmuteEventBatchSize    = 500
)

type WorkerConfig struct {
	PoolSize                   int           `mapstructure:"poolSize"`
	BatchSize                  int           `mapstructure:"batchSize"`
	BatchTimeout               time.Duration `mapstructure:"batchTimeout"`
	FetchSize                  int           `mapstructure:"fetchSize"`
	TransformInterval          time.Duration `mapstructure:"transformInterval"`
	ScanInterval               time.Duration `mapstructure:"scanInterval"`
	TransformChunkSize         int           `mapstructure:"transformChunkSize"`
	KafkaBatchFlushSize        int           `mapstructure:"kafkaBatchFlushSize"`
	TransmuteBatchSize         int           `mapstructure:"transmuteBatchSize"`
	TransmuteDebounceMaxEvents int           `mapstructure:"transmuteDebounceMaxEvents"`
	TransmuteEventBatchSize    int           `mapstructure:"transmuteEventBatchSize"`
	Tier3OffPeakStart          int           `mapstructure:"tier3OffPeakStart"`
	Tier3OffPeakEnd            int           `mapstructure:"tier3OffPeakEnd"`
	AdaptiveBatchEnabled       bool          `mapstructure:"adaptiveBatchEnabled"`
	AdaptiveBatchLagThreshold  int64         `mapstructure:"adaptiveBatchLagThreshold"`
	AdaptiveBatchMaxMultiplier int           `mapstructure:"adaptiveBatchMaxMultiplier"`
}

// Trong envBinds:
	"worker.transmuteBatchSize":         {"CDS_WORKER_TRANSMUTE_BATCH_SIZE"},
	"worker.transmuteDebounceMaxEvents": {"CDS_WORKER_TRANSMUTE_DEBOUNCE_MAX_EVENTS"},
	"worker.transmuteEventBatchSize":    {"CDS_WORKER_TRANSMUTE_EVENT_BATCH_SIZE"},

// Trong NewConfig() (trước validateConfig):
	applyWorkerDefaults(cfg)

func applyWorkerDefaults(cfg *AppConfig) {
	if cfg.Worker.TransmuteBatchSize == 0 {
		cfg.Worker.TransmuteBatchSize = DefaultTransmuteBatchSize
	}
	if cfg.Worker.TransmuteDebounceMaxEvents == 0 {
		cfg.Worker.TransmuteDebounceMaxEvents = DefaultTransmuteDebounceMaxEvents
	}
	if cfg.Worker.TransmuteEventBatchSize == 0 {
		cfg.Worker.TransmuteEventBatchSize = DefaultTransmuteEventBatchSize
	}
}

// Trong validateConfig(cfg):
	if cfg.Worker.TransmuteBatchSize < 0 {
		return errors.New("worker.transmuteBatchSize must be >= 0")
	}
	if cfg.Worker.TransmuteDebounceMaxEvents < 0 {
		return errors.New("worker.transmuteDebounceMaxEvents must be >= 0")
	}
	if cfg.Worker.TransmuteEventBatchSize < 0 {
		return errors.New("worker.transmuteEventBatchSize must be >= 0")
	}
```

### 3.2. `config/config-*.yml` (đồng bộ trên `sample`, `local`, `local_dev`, `production`)
```yaml
worker:
  poolSize: 10
  batchSize: 500
  batchTimeout: 2s
  fetchSize: 1000
  transformInterval: 5m
  scanInterval: 1h
  transformChunkSize: 10000
  kafkaBatchFlushSize: 10000
  # Transmute batch tuning (Shadow -> Master)
  transmuteBatchSize: 2000          # Full/Incremental/Manual/Cron scan batch size (LIMIT ? đọc Shadow)
  transmuteDebounceMaxEvents: 1000  # Realtime CDC TableDebouncer max events per flushed batch
  transmuteEventBatchSize: 500      # Realtime CDC RunEvents max events per bulkUpsertMaster sub-batch
```

### 3.3. `internal/service/master/transmuter_lifecycle.go` & `transmuter_events_batch.go`
```go
// transmuter_lifecycle.go
const (
	defaultTransmuteBatchSize      = 2000
	defaultTransmuteEventBatchSize = 500
)

func (t *TransmuterModule) SetBatchSize(n int) {
	if n <= 0 {
		return
	}
	t.mu.Lock()
	t.batchSize = n
	t.mu.Unlock()
}

func (t *TransmuterModule) BatchSize() int {
	t.mu.RLock()
	n := t.batchSize
	t.mu.RUnlock()
	if n <= 0 {
		return defaultTransmuteBatchSize
	}
	return n
}

func (t *TransmuterModule) SetEventBatchSize(n int) {
	if n <= 0 {
		return
	}
	t.mu.Lock()
	t.eventBatchSize = n
	t.mu.Unlock()
}

func (t *TransmuterModule) EventBatchSize() int {
	t.mu.RLock()
	n := t.eventBatchSize
	t.mu.RUnlock()
	if n <= 0 {
		return defaultTransmuteEventBatchSize
	}
	return n
}
```

```go
// transmuter_events_batch.go — bảo vệ giới hạn 60,000 SQL bind parameters trong upsertWithRetry
	eventBatchSize := t.EventBatchSize()

	upsertWithRetry := func(recs []map[string]any, sourceID string) (int64, int64, error) {
		if len(recs) == 0 {
			return 0, 0, nil
		}
		keysCount := len(unionSortedKeys(recs))
		if keysCount == 0 {
			keysCount = 1
		}
		chunkLimit := 60000 / keysCount
		if chunkLimit <= 0 {
			chunkLimit = 1
		}

		var totalIns, totalUpd int64
		for i := 0; i < len(recs); i += chunkLimit {
			end := i + chunkLimit
			if end > len(recs) {
				end = len(recs)
			}
			var ins, upd int64
			var uErr error
			const maxRetries = 3
			for attempt := 0; attempt <= maxRetries; attempt++ {
				ins, upd, _, uErr = t.bulkUpsertMaster(ctx, masterRow, recs[i:end], colTypes, false)
				if uErr == nil || !isRetryableDBError(uErr) || attempt == maxRetries {
					break
				}
				backoff := time.Duration(1<<attempt) * 100 * time.Millisecond
				t.logger.Warn("transmuter: event upsert retryable error, retrying",
					zap.String("master", masterRow.MasterTable),
					zap.String("source_id", sourceID),
					zap.Int("attempt", attempt+1),
					zap.Duration("backoff", backoff),
					zap.Error(uErr))
				time.Sleep(backoff)
			}
			if uErr != nil {
				return totalIns, totalUpd, uErr
			}
			totalIns += ins
			totalUpd += upd
		}
		return totalIns, totalUpd, nil
	}
...
		if len(pendingItems) >= eventBatchSize {
			flushPendingUpserts()
		}
```

### 3.4. `internal/handler/master/debounce.go`, `transmute_handler.go`, `transmute_handler_lifecycle.go` & `internal/server/server_setup.go`
```go
// debounce.go — giữ nguyên chữ ký NewTableDebouncer (INV-1)
const maxDebouncedEventsPerBatch = 1000

// Trong TableDebouncer struct: thêm maxEventsPerBatch int (khởi tạo = maxDebouncedEventsPerBatch trong NewTableDebouncer)
func (td *TableDebouncer) SetMaxEventsPerBatch(n int) {
	if n <= 0 {
		return
	}
	td.mu.Lock()
	td.maxEventsPerBatch = n
	td.mu.Unlock()
}

// Trong AddTask (dòng 146):
	maxEvents := td.maxEventsPerBatch
	if maxEvents <= 0 {
		maxEvents = maxDebouncedEventsPerBatch
	}
	if len(td.tasks) >= td.maxSize || td.pendingEvents >= maxEvents { ... }
```

```go
// transmute_handler_lifecycle.go
const defaultDebounceMaxTasks = 500

func (h *TransmuteHandler) SetDebounceMaxEvents(n int) {
	if n <= 0 {
		return
	}
	h.debouncersMu.Lock()
	h.debounceMaxEvents = n
	for _, td := range h.debouncers {
		if td != nil {
			td.SetMaxEventsPerBatch(n)
		}
	}
	h.debouncersMu.Unlock()
}

func (h *TransmuteHandler) DebounceMaxEvents() int {
	h.debouncersMu.RLock()
	n := h.debounceMaxEvents
	h.debouncersMu.RUnlock()
	if n <= 0 {
		return maxDebouncedEventsPerBatch
	}
	return n
}

// transmute_handler.go — getOrCreateDebouncer
	maxEvents := h.debounceMaxEvents
	if maxEvents <= 0 {
		maxEvents = maxDebouncedEventsPerBatch
	}
	maxTasks := defaultDebounceMaxTasks
	if h.debounceMaxEvents > maxDebouncedEventsPerBatch && maxTasks < maxEvents {
		maxTasks = maxEvents
	}
	td := NewTableDebouncer(context.Background(), masterTable, maxTasks, 100*time.Millisecond, time.Second, 1, h.logger, h.runDebouncedTransmute)
	td.SetMaxEventsPerBatch(maxEvents)
	h.debouncers[masterTable] = td
```

```go
// internal/server/server_setup.go
	transmuter := master.NewTransmuterModule(db, connectionManager, syncRuntimeRepo, masterDDLGen, typeResolver, logger)
	transmuter.SetBatchSize(cfg.Worker.TransmuteBatchSize)
	transmuter.SetEventBatchSize(cfg.Worker.TransmuteEventBatchSize)
	transmuter.SetTransmuteJobRepo(transmuteJobRepo)
	masterDDLGen.SetCacheInvalidator(transmuter.InvalidateRuleCache)
	transmuteHandler := handlermaster.NewTransmuteHandler(transmuter, masterBindingRepo, natsClient.Conn, logger, activityLogger)
	transmuteHandler.SetDebounceMaxEvents(cfg.Worker.TransmuteDebounceMaxEvents)
```

---

## 4. Kế hoạch Kiểm thử (Verification Plan cho S4)
1. **Config Tests (`test/config/config_test.go`):**
   - YAML thiếu 3 key `transmute*` → tự fallback về `2000`, `1000`, `500`.
   - YAML có giá trị tùy chỉnh (vd `4000`, `2500`, `1200`) → decode đúng.
   - Override bằng ENV (`CDS_WORKER_TRANSMUTE_BATCH_SIZE`, `CDS_WORKER_TRANSMUTE_DEBOUNCE_MAX_EVENTS`, `CDS_WORKER_TRANSMUTE_EVENT_BATCH_SIZE`) → ưu tiên ENV đè YAML.
   - Giá trị âm (`< 0`) → `NewConfig()` trả lỗi validation rõ ràng.
2. **Debouncer & Handler Tests (`internal/handler/master/debounce_test.go`):**
   - `SetMaxEventsPerBatch(300)` làm `TableDebouncer` flush ngay khi đạt 300 events (thay vì chờ 1000).
   - `TransmuteHandler.SetDebounceMaxEvents(1500)` truyền đúng xuống `getOrCreateDebouncer` (kể cả tự nới `maxTasks` lên `1500` cho luồng 1-event/task).
3. **Transmuter Service Tests (`internal/service/master/transmuter_batch_config_test.go`):**
   - `SetBatchSize` / `SetEventBatchSize` cập nhật giá trị và bỏ qua giá trị `<= 0` (giữ default `2000` / `500`).
   - Kiểm chứng phân mảnh SQL bind-parameter `60000 / keysCount` khi `len(recs) * keysCount > 60000` không vượt trần `65,535`.
4. **Full Build & Suite (`evidence_run.py`):** `go build ./...`, `go vet ./...`, `go test ./... -count=1`.
