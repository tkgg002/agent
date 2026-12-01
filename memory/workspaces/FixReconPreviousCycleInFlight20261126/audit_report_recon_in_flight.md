---
tier: T2
project: data-hub
suffix: recon_in_flight
created_at: 2026-11-26T13:28:00+07:00
status: DONE
---

# Audit & Validation Report — Sửa gốc rễ lỗi `reconcile ALL skipped - previous cycle in flight`

## 1. Tóm tắt kết quả thực thi & đối chiếu `01_requirements` / `09_tasks_solution` (Gate G1)
Toàn bộ 4 lỗi gốc rễ (`F1`–`F4`) gây ra `604 skipped (previous cycle in flight)` vs `261 success` trong 24h (thời lượng cycle `p50 = 57.0s`, `p95 = 600.4s`, `max = 3.6 giờ` vs lịch `1m` bắn sớm ở `56s`) đã được khắc phục đồng bộ, kèm 1 vòng tự chữa lành (`S5->S4->S5`) cho race condition 3-goroutine `InvalidatePool` + `Forget` + re-dial:

| Mã | Mục tiêu | File đã sửa (`file:line`) | Trạng thái |
| :--- | :--- | :--- | :---: |
| **F1** | Gắn `connect_timeout=5` cho PostgreSQL DSN (URL & key-value) trong `normalizeMasterSQLDSN` | `centralized-data-service/internal/service/source/connection_manager_sql_masters.go:94-109` | DONE |
| **F2** | Bỏ `masterPoolMu.Lock()` qua network I/O (`L074`), dùng `singleflight.Group` theo `key`, thêm dial-failure negative-cache `30s` (`masterDialFail`), generation guard (`masterInvalidationGen`), `OpenGormWithEngineOwned` + `EvictRoleIfMatch` chống evict nhầm pool mới sau `InvalidatePool` (`L073`, `L077`) | `centralized-data-service/internal/service/source/connection_manager.go:10-70,335-512`, `connection_manager_lifecycle.go:30-50,154-158`, `pkgs/database/multi.go:177-192`, `pkgs/database/multi_dialector.go:31-84` | DONE |
| **F3** | Bỏ `masterAgentsMu.Lock()` qua network I/O và bỏ silent fallback về `rc.masterAgent` khi named master connection lỗi; tách `masterScanKey(connKey, rel)` và `scanExactWithKey` (giữ nguyên chữ ký `scanExact`); `RunTotalOnlyB` (giữ nguyên chữ ký) short-circuit ngay khi `shadowErr != nil \|\| masterErr != nil` không gọi `GetMasterAgent`/`MaxWindowTs` và dùng 1 `defer finishRun` duy nhất giữ nguyên `error_message` | `centralized-data-service/internal/service/recon/recon_engine.go:174-226`, `recon_stream_bucket_engine.go:134-184`, `recon_smoke.go:104-164,441-565,842-907,1016-1019` | DONE |
| **F4** | Giảm `tickSlack` từ `5s` xuống `1s` (khớp ticker `2s`), truyền `schedule_interval_minutes` vào `runCtx`; `server_jobs.go` bọc `ReapStaleRuns` + `CheckAllUnified` bằng `cycleCtx` với timeout `clamp(interval-10s, 45s, 5m)` (`1m -> 50s`), giữ `ctx` gốc không bị cancel khi ghi `updateScheduleLastError` / `activityLogger.Quick` | `centralized-data-service/internal/server/server_scheduler.go:125-128,284`, `server_jobs.go:38-60,225-275` | DONE |

---

## 2. S5 Adversarial Audit — 6 bước bắt buộc

### (a) Rà soát từng dòng diff & `wc -l` sau lần sửa cuối
Tất cả file đã sửa & tạo mới (đo bằng `wc -l` sau lần sửa cuối):
- `pkgs/database/multi.go` (`309` LOC, `+17/-0`) — thêm `EvictRoleIfMatch` (additive, `INV-2`).
- `pkgs/database/multi_dialector.go` (`83` LOC, `+13/-6`) — thêm `OpenGormWithEngineOwned`, giữ nguyên chữ ký `OpenGormWithEngine` (`INV-1`).
- `internal/service/source/connection_manager_sql_masters.go` (`131` LOC, `+14/-1`).
- `internal/service/source/connection_manager.go` (`527` LOC, `< 600` LOC god-file cap).
- `internal/service/source/connection_manager_lifecycle.go` (`170` LOC).
- `internal/service/recon/recon_engine.go` (`412` LOC, `< 600` LOC).
- `internal/service/recon/recon_stream_bucket_engine.go` (`1086` LOC, `-7` LOC net — rút gọn `GetMasterAgent`).
- `internal/service/recon/recon_smoke.go` (`1285` LOC, không thêm nhánh `if/else` engine nào theo §5 `review_profile.md`).
- `internal/server/server_scheduler.go` (`311` LOC).
- `internal/server/server_jobs.go` (`303` LOC).
- Test mới/bổ sung: `internal/server/server_scheduler_test.go` (`182` LOC), `internal/server/server_jobs_test.go` (`54` LOC), `internal/service/source/connection_manager_master_dial_test.go` (`229` LOC), `internal/service/recon/recon_master_agent_failfast_test.go` (`200` LOC).

### (b) Phản biện đa luồng, Multi-Pod, Timeout vs Heartbeat & Anti-Smoke-Test Speculation (Gate G4)
1. **Multi-Pod & Leader Heartbeat (`L075`):**
   - `server_scheduler.go:67-76`: Redis `SetNX` TTL `1.5s` < ticker `2s` + atomic SQL claim đảm bảo chỉ 1 pod kích hoạt.
   - `CheckAllUnified`: Redis `AcquireLeader` có `LeaderLockTTL = 60s` và `LeaderHeartbeat = 20s`. Khi `cycleCtx` hết hạn (`50s` cho lịch `1m`, tối đa `5m`), `CheckAllUnified` dừng sớm theo `ctx.Done()`, persist kết quả qua `persistSmokeResultDetached` (`context.WithoutCancel` + timeout `2s-3s`), và `defer release()` dừng heartbeat + giải phóng leader lock ngay lập tức.
2. **Race Condition 3-Goroutine `InvalidatePool` + `Forget` + Re-Dial (S5 Self-Healing — bước (d)):**
   - Trong lúc rà soát đối kháng S5, phát hiện nếu Goroutine 1 (dial DSN cũ) chạy song song với `InvalidatePool(key)` (`Forget(key)`) và Goroutine 2 (dial DSN mới thắng trước và lắp `db2` vào `r.gormDBs["master:"+key]`), nếu G1 gọi `m.reg.EvictRole("master:"+key)` vô điều kiện thì có thể xóa nhầm `db2` của G2.
   - **Đã tự chữa lành ngay trong cùng lượt (`S5->S4->S5`):** thêm `OpenGormWithEngineOwned` (trả `created bool`) và `EvictRoleIfMatch(role, db)` — G1 chỉ evict & gọi `retireGormPoolGracefully` khi chính G1 là người tạo `db` (`created == true`) và pointer trong `r.gormDBs` vẫn khớp `db`.
3. **Singleflight Context Cancellation Isolation:**
   - `GetMasterDB` kiểm tra `ctx.Err()` trước khi vào `singleflight.Do`, và dùng `metaCtx` độc lập (`5s`) cho truy vấn `connection_registry` bên trong `singleflight.Do` -> 1 caller bị cancel không bao giờ phá hủy lượt dial chung của các caller khác và không đầu độc `masterDialFail`.
4. **Circuit Breaker Isolation:**
   - `devpaymentv2` lỗi không còn fallback sang `rc.masterAgent` (`default_master`), giữ `daDefault.breaker.State() == StateClosed` (`TotalFailures == 0`), đã kiểm chứng bằng TCP socket thật trong `TestReconCore_FourBindingsUnreachableMaster_SingleDialAndDefaultBreakerIntact` (`EV-20261126T132510-2dff`).
5. **Activity Log Durability khi Timeout:**
   - `updateScheduleLastError(ctx, db, ...)` và `activityLogger.Quick(...)` dùng `ctx` gốc (không dùng `cycleCtx` đã hết hạn) nên sự kiện timeout luôn được ghi xuống `cdc_worker_schedule.last_error` và `cdc_activity_log`.
6. **Giới hạn thực tế (không suy diễn):** Worker hiện đang chạy trên terminal của User (PID `27940`, tiến trình con `27953`, chạy từ `11:37AM`) vẫn đang dùng binary biên dịch trước khi sửa; Agent không tự tắt tiến trình của User. Cần User khởi động lại `go run cmd/worker/main.go` để áp dụng bản vá lên worker đang chạy.

### (c) Bằng chứng vật lý `EV-...` sau lần sửa cuối (Gates G2, G3, G5, G6, G8)
Mọi lệnh kiểm định bên dưới chạy qua `agent/tooling/evidence_run.py` **sau lần sửa cuối cùng**:

| Biên lai `EV-...` | Lệnh chạy | Kết quả thực tế |
| :--- | :--- | :--- |
| **`EV-20261126T132431-d461`** | `go build ./...` | `exit=0` |
| **`EV-20261126T132443-c6dd`** | `go vet ./...` | `exit=0` |
| **`EV-20261126T132447-8984`** | `go test -race -count=1 ./internal/server/... ./pkgs/database/... ./internal/service/governance/...` | `exit=0` (`ok centralized-data-service/internal/server`, `ok centralized-data-service/pkgs/database`, `ok centralized-data-service/internal/service/governance`) |
| **`EV-20261126T132459-69d6`** | `go test -v -race -count=1 -run TestConnectionManager ./internal/service/source/...` | `exit=0` (`PASS`, `ok centralized-data-service/internal/service/source` — gồm `DialFailNegativeCacheAndInvalidate`, `CanceledCtxDoesNotPoisonNegativeCache`, `NoMutexAcrossNetworkIO`, `IsMongoMasterConnection`) |
| **`EV-20261126T132505-4d7d`** | `go test -v -race -count=1 -run TestNormalizeMasterSQLDSN ./internal/service/source/...` | `exit=0` (`PASS`, `ok centralized-data-service/internal/service/source` — toàn bộ subtest `pgconn.ParseConfig` xác nhận `ConnectTimeout`) |
| **`EV-20261126T132510-2dff`** | `go test -race -count=1 -skip TestDLQMasterReplay ./internal/service/recon/...` | `exit=0` (`ok centralized-data-service/internal/service/recon` — gồm `GetMasterAgent`, `RunTotalOnlyB`, `FourBindingsUnreachableMaster_SingleDialAndDefaultBreakerIntact`) |

> **Ghi chú minh bạch về các test ngoài phạm vi đang lỗi sẵn từ uncommitted work khác trong repo:**
> - `internal/service/recon/dlq_master_replay_test.go:114` (`TestDLQMasterReplay_...`): test uncommitted của task DLQ khác bị lỗi SQL insert `source_object_registry` `id=-991001` trên DB local.
> - `internal/service/source/metadata_registry_service_test.go:471,510` (`TestIsGenericConnectionCode`, `TestResolveSourceRoutes_GenericConnectionFallback`): lỗi sẵn trong `metadata_registry_service.go` (không đụng bởi task này).

### (d) Self-Healing Loop (`S5->S4->S5`)
- Phát hiện lỗ hổng 3-goroutine `InvalidatePool` + `Forget` + re-dial -> đã bổ sung `OpenGormWithEngineOwned` + `EvictRoleIfMatch` và chạy lại toàn bộ 6 lệnh kiểm định `EV-...` ở mục (c).

### (e) Decision Gate Verification (`DG0`, `DG1+DG2`, `DG3` Mode A & Mode B)
- **DG0:** Đạt cổng quyết định (`06_laya_summary_dg0_20261126T120701.json`, 4 FLAG đã resolve kèm `REF:` tuyệt đối trong `04_decisions_FixReconPreviousCycleInFlight20261126.md`).
- **DG1 + DG2:** Đạt cổng quyết định trên VegaML `:8222` (`06_laya_summary_dg1_20261126T121132.json` & `06_laya_summary_dg2_20261126T121132.json`).
- **DG3 Mode A (sau lần sửa cuối):** Đạt cổng quyết định (`06_laya_summary_dg3_20261126T132623.json`, `trusted_rounds: ["r1", "r2", "r3"]`, `A-R1` đã resolve kèm `REF:` và `EV-20261126T132505-4d7d`).
- **DG3 Mode B Agentic Debate Review (sau lần sửa cuối):** Đạt cổng quyết định ngay vòng 1 trên toàn bộ 10 file diff (`06_laya_summary_dg3review_20261126T132623.json`).

### (f) Security Gate Auto-Check (`/security-agent`, Rule #15, Rule #20)
- Quét toàn bộ workspace memory `FixReconPreviousCycleInFlight20261126/` và diff `our_changes.diff`: `SECURITY_SCAN_CLEAN` (không có password, token, key hay DSN raw bị rò rỉ; lỗi `RunTotalOnlyB` vẫn mask credentials qua `extractHost(entry.SourceURL)`).
- Rule #15: Không chạy `git push`, không chạy lệnh phá hủy git (`reset --hard` / `clean -f`).

---

## 3. Definition of Done Checklist (`G1`–`G8`)
- [x] **G1:** Đối chiếu đủ 100% `01_requirements_recon_in_flight.md` & `09_tasks_solution_recon_in_flight.md` (`F1`–`F4`).
- [x] **G2:** Tái hiện Red→Green rõ ràng (live DB `604 skipped` vs `261 success`, pprof goroutine `43182`, `net.inet.tcp.keepinit=75000`, và các test mới chứng minh Green qua `EV-20261126T132459-69d6`, `EV-20261126T132505-4d7d`, `EV-20261126T132510-2dff`, `EV-20261126T132447-8984`).
- [x] **G3:** `go build` (`EV-20261126T132431-d461`), `go vet` (`EV-20261126T132443-c6dd`), và `-race` unit + real-TCP socket integration tests (`EV-20261126T132447-8984`, `EV-20261126T132459-69d6`, `EV-20261126T132505-4d7d`, `EV-20261126T132510-2dff`) đều `exit=0`.
- [x] **G4:** Edge cases concurrency (`singleflight`, no mutex across I/O, `InvalidatePool` generation + `EvictRoleIfMatch`, canceled ctx không poison cache, `gobreaker` isolation, `cycleCtx` timeout vs non-canceled audit log) đều đã kiểm chứng với `-race` (`EV-20261126T132459-69d6`, `EV-20261126T132510-2dff`).
- [x] **G5:** Callers `internal/server`, `internal/service/governance`, `internal/service/recon`, `pkgs/database` đạt `exit=0` không vỡ chữ ký (`EV-20261126T132447-8984`, `EV-20261126T132510-2dff`).
- [x] **G6:** Không làm sai lệch logic đếm/đối soát nguồn-đích; loại bỏ lỗi đối soát sai DB (`default_master`) khi custom master connection chết.
- [x] **G7:** Hoàn thành Adversarial Audit từng dòng diff + `DG3` Mode A (`06_laya_summary_dg3_20261126T132623.json`) & Mode B (`06_laya_summary_dg3review_20261126T132623.json`) + Security scan (`SECURITY_SCAN_CLEAN`).
- [x] **G8:** Toàn bộ bằng chứng vật lý `EV-...` đã lưu đầy đủ tại `06_evidence/` và ghi nhận trong báo cáo này + `05_progress_recon_in_flight.md`.

---

## 4. Hướng dẫn vận hành cho User sau bàn giao
- Khởi động lại worker (`go run cmd/worker/main.go`) đang chạy từ `11:37AM` để nạp binary mới.
- Kỳ vọng quan sát trên `cdc_system.cdc_recon_cycle_summary` & `cdc_activity_log`:
  - Thời lượng cycle giảm từ `57s` / `600s` xuống `<= 5.2s` ở lần đầu probe `devpaymentv2` và `~0.2s` trong cooldown `30s`.
  - Chấm dứt hoàn toàn tình trạng `skipped: previous cycle in flight` lặp lại mỗi phút và chấm dứt lỗi `circuit breaker is open` trên `default_master`.
  - Nếu `devpaymentv2` (`10.200.187.110:5432`) tạm không dùng ở local, có thể pause connection/binding tương ứng trên CMS để 4 bảng đó không báo `error` kết nối.

## 5. Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)
- **Các bài học đã áp dụng hiệu quả:** `L025` (cycle timeout & graceful teardown), `L073` (atomic eviction & generation guard với `OpenGormWithEngineOwned` + `EvictRoleIfMatch`), `L074` (tuyệt đối không giữ mutex qua network I/O trong `GetMasterDB` & `GetMasterAgent`), `L075` (bất biến ticker/lock TTL/cycle timeout), `L076` (`tickSlack = 1s` khớp ticker `2s`), `L077` (`retireGormPoolGracefully` qua `WaitGroup`), `L080` (giữ nguyên 100% chữ ký exported method), `G2` (Propose-Only tới khi có `APPROVE`).
- **Điểm tự phát hiện & sửa ngay trong phiên (Self-Healing):**
  1. Ở S3, Hook `H4t-Demo` nhắc `L077` khi Code Demo định gọi raw `sqlDB.Close()` -> đã đổi sang `m.retireGormPoolGracefully(key, db)` trước khi triển khai.
  2. Ở S5, rà soát đối kháng phát hiện race 3-goroutine `InvalidatePool` + `Forget` + re-dial có thể khiến goroutine cũ evict nhầm pool mới -> đã tự chữa lành bằng `OpenGormWithEngineOwned` + `EvictRoleIfMatch` và chạy lại toàn bộ 6 biên lai `EV-...` (`exit=0`) cùng `DG3` Mode A & Mode B.
  3. Trong phiên không bị User sửa lưng nên không cần ghi thêm lesson trùng lặp vào `lessons.md`.
