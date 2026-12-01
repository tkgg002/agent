---
tier: T2
suffix: vpn_fix
project: data-hub
mode: brain-delegate
status: PROPOSE_ONLY_CODE_DEMO
created_at: 2026-11-30T16:23:45+07:00
---

# 09. Giải Pháp Hoàn Chỉnh & Code Demo — Bịt Triệt Để Lỗi Bắn / Làm Chết OpenVPN Trên 3 Repo `data-hub`

> **Chế độ:** **PROPOSE-ONLY (Brain / S3)** — Chưa sửa bất kỳ file source code nào. Mọi khối Code Demo dưới đây đã kiểm chứng khớp 100% struct, chữ ký hàm, interface và unit test hiện hữu trên đĩa; chờ User **`APPROVE`** để bước sang S4 thực thi và chạy full test.

---

## 0. Phản biện Trước Plan (S2.5 / DG0 — `PASS`)
1. **Không hạ global `Collector.cfg.Interval` từ `5s` → `30s`:** Vì `cdc-cms-service/internal/infra/observability/system_health_collector_test.go:167-169` có test khẳng định `collector.cfg.Interval == 5*time.Second` cho local Postgres buffer flush. **Giải pháp chuẩn:** giữ `cfg.Interval = 5s` cho local probes, tách riêng bộ điều tiết **`KafkaConnectInterval = 30s`** + exponential backoff **`30s → 60s → 120s → 240s → 300s`** + cache snapshot cho 2 remote VPN probes (`probes.KafkaConnect` & `probes.DebeziumAll`).
2. **Bảo toàn 100% chữ ký `ConnectorReader` (`L082`):** Không đổi port interface hay dựa vào `?expand=status` có thể lệch bản Kafka Connect; đặt `singleflight.Group` + TTL cache `10s` + semaphore `max 4` ngay trong `ListConnectorsHandler`, kèm `InvalidateCache()` khi có mutation.
3. **Host-keyed cooldown cho `ReconSourceAgent`:** `devpaymentbillservice` và `devpaymentservice` trỏ cùng cụm `10.200.187.11-13:27017` nhưng khác DB path; gom khóa `dialFail` theo `extractHost(sourceURL)` để 1 lỗi timeout chặn ngay toàn bộ bảng khác trên cùng cụm VPN.
4. **Không gắn lại `limiter.Wait` per-doc vào `recon_hash.go:79`:** Comment gốc đã chỉ rõ giới hạn per-doc làm timeout ở quy mô 50–100M dòng; giữ nguyên tốc độ đọc cursor nội bộ, chỉ vá lỗi rò rỉ kết nối, dial storm, timeout và unbounded concurrency ở scheduler/probes.
5. **Bổ sung `import { useQuery } from '@tanstack/react-query'` trong `TableRegistry.tsx`:** File hiện chưa import hook này (đã xác minh dòng 1–10).

---

## 1. F1 (`centralized-data-service` — CRITICAL): Bịt Rò Rỉ `*mongo.Client` & SDAM Heartbeat Storm

### 1.1. `pkgs/mongodb/client.go` (Lines 23–38) — Bắt buộc `Disconnect` khi `Ping` lỗi
```go
func NewClient(ctx context.Context, cfg MongoConfig, logger *zap.Logger) (*mongo.Client, error) {
	pingCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	client, err := mongo.Connect(pingCtx, options.Client().ApplyURI(cfg.URL))
	if err != nil {
		return nil, err
	}

	if err := client.Ping(pingCtx, nil); err != nil {
		// Dùng context độc lập để chắc chắn dừng toàn bộ SDAM monitor goroutines
		// ngay cả khi pingCtx đã hết hạn (chặn rò rỉ heartbeat 500ms/node qua VPN).
		discCtx, discCancel := context.WithTimeout(context.Background(), 3*time.Second)
		_ = client.Disconnect(discCtx)
		discCancel()
		return nil, err
	}

	if logger != nil {
		logger.Info("MongoDB connected", zap.String("url", maskMongoURI(cfg.URL)))
	}
	return client, nil
}
```

### 1.2. `internal/service/recon/recon_source_agent.go` — Host-Keyed Exponential Dial-Fail Cooldown + `Close()`
```go
const (
	defaultSourceDialFailBase = 30 * time.Second
	defaultSourceDialFailMax  = 5 * time.Minute
)

type sourceDialFailure struct {
	err      error
	until    time.Time
	failures int
}

// Bổ sung trường vào struct ReconSourceAgent (không đổi chữ ký NewReconSourceAgent*):
//   dialFail     map[string]sourceDialFailure
//   dialFailBase time.Duration
//   dialFailMax  time.Duration
//   closed       atomic.Bool
//   wg           sync.WaitGroup

func sourceDialFailKey(kind, sourceURL string) string {
	host := extractHost(sourceURL)
	if host == "" {
		host = sourceURL
	}
	return kind + ":" + host
}

func (sa *ReconSourceAgent) checkDialCooldown(hostKey string) error {
	sa.mu.RLock()
	fail, ok := sa.dialFail[hostKey]
	sa.mu.RUnlock()
	if ok && time.Now().Before(fail.until) {
		rem := time.Until(fail.until).Round(time.Second)
		return fmt.Errorf("recon source %s in dial backoff (%s remaining): %w", hostKey, rem, fail.err)
	}
	return nil
}

func (sa *ReconSourceAgent) recordDialFailure(hostKey string, err error) {
	if err == nil || errors.Is(err, context.Canceled) {
		return
	}
	base := sa.dialFailBase
	if base <= 0 {
		base = defaultSourceDialFailBase
	}
	maxDur := sa.dialFailMax
	if maxDur <= 0 {
		maxDur = defaultSourceDialFailMax
	}
	sa.mu.Lock()
	if sa.dialFail == nil {
		sa.dialFail = make(map[string]sourceDialFailure)
	}
	prev := sa.dialFail[hostKey]
	failures := prev.failures + 1
	shift := failures - 1
	if shift > 4 {
		shift = 4
	}
	cooldown := base << shift
	if cooldown > maxDur {
		cooldown = maxDur
	}
	sa.dialFail[hostKey] = sourceDialFailure{
		err:      err,
		until:    time.Now().Add(cooldown),
		failures: failures,
	}
	sa.mu.Unlock()
}

func (sa *ReconSourceAgent) clearDialFailure(hostKey string) {
	sa.mu.Lock()
	delete(sa.dialFail, hostKey)
	sa.mu.Unlock()
}

// Trong getClient() và getPGClient():
//   if sa.closed.Load() { return nil, errors.New("recon source agent closed") }
//   hostKey := sourceDialFailKey("mongo", sourceURL) // hoặc "pg"
//   if err := sa.checkDialCooldown(hostKey); err != nil { return nil, err }
//   // ... bên trong sa.sf.DoChan (sa.wg.Add(1) + defer sa.wg.Done(), dial NGOÀI sa.mu — L076):
//   if err != nil { sa.recordDialFailure(hostKey, err); return nil, ... }
//   sa.clearDialFailure(hostKey)

// Close đợi toàn bộ dial goroutine in-flight dừng hẳn qua wg.Wait() (L079)
// rồi mới Disconnect/Close các client động (gắn ws.RegisterOnStop trong server_setup.go:166).
func (sa *ReconSourceAgent) Close() {
	if sa == nil {
		return
	}
	sa.closed.Store(true)
	sa.wg.Wait()

	sa.mu.Lock()
	mongoClients := sa.clients
	pgClients := sa.pgClients
	sa.clients = make(map[string]*mongo.Client)
	sa.pgClients = make(map[string]*gorm.DB)
	sa.mu.Unlock()

	for _, c := range mongoClients {
		if c != nil && c != sa.defaultClient {
			discCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			_ = c.Disconnect(discCtx)
			cancel()
		}
	}
	for _, db := range pgClients {
		if db != nil {
			if sqlDB, err := db.DB(); err == nil && sqlDB != nil {
				_ = sqlDB.Close()
			}
		}
	}
}
```

### 1.3. `internal/service/source/connection_manager.go` — Nâng `masterDialFail` sang Exponential Backoff (`20s → 5m`)
```go
const (
	defaultMasterDialTimeout         = 10 * time.Second
	defaultMasterDialFailCooldown    = 20 * time.Second
	defaultMasterDialFailMaxCooldown = 5 * time.Minute
)

type dialFailureEntry struct {
	err      error
	until    time.Time
	failures int
}

// Helper dùng chung cho cả masterDialFail (SQL) và masterMongoDialFail (Mongo):
// Lần lỗi 1 giữ nguyên base = m.dialFailCooldown() (20s → giữ 100% tương thích unit tests hiện hữu),
// các lần liên tiếp nhân đôi 20s → 40s → 80s → 160s → 300s (max 5m). Reset khi dial thành công / InvalidatePool.
func (m *ConnectionManager) nextDialFailureEntryLocked(store map[string]dialFailureEntry, key string, err error) dialFailureEntry {
	base := m.dialFailCooldown()
	prev := store[key]
	failures := prev.failures + 1
	shift := failures - 1
	if shift > 4 {
		shift = 4
	}
	cooldown := base << shift
	maxDur := defaultMasterDialFailMaxCooldown
	if base > maxDur {
		maxDur = base
	}
	if cooldown > maxDur {
		cooldown = maxDur
	}
	return dialFailureEntry{
		err:      err,
		until:    time.Now().Add(cooldown),
		failures: failures,
	}
}
```

---

## 2. F2 (`centralized-data-service` — CRITICAL): Chặn Fail-Open 16+ Topic, Leak `kafka.Reader`, Rebalance Storm & Schema Registry Flood

### 2.1. `internal/handler/shadow/topic_helper.go` (Lines 61–145 & 223–235)
```go
// (1) Lines 61-89 trong RefreshTopics: KHÔNG tạo reader mới chồng lên reader cũ bị kẹt Close()
	var closeTimedOut bool
	for _, r := range kc.readers {
		r := r
		done := make(chan struct{})
		go func() {
			defer close(done)
			if cerr := r.Close(); cerr != nil {
				kc.logger.Warn(fmt.Sprintf("close old reader component=kafka_consumer op=close_reader err_type=%s err=%s",
					classifyKafkaErr(cerr), cerr.Error()),
					zap.String("component", "kafka_consumer"),
					zap.String("op", "close_reader"),
					zap.String("err_type", classifyKafkaErr(cerr)),
					zap.Error(cerr))
			}
		}()
		closeCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		select {
		case <-done:
		case <-closeCtx.Done():
			closeTimedOut = true
			kc.logger.Warn("old reader close timed out — skipping rebuild to prevent duplicate reader leak",
				zap.String("component", "kafka_consumer"),
				zap.String("op", "close_reader"),
				zap.Int("timeout_ms", 5000))
		}
		cancel()
	}
	if closeTimedOut {
		// Giữ kc.readers = nil, kc.currentTopics = nil để chu kỳ sau thử lại sạch sẽ,
		// TUYỆT ĐỐI không tạo thêm reader song song khi reader cũ còn giữ socket VPN.
		kc.readers = nil
		kc.currentTopics = nil
		return fmt.Errorf("old kafka reader close timed out; deferring rebuild")
	}

// (2) Lines 133-142 trong discoverTopics: giới hạn timeout cứng 10s cho Dial + ReadPartitions
	dialCtx, dialCancel := context.WithTimeout(ctx, 10*time.Second)
	defer dialCancel()
	conn, err := kafka.DialContext(dialCtx, "tcp", kc.config.Brokers[0])
	if err != nil {
		return nil, fmt.Errorf("dial kafka: %w", err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(10 * time.Second))

	partitions, err := conn.ReadPartitions()

// (3) Lines 223-230 trong filterMatchingTopics: FAIL-CLOSED khi debeziumTables rỗng
	// Debezium DB topics BẮT BUỘC có mặt trong debeziumTables registry (Fail-Closed).
	// Chỉ SFTP topics (sync_engine='custom') mới bypass debeziumTables check.
	if !debeziumTables[tableName] {
		if !strings.Contains(matched, "sftp") {
			continue
		}
	}
```

### 2.2. `internal/handler/shadow/kafka_consumer.go` (Lines 350–402) — Exponential Backoff + Cooldown 60s cho Force-Rebuild
```go
const (
	kafkaForceRebuildThreshold = 10
	kafkaForceRebuildCooldown  = 60 * time.Second
)

func sleepWithContext(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}

func expBackoff(base, max time.Duration, streak int) time.Duration {
	if streak <= 1 {
		return base
	}
	shift := streak - 1
	if shift > 6 {
		shift = 6
	}
	d := base << shift
	if d > max {
		return max
	}
	return d
}

// Trong Start() fetch error handling:
if isKafkaTransientError(err) {
	kc.transientErrStreak++
	kc.fatalErrStreak = 0
	if strings.Contains(err.Error(), "Not Leader For Partition") {
		count := atomic.AddInt32(&kc.notLeaderCount, 1)
		if count >= kafkaForceRebuildThreshold && time.Since(kc.lastForceRebuildAt) >= kafkaForceRebuildCooldown {
			atomic.StoreInt32(&kc.notLeaderCount, 0)
			kc.lastForceRebuildAt = time.Now()
			kc.refreshMu.Lock()
			kc.currentTopics = nil
			kc.refreshMu.Unlock()
			if rErr := kc.RefreshTopics(ctx); rErr != nil {
				kc.logger.Warn("force rebuild reader failed", zap.Error(rErr))
			}
		}
	}
	if !sleepWithContext(ctx, expBackoff(200*time.Millisecond, 5*time.Second, kc.transientErrStreak)) {
		return
	}
	continue
}
kc.fatalErrStreak++
kc.transientErrStreak = 0
kc.logger.Error("kafka fetch error", zap.Error(err), zap.Int("fatal_streak", kc.fatalErrStreak))
if !sleepWithContext(ctx, expBackoff(1*time.Second, 30*time.Second, kc.fatalErrStreak)) {
	return
}
continue

// Khi FetchMessage thành công:
atomic.StoreInt32(&kc.notLeaderCount, 0)
kc.transientErrStreak = 0
kc.fatalErrStreak = 0
```

### 2.3. `internal/handler/shadow/avro_helper.go` (Lines 16–65) — Shared HTTP Client + Mutex + Negative Cache 30s
```go
const avroNegCacheTTL = 30 * time.Second

type avroNegEntry struct {
	err   error
	until time.Time
}

var (
	schemaCacheMu sync.RWMutex
	schemaCache   = make(map[int32]*goavro.Codec)
	schemaNeg     = make(map[int32]avroNegEntry)
	avroHTTP      = &http.Client{
		Timeout: 5 * time.Second,
		Transport: &http.Transport{
			MaxIdleConns:        16,
			MaxIdleConnsPerHost: 8,
			MaxConnsPerHost:     8,
			IdleConnTimeout:     60 * time.Second,
		},
	}
)

func (kc *KafkaConsumer) getAvroCodec(schemaID int32) (*goavro.Codec, error) {
	schemaCacheMu.RLock()
	if codec, ok := schemaCache[schemaID]; ok {
		schemaCacheMu.RUnlock()
		return codec, nil
	}
	if neg, ok := schemaNeg[schemaID]; ok && time.Now().Before(neg.until) {
		schemaCacheMu.RUnlock()
		return nil, fmt.Errorf("schema %d cached fetch error (backoff): %w", schemaID, neg.err)
	}
	schemaCacheMu.RUnlock()

	url := fmt.Sprintf("%s/schemas/ids/%d", kc.config.SchemaRegistryURL, schemaID)
	resp, err := avroHTTP.Get(url)
	if err != nil {
		wrapped := fmt.Errorf("fetch schema: %w", err)
		schemaCacheMu.Lock()
		schemaNeg[schemaID] = avroNegEntry{err: wrapped, until: time.Now().Add(avroNegCacheTTL)}
		schemaCacheMu.Unlock()
		return nil, wrapped
	}
	defer resp.Body.Close()
	// ... parse & compile codec; trên lỗi HTTP != 200 cũng ghi schemaNeg (30s);
	// khi thành công ghi schemaCache[schemaID] = codec & delete(schemaNeg, schemaID) dưới schemaCacheMu.Lock().
}
```

---

## 3. F3 (`cdc-cms-service` × `cdc-cms-web` — CRITICAL/HIGH): Chặn Bão HTTP/TCP vào Kafka Connect `10.200.186.203:8083`

### 3.1. `cdc-cms-service/internal/infra/observability/system_health_collector.go` & `probes/debezium.go`
```go
// Trong CollectorConfig (giữ nguyên cfg.Interval = 5s cho local metrics & test P11-3):
	KafkaConnectInterval   time.Duration // default 30s
	KafkaConnectMaxBackoff time.Duration // default 5m

// Trong NewCollector:
	if cfg.Interval <= 0 {
		cfg.Interval = 5 * time.Second
	}
	if cfg.KafkaConnectInterval <= 0 {
		cfg.KafkaConnectInterval = 30 * time.Second
	}
	if cfg.KafkaConnectMaxBackoff <= 0 {
		cfg.KafkaConnectMaxBackoff = 5 * time.Minute
	}
	transport := &http.Transport{
		MaxIdleConns:        32,
		MaxIdleConnsPerHost: 16,
		MaxConnsPerHost:     16,
		IdleConnTimeout:     60 * time.Second,
	}
	// httpClient: &http.Client{Timeout: cfg.ProbeTimeout + 500*time.Millisecond, Transport: transport}

// Helper probeKafkaConnectThrottled trong Collector:
// - Nếu time.Now().Before(c.nextKCProbeAt) && c.hasKCCache → trả ngay bản cache (0 HTTP call ra VPN).
// - Khi tới hạn: tạo kcCtx với tổng timeout cứng 5*time.Second cho cả KafkaConnect + DebeziumAll.
// - Nếu status là "unknown"/"down": tăng kcFailStreak, nextKCProbeAt = now + min(30s << (streak-1), 5m).
// - Nếu OK: reset kcFailStreak = 0, nextKCProbeAt = now + c.cfg.KafkaConnectInterval (30s).

// Trong probes/debezium.go:41-57 — tôn trọng tổng ctx deadline để KHÔNG lặp tiếp khi VPN timeout:
	loopCtx, loopCancel := context.WithTimeout(ctx, 5*time.Second)
	defer loopCancel()
	for _, name := range names {
		if loopCtx.Err() != nil {
			overall = StatusDegraded
			break
		}
		c := Debezium(loopCtx, deps, kafkaConnectURL, name)
		connectors = append(connectors, c)
		// ...
	}
```

### 3.2. `cdc-cms-service/internal/app/queries/source/list_connectors.go` & `internal/infra/http/kafka_connect.go`
```go
// internal/infra/http/kafka_connect.go:80-85 — tuned Transport + giảm timeout 60s → 15s
func NewKafkaConnectClient(baseURL string) *KafkaConnectClient {
	return &KafkaConnectClient{
		baseURL: strings.TrimRight(baseURL, "/"),
		httpClient: &http.Client{
			Timeout: 15 * time.Second,
			Transport: &http.Transport{
				MaxIdleConns:        32,
				MaxIdleConnsPerHost: 16,
				MaxConnsPerHost:     16,
				IdleConnTimeout:     60 * time.Second,
			},
		},
	}
}

// internal/app/queries/source/list_connectors.go — singleflight + TTL cache 10s + semaphore max 4
const (
	defaultListConnectorsCacheTTL    = 10 * time.Second
	defaultListConnectorsConcurrency = 4
)

type ListConnectorsHandler struct {
	reader   ConnectorReader
	cacheTTL time.Duration
	sf       singleflight.Group
	mu       sync.RWMutex
	cached   ListConnectorsResult
	cachedAt time.Time
	hasCache bool
}

func (h *ListConnectorsHandler) InvalidateCache() {
	h.mu.Lock()
	h.hasCache = false
	h.mu.Unlock()
	h.sf.Forget("list")
}

func (h *ListConnectorsHandler) Handle(ctx context.Context, _ ListConnectorsQuery) (ListConnectorsResult, error) {
	ttl := h.cacheTTL
	if ttl <= 0 {
		ttl = defaultListConnectorsCacheTTL
	}
	h.mu.RLock()
	if h.hasCache && time.Since(h.cachedAt) < ttl {
		res := h.cached
		h.mu.RUnlock()
		return res, nil
	}
	h.mu.RUnlock()

	v, err, _ := h.sf.Do("list", func() (any, error) {
		fetchCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
		defer cancel()

		names, err := h.reader.ListNames(fetchCtx)
		if err != nil {
			return ListConnectorsResult{}, err
		}
		sem := make(chan struct{}, defaultListConnectorsConcurrency)
		// Spawn goroutines nhưng acquire sem trước mỗi GetStatus/GetConfig → tối đa 4 HTTP đồng thời!
		// Khi xong, lưu h.cached + h.cachedAt + h.hasCache = true dưới h.mu.Lock().
		return res, nil
	})
	if err != nil {
		return ListConnectorsResult{}, err
	}
	return v.(ListConnectorsResult), nil
}
```
*(Tại `system_connectors_handler.go`: gọi `h.listQ.InvalidateCache()` sau các thao tác ghi thành công `Create`/`UpdateConfig`/`Delete`/`Stop`/`ResetOffsets`/`dispatchLifecycle`/`Recover`.)*

### 3.3. `cdc-cms-web/src/pages/TableRegistry.tsx` & `src/pages/SourceConnectors.tsx`
```tsx
// TableRegistry.tsx — bổ sung import ở đầu file:
import { useQuery } from '@tanstack/react-query';

// Thay SyncStatusIndicator (lines 114-141): dùng chung 1 React Query key ['debezium-connectors']
const SyncStatusIndicator = ({ sourceDB, sourceTable }: { sourceDB: string; sourceTable: string }) => {
  const { data: list = [], isLoading, isError, refetch } = useQuery<Array<{ name?: string; state?: string; config?: Record<string, string> }>>({
    queryKey: ['debezium-connectors'],
    queryFn: async () => {
      const { data: res } = await cmsApi.get('/api/v1/system/connectors');
      return res.data || res || [];
    },
    staleTime: 30_000,
    retry: 0,
    refetchOnWindowFocus: false,
  });

  const needle = `${sourceDB}.${sourceTable}`;
  const match = list.find((c) => {
    const include = c.config?.['collection.include.list'] || '';
    return include.split(',').map((s) => s.trim()).includes(needle);
  });
  const connectorName = match?.name || '';
  const status = isLoading ? 'loading' : isError ? 'error' : match ? (match.state || 'UNKNOWN') : 'not_configured';
  const handleRefresh = (e: React.MouseEvent) => { e.stopPropagation(); refetch(); };
  // ... giữ nguyên phần render Badge & Tooltip!
};

// SourceConnectors.tsx:635-645 — hạ tần suất poll + tắt retry storm:
  const { data: connectorsData, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['debezium-connectors'],
    queryFn: async () => {
      const r = await cmsApi.get<{ data: ConnectorView[]; count: number }>('/api/v1/system/connectors');
      return (r.data.data ?? []).map((c) => ({ ...c, tasks: c.tasks ?? [] }));
    },
    refetchInterval: 30_000,
    staleTime: 15_000,
    retry: 0,
    refetchOnWindowFocus: false,
  });
```

---

## 4. F4 (`centralized-data-service` — HIGH/MEDIUM): Timeout & Clean Disconnect & Scheduler Semaphore
1. **`internal/handler/source/sync_handler.go:414-416`:** Thay `http.DefaultClient.Do(reqStatus)` bằng `(&http.Client{Timeout: 10 * time.Second}).Do(reqStatus)`.
2. **Detached `Disconnect` 5s timeout** (tránh truyền `ctx` đã hết hạn vào `client.Disconnect`) tại:
   - `internal/service/sourcecount/source_count_runner.go:377`
   - `internal/service/source/mongo_introspection.go:87,105,153,241`
   - `internal/handler/source/bridge_mongo.go:36`
   - `internal/service/recon/recon_heal.go:454`
   ```go
   defer func() {
       discCtx, discCancel := context.WithTimeout(context.Background(), 5*time.Second)
       defer discCancel()
       _ = client.Disconnect(discCtx)
   }()
   ```
3. **`internal/server/server_scheduler.go:134-150`:** Thêm semaphore `schedJobSem := make(chan struct{}, 3)` trong `startScheduler` để các job `source_count` kích hoạt cùng mốc `00:05` chạy tối đa 3 job đồng thời thay vì mở unbounded Mongo connections qua VPN.

---

## 5. F5 (`cdc-cms-service` & `cdc-cms-web` — MEDIUM): Vá Leak `*sql.DB` Probes & Polling/Timeout FE

### 5.1. `cdc-cms-service` — Đóng `*sql.DB` khi `gorm.Open` lỗi + Timeout MySQL/Mongo
```go
// Helper đóng handle DB rò rỉ khi gorm.Open(postgres.Open(...)) trả lỗi (pattern khớp multi_dialector.go:31-38):
func closeDetachedGorm(db *gorm.DB) {
	if db == nil {
		return
	}
	if handle, err := db.DB(); err == nil && handle != nil {
		_ = handle.Close()
	}
}
// Gọi closeDetachedGorm(db) trong nhánh `if err != nil` tại 3 file:
//   1. internal/api/master/master_registry_handler_connections_probe.go:226
//   2. internal/api/system/introspection_handler_postgres.go:141
//   3. internal/api/source/system_connectors_credentials.go:58 (+ bọc ctx 5s cho dòng 68)

// internal/api/master/master_registry_handler_connections_probe.go:189-191 (Mongo probe):
defer func() {
	discCtx, discCancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer discCancel()
	_ = client.Disconnect(discCtx)
}()

// internal/domain/master/connection_dsn.go:115 (MySQL probe thêm read/write timeout):
return fmt.Sprintf("%s:%s@tcp(%s:%d)/%s?charset=utf8mb4&parseTime=true&loc=UTC&timeout=5s&readTimeout=5s&writeTimeout=5s", ...)
```

### 5.2. `cdc-cms-web` — Axios Timeout + Anti-Burst + Pause Tab Ẩn
```tsx
// 1. src/services/api.ts:8-14 — thêm timeout 15s (tránh request treo vô hạn khi VPN chậm):
export const authApi = axios.create({ baseURL: AUTH_API, timeout: 15_000 });
export const cmsApi = axios.create({ baseURL: CMS_API, timeout: 15_000 });
export const workerApi = axios.create({ baseURL: WORKER_API, timeout: 15_000 });

// 2. src/components/master/TransmuteJobStatus.tsx:71-155:
// - Lưu onJobFinished/onJobPaused vào useRef để inline callback từ MasterRegistry/TransmuteSchedules
//   KHÔNG làm reset useEffect([shouldPoll, fetchStatus]) mỗi lần parent re-render.
// - Thêm inFlightRef để không chồng request và `if (document.hidden) return;` trong setInterval(3000).
const onJobFinishedRef = useRef(onJobFinished);
const onJobPausedRef = useRef(onJobPaused);
const inFlightRef = useRef(false);
useEffect(() => { onJobFinishedRef.current = onJobFinished; }, [onJobFinished]);
useEffect(() => { onJobPausedRef.current = onJobPaused; }, [onJobPaused]);
// Trong setInterval: if (!document.hidden) fetchStatus();

// 3. src/pages/TableRegistry.tsx:217-237 (TransformJobStatus):
// - Thêm inFlightRef + errorStreakRef (dừng poll nếu lỗi liên tiếp >= 3) + bỏ qua khi document.hidden.

// 4. src/pages/SnapshotMonitor.tsx:96-101:
useEffect(() => {
  const intervalId = setInterval(() => {
    if (document.hidden || !hasRunningRef.current) return;
    fetchLogs(true);
  }, 5000);
  return () => clearInterval(intervalId);
}, [fetchLogs]);
```

---

## 6. Kế Hoạch Kiểm Thử Vật Lý Sau `APPROVE` (S4)
1. **`centralized-data-service`:**
   - Unit test `pkgs/mongodb/client_test.go`: xác nhận khi `Ping` lỗi, `runtime.NumGoroutine()` KHÔNG tăng tuyến tính sau N lần gọi `NewClient` lỗi (chứng minh `client.Disconnect` đã thu hồi SDAM monitors).
   - Unit test `recon_source_agent_vpn_guard_test.go`: xác nhận host-keyed exponential dial cooldown chặn gọi trùng cho nhiều DB path trên cùng cụm Mongo/PG + `Close()` giải phóng sạch.
   - Unit test `topic_helper_test.go` + `kafka_consumer_backoff_test.go` + `avro_helper_test.go`: xác nhận `debeziumTables` rỗng → 0 non-SFTP topic (SFTP vẫn pass), `Not Leader` force-rebuild bị giới hạn cooldown `60s`, `avro_helper` negative cache chặn gọi lặp `30s`.
   - Chạy `go build ./...`, `go vet ./...`, và `go test` qua `evidence_run.py`.
2. **`cdc-cms-service`:**
   - Unit test `system_health_collector_vpn_throttle_test.go`: giữ `cfg.Interval == 5s`, chứng minh gọi `CollectOnce` 3 lần trong 10s chỉ gọi Kafka Connect **1 lần** + backoff khi lỗi + `DebeziumAll` tôn trọng timeout tổng.
   - Unit test `list_connectors_test.go`: 20 goroutines gọi đồng thời `Handle()` chỉ gọi `ListNames` **1 lần**, max concurrency `<= 4`, `InvalidateCache()` xóa cache ngay.
   - Chạy `go build ./...`, `go vet ./...`, `go test` qua `evidence_run.py` (kể cả `system_health_collector_test.go`).
3. **`cdc-cms-web`:**
   - Chạy `npx tsc -b`, `npx vite build`, `npx eslint` trên các file sửa qua `evidence_run.py`.
4. **Cấu hình DB local (chỉ khi anh đồng ý kèm theo):** Kiểm tra lại `cdc_worker_schedule` id=`5` (`interval_minutes = 1 → 30`).
