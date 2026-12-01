---
tier: T2
suffix: conn_mgr_lock_free
workspace: TransmuteBatchConfig20261126
status: DONE
dg0_summary: 06_laya_summary_dg0_20261126T120612.json
dg1_summary: 06_laya_summary_dg1_20261126T141239.json
dg2_summary: 06_laya_summary_dg2_20261126T141239.json
dg3_summary: 06_laya_summary_dg3_20261126T141459.json
dg3review_summary: 06_laya_summary_dg3review_20261126T141507.json
---

# Audit & Validation Report — Lock-Free ConnectionManager, Registry & Recon Pool Dial (`conn_mgr_lock_free`)

## 1. Tóm tắt Kết quả & Truy vết Yêu cầu (Gate G1)
Đã triển khai hoàn chỉnh và kiểm định toàn bộ 5 điểm khóa chặt Production cùng 6 bẫy thực tế (`F1–F6`) và 2 lượt S5 Self-Healing (`T7`, `T8`) trong `centralized-data-service`, tích hợp đầy đủ trên nền mã nguồn hiện hữu (giữ nguyên toàn bộ public signatures `OpenGormWithEngine`, `OpenGormWithEngineOwned`, `EvictRole`, `EvictRoleIfMatch`, `GetMasterDB`, `GetMasterMongoClient`, `InvalidatePool`, `Close` và hành vi fail-fast của Recon):

| Yêu cầu / Phát hiện | Hiện thực vật lý (`file:line`) | Biên lai kiểm chứng |
|---|---|---|
| **R1 / F3** (`DoChan` + `WithoutCancel` + SQL dial timeout) | `connection_manager.go:596-625,758-768`, `connection_manager_sql_masters.go:80-117`, `recon_source_agent.go:68-120` | `EV-20261126T141354-6ab7` |
| **R2 / F5a** (Negative backoff `20s`, thông điệp `in dial backoff (%s remaining)`, loại trừ `context.Canceled` / MongoDB mismatch / closed) | `connection_manager.go:113-123,259-265,582-590` | `EV-20261126T141354-6ab7` |
| **R3 / F2 / T8** (`L073` — `OpenDetachedGormWithEngine` + `RegisterRole` + `masterInvalidationGen` + `Forget("sql:"+key)` / `Forget("mongo:"+key)` + guard `ResolveMasterEngineType` & `retireGormPoolGracefully`) | `pkgs/database/multi_dialector.go:31-118`, `pkgs/database/multi.go:255-270,367-370`, `connection_manager.go:169-212,754-756`, `connection_manager_lifecycle.go:32-57` | `EV-20261126T141354-6ab7` |
| **R4 / F1 / F4** (`owned bool` cấm đóng `sharedDestDB`, `closed atomic.Bool`, `m.wg.Wait()` trước khi đóng pool, đóng duplicate ngoài lock) | `connection_manager.go:57,655-757`, `connection_manager_lifecycle.go:84,128-186` | `EV-20261126T141354-6ab7` |
| **R5 / F5** (`L074` — Gỡ toàn bộ 6 điểm giữ `RWMutex.Lock()` qua I/O mạng) | `GetMasterDB`, `GetMasterMongoClient`, `Registry.GetDB`/`GetPgxPool`/`OpenGorm`, `ReconCore.GetMasterAgent`, `ChunkStreamBucketEngine.GetMasterAgent`, `ReconSourceAgent.getPGClient`/`getClient` | `EV-20261126T141354-6ab7` |
| **F6 / T7** (Test thật bằng TCP listener + live Postgres delay proxy + IPv6 `net.JoinHostPort`, 0 trường mock trên struct production) | `connection_manager_concurrency_test.go`, `multi_concurrency_test.go`, `recon_master_agent_concurrency_test.go` | `EV-20261126T141354-6ab7` |

## 2. Kiểm toán Diff từng File, `wc -l` & 3 Bug Thật Bắt Được Trong S4/S5 (S5a)
Số dòng thực tế (`wc -l`) và diff kiểm chứng (`EV-20261126T141450-f5eb`) sau lần sửa code cuối cùng:
- `pkgs/database/multi.go`: 393 dòng (`RegisterRole`, `sf singleflight.Group`, lock-free `GetDB`/`GetPgxPool`/`OpenGorm`, đóng `db` khi `gorm.Open`, `db.Use`, hoặc `RegisterQueryMetrics` lỗi)
- `pkgs/database/multi_dialector.go`: 120 dòng (`closeDetachedGorm`, `OpenDetachedGormWithEngine`, `OpenGormWithEngineOwned` đóng duplicate ngoài lock)
- `pkgs/database/multi_concurrency_test.go`: 42 dòng
- `internal/service/source/connection_manager.go`: 794 dòng (lock-free `GetMasterDB` + `GetMasterMongoClient`, `closed atomic.Bool`, `masterMongoDialFail`, `masterDialTimeout`, `genBefore` guard tại `ResolveMasterEngineType`, `retireGormPoolGracefully` cho `prevRegDB`)
- `internal/service/source/connection_manager_lifecycle.go`: 187 dòng (`InvalidatePool` + `Close` đồng bộ backoff, generation, `Forget`, `m.wg.Wait()`)
- `internal/service/source/connection_manager_sql_masters.go`: 138 dòng (bổ sung `timeout=5s` cho MySQL `@tcp(...)`, giữ `connect_timeout=5` cho PostgreSQL)
- `internal/service/source/connection_manager_concurrency_test.go`: 415 dòng
- `internal/service/source/connection_manager_master_dial_test.go`: 230 dòng (cập nhật 1 assertion line 115 khớp format `in dial backoff (` + `ErrorIs`)
- `internal/service/recon/recon_master_agent_cache.go`: 37 dòng (`masterAgentGen++` + `masterAgentSF.Forget`)
- `internal/service/recon/recon_engine.go`: 453 dòng (`masterAgentSF.DoChan` + `WithoutCancel` + `masterAgentGen`)
- `internal/service/recon/recon_stream_bucket_engine.go`: 1127 dòng (`masterAgentSF.DoChan` + `WithoutCancel` + `masterAgentGen`)
- `internal/service/recon/recon_source_agent.go`: 333 dòng (`sa.sf.DoChan` + `WithoutCancel` + `ensureReconPGConnectTimeout` + đóng duplicate/leaked `sqlDB` ngoài lock)
- `internal/service/recon/recon_master_agent_concurrency_test.go`: 179 dòng

**Kiểm tra toàn bộ điểm `.Lock()` trên đường live-dial:** Rà soát từng dòng `git diff` (`EV-20261126T141450-f5eb`) tất cả các vị trí `.Lock()` trong 9 file production đã sửa xác nhận mọi vùng lock trên đường gọi live chỉ đọc/ghi map RAM trong vài nanosecond; toàn bộ `sysDB` query, `gorm.Open`, `openPgx`, `mongo.Connect`, `SHOW TIMEZONE`, `sqlDB.Close()`, `Disconnect()` đều chạy hoàn toàn ngoài lock.

**3 Lỗi Thật Bắt Được & Tự Khắc Phục Trong S4/S5 (Self-Healing `S5→S3→S4→S5`):**
1. Qua bài test TCP listener thật, phát hiện `gorm.Open` trả về `db != nil` kèm `err != nil` khi `Ping()` thất bại mà không đóng `*sql.DB` (để rò rỉ goroutine `database/sql.connectionOpener`). Đã đóng `closeDetachedGorm(db)` ngay trên nhánh lỗi tại `multi_dialector.go:50-55`, `multi.go:334-337` và `recon_source_agent.go:116-123` (`EV-20261126T141354-6ab7`).
2. Qua `go vet` ở chặng S5 (`T7`), phát hiện `connection_manager_concurrency_test.go:285` dùng `fmt.Sprintf("%s:%d", ...)` chưa an toàn IPv6 — chuyển sang `net.JoinHostPort` và xác nhận `go vet` sạch (`EV-20261126T141354-6ab7`).
3. Qua kiểm toán phản biện từng dòng `git diff` ở H7 Pass #1 (`T8`), phát hiện 3 khe hở biên và đã bịt dứt điểm: (a) `multi.go:367-370` gọi `closeDetachedGorm(db)` nếu `RegisterQueryMetrics` lỗi; (b) `connection_manager.go:169-212` (`ResolveMasterEngineType`) kiểm tra `!m.closed.Load() && m.masterInvalidationGen[key] == genBefore` trước khi ghi cache; (c) `connection_manager.go:754-756` dùng `m.retireGormPoolGracefully(key, prevRegDB)` cho pool cũ trong `Registry` (`EV-20261126T141354-6ab7`).

## 3. Phản biện Concurrency, Runtime & Anti-Smoke-Test (S5b / Gates G2–G6)
- **Red→Green & Multi-Goroutine Isolation (G2, G4):** `TestConnectionManager_DeadDB350msDoesNotBlock50DefaultMasterGoroutines` mô phỏng chính xác sự cố production (`dead_db` treo TCP handshake `350ms` trên `net.Listen("tcp", "127.0.0.1:0")` thật, 50 goroutines đồng thời gọi `GetMasterDB(ctx, "default_master")`) chứng minh toàn bộ 50 goroutines hoàn thành dưới `5ms` dưới `-race` (`EV-20261126T141354-6ab7`).
- **Real Postgres Runtime Proxy Proof (G3, G6):** `TestConnectionManager_ShortTimeoutDoesNotBreakLivePeerDial_WhenLocalDestPostgresAvailable` mở TCP delay proxy `150ms` nối thẳng sang Postgres thật `:5434` (`gpay-postgres-dest`): Caller 1 timeout `40ms` tự thoát bằng `context.DeadlineExceeded`, Caller 2 vẫn nhận `*gorm.DB` sống thực thi `SELECT 1` trả về `1` với đúng 1 kết nối qua proxy, và sau khi `mgr.Close()` chạy, `sharedDestDB` vẫn thực thi `SELECT 1` trả về `1` không bị đóng nhầm (`EV-20261126T141354-6ab7`).
- **Multi-Worker, `AckWait` vs `Heartbeat`, `TableDebouncer` & Watermark Continuity:** Do `GetMasterDB` không còn bị khóa `masterPoolMu.Lock()` khi cron `recon.smoke.cycle_unified` dial các master chết, `bulkUpsertMaster` trong `transmuter.go` không bị kéo dài 7s mỗi batch → tránh vượt `AckWait` của JetStream và giữ nhịp heartbeat ổn định; `transmuter.go` tiếp tục tra `GetMasterDB` từng batch trong vài nanosecond, bảo toàn tính liên tục của Watermark/Cursor và khả năng xoay pool động qua NATS `connection.config.changed`.
- **Ghi chú minh bạch các mục ngoài phạm vi (không suy diễn):**
  - Test có sẵn không liên quan `internal/service/source/metadata_registry_service_test.go` (`TestBuildRouteLookupKeys_MultiConnection`, `TestIsGenericConnectionCode`, `TestResolveSourceRoutes_GenericConnectionFallback`) và file bẩn có sẵn `internal/handler/recon/recon_sysops_handler.go:155` tồn tại từ trước và nằm ngoài phạm vi task nên giữ nguyên không can thiệp.
  - **Ghi chú triển khai (`L070`):** Dịch vụ local trên cổng `:8082` cần được User chủ động khởi động lại sau khi kiểm tra mã nguồn để nạp bản biên dịch mới (`EV-20261126T141354-6ab7`).

## 4. Bằng chứng Vật lý (`EV-...` đồng nhất fingerprint sau lần sửa cuối — S5c / Gate G8)
- `EV-20261126T141354-6ab7` (exit=0): Lệnh hợp nhất chạy sau lần sửa cuối `T8`:
  1. `go vet ./pkgs/database/... ./internal/service/source/... ./internal/service/recon/...` — 0 cảnh báo tĩnh.
  2. `go build ./pkgs/database/... ./internal/service/source/... ./internal/service/recon/... ./internal/service/master/... ./internal/handler/master/... ./internal/server/...` — biên dịch sạch.
  3. `go test -race -count=1 ./pkgs/database/...` (`1.749s`) — xác nhận `RegisterRole`, `EvictRole`, static role protection.
  4. `go test -race -count=1 -run "TestConnectionManager|TestNormalizeMasterSQLDSN" ./internal/service/source/...` (`3.645s`) — xác nhận 50 goroutines `< 5ms`, negative backoff `< 2ms` kèm `in dial backoff (... remaining)`, mid-flight `InvalidatePool`, `Close()`, MongoDB backoff, MySQL/PG timeout, và live Postgres `:5434` delay proxy.
  5. `go test -race -count=1 -run "TestReconEngines_GetMasterAgent|TestReconSourceAgent_GetPGClient|..." ./internal/service/recon/...` (`2.530s`) — xác nhận 50 goroutines trên `ReconCore`, `ChunkStreamBucketEngine`, `ReconSourceAgent` và fail-fast.
  6. `go test -race -count=1 ./internal/handler/master/...` (`12.060s`) & `go test -race -count=1 -run "TestTransmuter_RunEvents|TestTransmuter_EffectiveBatchSize" ./internal/service/master/...` (`8.229s`) — xác nhận regression toàn bộ luồng Transmute & Debouncer.
- `EV-20261126T141450-f5eb` (exit=0): `git diff --stat` sau lần sửa cuối `T8`.

## 5. Hồ sơ Decision Gate & Security Gate (S5e / Rule #15, #20)
- Hồ sơ cổng `DG0`: `06_laya_summary_dg0_20261126T120612.json` (VegaML `:8222`).
- Hồ sơ cổng `DG1` & `DG2`: `06_laya_summary_dg1_20261126T121145.json`, `06_laya_summary_dg2_20261126T121145.json`, Self-Healing `T7` (`06_laya_summary_dg1_20261126T140636.json`) và `T8` (`06_laya_summary_dg1_20261126T141239.json`).
- Hồ sơ cổng `DG3` Mode A (sau lần sửa code cuối `T8`): `06_laya_summary_dg3_20261126T141459.json` (0 `BLOCK`, 0 `evidence_error`, đã resolve kèm `REF:` tuyệt đối trong `04_decisions_TransmuteBatchConfig20261126.md`).
- Hồ sơ cổng `DG3` Mode B Debate Review (`laya_gate.py review` trên toàn bộ diff 9 file production sau `T8`): `06_laya_summary_dg3review_20261126T141507.json` (cả 9 file production đều `ACCEPT / APPROVE`).
- **Security Scan:** Quét toàn bộ 9 file production đã sửa xác nhận 0 hardcoded secret/PII, 0 trường mock closure `*Fn` trong struct production, không chạy `git push` / `git reset --hard` / `git clean -f` (Rule #15, #19, #20).

## 6. Tổng hợp 8 Quality Gates (`G1–G8`) & Self-Improvement Loop
- Toàn bộ `G1–G8` đã được kiểm chứng bằng biên lai hợp nhất sau lần sửa cuối `EV-20261126T141354-6ab7`, `EV-20261126T141450-f5eb`, cổng `DG3` Mode A `06_laya_summary_dg3_20261126T141459.json` và Mode B `06_laya_summary_dg3review_20261126T141507.json`.
- **Lessons đã áp dụng (0 vi phạm):** `L073` (dual-cache atomic eviction + `RegisterRole` + `masterInvalidationGen`), `L074` (zero mutex across network I/O), `L078` (giữ OTel trace bằng `context.WithoutCancel`), `LS-GLOBAL-026` (`m.wg.Wait()` trước khi đóng pool trong `Close()`), `L070` (nhắc restart daemon `:8082`), Rule #9/#12/#15/#17/#19/#20.
