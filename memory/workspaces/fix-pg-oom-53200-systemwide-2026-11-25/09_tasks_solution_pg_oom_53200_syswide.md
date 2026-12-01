# 09. Giải pháp Kỹ thuật Duy nhất — Khắc phục `ERROR: out of memory (SQLSTATE 53200)` Toàn Hệ Thống

> **Trạng thái:** Propose-Only — **CHƯA SỬA SOURCE CODE**, chờ User `APPROVE`.
> **Git baseline (`VERIFIED`):** `centralized-data-service` prod cũ `a5dd18e` → release `05158cd` (`origin/release/1.1.0`) → `HEAD` `c055a7f`; `cdc-cms-service` prod cũ `8c5f07d` → release `a8815b7` → `HEAD` `0a83bce`.

## 1. Phân tách `VERIFIED` (Code/Runtime) vs `HYPOTHESIS` (Remote PG)

### A. Điểm ném lỗi chính xác (`VERIFIED`)
- Toàn bộ log lỗi (`failed to verify master table existence: ERROR: out of memory (SQLSTATE 53200)` trên 4 bảng `public.cdc_payment`, `public.cdc_payment_payload`, `public.cdc_payment_bill`, `public.cdc_payment_bill_payload` trong `7ms–11ms`) ném ra tại `centralized-data-service/internal/service/master/transmuter.go:870-877` (`RunEvents`, kênh `kafka-consumer-hook`).
- Trước `L874`, `shadowDB` và `systemDB` đã ghi/đọc thành công; sau `L874`, `markRuntimeFailure` + `activity.FailWithDetails` vẫn ghi được vào `systemDB`. Chỉ truy vấn **đầu tiên** chạm `masterDB` (`information_schema.tables`) bị `53200` đồng loạt trên cả 4 bảng → instance PostgreSQL chứa `masterDB` đang cạn RAM cấp server.
- Đã kiểm chứng thư viện `pgx/v5@v5.9.1` (`conn.go:191-218,319-372,810-848`): `ensurePgxCacheDescribe` (`pkgs/database/pgx_exec_mode.go:19-32`) chạy đúng unnamed statement `""` trên các pool mở qua `Registry.openGorm`/`OpenGormWithEngine`.

### B. 6 Khiếm khuyết / Regression Trong Code Sau Bản Prod Cũ (`VERIFIED`)
1. **`F1` (CRITICAL — `transmuter_events_batch.go` + `transmuter.go:isRetryableDBError` bỏ sót `53200`):** Prod cũ `a5dd18e` upsert từng event đơn; bản mới gom 500 event/query (`transmuter_events_batch.go:190`) gồm cả JSONB payload lớn (`cdc_payment_payload`, `cdc_payment_bill_payload`), còn `processBatch` (`transmuter.go:1348`) chia tới `60000 / keysCount` (2.000 dòng/query). Nghiêm trọng nhất: `transmuter.go:1801-1833` (`isRetryableDBError`) **bỏ sót `SQLSTATE 53xxx` / `53200` / `out of memory`**, khiến `transmuter_events_batch.go:85` rơi vào vòng lặp tuần tự `L102-126` bắn liên hoàn tới **500 câu `bulkUpsertMaster` riêng lẻ** vào Master DB đang OOM.
2. **`F2` (CRITICAL — `cdc-cms-service` bật `PrepareStmt: true`, thiếu `cache_describe`, poll `15s → 5s`):** `cdc-cms-service/pkgs/database/postgres.go:24-46,83-85` giữ **`PrepareStmt: true`** (prepared statement không giới hạn LRU 512, sống tới `1h` fallback / `30m` idle) và thiếu `default_query_exec_mode=cache_describe`. Commit `8065db7` giảm chu kỳ `system_health_collector.go:115` từ `15s → 5s` (gấp 3× truy vấn nặng `DISTINCT ON` 7 ngày, 4× `ILIKE '%...%'` trên 1h `cdc_activity_log`, `LATERAL JOIN`, `pg_stat_*` chạy 24/7). Nếu prod dùng chung PG instance giữa CMS/Shadow/Master thì đây là nguồn rò RAM 24/7 mới phát sinh.
3. **`F3` (HIGH — 6 factory PostgreSQL bỏ sót `ensurePgxCacheDescribe`):** `pkgs/database/postgres.go:22,51,88` (`NewPostgresConnection` dùng bởi `cmd/sinkworker/main.go:84`, `NewPostgresConnectionByDSN`, `NewPostgresReadReplica`), `pkgs/database/pgx_pool.go:15,32` (`NewPgxPool`, `NewPgxPoolByDSN`), `internal/service/recon/recon_source_agent.go:79`.
4. **`F4` (HIGH — Bão Retry `2s/4s` Không Circuit Breaker + Mất Dữ Liệu Âm Thầm do `msg.Term()`):** `transmute_consumer_pool.go:373-388` gọi `NakWithDelay(2s * NumDelivered)` khớp đúng nhịp `13:40:10..38`, không có OOM cooldown; và tại `L361-371` gọi **`msg.Term()`** xóa vĩnh viễn message khi `NumDelivered >= MaxDeliver (5)` (~20s) kể cả lỗi `53200`, không ghi `failed_sync_logs`.
5. **`F5` (HIGH — `information_schema.tables` Không Cache + Pool `100/50` × 5 Pods thiếu `ConnMaxIdleTime`):** `transmuter.go:362,871` chạy view nặng `information_schema.tables` trên mọi batch realtime; `config/config-production.yml:17-20` đặt `maxOpenConn: 100, maxIdleConn: 50` × nhiều pool × `replicas: 5` (`cdc-worker-deployment.yaml:8`), `multi.go:259-265` & `multi_dialector.go:60-66` thiếu `SetConnMaxIdleTime`, còn `multi.go:280` đặt `pgxpool.MinConns = MaxIdleConn (50)` giữ 50 backend rảnh thường trực.
6. **`F6` (MEDIUM — Vòng Auto-Resume 30s Mới Tự Bật Lại Job Cũ):** 3 vòng auto-resume (`snapshot_runner_lifecycle.go:48`, `transmute_handler_lifecycle.go:77`, `batch_transform_lifecycle.go:77`) tự bật lại mọi job `PAUSED`/`RUNNING` tồn đọng ngay sau deploy; kết hợp `recon_smoke` quét thêm `masterDB`.

### C. Giả thuyết Cần Xác Nhận Trên Remote PG (`HYPOTHESIS`)
Do không truy cập PG production (và tuân thủ `L080` cấm DB CLI), cần User chạy 3 kiểm tra Read-Only ở Mục 3 để chốt: `(H1)` `systemDB`/`shadowDB`/`masterDB` có chung 1 instance PG không; `(H2)` `TopMemoryContext` trong PG server log lúc `06:40 UTC`; `(H3)` có job nền `PAUSED`/`RUNNING` nào đang bị auto-resume không.

---

## 2. Phương án Sửa Duy Nhất (Ánh xạ 1-1 `F1–F5`, Code Demo 1:1)

### 2.1. Fix `F1` — Nhận diện `SQLSTATE 53xxx` & Chặn trần Batch (`transmuter.go` + `transmuter_events_batch.go`)

**File 1:** `centralized-data-service/internal/service/master/transmuter.go` (`L1342-1384` & `L1801-1833`)
```go
const maxMasterBatchInsertRows = 200
```
```go
		// Thay đoạn L1342-1384 trong processBatch:
		if len(allRecords) > 0 {
			keysCount := len(unionSortedKeys(allRecords))
			if keysCount == 0 {
				keysCount = 1
			}
			batchInsertSize := 60000 / keysCount
			if batchInsertSize == 0 {
				batchInsertSize = 1
			}
			if batchInsertSize > maxMasterBatchInsertRows {
				batchInsertSize = maxMasterBatchInsertRows
			}

			for i := 0; i < len(allRecords); i += batchInsertSize {
				end := i + batchInsertSize
				if end > len(allRecords) {
					end = len(allRecords)
				}
				var ins, upd, occSkip int64
				var err error
				maxRetries := 3
				for attempt := 0; attempt <= maxRetries; attempt++ {
					ins, upd, occSkip, err = t.bulkUpsertMaster(ctx, binding, allRecords[i:end], colTypes, isFullSync)
					if err == nil {
						break
					}
					if isUndefinedTableDBError(err) {
						t.invalidateVerifiedMasterTable(binding)
					}
					if !isRetryableDBError(err) || attempt == maxRetries {
						t.logger.Error("bulk upsert failed permanently",
							zap.String("master", binding.MasterTable),
							zap.Int("attempt", attempt+1),
							zap.Error(err))
						break
					}
					backoff := time.Duration(1<<attempt) * 100 * time.Millisecond
					if isResourceExhaustedDBError(err) {
						backoff = time.Duration(attempt+1) * time.Second
					}
					t.logger.Warn("bulk upsert retryable error, retrying",
						zap.String("master", binding.MasterTable),
						zap.Int("attempt", attempt+1),
						zap.Duration("backoff", backoff),
						zap.Error(err))
					timer := time.NewTimer(backoff)
					select {
					case <-ctx.Done():
						timer.Stop()
						err = ctx.Err()
						attempt = maxRetries
					case <-timer.C:
					}
				}
```
```go
// Thay L1801-1833 trong transmuter.go:
func isResourceExhaustedDBError(err error) bool {
	if err == nil {
		return false
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && strings.HasPrefix(pgErr.Code, "53") {
		return true
	}
	errStr := strings.ToLower(err.Error())
	return strings.Contains(errStr, "53200") ||
		strings.Contains(errStr, "53300") ||
		strings.Contains(errStr, "out of memory") ||
		strings.Contains(errStr, "too many clients") ||
		strings.Contains(errStr, "remaining connection slots")
}

func isUndefinedTableDBError(err error) bool {
	if err == nil {
		return false
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "42P01" {
		return true
	}
	errStr := strings.ToLower(err.Error())
	return strings.Contains(errStr, "sqlstate 42p01") ||
		(strings.Contains(errStr, "relation ") && strings.Contains(errStr, "does not exist"))
}

func isRetryableDBError(err error) bool {
	if err == nil {
		return false
	}
	if isResourceExhaustedDBError(err) {
		return true
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		if pgErr.Code == "23505" || pgErr.Code == "23503" {
			return false
		}
		if strings.HasPrefix(pgErr.Code, "08") {
			return true
		}
		switch pgErr.Code {
		case "40001", "40P01", "57P01", "57P02", "57P03", "57014", "55000":
			return true
		}
	}
	errStr := strings.ToLower(err.Error())
	return strings.Contains(errStr, "deadlock") ||
		strings.Contains(errStr, "lock conflict") ||
		strings.Contains(errStr, "connection refused") ||
		strings.Contains(errStr, "connection reset") ||
		strings.Contains(errStr, "conn closed") ||
		strings.Contains(errStr, "driver: bad connection") ||
		strings.Contains(errStr, "connection pool") ||
		strings.Contains(errStr, "pool timeout")
}
```

**File 2:** `centralized-data-service/internal/service/master/transmuter_events_batch.go` (`L26-196`)
```go
const (
	maxRealtimeEventBatchItems = 100
	maxRealtimeEventBatchBytes = 2 * 1024 * 1024 // 2 MiB trần payload JSONB/batch
)
```
```go
	var lastEventErr error
	var pendingItems []pendingEventUpsert
	pendingBytes := 0
	isMongoDest := masterRow.IsMongoDestination(ctx, t.connMgr)
	events = t.enrichMultiShadowEvents(ctx, masterRow, events)

	upsertWithRetry := func(recs []map[string]any, sourceID string) (int64, int64, error) {
		var ins, upd int64
		var uErr error
		const maxRetries = 3
		for attempt := 0; attempt <= maxRetries; attempt++ {
			ins, upd, _, uErr = t.bulkUpsertMaster(ctx, masterRow, recs, colTypes, false)
			if uErr == nil {
				break
			}
			if isUndefinedTableDBError(uErr) {
				t.invalidateVerifiedMasterTable(masterRow)
			}
			if !isRetryableDBError(uErr) {
				break
			}
			resourceExhausted := isResourceExhaustedDBError(uErr)
			if (resourceExhausted && attempt >= 1) || attempt == maxRetries {
				break
			}
			backoff := time.Duration(1<<attempt) * 100 * time.Millisecond
			if resourceExhausted {
				backoff = time.Duration(attempt+1) * time.Second
			}
			t.logger.Warn("transmuter: event upsert retryable error, retrying",
				zap.String("master", masterRow.MasterTable),
				zap.String("source_id", sourceID),
				zap.Int("attempt", attempt+1),
				zap.Duration("backoff", backoff),
				zap.Error(uErr))
			timer := time.NewTimer(backoff)
			select {
			case <-ctx.Done():
				timer.Stop()
				return ins, upd, ctx.Err()
			case <-timer.C:
			}
		}
		return ins, upd, uErr
	}
```
Trong `flushPendingUpserts`: reset `pendingBytes = 0` cùng mỗi `pendingItems = nil`. Trong vòng lặp gom batch (`L185-193`):
```go
		pendingItems = append(pendingItems, pendingEventUpsert{
			sourceID: ev.SourceID,
			op:       ev.Op,
			emits:    emitRecs,
		})
		pendingBytes += len(rawDataBytes)
		if len(pendingItems) >= maxRealtimeEventBatchItems || pendingBytes >= maxRealtimeEventBatchBytes {
			flushPendingUpserts()
		}
```

---

### 2.2. Fix `F2` — Tắt `PrepareStmt`, Gắn `cache_describe` & Poll `15s` Trên `cdc-cms-service`

**File 3:** `cdc-cms-service/pkgs/database/postgres.go` (`L24-49` & `L80-86`)
```go
	dsn := fmt.Sprintf(
		"host=%s port=%d user=%s password=%s dbname=%s sslmode=%s search_path=cdc_system,public default_query_exec_mode=cache_describe",
		dbCfg.Host, dbCfg.Port, dbCfg.UserName, dbCfg.Password, dbCfg.Database, dbCfg.SSLMode,
	)
	gormLogger := logger.New(
		log.New(os.Stdout, "\r\n", log.LstdFlags),
		logger.Config{
			SlowThreshold:             200 * time.Millisecond,
			LogLevel:                  logger.Warn,
			IgnoreRecordNotFoundError: true,
			Colorful:                  true,
		},
	)
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{
		Logger:      gormLogger,
		PrepareStmt: false,
	})
```
```go
	if dbCfg.ConnMaxLifetime > 0 {
		sqlDB.SetConnMaxLifetime(dbCfg.ConnMaxLifetime)
	} else {
		sqlDB.SetConnMaxLifetime(5 * time.Minute)
	}
	sqlDB.SetConnMaxIdleTime(2 * time.Minute)
```

**File 4:** `cdc-cms-service/internal/infra/observability/system_health_collector.go` (`L114-116`)
```go
	if cfg.Interval <= 0 {
		cfg.Interval = 15 * time.Second
	}
```

---

### 2.3. Fix `F3` — Đóng Kín 6 Điểm Mở Kết Nối PostgreSQL Bỏ Sót `cache_describe`

**File 5:** `centralized-data-service/pkgs/database/pgx_exec_mode.go` (`L19-32`)
```go
func EnsurePgxCacheDescribe(dsn string) string {
	dsn = strings.TrimSpace(dsn)
	if dsn == "" || strings.Contains(dsn, pgxExecModeParam) {
		return dsn
	}
	if strings.HasPrefix(dsn, "postgres://") || strings.HasPrefix(dsn, "postgresql://") {
		sep := "?"
		if strings.Contains(dsn, "?") {
			sep = "&"
		}
		return dsn + sep + pgxExecModeParam + "=cache_describe"
	}
	return dsn + " " + pgxExecModeParam + "=cache_describe"
}

func ensurePgxCacheDescribe(dsn string) string { return EnsurePgxCacheDescribe(dsn) }
```

**File 6:** `centralized-data-service/pkgs/database/postgres.go` (`L22`, `L51`, `L88` + `SetConnMaxIdleTime`)
- Cả 3 hàm `NewPostgresConnection`, `NewPostgresConnectionByDSN`, `NewPostgresReadReplica` đổi `postgres.Open(dsn)` → `postgres.Open(EnsurePgxCacheDescribe(dsn))` và bổ sung `sqlDB.SetConnMaxIdleTime(2 * time.Minute)`.

**File 7:** `centralized-data-service/pkgs/database/pgx_pool.go` (`L12-46`)
```go
func NewPgxPool(ctx context.Context, cfg *config.AppConfig) (*pgxpool.Pool, error) {
	return NewPgxPoolByDSN(ctx, cfg, cfg.SystemDB.PgxDSN())
}

func NewPgxPoolByDSN(ctx context.Context, cfg *config.AppConfig, dsn string) (*pgxpool.Pool, error) {
	poolCfg, err := pgxpool.ParseConfig(EnsurePgxCacheDescribe(dsn))
	if err != nil {
		return nil, fmt.Errorf("pgxpool parse config: %w", err)
	}
	poolCfg.MaxConns = int32(cfg.DBPool.MaxOpenConn)
	minConns := int32(cfg.DBPool.MaxIdleConn)
	if minConns > 2 {
		minConns = 2
	}
	poolCfg.MinConns = minConns
	if cfg.DBPool.ConnMaxLifetime > 0 {
		poolCfg.MaxConnLifetime = cfg.DBPool.ConnMaxLifetime
	} else {
		poolCfg.MaxConnLifetime = 5 * time.Minute
	}
	poolCfg.MaxConnIdleTime = 2 * time.Minute
	pool, err := pgxpool.NewWithConfig(ctx, poolCfg)
	if err != nil {
		return nil, fmt.Errorf("pgxpool connect: %w", err)
	}
	return pool, nil
}
```

**File 8:** `centralized-data-service/internal/service/recon/recon_source_agent.go` (`L79-91`)
```go
	db, err := gorm.Open(postgres.Open(database.EnsurePgxCacheDescribe(sourceURL)), &gorm.Config{
		Logger: gormlogger.Default.LogMode(gormlogger.Silent),
	})
	if err != nil {
		return nil, fmt.Errorf("connect to PG source %s: %w", redactURL(sourceURL), err)
	}
	sqlDB, err := db.DB()
	if err == nil {
		sqlDB.SetMaxOpenConns(5)
		sqlDB.SetMaxIdleConns(2)
		sqlDB.SetConnMaxLifetime(5 * time.Minute)
		sqlDB.SetConnMaxIdleTime(2 * time.Minute)
	}
```

---

### 2.4. Fix `F4` — Cắt Bão Retry `2s/4s` (OOM Cooldown + Backoff Mũ) & Chống Mất Dữ Liệu Khi Cạn `MaxDeliver`

**File 9 (SRP mới):** `centralized-data-service/internal/handler/master/transmute_resource_guard.go`
```go
package master

import (
	"context"
	"errors"
	"strings"
	"time"

	shadowmodel "centralized-data-service/internal/model/shadow"
	"centralized-data-service/internal/service/governance"
	"centralized-data-service/pkgs/observability"

	"github.com/jackc/pgx/v5/pgconn"
	"go.uber.org/zap"
)

const (
	defaultMasterOOMCooldown = 5 * time.Second
	errorTypeMasterOOMDLQ    = "master_oom_exhausted"
)

func isResourceExhaustedError(err error) bool {
	if err == nil {
		return false
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && strings.HasPrefix(pgErr.Code, "53") {
		return true
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "sqlstate 53200") ||
		strings.Contains(msg, "sqlstate 53300") ||
		strings.Contains(msg, "out of memory") ||
		strings.Contains(msg, "too many clients") ||
		strings.Contains(msg, "remaining connection slots") ||
		strings.Contains(msg, "master_oom_cooldown")
}

func computeResourceNakDelay(numDelivered uint64) time.Duration {
	shift := uint(0)
	if numDelivered > 1 {
		shift = uint(numDelivered - 1)
		if shift > 3 {
			shift = 3
		}
	}
	delay := (5 * time.Second) << shift
	if delay > 30*time.Second {
		return 30 * time.Second
	}
	return delay
}

func (h *TransmuteHandler) checkOOMCooldown(masterKey string) (time.Duration, bool) {
	if masterKey == "" {
		return 0, false
	}
	h.oomCooldownMu.RLock()
	until, ok := h.oomCooldownUntil[masterKey]
	h.oomCooldownMu.RUnlock()
	if !ok {
		return 0, false
	}
	if rem := time.Until(until); rem > 0 {
		return rem, true
	}
	return 0, false
}

func (h *TransmuteHandler) tripOOMCooldown(masterKey string, err error) {
	if masterKey == "" || !isResourceExhaustedError(err) {
		return
	}
	h.oomCooldownMu.Lock()
	if h.oomCooldownUntil == nil {
		h.oomCooldownUntil = make(map[string]time.Time)
	}
	h.oomCooldownUntil[masterKey] = time.Now().Add(defaultMasterOOMCooldown)
	h.oomCooldownMu.Unlock()
}

func (h *TransmuteHandler) clearOOMCooldown(masterKey string) {
	if masterKey == "" {
		return
	}
	h.oomCooldownMu.Lock()
	delete(h.oomCooldownUntil, masterKey)
	h.oomCooldownMu.Unlock()
}

type exhaustedMasterTarget struct {
	MasterTable     string
	MasterBindingID int64
}

func (h *TransmuteHandler) persistResourceExhaustedTargets(
	ctx context.Context,
	shadowSchema, shadowTable string,
	sourceIDs []string,
	events []shadowmodel.TransmuteEventItem,
	targets []exhaustedMasterTarget,
	causeErr error,
) bool {
	if h == nil || h.failedSyncLogRepo == nil || len(targets) == 0 {
		return false
	}
	now := time.Now()
	errText := "master resource exhausted (53xxx)"
	if causeErr != nil && causeErr.Error() != "" {
		errText = causeErr.Error()
	}
	sanitizedErr := governance.SanitizeFreeformText(errText, 2000)
	eventByID := make(map[string]shadowmodel.TransmuteEventItem, len(events))
	idOrder := make([]string, 0, len(events)+len(sourceIDs))
	seen := make(map[string]bool, len(events)+len(sourceIDs))
	for _, ev := range events {
		if id := strings.TrimSpace(ev.SourceID); id != "" {
			eventByID[id] = ev
			if !seen[id] {
				seen[id] = true
				idOrder = append(idOrder, id)
			}
		}
	}
	for _, rawID := range sourceIDs {
		if id := strings.TrimSpace(rawID); id != "" && !seen[id] {
			seen[id] = true
			idOrder = append(idOrder, id)
		}
	}
	if len(idOrder) == 0 {
		return true
	}
	allPersisted := true
	for _, tgt := range targets {
		sTable := strings.TrimSpace(shadowTable)
		if sTable == "" {
			parts := strings.Split(tgt.MasterTable, ".")
			sTable = parts[len(parts)-1]
		}
		for _, id := range idOrder {
			ev := eventByID[id]
			eventDate := strings.TrimSpace(ev.EventDate)
			if eventDate == "" {
				eventDate = shadowmodel.ResolveEventDateHCM(ev.SourceTs, now)
			}
			row := &shadowmodel.FailedSyncLog{
				TargetTable:  sTable,
				ShadowSchema: strings.TrimSpace(shadowSchema),
				SourceTable:  sTable,
				RecordID:     id,
				Operation:    OperationMasterPoisonPill,
				RawJSON:      buildPoisonPillRawJSON(h.masking, sTable, id, ev.RawData, tgt.MasterTable, tgt.MasterBindingID),
				ErrorMessage: sanitizedErr,
				ErrorType:    errorTypeMasterOOMDLQ,
				KafkaTopic:   "cdc.cmd.transmute-shadow",
				EventDate:    eventDate,
				MasterTable:  tgt.MasterTable,
				RetryCount:   0,
				MaxRetries:   10,
				Status:       "failed",
				CreatedAt:    now,
			}
			if ev.SourceTs > 0 {
				ts := ev.SourceTs
				row.SourceTsMs = &ts
			}
			if tgt.MasterBindingID > 0 {
				mbID := tgt.MasterBindingID
				row.MasterBindingID = &mbID
			}
			writeCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			_, dbErr := h.failedSyncLogRepo.CreateMasterPoisonPillDeduped(writeCtx, row)
			cancel()
			if dbErr != nil {
				allPersisted = false
				observability.Ctx(ctx, h.logger).Error("failed to persist master OOM exhausted record to failed_sync_logs",
					zap.String("master_table", tgt.MasterTable), zap.String("record_id", id), zap.Error(dbErr))
			}
		}
	}
	return allPersisted
}
```

**File 10:** `centralized-data-service/internal/handler/master/transmute_consumer_pool.go` (`L25-32`, `L211-218`, `L355-392`)
```go
type deliveryPolicy struct {
	AckWait             time.Duration
	MaxDeliver          int
	NakDelay            time.Duration
	WorkerID            int
	Logger              *zap.Logger
	OnResourceExhausted func(msg *nats.Msg, hErr error) bool
}
```
```go
	// Tại ensureSubscribedLocked (L211-217): đồng bộ cả MaxDeliver khi nâng 5 -> 12
	} else if info != nil && (info.Config.MaxAckPending != maxAckPending || info.Config.MaxDeliver != p.cfg.MaxDeliver) {
		updatedCfg := info.Config
		updatedCfg.MaxAckPending = maxAckPending
		updatedCfg.MaxDeliver = p.cfg.MaxDeliver
		if updatedInfo, upErr := p.js.UpdateConsumer(p.cfg.StreamName, &updatedCfg); upErr == nil {
			info = updatedInfo
		}
	}
```
```go
func finalizeJetStreamMessage(msg *nats.Msg, hErr error, policy deliveryPolicy) {
	if msg == nil {
		return
	}
	meta, err := msg.Metadata()
	if hErr != nil {
		resourceExhausted := isResourceExhaustedError(hErr)
		if err == nil && policy.MaxDeliver > 0 && meta.NumDelivered >= uint64(policy.MaxDeliver) {
			if resourceExhausted && policy.OnResourceExhausted != nil {
				persisted := policy.OnResourceExhausted(msg, hErr)
				if policy.Logger != nil {
					policy.Logger.Error("master resource exhausted at max_deliver; persisted to DLQ before terminating",
						zap.String("subject", msg.Subject), zap.Uint64("delivered", meta.NumDelivered),
						zap.Int("worker_id", policy.WorkerID), zap.Bool("dlq_persisted", persisted), zap.Error(hErr))
				}
				if !persisted {
					_ = msg.NakWithDelay(30 * time.Second)
					return
				}
				_ = msg.Term()
				return
			}
			if policy.Logger != nil {
				policy.Logger.Error("poison pill message exhausted max_deliver, terminating",
					zap.String("subject", msg.Subject), zap.Uint64("delivered", meta.NumDelivered),
					zap.Int("worker_id", policy.WorkerID), zap.Error(hErr))
			}
			_ = msg.Term()
			return
		}
		var delay time.Duration
		if resourceExhausted {
			var delivered uint64 = 1
			if err == nil && meta.NumDelivered > 0 {
				delivered = meta.NumDelivered
			}
			delay = computeResourceNakDelay(delivered)
		} else {
			delay = policy.NakDelay
			if delay <= 0 {
				delay = 2 * time.Second
			}
			if err == nil && meta.NumDelivered > 1 {
				delay = time.Duration(meta.NumDelivered) * delay
			}
		}
		if policy.Logger != nil {
			policy.Logger.Warn("transmute task handler failed, nak with delay",
				zap.String("subject", msg.Subject), zap.Int("worker_id", policy.WorkerID),
				zap.Duration("nak_delay", delay), zap.Bool("resource_exhausted", resourceExhausted), zap.Error(hErr))
		}
		_ = msg.NakWithDelay(delay)
		return
	}
	_ = msg.Ack()
}
```
**File 11 (`transmute_handler.go` + `transmute_handler_lifecycle.go` + `server_setup.go:323`):**
- `TransmuteHandler`: thêm `oomCooldownMu sync.RWMutex`, `oomCooldownUntil map[string]time.Time` (init trong `NewTransmuteHandler`).
- `shadowMsgTracker`: thêm `failedTargets []exhaustedMasterTarget` + `completeTaskForTarget(masterTable string, masterBindingID int64, err error)` và truyền `failedTargets` vào `policy.OnResourceExhausted` trong `handleTransmuteShadowWithOutcome` (`L195-219`) và `HandleTransmuteTask` (`L225-242`).
- `runDebouncedGroupWithMemo` (`L685-715`): kiểm tra `checkOOMCooldown(cooldownKey)` trước `execRunEvents`/`execRun` (fail-fast `master_oom_cooldown` không đụng `masterDB`), gọi `tripOOMCooldown` khi gặp `53xxx`, gọi `clearOOMCooldown` khi thành công.
- `server_setup.go:323`: nâng `MaxDeliver: 5` → `MaxDeliver: 12` (tạo cửa sổ backoff ~5 phút rồi mới hạ cánh sang `failed_sync_logs` cho `DLQWorker` tự replay).

---

### 2.5. Fix `F5` — Bỏ `information_schema.tables` Trên Mỗi Batch + `SetConnMaxIdleTime` + Thu Hẹp Pool Prod

**File 12 (SRP mới):** `centralized-data-service/internal/service/master/transmuter_table_verify.go`
```go
package master

import (
	"context"
	"fmt"
	"strings"
	"time"

	"gorm.io/gorm"
)

func verifiedMasterTableCacheKey(masterRow *masterBindingRuntime, targetSchema, targetTable string) string {
	connKey := ""
	if masterRow != nil {
		connKey = strings.TrimSpace(masterRow.MasterConnectionKey)
	}
	return fmt.Sprintf("%s|%s.%s", connKey, targetSchema, targetTable)
}

func (t *TransmuterModule) verifyMasterTableExists(
	ctx context.Context,
	masterDB *gorm.DB,
	masterRow *masterBindingRuntime,
) (bool, error) {
	targetSchema := masterRow.MasterSchema
	if targetSchema == "" {
		targetSchema = "public"
	}
	targetTable := masterRow.MasterTable
	cacheKey := verifiedMasterTableCacheKey(masterRow, targetSchema, targetTable)

	t.mu.RLock()
	verifiedAt, cached := t.verifiedMasterTables[cacheKey]
	ttl := t.cacheTTL
	t.mu.RUnlock()
	if cached && ttl > 0 && time.Since(verifiedAt) < ttl {
		return true, nil
	}

	var tableExists bool
	var checkSQL string
	var checkArgs []any
	if masterDB.Dialector != nil && masterDB.Dialector.Name() == "sqlite" {
		checkSQL = "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?)"
		checkArgs = []any{targetTable}
	} else {
		checkSQL = "SELECT to_regclass(?) IS NOT NULL"
		checkArgs = []any{quoteTransmuteQualified(targetSchema, targetTable)}
	}
	if errVerify := masterDB.WithContext(ctx).Raw(checkSQL, checkArgs...).Scan(&tableExists).Error; errVerify != nil {
		return false, errVerify
	}
	if tableExists {
		t.mu.Lock()
		if t.verifiedMasterTables == nil {
			t.verifiedMasterTables = make(map[string]time.Time)
		}
		t.verifiedMasterTables[cacheKey] = time.Now()
		t.mu.Unlock()
	}
	return tableExists, nil
}

func (t *TransmuterModule) invalidateVerifiedMasterTable(masterRow *masterBindingRuntime) {
	if t == nil || masterRow == nil {
		return
	}
	targetSchema := masterRow.MasterSchema
	if targetSchema == "" {
		targetSchema = "public"
	}
	cacheKey := verifiedMasterTableCacheKey(masterRow, targetSchema, masterRow.MasterTable)
	t.mu.Lock()
	delete(t.verifiedMasterTables, cacheKey)
	t.mu.Unlock()
}

func (t *TransmuterModule) InvalidateMasterTableCache(connKey string) {
	if t == nil {
		return
	}
	trimmed := strings.TrimSpace(connKey)
	t.mu.Lock()
	defer t.mu.Unlock()
	if trimmed == "" {
		clear(t.verifiedMasterTables)
		return
	}
	prefix := trimmed + "|"
	for k := range t.verifiedMasterTables {
		if strings.HasPrefix(k, prefix) {
			delete(t.verifiedMasterTables, k)
		}
	}
}
```

**File 13 (`transmuter.go` + `server_config_reload.go` + `server_setup.go` + `multi.go` + `multi_dialector.go` + `config-production.yml`):**
- `transmuter.go`: thêm `verifiedMasterTables map[string]time.Time` (init trong `NewTransmuterModule`), gọi `t.verifyMasterTableExists(ctx, masterDB, masterRow)` tại `Run` (`L349-377`) và `RunEvents` (`L858-883`), xóa entry khớp `masterTable` trong `InvalidateRuleCache` (`L1089-1100`).
- `server_config_reload.go` & `server_setup.go:512-515`: thêm tham số variadic cuối `onMasterTableCacheInvalidate ...func(connKey string)` (không vỡ `server_config_reload_test.go`), gọi `fn("")` khi nhận `schema.config.reload` và `fn(connKey)` khi nhận `connection.config.changed`; nối `transmuter.InvalidateMasterTableCache` tại `server_setup.go`.
- `pkgs/database/multi.go:259-286` & `multi_dialector.go:60-66`: thêm `sqlDB.SetConnMaxIdleTime(2 * time.Minute)`, trong `openPgx` thêm `poolCfg.MaxConnIdleTime = 2 * time.Minute` và chặn `poolCfg.MinConns <= 2` (bỏ ép giữ `MinConns = 50`).
- `config/config-production.yml:17-20`: hạ mặc định `maxOpenConn: 30`, `maxIdleConn: 10`, giữ `connMaxLifetime: 5m`.

---

## 3. Bộ 3 Kiểm Tra Read-Only Trên PostgreSQL Production (`F6` — User Thực Thi)

1. **PostgreSQL server log quanh `2026-11-25 06:40 UTC` (`13:40 +07:00`):** kiểm tra dòng `DETAIL: Failed on request of size ... in memory context "..."` và khối `TopMemoryContext` ngay cạnh `ERROR: out of memory` để biết chính xác context cạn RAM (`CacheMemoryContext` → `F2`/`F3`, `MessageContext`/`PortalContext` → `F1`, `ExecutorState` → `F2`/`F6`, hay cgroup/OS RAM limit → `F5`).
2. **Phiên kết nối & cấu hình RAM (Read-Only):**
   ```sql
   SHOW max_connections; SHOW shared_buffers; SHOW work_mem;
   SELECT datname, usename, application_name, state, COUNT(*) AS conns
   FROM pg_stat_activity GROUP BY 1, 2, 3, 4 ORDER BY conns DESC;
   ```
   Đối chiếu K8s secret/env xem `CDS_SYSTEM_DB_HOST`, `CDS_SHADOW_DB_HOST`, `CDS_MASTER_DB_HOST` và CMS DB host có dùng chung 1 instance PostgreSQL không.
3. **Kiểm tra job nền bị auto-resume `F6` (Read-Only trên `systemDB`):**
   ```sql
   SELECT 'snapshot' AS kind, status, COUNT(*) FROM cdc_system.snapshot_progress WHERE status IN ('RUNNING','PAUSED','PENDING') GROUP BY 1,2
   UNION ALL
   SELECT 'transmute' AS kind, status, COUNT(*) FROM cdc_system.transmute_jobs WHERE status IN ('RUNNING','PAUSED','PENDING') GROUP BY 1,2
   UNION ALL
   SELECT 'transform' AS kind, status, COUNT(*) FROM cdc_system.transform_jobs WHERE status IN ('RUNNING','PAUSED','PENDING') GROUP BY 1,2;
   ```
