# 08. Tasks — Lock-Free ConnectionManager, Registry & Recon Pool Dial (`conn_mgr_lock_free`)

> **Trạng thái hiện tại:** `DONE` (Đã triển khai đủ `T1–T6`, kiểm định `-race` + live Postgres `:5434` delay proxy qua biên lai `EV-...`, hoàn tất S5 Adversarial Audit & `DG3`).

- [x] **T1 — `database.Registry`: Tách `OpenDetachedGormWithEngine` + `RegisterRole` và gỡ lock khỏi I/O ở `GetDB`/`GetPgxPool`**
  - **Context:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/pkgs/database/multi_dialector.go:31-76`, `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/pkgs/database/multi.go:24-129,161-176`.
  - **Mô tả:** Bổ sung `OpenDetachedGormWithEngine(dsn, role, engineType)` (không chạm `r.gormDBs`, đồng thời đóng handle cục bộ `closeDetachedGorm(db)` khi `gorm.Open` hoặc `db.Use` thất bại), tái sử dụng trong `OpenGormWithEngineOwned`/`OpenGormWithEngine`; bổ sung `RegisterRole(role, db)` (tôn trọng lock order `m.masterPoolMu -> r.mu`, không ghi đè static roles); refactored `GetDB` và `GetPgxPool` dùng `r.sf` (`singleflight.Group`) + dial ngoài `r.mu.Lock()`, đóng connection dư ngoài lock.
  - **Test/Verify:** `EV-20261126T140710-7f3d` (`go test -race -count=1 -v ./pkgs/database/...`, exit=0).
  - **DoD:** Zero network I/O dưới `r.mu.Lock()`; mọi public signature hiện hữu giữ nguyên.

- [x] **T2 — `normalizeMasterSQLDSN`: Bổ sung `connect_timeout=5` cho PostgreSQL & `timeout=5s` cho MySQL `@tcp(...)`**
  - **Context:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/source/connection_manager_sql_masters.go:41-117`.
  - **Mô tả:** Đảm bảo `connect_timeout=5` cho PostgreSQL (cả URI lẫn key=value) và bổ sung `timeout=5s` cho nhánh MySQL `@tcp(...)` khi chưa có `timeout=`.
  - **Test/Verify:** `EV-20261126T140715-4a03` (`TestNormalizeMasterSQLDSN_PostgresConnectTimeout`, `TestNormalizeMasterSQLDSN_MySQLTCPTimeout`, exit=0).
  - **DoD:** Mọi master SQL DSN (PostgreSQL/MySQL/ClickHouse) đều có dial timeout hữu hạn.

- [x] **T3 — `ConnectionManager`: Lock-Free `GetMasterDB` & `GetMasterMongoClient` với `singleflight.DoChan`, `WithoutCancel`, Negative Backoff & Generation Guard**
  - **Context:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/source/connection_manager.go:23-395,480-765`.
  - **Mô tả:**
    - Thêm `ErrConnectionManagerClosed`, `masterMongoDialFail`, `masterDialTimeout` (`10s`), `masterDialCooldown` (`20s`), chuyển `closed` sang `atomic.Bool`, giữ tương thích trường `masterDialGroup`, `masterDialFail`, `masterInvalidationGen`, `masterDialCooldown`.
    - Refactor `GetMasterDB` (`sfKey = "sql:"+key`) và `GetMasterMongoClient` (`sfKey = "mongo:"+key`) theo chuẩn: Fast-path `RLock` → check `baseCtx.Err()` → `DoChan` + `select <-baseCtx.Done()` + `context.WithTimeout(context.WithoutCancel(baseCtx), m.effectiveDialTimeout())` → dial hoàn toàn ngoài lock (`OpenDetachedGormWithEngine` / `mongo.Connect`) → commit ngắn dưới `masterPoolMu.Lock()` với check `closed`, `genBefore`, `existing`, và `owned` (tuyệt đối không đóng `sharedDestDB`).
    - Phân loại lỗi backoff rõ ràng (`in dial backoff (%s remaining): %w`), không cache `context.Canceled`, không cache lỗi MongoDB engine-mismatch, không cache `ErrConnectionManagerClosed`.
  - **Test/Verify:** `EV-20261126T140715-4a03` (`go test -race -count=1 -v -run "TestConnectionManager|TestNormalizeMasterSQLDSN" ./internal/service/source/...`, exit=0).
  - **DoD:** Zero network I/O dưới `m.masterPoolMu.Lock()`; `TestConnectionManager_IsMongoMasterConnection_AndGetMasterDBRejectsMongo` pass.

- [x] **T4 — `ConnectionManager.InvalidatePool` & `Close`: Xóa Backoff, `sf.Forget`, Bump Generation & Đồng bộ Shutdown**
  - **Context:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/source/connection_manager_lifecycle.go:15-187`.
  - **Mô tả:** Trong `InvalidatePool(key)`: tăng `m.masterInvalidationGen[key]++`, xóa `masterDialFail[key]` và `masterMongoDialFail[key]` ngay trong `masterPoolMu.Lock()`, rồi gọi `m.masterDialGroup.Forget("sql:"+key)` & `m.masterDialGroup.Forget("mongo:"+key)`. Trong `Close()`: set `m.closed.Store(true)`, gọi `m.wg.Wait()` trước `masterPoolMu.Lock()`, xóa sạch backoff & `Forget`, đóng mọi pool không phải `sharedDestDB` và `disconnectMongoClient` ngoài lock.
  - **Test/Verify:** `EV-20261126T140715-4a03` (`TestConnectionManager_InvalidatePoolMidFlightPreventsStaleRepoison`, `TestConnectionManager_CloseRejectsNewCallsAndDoesNotCloseSharedDestDB`, `TestConnectionManager_ShortTimeoutDoesNotBreakLivePeerDial_WhenLocalDestPostgresAvailable`, exit=0).
  - **DoD:** Sửa cấu hình trên CMS → NATS `connection.config.changed` → gọi `InvalidatePool` xóa ngay backoff và dial lại lập tức.

- [x] **T5 — Sibling Pool Audit Fix: Gỡ `Lock()` qua I/O tại `ReconCore.GetMasterAgent`, `ChunkStreamBucketEngine.GetMasterAgent` & `ReconSourceAgent`**
  - **Context:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/recon_engine.go:165-265`, `recon_stream_bucket_engine.go:106-225`, `recon_master_agent_cache.go:1-37`, `recon_source_agent.go:25-275`.
  - **Mô tả:** Chuyển các hàm khởi tạo agent/client trên sang `singleflight.DoChan` + `WithoutCancel` + dial hoàn toàn ngoài `RWMutex`, bump generation khi `InvalidateMasterAgent` + `Forget`, bảo toàn hành vi fail-fast không fallback nhầm về `masterAgent`, đóng duplicate pool/client và handle `gorm.Open` lỗi ngoài lock.
  - **Test/Verify:** `EV-20261126T140723-438d` (`go test -race -count=1 -v ... ./internal/service/recon/...`, exit=0).
  - **DoD:** Không còn bất kỳ điểm giữ `Mutex`/`RWMutex` nào xuyên qua I/O mạng trong toàn bộ tầng pool của `centralized-data-service`.

- [x] **T6 — Bộ Test Concurrency Thực tế (Zero Production Mock Fields) & Regression Suite**
  - **Context:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/source/connection_manager_concurrency_test.go`, `pkgs/database/multi_concurrency_test.go`, `internal/service/recon/recon_master_agent_concurrency_test.go`.
  - **Mô tả:** Triển khai đầy đủ kịch bản test thật bằng `net.Listen("tcp", "127.0.0.1:0")` (phân loại PG StartupMessage vs `pgx` `CancelRequest` `80877102`, giữ `350ms` — 0 trường mock `*Fn` trên struct production) + TCP delay proxy `150ms` tới Postgres thật `:5434` (`SELECT 1` thành công trên Caller 2 khi Caller 1 timeout `40ms` và `sharedDestDB` vẫn chạy `SELECT 1` sau `mgr.Close()`).
  - **Test/Verify:** `EV-20261126T140708-4575`, `EV-20261126T140710-0d3c`, `EV-20261126T140710-7f3d`, `EV-20261126T140715-4a03`, `EV-20261126T140723-438d` (tất cả exit=0).
  - **DoD:** Đủ 8 Gate `G1–G8`, 0 race condition, biên lai vật lý đầy đủ trong `audit_report_conn_mgr_lock_free.md`.

- [x] **T7 (S5 Self-Healing) — Fix `go vet` IPv6 address formatting trong `connection_manager_concurrency_test.go:285`**
  - **Context:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/source/connection_manager_concurrency_test.go:285`.
  - **Mô tả:** Đổi `fmt.Sprintf("%s:%d", cfg.MasterDB.Host, cfg.MasterDB.Port)` sang `net.JoinHostPort(cfg.MasterDB.Host, strconv.Itoa(cfg.MasterDB.Port))` và chạy lại đầy đủ `go vet` (`EV-20261126T140708-4575`, exit=0) + `go build` (`EV-20261126T140710-0d3c`, exit=0) + toàn bộ suite `-race` lấy biên lai `EV-...` mới đồng nhất fingerprint.
  - **DoD:** `go vet`, toàn bộ test `-race`, `go build`, `DG3` và `verify_governance.py` đều đạt exit=0.

- [x] **T8 (S5 Adversarial Diff Hardening) — Bịt 3 khe hở biên trong `multi.go` & `connection_manager.go`**
  - **Context:** `pkgs/database/multi.go:367-370`, `internal/service/source/connection_manager.go:161-212,754-756`.
  - **Mô tả:** (1) Đóng `closeDetachedGorm(db)` khi `RegisterQueryMetrics` lỗi trong `openGorm`; (2) Chụp `genBefore` + kiểm tra `!m.closed.Load()` trong `ResolveMasterEngineType` tránh ghi đè stale sau `InvalidatePool`/`Close`; (3) Dùng `m.retireGormPoolGracefully(key, prevRegDB)` cho pool cũ trong `Registry`.
  - **Test/Verify:** `EV-20261126T141354-6ab7` (full `go vet` + `go build` + `-race` toàn bộ 5 package, exit=0), `EV-20261126T141450-f5eb` (`git diff --stat`, exit=0), `DG3` Mode A `06_laya_summary_dg3_20261126T141459.json` & Mode B `06_laya_summary_dg3review_20261126T141507.json`.
  - **DoD:** Hoàn tất toàn bộ `T1–T8`, `close_task.py finalize` đạt PASSED.
