---
tier: T2
suffix: conn_mgr_lock_free
workspace: TransmuteBatchConfig20261126
status: PROPOSE_ONLY
dg0_summary: 06_laya_summary_dg0_20261126T120612.json
---

# 09. Solution & Code Demo — Lock-Free ConnectionManager, Registry & Recon Pool Dial (`conn_mgr_lock_free`)

## 1. Đối chiếu 5 Điểm Khóa Chặt với Mã Nguồn Thật (6 Phát hiện Quan trọng — Đã qua `DG0` PASS)

Nhận định kiến trúc bên ngoài **đúng chuẩn Production Go** ở cả 5 điểm. Đối chiếu từng dòng mã nguồn thật trong `centralized-data-service` (`06_laya_summary_dg0_20261126T120612.json`) chỉ ra **6 bẫy/thiếu sót thực tế** nếu sao chép nguyên mẫu code demo:

1. **F1 — `default_master` KHÔNG tạo pool trùng với `default`, nhưng mẫu code có nguy cơ đóng nhầm `sharedDestDB`:** `connection_manager.go:395-400` lưu thẳng con trỏ `RoleDestination` vào `m.masterDBPool["default_master"]` khi `dsn == ""`. Đóng `duplicateToClose` không kiểm tra quyền sở hữu sẽ phá hủy pool đích dùng chung (trái guard `db != sharedDestDB` tại `connection_manager_lifecycle.go:49,151`). **Fix:** trả cờ `owned bool` (`true` chỉ khi mở mới bằng `OpenDetachedGormWithEngine`), tuyệt đối không đóng `owned == false` hay `sharedDestDB`.
2. **F2 — Bẫy Dual-Cache Stale Re-Poison & Đóng nhầm pool mới `db2` (`L073`):** `OpenGormWithEngine` (`pkgs/database/multi_dialector.go:31-76`) tự ghi `r.gormDBs[role]` và trả `existing` khi đua. Nếu dial cũ #1 đua với `InvalidatePool` + dial mới #2 xong trước, dial #1 có thể nhận lại `db2` rồi đóng nhầm hoặc ghi ngược lỗi cũ vào backoff. **Fix:** tách `OpenDetachedGormWithEngine` (không chạm `r.gormDBs`) + `RegisterRole(role, db)` (giữ nguyên chữ ký `OpenGormWithEngine` cho `INV-1`/`INV-2`), kết hợp `masterKeyGen map[string]uint64` tăng mỗi khi `InvalidatePool`/`Close`.
3. **F3 — `dialCtx` không cắt TCP dial PostgreSQL do `normalizeMasterSQLDSN` bỏ trống `default:`:** `OpenGormWithEngine` không nhận `context.Context` (`multi_dialector.go:31`), còn `normalizeMasterSQLDSN` (`connection_manager_sql_masters.go:67-97`) mới gắn timeout cho MySQL/ClickHouse nhưng bỏ qua PostgreSQL (gây treo ~7s OS timeout trên `devpaymentv2`). **Fix:** thêm `ensurePostgresConnectTimeout(dsn, 5)` cho nhánh `default:` (cả URI lẫn key=value) và `timeout=5s` cho MySQL `@tcp(...)`.
4. **F4 — Data race trên `m.closed`:** Code thật bảo vệ `m.closed` bằng `m.mu` (`connection_manager_lifecycle.go:72,117`), không phải `m.masterPoolMu`. **Fix:** chuyển `closed` sang `atomic.Bool`, gọi `m.closed.Store(true)` trong `Close()` trước `m.wg.Wait()` và `m.masterPoolMu.Lock()` (zero deadlock `m.mu <-> m.masterPoolMu`).
5. **F5 — Thiếu MongoDB Fast-Path & phát hiện 5 pool anh em cũng giữ `Lock()` qua I/O mạng (`L074`):** Bảo toàn nhánh trả lỗi deterministic `"MongoDB master destination"` (`connection_manager.go:298-301`, không đưa vào backoff), tách namespace `singleflight` `"sql:"+key` vs `"mongo:"+key`, và gỡ `Lock()` qua I/O đồng bộ trong 1 PR tại: `GetMasterDB`, `GetMasterMongoClient` (`connection_manager.go:163-185`), `Registry.GetDB`/`GetPgxPool` (`pkgs/database/multi.go:80-128`), `ReconCore.GetMasterAgent` (`recon_engine.go:189-231`), `ChunkStreamBucketEngine.GetMasterAgent` (`recon_stream_bucket_engine.go:149-190`), và `ReconSourceAgent.getClient`/`getPGClient` (`recon_source_agent.go:74-153`). Giữ nguyên gọi `GetMasterDB` theo từng batch trong `transmuter.go`.
6. **F6 — Test concurrency không gắn mock `*Fn` lên struct production (Rule #9/#12):** Thay vì gắn fake dialer vào struct `ConnectionManager`, dùng `net.Listen("tcp", "127.0.0.1:0")` thật chấp nhận kết nối rồi ngủ `350ms` và đóng socket qua `cfg.ConnectionOverrides["dead_db"]`.

---

## 2. Code Demo Nguyên văn (Single Best Solution — Chờ User `APPROVE`)

### 2.1. `internal/service/source/connection_manager.go` & `connection_manager_lifecycle.go`

```go
const (
	defaultMasterDialTimeout        = 10 * time.Second
	defaultMasterNegativeBackoffTTL = 20 * time.Second
)

var (
	ErrConnectionManagerClosed   = errors.New("connection manager is closed")
	errMasterMongoEngineMismatch = errors.New("MongoDB master destination")
	errMasterDialInvalidated     = errors.New("connection invalidated during dial")
)

type dialFailure struct {
	err        error
	retryAfter time.Time
}

func shouldCacheMasterDialFailure(err error) bool {
	if err == nil || errors.Is(err, ErrConnectionManagerClosed) ||
		errors.Is(err, errMasterMongoEngineMismatch) ||
		errors.Is(err, errMasterDialInvalidated) ||
		errors.Is(err, context.Canceled) {
		return false
	}
	return true
}

func closeGormDB(db *gorm.DB) {
	if db == nil {
		return
	}
	if sqlDB, err := db.DB(); err == nil && sqlDB != nil {
		_ = sqlDB.Close()
	}
}

func (m *ConnectionManager) GetMasterDB(ctx context.Context, key string) (*gorm.DB, error) {
	key = strings.TrimSpace(key)
	if key == "" || key == "default" {
		if m.closed.Load() {
			return nil, ErrConnectionManagerClosed
		}
		return m.reg.GetDB(database.RoleDestination)
	}
	sfKey := "sql:" + key

	// 1. Fast path: chỉ giữ RLock vài nanosecond trên RAM
	m.masterPoolMu.RLock()
	if m.closed.Load() {
		m.masterPoolMu.RUnlock()
		return nil, ErrConnectionManagerClosed
	}
	if eng, ok := m.masterEngines[key]; ok && eng == "mongodb" {
		m.masterPoolMu.RUnlock()
		return nil, fmt.Errorf("connection %q is a %w; use GetMasterMongoClient instead of GetMasterDB", key, errMasterMongoEngineMismatch)
	}
	if db, ok := m.masterDBPool[key]; ok && db != nil {
		m.masterPoolMu.RUnlock()
		return db, nil
	}
	if fail, ok := m.masterDialBackoff[sfKey]; ok && time.Now().Before(fail.retryAfter) {
		rem := time.Until(fail.retryAfter).Round(time.Millisecond)
		err := fail.err
		m.masterPoolMu.RUnlock()
		return nil, fmt.Errorf("master db %q in dial backoff (%s remaining): %w", key, rem, err)
	}
	m.masterPoolMu.RUnlock()

	if err := ctx.Err(); err != nil {
		return nil, err
	}

	// 2. Slow path: singleflight theo key, ZERO mutex trong lúc dial mạng
	ch := m.masterSF.DoChan(sfKey, func() (interface{}, error) {
		m.masterPoolMu.RLock()
		if m.closed.Load() {
			m.masterPoolMu.RUnlock()
			return nil, ErrConnectionManagerClosed
		}
		if eng, ok := m.masterEngines[key]; ok && eng == "mongodb" {
			m.masterPoolMu.RUnlock()
			return nil, fmt.Errorf("connection %q is a %w; use GetMasterMongoClient instead of GetMasterDB", key, errMasterMongoEngineMismatch)
		}
		if db, ok := m.masterDBPool[key]; ok && db != nil {
			m.masterPoolMu.RUnlock()
			return db, nil
		}
		if fail, ok := m.masterDialBackoff[sfKey]; ok && time.Now().Before(fail.retryAfter) {
			rem := time.Until(fail.retryAfter).Round(time.Millisecond)
			err := fail.err
			m.masterPoolMu.RUnlock()
			return nil, fmt.Errorf("master db %q in dial backoff (%s remaining): %w", key, rem, err)
		}
		startGen := m.masterKeyGen[key]
		m.masterPoolMu.RUnlock()

		dialCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), m.effectiveDialTimeout())
		defer cancel()

		db, resolvedEng, owned, cacheable, err := m.openMasterDB(dialCtx, key)
		if err != nil {
			m.masterPoolMu.Lock()
			if !m.closed.Load() && m.masterKeyGen[key] == startGen {
				if errors.Is(err, errMasterMongoEngineMismatch) {
					if m.masterEngines == nil {
						m.masterEngines = make(map[string]string)
					}
					m.masterEngines[key] = "mongodb"
				} else if shouldCacheMasterDialFailure(err) {
					if m.masterDialBackoff == nil {
						m.masterDialBackoff = make(map[string]dialFailure)
					}
					m.masterDialBackoff[sfKey] = dialFailure{
						err:        err,
						retryAfter: time.Now().Add(m.effectiveBackoffTTL()),
					}
				}
			}
			m.masterPoolMu.Unlock()
			return nil, err
		}

		var toClose, prevRegDB, resultDB *gorm.DB
		var resultErr error
		m.masterPoolMu.Lock()
		switch {
		case m.closed.Load():
			if owned {
				toClose = db
			}
			resultErr = ErrConnectionManagerClosed
		case m.masterKeyGen[key] != startGen:
			if owned {
				toClose = db
			}
			if existing, ok := m.masterDBPool[key]; ok && existing != nil {
				resultDB = existing
			} else {
				resultErr = fmt.Errorf("master db %q: %w", key, errMasterDialInvalidated)
			}
		case m.masterDBPool[key] != nil:
			if owned {
				toClose = db
			}
			resultDB = m.masterDBPool[key]
		default:
			if cacheable {
				if m.masterEngines == nil {
					m.masterEngines = make(map[string]string)
				}
				if m.masterDBPool == nil {
					m.masterDBPool = make(map[string]*gorm.DB)
				}
				m.masterEngines[key] = resolvedEng
				m.masterDBPool[key] = db
				delete(m.masterDialBackoff, sfKey)
				if owned && m.reg != nil {
					prevRegDB = m.reg.RegisterRole("master:"+key, db)
				}
			}
			resultDB = db
		}
		m.masterPoolMu.Unlock()

		if toClose != nil {
			closeGormDB(toClose)
		}
		if prevRegDB != nil && prevRegDB != resultDB && prevRegDB != m.peekSharedDestDB() {
			closeGormDB(prevRegDB)
		}
		return resultDB, resultErr
	})

	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case res := <-ch:
		if res.Err != nil {
			return nil, res.Err
		}
		db, _ := res.Val.(*gorm.DB)
		return db, nil
	}
}

// connection_manager_lifecycle.go — InvalidatePool & Close (wg.Wait() trước khi đóng pools)
func (m *ConnectionManager) InvalidatePool(key string) {
	key = strings.TrimSpace(key)
	if key == "" || key == "default" {
		return
	}
	var sharedDestDB *gorm.DB
	if m.reg != nil {
		sharedDestDB = m.reg.PeekDB(database.RoleDestination)
	}
	sqlSFKey, mongoSFKey := "sql:"+key, "mongo:"+key

	m.masterPoolMu.Lock()
	if m.masterKeyGen == nil {
		m.masterKeyGen = make(map[string]uint64)
	}
	m.masterKeyGen[key]++
	delete(m.masterDialBackoff, sqlSFKey)
	delete(m.masterDialBackoff, mongoSFKey)
	db, hasDB := m.masterDBPool[key]
	delete(m.masterDBPool, key)
	var regDB *gorm.DB
	if m.reg != nil {
		regDB = m.reg.EvictRole("master:" + key)
	}
	mc, hasMongo := m.masterMongoPool[key]
	delete(m.masterMongoPool, key)
	delete(m.masterMongoDBs, key)
	delete(m.masterEngines, key)
	m.masterPoolMu.Unlock()

	m.masterSF.Forget(sqlSFKey)
	m.masterSF.Forget(mongoSFKey)

	if !hasDB || db == nil {
		db = regDB
	}
	if db != nil && db != sharedDestDB {
		m.retireGormPoolGracefully(key, db)
	}
	if hasMongo && mc != nil {
		disconnectMongoClient(mc)
	}
}

func (m *ConnectionManager) Close() {
	m.mu.Lock()
	m.closed.Store(true)
	if m.stopCh != nil {
		m.stopOnce.Do(func() { close(m.stopCh) })
	}
	m.mu.Unlock()
	m.wg.Wait()

	var sharedDestDB *gorm.DB
	if m.reg != nil {
		sharedDestDB = m.reg.PeekDB(database.RoleDestination)
	}

	m.masterPoolMu.Lock()
	keysToForget := make([]string, 0, len(m.masterDBPool)+len(m.masterMongoPool)+len(m.masterDialBackoff))
	pools := make(map[string]*gorm.DB, len(m.masterDBPool))
	for k, db := range m.masterDBPool {
		pools[k] = db
		delete(m.masterDBPool, k)
		keysToForget = append(keysToForget, "sql:"+k)
		if m.reg != nil {
			if regDB := m.reg.EvictRole("master:" + k); pools[k] == nil && regDB != nil {
				pools[k] = regDB
			}
		}
	}
	mongoPools := make(map[string]*mongo.Client, len(m.masterMongoPool))
	for k, mc := range m.masterMongoPool {
		mongoPools[k] = mc
		delete(m.masterMongoPool, k)
		delete(m.masterMongoDBs, k)
		keysToForget = append(keysToForget, "mongo:"+k)
	}
	for sfKey := range m.masterDialBackoff {
		keysToForget = append(keysToForget, sfKey)
	}
	m.masterDialBackoff = make(map[string]dialFailure)
	m.masterEngines = make(map[string]string)
	m.masterPoolMu.Unlock()

	for _, sfKey := range keysToForget {
		m.masterSF.Forget(sfKey)
	}
	for _, db := range pools {
		if db != nil && db != sharedDestDB {
			closeGormDB(db)
		}
	}
	for _, mc := range mongoPools {
		if mc != nil {
			disconnectMongoClient(mc)
		}
	}
}
```
*(Áp dụng cùng pattern `sfKey = "mongo:"+key` + `DoChan` + `WithoutCancel` + `masterKeyGen` + `disconnectMongoClient` ngoài lock cho `GetMasterMongoClient`.)*

### 2.2. `pkgs/database/multi_dialector.go` & `pkgs/database/multi.go`

```go
// multi_dialector.go — mở *gorm.DB hoàn chỉnh mà không ghi vào r.gormDBs;
// hàm helper closeDetachedGorm đóng handle cục bộ chưa từng chia sẻ cho goroutine nào.
func closeDetachedGorm(db *gorm.DB) {
	if db == nil {
		return
	}
	if handle, err := db.DB(); err == nil && handle != nil {
		_ = handle.Close()
	}
}

func (r *Registry) OpenDetachedGormWithEngine(dsn, role, engineType string) (*gorm.DB, error) {
	_ = role
	logLevel := logger.Warn
	if r != nil && r.cfg != nil && r.cfg.Server.Mode == "debug" {
		logLevel = logger.Info
	}
	db, err := gorm.Open(ResolveGormDialector(dsn, engineType), &gorm.Config{
		Logger: NewCDCLogger(logLevel),
	})
	if err != nil {
		return nil, fmt.Errorf("gorm open (%s): %w", engineType, err)
	}
	tracePlugin := tracing.NewPlugin(tracing.WithoutMetrics(), tracing.WithoutQueryVariables())
	if err := db.Use(tracePlugin); err != nil {
		closeDetachedGorm(db)
		return nil, fmt.Errorf("gorm otel plugin: %w", err)
	}
	handle, err := db.DB()
	if err != nil {
		return nil, fmt.Errorf("gorm sql.DB: %w", err)
	}
	if r != nil && r.cfg != nil {
		handle.SetMaxOpenConns(r.cfg.DBPool.MaxOpenConn)
		handle.SetMaxIdleConns(r.cfg.DBPool.MaxIdleConn)
		if r.cfg.DBPool.ConnMaxLifetime > 0 {
			handle.SetConnMaxLifetime(r.cfg.DBPool.ConnMaxLifetime)
		} else {
			handle.SetConnMaxLifetime(5 * time.Minute)
		}
	} else {
		handle.SetConnMaxLifetime(5 * time.Minute)
	}
	return db, nil
}

func (r *Registry) OpenGormWithEngine(dsn, role, engineType string) (*gorm.DB, error) {
	r.mu.RLock()
	if db, ok := r.gormDBs[role]; ok && db != nil {
		r.mu.RUnlock()
		return db, nil
	}
	r.mu.RUnlock()
	db, err := r.OpenDetachedGormWithEngine(dsn, role, engineType)
	if err != nil {
		return nil, err
	}
	var duplicate *gorm.DB
	r.mu.Lock()
	if existing, ok := r.gormDBs[role]; ok && existing != nil {
		duplicate = db
		db = existing
	} else {
		r.gormDBs[role] = db
	}
	r.mu.Unlock()
	if duplicate != nil {
		closeDetachedGorm(duplicate)
	}
	return db, nil
}
```

```go
// multi.go — thêm sf singleflight.Group, RegisterRole và gỡ r.mu.Lock khỏi openGorm/openPgx
func (r *Registry) RegisterRole(role string, db *gorm.DB) *gorm.DB {
	role = strings.TrimSpace(role)
	if r == nil || db == nil || role == "" || role == RoleControlPlane || role == RoleShadow || role == RoleDestination {
		return nil
	}
	r.mu.Lock()
	prev := r.gormDBs[role]
	r.gormDBs[role] = db
	r.mu.Unlock()
	return prev
}

func (r *Registry) GetDB(role string) (*gorm.DB, error) {
	role = strings.TrimSpace(role)
	if role == "" {
		return nil, fmt.Errorf("multi.GetDB: role is empty")
	}
	if role == RoleShadow && r.cfg.ShadowDB.IsEmpty() {
		return r.GetDB(RoleControlPlane)
	}
	r.mu.RLock()
	if db, ok := r.gormDBs[role]; ok && db != nil {
		r.mu.RUnlock()
		return db, nil
	}
	r.mu.RUnlock()
	dsn, err := r.dsnForRole(role)
	if err != nil {
		return nil, err
	}
	val, err, _ := r.sf.Do("gorm:"+role, func() (interface{}, error) {
		r.mu.RLock()
		if db, ok := r.gormDBs[role]; ok && db != nil {
			r.mu.RUnlock()
			return db, nil
		}
		r.mu.RUnlock()
		db, openErr := r.openGorm(dsn, role)
		if openErr != nil {
			return nil, fmt.Errorf("multi.GetDB(%s): %w", role, openErr)
		}
		var duplicate *gorm.DB
		r.mu.Lock()
		if existing, ok := r.gormDBs[role]; ok && existing != nil {
			duplicate = db
			db = existing
		} else {
			r.gormDBs[role] = db
		}
		r.mu.Unlock()
		if duplicate != nil {
			closeDetachedGorm(duplicate)
		}
		return db, nil
	})
	if err != nil {
		return nil, err
	}
	db, _ := val.(*gorm.DB)
	return db, nil
}
```
*(Áp dụng tương tự `r.sf.DoChan("pgx:"+role, ...)` + `context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)` cho `GetPgxPool` và chuyển đóng duplicate ra ngoài `r.mu.Unlock()` tại `OpenGorm`.)*

### 2.3. `internal/service/source/connection_manager_sql_masters.go`

```go
func ensurePostgresConnectTimeout(dsn string, timeoutSec int) string {
	trimmed := strings.TrimSpace(dsn)
	if trimmed == "" || timeoutSec <= 0 || strings.Contains(strings.ToLower(trimmed), "connect_timeout=") {
		return trimmed
	}
	lower := strings.ToLower(trimmed)
	if strings.HasPrefix(lower, "postgres://") || strings.HasPrefix(lower, "postgresql://") {
		sep := "?"
		if strings.Contains(trimmed, "?") {
			sep = "&"
		}
		return fmt.Sprintf("%s%sconnect_timeout=%d", trimmed, sep, timeoutSec)
	}
	return fmt.Sprintf("%s connect_timeout=%d", trimmed, timeoutSec)
}
// Trong normalizeMasterSQLDSN:
// - case "mysql": nếu !strings.Contains(strings.ToLower(normalized), "timeout=") thì gắn thêm timeout=5s
// - default (postgresql): return ensurePostgresConnectTimeout(trimmed, 5)
```

### 2.4. Sibling Pools trong `internal/service/recon/`
- `ReconCore.GetMasterAgent` (`recon_engine.go:174-231`) & `ChunkStreamBucketEngine.GetMasterAgent` (`recon_stream_bucket_engine.go:134-190`): chuyển toàn bộ lệnh gọi `connMgr.*` vào `masterAgentSF.DoChan(connectionKey, ...)` với `context.WithoutCancel`, giữ `masterAgentsMu.Lock()` chỉ vài nanosecond để ghi map khi `masterAgentGen[key] == startGen`; `InvalidateMasterAgent` tăng `masterAgentGen[key]++` và gọi `masterAgentSF.Forget(key)`.
- `ReconSourceAgent.getPGClient` & `getClient` (`recon_source_agent.go:64-153`): gỡ `sa.mu.Lock()` khỏi `gorm.Open` + `SHOW TIMEZONE` và `mongodb.NewClient` qua `sa.sf.DoChan` + `WithoutCancel`, gắn `connect_timeout=5` cho PG source nếu thiếu, đóng kết nối dư ngoài `sa.mu`.

### 2.5. Kế hoạch Test Thực tế (Zero Production Mock Fields — `connection_manager_concurrency_test.go`)
Dùng TCP listener thật `net.Listen("tcp", "127.0.0.1:0")` (ngủ `350ms` rồi đóng socket) gắn qua `cfg.ConnectionOverrides["dead_db"]` và chạy `go test -race -v ./internal/service/source/... ./pkgs/database/... ./internal/service/recon/...`:
1. `"dead_db"` dial 350ms song song 50 goroutines gọi `GetMasterDB(ctx, "default_master")` → tất cả 50 xong `< 5ms`.
2. Caller 1 timeout `30ms` trả `context.DeadlineExceeded` sớm, không hủy dial của Caller 2 (`accepts == 1`) và không ghi backoff sớm.
3. Sau dial fail thật, lượt gọi kế tiếp trả lỗi `< 1ms` chứa `"in dial backoff ("` và `"remaining)"` (`accepts` giữ nguyên `1`).
4. `InvalidatePool("dead_db")` mid-flight tăng `masterKeyGen`, dial cũ không ghi ngược backoff, lượt gọi mới dial ngay (`accepts == 2`).
5. `Close()` gọi `m.wg.Wait()` trước khi đóng pool, trả `ErrConnectionManagerClosed` nhưng không đóng `sharedDestDB`; unit test `normalizeMasterSQLDSN` cho PostgreSQL URI & key=value.
6. `GetMasterMongoClient` non-blocking + regression `TestConnectionManager_IsMongoMasterConnection_AndGetMasterDBRejectsMongo`.

### 2.6. S5 Self-Healing Fix (`go vet` IPv6-safe `net.JoinHostPort`)
- Trong `internal/service/source/connection_manager_concurrency_test.go:284`, đổi `fmt.Sprintf("%s:%d", cfg.MasterDB.Host, cfg.MasterDB.Port)` sang `net.JoinHostPort(cfg.MasterDB.Host, strconv.Itoa(cfg.MasterDB.Port))` để vượt qua `go vet` (IPv6-safe dial address) cùng biên lai `EV-...` sạch 100%.

### 2.7. S5 Adversarial Diff Hardening (`T8`)
- `pkgs/database/multi.go:367-369`: gọi `closeDetachedGorm(db)` nếu `RegisterQueryMetrics(db, role)` trả lỗi để không rò rỉ `*sql.DB`.
- `internal/service/source/connection_manager.go:161-208` (`ResolveMasterEngineType`): chụp `genBefore := m.masterInvalidationGen[key]` dưới `RLock()` và kiểm tra `!m.closed.Load() && m.masterInvalidationGen[key] == genBefore` trước khi ghi `m.masterEngines[key]` / `m.masterMongoDBs[key]`.
- `internal/service/source/connection_manager.go:745-747`: dùng `m.retireGormPoolGracefully(key, prevRegDB)` thay vì đóng tức thì `closeGormDB(prevRegDB)` khi thay thế pool cũ từng tồn tại trong `Registry`.
