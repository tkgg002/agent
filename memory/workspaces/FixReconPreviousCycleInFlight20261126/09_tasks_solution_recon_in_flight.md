---
tier: T2
project: data-hub
suffix: recon_in_flight
created_at: 2026-11-26T12:09:00+07:00
status: PROPOSED
---

# 09. Technical Solution — Sửa gốc rễ lỗi `reconcile ALL skipped - previous cycle in flight`

## 1. Kết quả điều tra gốc rễ (S2 — `VERIFIED` bằng code, live DB & live pprof)

### 1.1. Phản biện giả định ban đầu (S2.5 / DG0 `PASS`)
- Cờ `reconCycleInFlight` tại `centralized-data-service/internal/server/server_jobs.go:180-196` **KHÔNG bị rò rỉ vĩnh viễn** (`defer reconCycleInFlight.Store(false)` luôn giải phóng khi hàm thoát).
- Truy vấn read-only `cdc_system.cdc_activity_log` (24h qua) và `cdc_system.cdc_recon_cycle_summary` cho thấy:
  - **24h qua:** `604` lượt `skipped (previous cycle in flight)` vs `261` lượt `success` (tỷ lệ bỏ qua > 69%).
  - **Thời gian chạy 1 chu kỳ Reconcile (`cdc_recon_cycle_summary`, 24h):**
    - `min = 82 ms` (khi mọi DB kết nối bình thường).
    - `p50 = 57,033 ms` (**~57 giây**).
    - `p95 = 600,441 ms` (**10 phút**).
    - `max = 12,981,106 ms` (**3.6 giờ**).
  - **Lịch chạy hiện tại (`cdc_system.cdc_worker_schedule`, `id=5`):** `operation = 'reconcile'`, `interval_minutes = 1` (60s), `is_enabled = true`.
  - **Vòng lặp hiện tại đang diễn ra mỗi phút:** Do `tickSlack = 5s` (`server_scheduler.go:283`) + ticker `2s` (`server_scheduler.go:60`), scheduler bắn tick mới sau mỗi **56 giây** (`60s - 5s = 55s` -> nhịp 2s kế tiếp = `56s`). Trong khi đó, mỗi cycle đang mất **56.0s – 57.5s** -> cycle trước chỉ còn **0.03s – 1.1s** nữa là xong thì tick mới đã vào, đụng `reconCycleInFlight == true` và ghi `skipped: previous cycle in flight`!
  - **Khi mạng drop gói tới `10.200.187.110:5432` không có ICMP/RST (ví dụ cycle `57771`):** mỗi lần dial chờ hết OS TCP timeout (`sysctl net.inet.tcp.keepinit = 75000 ms` = **75s**), `8 lần × 75s = 600.44s` (**10 phút**), làm **~10 lượt reconcile liên tiếp bị skip** cho mỗi cycle!

### 1.2. Chuỗi bằng chứng vật lý Live pprof + DB
- **Live pprof trên worker `PID 27953` (`127.0.0.1:6060/debug/pprof/goroutine?debug=2`, goroutine `43182 [IO wait]`):**
  `net.(*Dialer).DialContext` ← `pgconn.ConnectConfig` ← `database/sql.(*DB).Ping` ← `gorm.Open` ← `pkgs/database/multi_dialector.go:44` (`OpenGormWithEngine`) ← `internal/service/source/connection_manager.go:411` (`GetMasterDB`) ← `internal/service/recon/recon_engine.go:216` (`GetMasterAgent`) ← `internal/service/recon/recon_smoke.go:825` (`CheckAllUnified`) ← `internal/server/server_jobs.go:210`.
- **Trạng thái dữ liệu hiện tại (`cdc_system.master_binding` + `connection_registry`):**
  4 active master bindings (`id = 95, 96, 97, 98`: `cdc_payment_bill`, `cdc_payment_bill_payload`, `cdc_payment`, `cdc_payment_payload`) trỏ về `connection_code = 'devpaymentv2'` (`postgresql`, `10.200.187.110:5432`, `status = 'active'`, `has_connect_timeout = false`), hiện host này không kết nối được (timeout 7.1s khi VPN/router cắt hoặc 75s khi packet bị drop).

### 1.3. Bốn lỗi kiến trúc gốc rễ (`F1`–`F4`)
| ID | File:Line | Nguyên nhân gốc rễ (`VERIFIED`) | Hậu quả thực tế |
|---|---|---|---|
| **F1** | `internal/service/source/connection_manager_sql_masters.go:94-97` | `normalizeMasterSQLDSN` gắn `timeout=5s` cho MySQL (L67-69) và `dial_timeout=5s` cho ClickHouse (L86-92), nhưng nhánh `default` (PostgreSQL) trả nguyên `trimmed` **không có `connect_timeout`**. `pgx/v5` tạo `&net.Dialer{}` với `Timeout = 0` (`pgconn/config.go:334,920`). | Mỗi lần dial PostgreSQL chết treo tới **75s** (macOS) hoặc **127s** (Linux). |
| **F2** | `internal/service/source/connection_manager.go:308-310,411-414` & `internal/service/recon/recon_engine.go:189-190` | (a) Giữ write mutex (`masterPoolMu.Lock()` / `masterAgentsMu.Lock()`) xuyên suốt network I/O dial DB (vi phạm **L074**); (b) Không có `singleflight` và **không có negative-cache / dial-failure cooldown** khi `OpenGormWithEngine` lỗi. | 4 bindings × 2 phase (STEP 2 + STEP 4) = **8 lần dial tuần tự nối đuôi** mỗi cycle: `8 × 7.1s = 56.8s` hoặc `8 × 75s = 600.4s`! Đồng thời khóa cứng mọi caller khác gọi `GetMasterDB` (Transmuter, Heal, Recon). |
| **F3** | `internal/service/recon/recon_engine.go:216-222`, `recon_stream_bucket_engine.go:176-182`, `internal/service/recon/recon_smoke.go:434-528,823-832` | (a) Khi `GetMasterDB(ctx, "devpaymentv2")` lỗi, `GetMasterAgent` nuốt lỗi và **silent fallback về `rc.masterAgent` (`default_master`)**; (b) `CheckAllUnified` STEP 4 (`RunTotalOnlyB:434`) gọi lại `GetMasterAgent` và `MaxWindowTs` dù STEP 2/3 đã biết lỗi; (c) `scanIdx`/`smokeCountCache` key theo `MasterRel()` không gắn `MasterConnectionKey`; (d) `RunTotalOnlyB` gọi `finishRun` 2 lần (L506 + defer L473 ghi đè `error_message = ""`). | Query sai DB (`default_master`) nổ `SQLSTATE 42P01`, **đánh sập `gobreaker` của `default_master` (`circuit breaker is open`)** cho các bảng khác, nhân đôi số lần dial lên 8 lần/cycle, và xóa mất `error_message` trong `recon_runs`. |
| **F4** | `internal/server/server_scheduler.go:283,300-305` & `internal/server/server_jobs.go:182-238` | (a) `calculateNextRun` dùng `tickSlack = 5s` trong khi ticker chỉ là `2s` (`L60`) -> lịch `1m` bị bắn sớm ở giây thứ `55-56s`; (b) `server_jobs.go` truyền `context.Background()` **không có timeout** vào `CheckAllUnified` dù `CheckAllUnified` + `recon_smoke_skip.go` đã hỗ trợ hủy mềm theo `ctx.Done()`. | Lịch `1m` luôn bị lệch sớm 4s chạm đuôi cycle 56.9s; khi mạng sự cố kéo dài, 1 cycle có thể ôm cờ `reconCycleInFlight` tới **3.6 giờ** (`cycle 57757`). |

> **Phát hiện phụ (ngoài phạm vi gây `previous cycle in flight`, ghi nhận để anh nắm):**
> 1. **Trạng thái vận hành DB:** `devpaymentv2` (`10.200.187.110:5432`) hiện `status = 'active'` với 4 active bindings (`95..98`) nhưng không kết nối được từ máy local. Nếu môi trường này không còn dùng hoặc chưa bật VPN, pause connection/binding trên CMS sẽ hết lỗi 4 bảng đó ngay; đồng thời bản vá `F1`–`F4` đảm bảo dù bất kỳ Master DB nào sập thật trên production, Reconcile vẫn chỉ mất `<= 5s` (lần đầu) và `~0.2s` (trong cooldown 30s), **không bao giờ** gây `previous cycle in flight` hay đầu độc `default_master`.
> 2. **Incidental bug trong `cdc_recon_smoke_result`:** `RunTotalOnlyA` (`recon_smoke.go:175`) gọi `beginRun(ctx, entry.TargetTable, 0)` bằng tên bảng chưa gắn schema (`payment_bills`) nên `shadow_devpaymentbillservice.payment_bills` đụng unique index `recon_runs_one_running` với `shadow_traitestpbs.payment_bills` (0ms, không gây kẹt cycle). Giữ ngoài scope đợt sửa này để tránh phá `recon_smoke_test.go` và tuân thủ Minimal Impact (Rule #12) — có thể tách task riêng nếu anh muốn xử lý tiếp.

---

## 2. Phương án duy nhất tối ưu nhất (Ánh xạ 1-1 theo `F1`–`F4`)

- **Bảo toàn 100% Invariants (`INV-1`, `INV-2`, `L080`):** Giữ nguyên chữ ký mọi exported method (`GetMasterDB`, `InvalidatePool`, `GetMasterAgent`, `RunTotalOnlyB`, `CheckAllUnified`, `scanExact`), không thêm nhánh `if/else` engine vào `recon_smoke.go`.
- **Tuân thủ Lessons (`L073`, `L074`, `L075`, `L077`, `L025`):**
  1. **`F1` (`connection_manager_sql_masters.go`):** Trong `normalizeMasterSQLDSN` nhánh `default` (PostgreSQL), tự động chèn `connect_timeout=5` (dạng số nguyên giây theo đúng `pgx/v5/pgconn/config.go:928-936`, hỗ trợ cả URL `postgres://` lẫn DSN key-value `host=...`) nếu DSN chưa cấu hình `connect_timeout=`.
  2. **`F2` (`connection_manager.go` + `connection_manager_lifecycle.go`):**
     - Bỏ việc giữ `m.masterPoolMu.Lock()` khi truy vấn `sysDB` và dial `OpenGormWithEngine` (`L074`).
     - Dùng `golang.org/x/sync/singleflight.Group` theo `key` để gộp các goroutine cùng dial 1 connection, còn các connection khác dial song song không chặn nhau.
     - Thêm **dial-failure negative cache** (`masterDialFail map[string]dialFailureEntry`, cooldown mặc định `30s`) + **invalidation generation counter** (`masterInvalidationGen map[string]uint64`) để an toàn tuyệt đối khi `InvalidatePool(key)` chạy song song lúc đang dial (`L073`), và bàn giao pool cũ cho `m.retireGormPoolGracefully(key, db)` (quản lý bởi `m.wg` trong `Close()`, tuân thủ `L077`).
     - Khi `InvalidatePool(key)` được gọi (user cập nhật host/port/password trên CMS), tăng `masterInvalidationGen[key]`, xóa ngay `masterDialFail[key]` và gọi `masterDialGroup.Forget(key)` để kết nối lại ngay không cần chờ hết cooldown.
  3. **`F3` (`recon_engine.go`, `recon_stream_bucket_engine.go`, `recon_smoke.go`):**
     - `ReconCore.GetMasterAgent` & `ChunkStreamBucketEngine.GetMasterAgent`: đưa toàn bộ network I/O (`IsMongoMasterConnection`, `GetMasterMongoClient`, `GetMasterDB`, `NewReconDestSQLAgentWithEngine` có `SHOW TIMEZONE`) ra ngoài `masterAgentsMu.Lock()` (`L074`); khi `GetMasterDB` trả lỗi cho named connection (khác `""`/`"default"`), **trả lỗi thật `(nil, err)`** thay vì silent fallback về `rc.masterAgent`.
     - `CheckAllUnified`: tách `masterScanKey(connKey, rel)` cho `scanIdx` và `smokeCountCache` (qua helper `scanExactWithKey`, giữ nguyên chữ ký `scanExact`). Khi `GetMasterAgent` lỗi ở STEP 2, ghi `ScanTarget{Agent: nil, Err: errMA}`, bỏ qua `scanExact` ở STEP 3, truyền `msB.Err` xuống `RunTotalOnlyB` ở STEP 4.
     - `RunTotalOnlyB`: kiểm tra `shadowErr != nil || masterErr != nil` **trước** khi gọi `GetMasterAgent` và `MaxWindowTs` -> khi đã lỗi ở STEP 2/3 thì không dial lại, không query `MaxWindowTs`, không chạm `default_master` breaker, ghi nhận `SmokeResult{Status: "error"}` đầy đủ metadata và dùng 1 `defer finishRun(ctx, handle, status, runErrMsg)` duy nhất để giữ nguyên `error_message` trong `recon_runs`.
  4. **`F4` (`server_scheduler.go` + `server_jobs.go`):**
     - `server_scheduler.go`: hạ `tickSlack` từ `5s` xuống `1s` (khớp ticker `2s` tại L60, tránh lịch `1m` bị bắn sớm ở `56s`); gắn `schedule_interval_minutes` vào `runCtx`.
     - `server_jobs.go`: đặt `cycleTimeout := resolveReconcileCycleTimeout(ctx)` (`clamp(interval - 10s, 45s, 5m)`, mặc định `5m` -> với lịch `1m` là `50s`) cho `cycleCtx`, truyền `cycleCtx` vào `ReapStaleRuns` và `CheckAllUnified`, vẫn dùng `ctx` gốc (chưa cancel) cho `updateScheduleLastError` / `activityLogger.Quick`, và báo rõ status `"error"` + `"reconcile cycle timeout exceeded"` nếu cycle chạm deadline.

---

## 3. Code Demo (Chi tiết từng file)

### File 1: `centralized-data-service/internal/service/source/connection_manager_sql_masters.go` (`F1`)
```go
	default:
		normalized := trimmed
		lower := strings.ToLower(normalized)
		if !strings.Contains(lower, "connect_timeout=") {
			if strings.HasPrefix(lower, "postgres://") || strings.HasPrefix(lower, "postgresql://") {
				sep := "?"
				if strings.Contains(normalized, "?") {
					sep = "&"
				}
				normalized += sep + "connect_timeout=5"
			} else {
				normalized += " connect_timeout=5"
			}
		}
		return normalized
	}
```

### File 2: `centralized-data-service/internal/service/source/connection_manager.go` & `connection_manager_lifecycle.go` (`F2`)
```go
const defaultMasterDialFailCooldown = 30 * time.Second

type dialFailureEntry struct {
	err   error
	until time.Time
}

// Trong struct ConnectionManager:
type ConnectionManager struct {
	// ... các field hiện hữu giữ nguyên ...
	masterDialGroup       singleflight.Group
	masterDialFail        map[string]dialFailureEntry
	masterInvalidationGen map[string]uint64
	masterDialCooldown    time.Duration
}

func (m *ConnectionManager) dialFailCooldown() time.Duration {
	if m.masterDialCooldown > 0 {
		return m.masterDialCooldown
	}
	return defaultMasterDialFailCooldown
}

func (m *ConnectionManager) GetMasterDB(ctx context.Context, key string) (*gorm.DB, error) {
	key = strings.TrimSpace(key)
	if key == "" || key == "default" {
		return m.reg.GetDB(database.RoleDestination)
	}
	if ctx != nil && ctx.Err() != nil {
		return nil, ctx.Err()
	}

	m.masterPoolMu.RLock()
	if eng, ok := m.masterEngines[key]; ok && eng == "mongodb" {
		m.masterPoolMu.RUnlock()
		return nil, fmt.Errorf("connection %q is a MongoDB master destination; use GetMasterMongoClient instead of GetMasterDB", key)
	}
	if db, ok := m.masterDBPool[key]; ok && db != nil {
		m.masterPoolMu.RUnlock()
		return db, nil
	}
	if fail, ok := m.masterDialFail[key]; ok && time.Now().Before(fail.until) {
		m.masterPoolMu.RUnlock()
		return nil, fail.err
	}
	m.masterPoolMu.RUnlock()

	v, err, _ := m.masterDialGroup.Do(key, func() (interface{}, error) {
		m.masterPoolMu.RLock()
		if eng, ok := m.masterEngines[key]; ok && eng == "mongodb" {
			m.masterPoolMu.RUnlock()
			return nil, fmt.Errorf("connection %q is a MongoDB master destination; use GetMasterMongoClient instead of GetMasterDB", key)
		}
		if db, ok := m.masterDBPool[key]; ok && db != nil {
			m.masterPoolMu.RUnlock()
			return db, nil
		}
		if fail, ok := m.masterDialFail[key]; ok && time.Now().Before(fail.until) {
			m.masterPoolMu.RUnlock()
			return nil, fail.err
		}
		genBefore := m.masterInvalidationGen[key]
		m.masterPoolMu.RUnlock()

		// Resolve DSN & engine NGOÀI masterPoolMu (dùng metaCtx độc lập 5s để tránh caller cancel làm hỏng singleflight chung)
		metaCtx, metaCancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer metaCancel()

		dsn, resolvedEng, foundActiveMasterRecord, isMongo := m.resolveMasterSQLDSN(metaCtx, key)
		if isMongo {
			m.masterPoolMu.Lock()
			if m.masterEngines == nil {
				m.masterEngines = make(map[string]string)
			}
			m.masterEngines[key] = "mongodb"
			m.masterPoolMu.Unlock()
			return nil, fmt.Errorf("connection %q is a MongoDB master destination; use GetMasterMongoClient instead of GetMasterDB", key)
		}

		if dsn == "" {
			destDB, err := m.reg.GetDB(database.RoleDestination)
			if foundActiveMasterRecord && err == nil && destDB != nil {
				m.masterPoolMu.Lock()
				if m.masterInvalidationGen[key] == genBefore {
					if m.masterDBPool == nil {
						m.masterDBPool = make(map[string]*gorm.DB)
					}
					m.masterDBPool[key] = destDB
				}
				m.masterPoolMu.Unlock()
				return destDB, nil
			}
			if !foundActiveMasterRecord && m.logger != nil {
				m.logger.Warn("master connection key not found in overrides or connection_registry, fallback to destination pool",
					zap.String("key", key))
			}
			return destDB, err
		}

		dsn = normalizeMasterSQLDSN(dsn, resolvedEng)
		db, err := m.reg.OpenGormWithEngine(dsn, "master:"+key, resolvedEng)
		if err != nil {
			wrapped := fmt.Errorf("open master db connection for %q (engine=%s): %w", key, resolvedEng, err)
			m.masterPoolMu.Lock()
			if m.masterInvalidationGen[key] == genBefore {
				if m.masterDialFail == nil {
					m.masterDialFail = make(map[string]dialFailureEntry)
				}
				m.masterDialFail[key] = dialFailureEntry{
					err:   wrapped,
					until: time.Now().Add(m.dialFailCooldown()),
				}
			}
			m.masterPoolMu.Unlock()
			return nil, wrapped
		}

		m.masterPoolMu.Lock()
		if m.masterInvalidationGen[key] != genBefore {
			if m.reg != nil {
				m.reg.EvictRole("master:" + key)
			}
			m.masterPoolMu.Unlock()
			m.retireGormPoolGracefully(key, db)
			return nil, fmt.Errorf("master connection %q invalidated during dial", key)
		}
		delete(m.masterDialFail, key)
		if m.masterEngines == nil {
			m.masterEngines = make(map[string]string)
		}
		if m.masterDBPool == nil {
			m.masterDBPool = make(map[string]*gorm.DB)
		}
		m.masterEngines[key] = resolvedEng
		m.masterDBPool[key] = db
		m.masterPoolMu.Unlock()
		return db, nil
	})
	if err != nil {
		return nil, err
	}
	return v.(*gorm.DB), nil
}
```
```go
// Trong connection_manager_lifecycle.go — InvalidatePool(key):
	m.masterPoolMu.Lock()
	if m.masterInvalidationGen == nil {
		m.masterInvalidationGen = make(map[string]uint64)
	}
	m.masterInvalidationGen[key]++
	delete(m.masterDialFail, key)
	// ... giữ nguyên logic evict masterDBPool / reg.EvictRole / masterMongoPool / masterEngines ...
	m.masterPoolMu.Unlock()
	m.masterDialGroup.Forget(key)
```

### File 3: `centralized-data-service/internal/service/recon/recon_engine.go` & `recon_stream_bucket_engine.go` (`F2` + `F3`)
```go
// ReconCore.GetMasterAgent (và áp dụng tương tự cho ChunkStreamBucketEngine.GetMasterAgent):
func (rc *ReconCore) GetMasterAgent(ctx context.Context, connectionKey string) (*ReconDestAgent, error) {
	connectionKey = strings.TrimSpace(connectionKey)
	if connectionKey == "" || connectionKey == "default" {
		if rc.masterAgent != nil {
			return rc.masterAgent, nil
		}
	}

	rc.masterAgentsMu.RLock()
	if agent, ok := rc.masterAgents[connectionKey]; ok && agent != nil {
		rc.masterAgentsMu.RUnlock()
		return agent, nil
	}
	rc.masterAgentsMu.RUnlock()

	if rc.connMgr == nil {
		if rc.masterAgent != nil {
			return rc.masterAgent, nil
		}
		return nil, fmt.Errorf("connection manager not configured in reconCore")
	}

	// Mọi lời gọi network I/O (DB dial, SHOW TIMEZONE, Mongo connect) chạy NGOÀI masterAgentsMu (L074)
	var agent *ReconDestAgent
	if rc.connMgr.IsMongoMasterConnection(ctx, connectionKey) {
		mClient, errM := rc.connMgr.GetMasterMongoClient(ctx, connectionKey)
		if errM != nil {
			return nil, fmt.Errorf("failed to get master mongo client for %s: %w", connectionKey, errM)
		}
		dbName := rc.connMgr.ResolveMasterMongoDatabase(ctx, connectionKey, "")
		agent = NewReconDestMongoAgent(mClient, dbName, ReconDestAgentConfig{}, rc.logger)
	} else {
		targetDB, err := rc.connMgr.GetMasterDB(ctx, connectionKey)
		if err != nil {
			// KHÔNG silent fallback về rc.masterAgent khi named connection lỗi
			return nil, fmt.Errorf("failed to get master db for %s: %w", connectionKey, err)
		}
		engineType := rc.connMgr.ResolveMasterEngineType(ctx, connectionKey)
		agent = NewReconDestSQLAgentWithEngine(targetDB, targetDB, engineType, ReconDestAgentConfig{}, rc.logger)
	}

	rc.masterAgentsMu.Lock()
	defer rc.masterAgentsMu.Unlock()
	if existing, ok := rc.masterAgents[connectionKey]; ok && existing != nil {
		return existing, nil
	}
	if rc.masterAgents == nil {
		rc.masterAgents = make(map[string]*ReconDestAgent)
	}
	rc.masterAgents[connectionKey] = agent
	return agent, nil
}
```

### File 4: `centralized-data-service/internal/service/recon/recon_smoke.go` (`F3`)
```go
func masterScanKey(connKey, rel string) string {
	k := strings.TrimSpace(connKey)
	if k == "" {
		return rel
	}
	return k + ":" + rel
}

// Giữ nguyên chữ ký scanExact cho các test hiện hữu, thêm scanExactWithKey cho cache isolation
func (rc *ReconCore) scanExact(ctx context.Context, agent *ReconDestAgent, relation, kind string, cutoffHi time.Time) (total, active int64, err error) {
	return rc.scanExactWithKey(ctx, agent, relation, relation, kind, cutoffHi)
}

// Trong CheckAllUnified STEP 2 (L808-832):
	addTarget := func(cacheKey, rel string, agent *ReconDestAgent, kind, tableKey string, initErr error) {
		if _, ok := scanIdx[cacheKey]; !ok {
			scanIdx[cacheKey] = len(scanTargets)
			scanTargets = append(scanTargets, ScanTarget{
				CacheKey: cacheKey, Relation: rel, Agent: agent, Kind: kind, TableKey: tableKey, Err: initErr,
			})
		}
	}

	for _, e := range validEntries {
		addTarget(e.QualifiedTarget(), e.QualifiedTarget(), rc.destAgent, "shadow", e.QualifiedTarget(), nil)
	}
	for _, r := range validRefs {
		addTarget(r.ShadowRel(), r.ShadowRel(), rc.destAgent, "shadow", r.ShadowRel(), nil)
		agent, errMA := rc.GetMasterAgent(ctx, r.MasterConnectionKey)
		if errMA != nil || agent == nil {
			if errMA == nil {
				errMA = fmt.Errorf("master agent unavailable for %s", r.MasterConnectionKey)
			}
			addTarget(masterScanKey(r.MasterConnectionKey, r.MasterRel()), r.MasterRel(), nil, "master", r.ShadowRel(), errMA)
			continue
		}
		addTarget(masterScanKey(r.MasterConnectionKey, r.MasterRel()), r.MasterRel(), agent, "master", r.ShadowRel(), nil)
	}

// Trong STEP 3 (L851-867): bỏ qua target đã có lỗi kết nối từ STEP 2
	for i := range scanTargets {
		t := &scanTargets[i]
		if t.Err != nil || t.Agent == nil {
			continue
		}
		// ... giữ nguyên goroutine + sem + gọi rc.scanExactWithKey(tCtx, t.Agent, t.CacheKey, t.Relation, t.Kind, cutoffHi)
	}

// Trong STEP 4 (L973-975): tra cứu bằng masterScanKey
	idxSh, okSh := scanIdx[ref.ShadowRel()]
	idxMs, okMs := scanIdx[masterScanKey(ref.MasterConnectionKey, ref.MasterRel())]

// Trong RunTotalOnlyB (giữ nguyên signature L425-433):
	// 1. Mở span, acquire smokeB lock, beginRun, và đăng ký 1 defer finishRun duy nhất
	status := "success"
	runErrMsg := ""
	defer func() { rc.finishRun(ctx, handle, status, runErrMsg) }()

	// 2. Chỉ gọi GetMasterAgent khi chưa có lỗi từ STEP 2/3
	var masterAgent *ReconDestAgent
	if shadowErr == nil && masterErr == nil {
		var errMA error
		masterAgent, errMA = rc.GetMasterAgent(ctx, ref.MasterConnectionKey)
		if errMA != nil {
			masterErr = errMA
		} else if masterAgent == nil {
			masterErr = fmt.Errorf("master agent unavailable for %s", ref.MasterConnectionKey)
		}
	}

	// 3. Nếu đã có shadowErr hoặc masterErr -> KHÔNG gọi MaxWindowTs, trả về error SmokeResult ngay
	if shadowErr != nil || masterErr != nil {
		status = "failed"
		runErrMsg = fmt.Sprintf("shadow_err=%v master_err=%v", shadowErr, masterErr)
		runErr = fmt.Errorf("%s", runErrMsg)
		dur := int(time.Since(handle.started).Milliseconds())
		metrics.ReconSmokeStatus.WithLabelValues("shadow_master", masterFQN).Set(2)
		metrics.ReconSmokeLatency.WithLabelValues("shadow_master", masterFQN).Set(float64(dur))
		metrics.ReconSmokeDrift.WithLabelValues("shadow_master", masterFQN).Set(0)
		result := &recon.SmokeResult{
			RunID: ref.RunID, TraceID: traceID, Segment: "shadow_master",
			ShadowSchema: ptr(ref.ShadowSchema), ShadowTable: ptr(ref.ShadowTable),
			MasterSchema: ptr(ref.MasterSchema), MasterTable: ptr(ref.MasterTable),
			Status: "error", ErrorMessage: &runErrMsg, DurationMs: &dur, CheckedAt: time.Now().UTC(),
		}
		if entry != nil {
			result.SourceType = ptr(entry.SourceType)
			result.SourceHost = ptr(extractHost(entry.SourceURL))
			result.SourceDB = ptr(entry.SourceDB)
			result.SourceTable = ptr(entry.SourceTable)
		}
		rc.persistSmokeResultDetached(ctx, result)
		return result
	}
	// 4. Healthy path: chạy MaxWindowTs (shadow/master), upsertReconLag, verifySegmentBAtFreezeCutoff y như cũ
```

### File 5: `centralized-data-service/internal/server/server_scheduler.go` & `server_jobs.go` (`F4`)
```go
// server_scheduler.go L125-127:
runCtx := context.WithValue(ctx, "triggered_by", triggerType)
runCtx = context.WithValue(runCtx, "schedule_id", sched.ID)
runCtx = context.WithValue(runCtx, "schedule_interval_minutes", sched.IntervalMinutes)

// server_scheduler.go L283 (khớp ticker 2s tại L60):
const tickSlack = 1 * time.Second
```
```go
// server_jobs.go:
const (
	defaultReconcileCycleTimeout = 5 * time.Minute
	minReconcileCycleTimeout     = 45 * time.Second
	maxReconcileCycleTimeout     = 5 * time.Minute
	reconcileCycleTimeoutMargin  = 10 * time.Second
)

func resolveReconcileCycleTimeout(ctx context.Context) time.Duration {
	if ctx != nil {
		if mins, ok := ctx.Value("schedule_interval_minutes").(int); ok && mins > 0 {
			d := time.Duration(mins)*time.Minute - reconcileCycleTimeoutMargin
			if d < minReconcileCycleTimeout {
				return minReconcileCycleTimeout
			}
			if d > maxReconcileCycleTimeout {
				return maxReconcileCycleTimeout
			}
			return d
		}
	}
	return defaultReconcileCycleTimeout
}

// Trong ws.RegisterJob("reconcile", ...):
	cycleTimeout := resolveReconcileCycleTimeout(ctx)
	cycleCtx, cycleCancel := context.WithTimeout(ctx, cycleTimeout)
	defer cycleCancel()

	if n, err := reconCore.ReapStaleRuns(cycleCtx); err != nil { ... }
	reports := reconCore.CheckAllUnified(cycleCtx)
	timedOut := errors.Is(cycleCtx.Err(), context.DeadlineExceeded)
	reconDetails["timed_out"] = timedOut
	reconDetails["cycle_timeout_sec"] = int(cycleTimeout.Seconds())
	if timedOut {
		errMsg := fmt.Sprintf("reconcile cycle timeout exceeded (%s)", cycleTimeout)
		observability.Ctx(ctx, logger).Warn("reconcile cycle reached timeout deadline",
			zap.Duration("timeout", cycleTimeout), zap.Int("tables_checked", len(reports)))
		updateScheduleLastError(ctx, db, errMsg)
		activityLogger.Quick("reconcile", "*", trig, "error", int64(len(reports)), reconDetails, errMsg)
	} else {
		updateScheduleLastError(ctx, db, nil)
		activityLogger.Quick("reconcile", "*", trig, "success", int64(len(reports)), reconDetails, "")
	}
```

---

## 4. Kế hoạch kiểm chứng (sau khi User `APPROVE`)
1. **Unit tests mới & hiện hữu (chạy qua `evidence_run.py`):**
   - `normalizeMasterSQLDSN`: kiểm tra chèn `connect_timeout=5` cho PostgreSQL URL (`postgres://`, có/không `?`), key-value (`host=...`), và không ghi đè nếu đã có `connect_timeout=`.
   - `ConnectionManager.GetMasterDB`: kiểm tra dial fail được negative-cache trong cooldown (lần 2 trả lỗi trong `<5ms`, không gọi lại dial); `InvalidatePool` xóa negative-cache ngay lập tức; hai connection key khác nhau không khóa chéo nhau khi 1 key đang dial.
   - `ReconCore.GetMasterAgent` & `RunTotalOnlyB`: kiểm tra named connection lỗi trả `(nil, err)` thay vì fallback `rc.masterAgent`; `RunTotalOnlyB` khi `masterErr != nil` không gọi `MaxWindowTs` / `GetMasterAgent` và persist `SmokeResult{Status:"error"}` với 1 lần `finishRun` duy nhất giữ nguyên `error_message`.
   - `calculateNextRun` & `resolveReconcileCycleTimeout`: kiểm tra `1m` schedule không bắn sớm ở `56s` mà bắn ở `>= 59s`; `resolveReconcileCycleTimeout` clamp chuẩn `[45s, 5m]` (`1m -> 50s`, `30m -> 5m`).
   - Toàn bộ suite `go build ./...`, `go vet ./...`, và `go test ./internal/server/... ./internal/service/source/... ./internal/service/recon/... -count=1`.
2. **S5 Adversarial Audit & `DG3`** + `audit_report_recon_in_flight.md` + `verify_governance.py`.
