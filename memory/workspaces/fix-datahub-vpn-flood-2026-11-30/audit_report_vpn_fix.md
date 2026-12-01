---
tier: T2
suffix: vpn_fix
project: data-hub
status: COMPLETED_S6
dg3_summary: 06_laya_summary_dg3_20261130T172235.json
created_at: 2026-11-30T17:24:30+07:00
---

# Audit Report & Báo Cáo Hợp Nhất (Tier T2) — Bịt Triệt Để Lỗi Bắn OpenVPN Trên 3 Repo `data-hub`

## 1. Tóm Tắt Thay Đổi Thực Thi (S4 — Bản Hợp Nhất v2 + 3 Ràng Buộc Biên)

- **Restore-point local đã tạo (KHÔNG `git push` — Rule #15/#19):** tag `restore-point/pre-vpn-fix-2026-11-30` trên cả 3 repo (`centralized-data-service` `@244f738`, `cdc-cms-service` `@931fe1f`, `cdc-cms-web` `@5f43024`).

### 1.1. Repo `centralized-data-service` (14 file sửa, 2 file test mới)
- **F1 (Mongo Leak & SDAM Storm + Vá B2):**
  - `pkgs/mongodb/client.go` (`55` dòng): đặt default `SetConnectTimeout(5s)`, `SetServerSelectionTimeout(8s)`, `SetHeartbeatInterval(30s)` **trước** `.ApplyURI(cfg.URL)` (không đặt `SetSocketTimeout` để bảo toàn query 60s của `recon_heal.go:119`), và gọi `client.Disconnect` với `context.WithTimeout(context.Background(), 3*time.Second)` khi `Ping` lỗi (`EV-20261130T171909-6c99`).
  - `internal/service/recon/recon_source_agent.go` (`530` dòng): host-keyed exponential `dialFail` backoff (`30s -> 5m`, `sourceDialFailKey`), khóa chung `sa.closed bool` + `sa.wg.Add(1)` dưới `sa.mu.Lock()` trong `acquireDialSlot` (nhả lock trước dial mạng, triệt tiêu nguy cơ panic `sync.WaitGroup`), và `Close()` đăng ký vào `ws.RegisterOnStop` tại `internal/server/server_setup.go:167` (`EV-20261130T171934-b95a`).
  - `internal/service/source/connection_manager.go` (`809` dòng): nâng `masterDialFail` & `masterMongoDialFail` sang exponential backoff (`20s -> 40s -> 80s -> 160s -> 300s`, giữ lần lỗi 1 bằng base 20s tương thích test cũ) + default Mongo client options trước `ApplyURI` (`EV-20261130T171941-f8fa`).
- **F2 (Kafka Fail-Open, Zombie Reader B1, Rebalance B3, Avro B4/B5 + Ràng Buộc Biên #1):**
  - `internal/handler/shadow/topic_helper.go` (`305` dòng): `closingReaders atomic.Int32` chặn `RefreshTopics` tái tạo reader khi reader cũ còn đóng; `closeReaderWithTimeout` dùng `time.NewTimer` + `defer timer.Stop()`; set `rebuildPending` khi close timeout; giới hạn timeout cứng 10s cho `discoverTopics` (`DialContext` + `SetDeadline`); fail-closed cho non-SFTP topics khi `debeziumTables` rỗng (`EV-20261130T171950-8a77`).
  - `internal/handler/shadow/kafka_consumer.go` (`1049` dòng): `stepIdleNoReaders` ngủ 1s (không hot-loop 100ms/200ms) khi `closingReaders > 0` và tự động gọi `RefreshTopics` qua `rebuildPending.CompareAndSwap(true, false)` với exponential backoff `2s -> 30s` ngay khi `closingReaders` về 0; local `transientErrStreak`/`fatalErrStreak`; `lastForceRebuildNs atomic.Int64` (`CompareAndSwap` cooldown 60s); **giữ nguyên `io.EOF -> continue`**; khóa `refreshMu` trong `Stop()` (`EV-20261130T171950-8a77`).
  - `internal/handler/shadow/avro_helper.go` (`256` dòng): `singleflight.Group`, `io.LimitReader` trần 2MB, negative cache 30s, `http.Transport` đầy đủ `DialContext(3s)`/`TLSHandshakeTimeout(3s)`/`ResponseHeaderTimeout(4s)`, khóa cache theo `baseURL#schemaID`, và **bảo toàn `sanitizeAvroSchemaNames`** (`EV-20261130T171950-8a77`).
- **F4 (HTTP Client B6, Detached Disconnect & Scheduler Semaphore):**
  - `internal/handler/source/sync_handler.go` (`484` dòng): tách package-level `syncStatusHTTPClient` (`Timeout: 10s`, `DialContext: 4s`, `MaxConnsPerHost: 8`, `EV-20261130T172011-5255`).
  - Detached `Disconnect` timeout 5s tại `source_count_runner.go`, `mongo_introspection.go`, `bridge_mongo.go`, `recon_heal.go` (`EV-20261130T172011-5255`).
  - `internal/server/server_scheduler.go` (`340` dòng): `schedCtx` gắn `RegisterOnStop` + semaphore `maxConcurrentScheduledJobs = 3` chọn kèm `<-runCtx.Done()` (`EV-20261130T171950-8a77`).

### 1.2. Repo `cdc-cms-service` (9 file sửa, 3 file test mới)
- **F3 (Kafka Connect Storm + Vá B5 + Ràng Buộc Biên #2):**
  - `internal/infra/observability/system_health_collector.go` (`392` dòng) & `probes/debezium.go` (`136` dòng): giữ `cfg.Interval = 5s` (khớp `system_health_collector_test.go:167`), tách `KafkaConnectInterval = 30s` + backoff tới `5m` + cache snapshot + bỏ qua `DebeziumAll` khi root `KafkaConnect` fail + budget vòng lặp 5s trong `DebeziumAll` + tuned `http.Transport` (`EV-20261130T171840-28f8`).
  - `internal/infra/http/kafka_connect.go` (`338` dòng): giảm timeout `60s -> 15s` + full `DialContext(4s)`/`TLSHandshakeTimeout(4s)`/`ResponseHeaderTimeout(10s)`/`MaxConnsPerHost: 16` (`EV-20261130T172022-d94d`).
  - `internal/app/queries/source/list_connectors.go` (`340` dòng) & `internal/api/source/system_connectors_handler.go`: giữ nguyên `ConnectorReader` và `ListConnectorsResult{Data, Count}` + partial tolerance; thêm `singleflight.DoChan`, semaphore max 4, positive TTL 10s, **partial-failure short TTL 2s**, negative cache 5s, và `InvalidateCache()` sau mọi thao tác ghi/lifecycle (`EV-20261130T171840-28f8`).
- **F5 (SQL Probe Leaks & DSN Timeouts + Ràng Buộc Biên #3):**
  - Đóng `db` rò rỉ khi `gorm.Open` lỗi tại `master_registry_handler_connections_probe.go`, `introspection_handler_postgres.go`, `system_connectors_credentials.go` (+ 5s query ctx); detached 5s `Disconnect` cho Mongo probe (`EV-20261130T171840-28f8`, `EV-20261130T172022-d94d`).
  - `internal/domain/master/connection_dsn.go` (`320` dòng): thêm `&readTimeout=5s&writeTimeout=5s` (MySQL), `&connect_timeout=5` sau `?sslmode=%s` (Postgres), và `EnsurePostgresConnectTimeout` xử lý an toàn `?` / `&` / keyword DSN (`EV-20261130T171840-28f8`).

### 1.3. Repo `cdc-cms-web` (5 file sửa, 1 file service mới)
- **F3 & Cache Shape Parity:** Tạo `src/services/connectorsApi.ts` (`35` dòng) xuất `fetchDebeziumConnectors()` chuẩn hóa `tasks: Array.isArray(c?.tasks) ? c.tasks : []` dùng chung `queryKey: ['debezium-connectors']` cho cả `TableRegistry.tsx` (`SyncStatusIndicator` qua `useQuery`) và `SourceConnectors.tsx` (`refetchInterval: 30_000`, `refetchIntervalInBackground: false`, `retry: 0`, `refetchOnWindowFocus: false`) (`EV-20261130T172026-7bb9`, `EV-20261130T172031-88eb`, `EV-20261130T171959-891c`).
- **F5:** `src/services/api.ts` (`44` dòng) thêm `timeout: 15_000`; `TransmuteJobStatus.tsx`, `TransformJobStatus` (`TableRegistry.tsx`), `SnapshotMonitor.tsx` khóa anti-pileup (`inFlightRef`, `errorStreakRef >= 3`, `document.hidden`, `useRef` cho callbacks) (`EV-20261130T172026-7bb9`, `EV-20261130T172031-88eb`, `EV-20261130T171959-891c`).

---

## 2. Kết Quả Kiểm Chứng Vật Lý & Biên Lai (`EV-...`)

| Hạng mục kiểm chứng | Biên lai | Kết quả |
| --- | --- | --- |
| CDS `go build ./...` | `EV-20261130T172011-5255` | `exit=0` PASS |
| CDS `pkgs/mongodb` (`go test -race -v`, gồm goroutine leak check) | `EV-20261130T171909-6c99` | `exit=0` PASS |
| CDS `internal/service/recon` (`TestReconSourceAgent` `-race -v`, gồm WaitGroup race) | `EV-20261130T171934-b95a` | `exit=0` PASS |
| CDS `internal/service/source` (`TestConnectionManager` `-race -v`) | `EV-20261130T171941-f8fa` | `exit=0` PASS |
| CDS `internal/handler/shadow` & `internal/server` (`go test -race`) | `EV-20261130T171950-8a77` | `exit=0` PASS |
| CMS `go build ./...` | `EV-20261130T172022-d94d` | `exit=0` PASS |
| CMS 7 package trọng tâm (`observability`, `queries/source`, `domain/master`, `api/master`, `api/source`, `api/recon`, `api/scheduler` `-race`) | `EV-20261130T171840-28f8` | `exit=0` PASS |
| Web `npx tsc -b` (sau lần sửa cuối) | `EV-20261130T172026-7bb9` | `exit=0` PASS |
| Web `npx vite build` (sau lần sửa cuối, 551ms) | `EV-20261130T172031-88eb` | `exit=0` PASS |
| Web `npx eslint` (`connectorsApi.ts`, `TransmuteJobStatus.tsx`) | `EV-20261130T171959-891c` | `exit=0` PASS |
| Lần chạy rộng ban đầu ghi nhận lỗi pre-existing ngoài phạm vi sửa | `EV-20261130T171732-8275`, `EV-20261130T171743-8ccf`, `EV-20261130T171831-0594`, `EV-20261130T171916-4624` | `exit=1` (chỉ tại các file/test có sẵn không sửa: `metadata_registry_service_test.go`, `discover_handler_live_pg_test.go`, `dlq_master_replay_test.go`, `nats_monitor_handler_test.go`, và các dòng `any`/unused sẵn có trong `api.ts`/`TableRegistry.tsx`/`SourceConnectors.tsx`) |

---

## 3. Kiểm Toán Đối Kháng Bắt Buộc S5 (6 Hạng Mục)

1. **(a) Line-by-line diff & kích thước file:** Đã rà toàn bộ `git diff --stat` và `wc -l` thực tế trên 28 file sửa + 6 file mới; 0 mock closure (`*Fn`) gắn vào struct production; 0 secret/token/URI chứa mật khẩu hoặc `InsecureSkipVerify` lọt vào diff.
2. **(b) Chống suy diễn từ smoke/unit test:**
   - Các bài test `-race` đã kiểm chứng vật lý thu hồi SDAM goroutines, lock-guarded `WaitGroup` race, singleflight + bounded semaphore + partial 2s TTL + negative cache, và `closingReaders` -> `stepIdleNoReaders` auto-recovery (`EV-20261130T171909-6c99`, `EV-20261130T171934-b95a`, `EV-20261130T171950-8a77`, `EV-20261130T171840-28f8`).
   - **Giới hạn chưa thể suy diễn từ unit test (cần phối hợp anh kiểm chứng thực địa):** Hành vi dài hạn qua đường hầm OpenVPN thật (`utun4`) khi bật đồng thời 3 dịch vụ trong 2–5 phút (theo dõi socket bằng `lsof`) và tương tác `AckWait` vs `Heartbeat` trên cụm Kafka/NATS staging thật.
3. **(c) Hạng mục DB local bị User từ chối quyền lệnh:** Lệnh `docker exec gpay-postgres-cdc psql ... UPDATE cdc_worker_schedule SET interval_minutes = 30 WHERE id = 5` đã bị người dùng từ chối permission tại bước thực thi; em tuân thủ tuyệt đối không né chặn và bàn giao nguyên câu lệnh để anh tự chạy khi thuận tiện.
4. **(d) Self-Healing trong lượt:** Đã vá lỗi biên dịch nhỏ trong file test mới (`ConnectorState` -> `ConnectorStateView` tại `list_connectors_test.go:54`) và vá kiểu `Record<string, string | number>` tại `TableRegistry.tsx:225`, sau đó chạy lại đầy đủ build + `-race` + `tsc`/`vite` cho tới khi tất cả biên lai chốt đều `exit=0` (`EV-20261130T172011-5255`, `EV-20261130T172022-d94d`, `EV-20261130T171840-28f8`, `EV-20261130T172026-7bb9`, `EV-20261130T172031-88eb`).
5. **(e) Decision Gate DG3 sau lần sửa code cuối:** `laya_gate.py run --stage dg3` (`06_laya_summary_dg3_20261130T172235.json`, `engine_mode=auto` fallback Laya `:8200` do VegaML `:8222` timeout) đạt `gate: PASS` kèm toàn bộ biên lai `EV-20261130T171909-6c99`, `EV-20261130T171934-b95a`, `EV-20261130T171941-f8fa`, `EV-20261130T171950-8a77`, `EV-20261130T171840-28f8`, `EV-20261130T172026-7bb9`, `EV-20261130T172031-88eb` (5 claim `ACCEPT` + 4 claim `FLAG` đã đối chiếu `REF:` trực tiếp vào mã đĩa thật và ghi nhận tại `04_decisions_fix-datahub-vpn-flood-2026-11-30.md`).
6. **(f) Đánh giá 8 Quality Gates (G1–G8):** G1 khớp đầy đủ F1–F5 + B1–B6 + 3 ràng buộc biên; G2 có test chốt chặn mới (`EV-20261130T171909-6c99`, `EV-20261130T171934-b95a`, `EV-20261130T171950-8a77`, `EV-20261130T171840-28f8`); G3 build + `-race` + `tsc`/`vite` sạch (`EV-20261130T172011-5255`, `EV-20261130T172022-d94d`, `EV-20261130T172026-7bb9`, `EV-20261130T172031-88eb`; bước bật dịch vụ theo dõi socket trên đường hầm OpenVPN thật cần phối hợp chạy cùng anh); G4 xác minh race/partial-TTL/idle-recovery; G5 hồi quy sạch trên toàn bộ test hiện hữu liên quan (`EV-20261130T171941-f8fa`, `EV-20261130T171840-28f8`); G6 bảo toàn wire contract & normalized FE cache; G7 hoàn tất adversarial diff audit + security scan + `DG3`; G8 toàn bộ biên lai `EV-...` đã lưu vật lý trong workspace.

---

## 4. Quét Bảo Mật & Tuân Thủ VCS (Rule #15, #19, #20)
- Đã quét toàn bộ `git diff` trên cả 3 repo: 0 password thô, 0 token/key, 0 `InsecureSkipVerify`, 0 hardcoded VPN IP mới.
- Đã tạo local restore-point tag `restore-point/pre-vpn-fix-2026-11-30` trên cả 3 repo và tuyệt đối không chạy `git push`.

---

## 5. Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)
- **Sai sót đã tự nhận và sửa giữa phiên (Rule #5):** Bản nháp S3 ban đầu bỏ sót 4 bất biến đồng thời/mạng/cache (B1 `closingReaders` zombie guard, B2 khóa chung `closed` + `wg.Add(1)` tránh panic `sync.WaitGroup`, B5 timeout `DialContext`/`TLS`/`ResponseHeader` + negative cache, và xung đột cấu trúc cache React Query `['debezium-connectors']`).
- **Bài học đã hệ thống hóa:** Ghi nhận bài học Global **`L074`** vào `memory/global/lessons.md` và đồng bộ `memory/global/lessons/INDEX.md` (`125` bài) trước khi thực thi S4.
- **Khắc phục trong S4–S5:** Hợp nhất đầy đủ B1–B6 + 3 ràng buộc biên (Ràng buộc 1 `stepIdleNoReaders` + `time.NewTimer`, Ràng buộc 2 `partialCacheTTL = 2s`, Ràng buộc 3 `connection_dsn.go` + test), đồng thời lọc bỏ 6 lỗi compile/production từ mã phản biện bên ngoài và kiểm chứng bằng bộ biên lai `EV-20261130T171909-6c99`, `EV-20261130T171934-b95a`, `EV-20261130T171941-f8fa`, `EV-20261130T171950-8a77`, `EV-20261130T171840-28f8`, `EV-20261130T172026-7bb9`, `EV-20261130T172031-88eb` cùng `06_laya_summary_dg3_20261130T172235.json`.

---

## 6. Tái Kiểm Toán Toàn Bộ Rủi Ro Bước Đầu (Post-S4 Adversarial Re-Audit — Propose-Only)
- **Đã bịt hoàn toàn ở mức mã nguồn (`EV-20261130T171909-6c99`, `EV-20261130T171934-b95a`, `EV-20261130T171941-f8fa`, `EV-20261130T171950-8a77`, `EV-20261130T171840-28f8`, `EV-20261130T172026-7bb9`, `EV-20261130T172031-88eb`):** F1a (`pkgs/mongodb/client.go`), F1b (`recon_source_agent.go`, xác minh `recon_smoke.go:326` đi qua `sourceAgent`), F2b (`topic_helper.go`), F2c (`kafka_consumer.go`), F2d (`avro_helper.go`), F3a (`system_health_collector.go` & `probes/debezium.go`), F3b (`list_connectors.go` & `kafka_connect.go`), F3c (`connectorsApi.ts` + `TableRegistry.tsx` + `SourceConnectors.tsx`), F4a (`sync_handler.go`, detached `Disconnect`, `server_scheduler.go`, `connection_manager.go`), F5b (4 file Web mục tiêu).
- **Rủi ro bước đầu CÒN MỞ / BỎ SÓT (chưa sửa — chờ User quyết định):**
  1. **F1c (Vận hành DB local — MỞ):** `cdc_worker_schedule` `id=5` (`reconcile`) vẫn ở `interval_minutes = 1` do lệnh `docker exec psql UPDATE` bị từ chối permission ở S4.
  2. **F2a (Cấu hình YAML mặc định — MỞ [`EV-20261130T173606-5b36`]):** `centralized-data-service/config/config-local.yml:56,63,103` và `cdc-cms-service/config/config-local.yml:41` vẫn trỏ thẳng IP VPN `10.200.186.203:9092/8083` và `10.200.186.201:8081` nếu chạy quên `CFG_PATH=./config/config-local_dev.yml`.
  3. **F5a — SÓT THẬT TRONG S4 (`EV-20261130T173631-7373`):** `cdc-cms-service/internal/api/master/master_registry_handler_connections_probe_sql.go:95,139` (`probeMySQLMasterConnection` & `probeClickHouseMasterConnection`) vẫn chưa đóng `db` rò rỉ khi `gorm.Open` trả lỗi (và chưa chuẩn hóa `readTimeout=5s&writeTimeout=5s` khi probe raw MySQL DSN đã lưu cũ); kèm 2 hàm dư không dùng ở dòng 58 và 74.
  4. **F4b (Chủ đích giữ / sót nhẹ):** `recon_hash.go:78-84` và `recon_tier_a.go:803` (`g.SetLimit(4)` quét 672 window 7 ngày) giữ chủ đích để không timeout bảng lớn; `snapshot_runner_handler.go:473-474` đã có detached `Disconnect(5s)` nhưng chưa đặt default `ConnectTimeout/ServerSelectionTimeout/HeartbeatInterval` trước `ApplyURI`.
- **Rủi ro tồn dư mới phát hiện khi quét mở rộng toàn repo (ngoài danh sách S4):**
  - **R1 (`cmd/sinkworker`, `EV-20261130T173632-4d1c`):** Binary phụ `cmd/sinkworker/main.go:197,209` ngủ cố định `1s`/`250ms` không backoff; `internal/sinkworker/avro_decode.go:25,63-81` chưa có `singleflight`, negative cache, `io.LimitReader`, full `http.Transport`, và `sanitizeAvroSchemaNames`.
  - **R2 (Thấp — on-demand):** `snapshot_runner_pacing.go:251`, `base_handler.go:120` tạo `&http.Client` dùng `http.DefaultTransport` (thiếu `DialContext`/`MaxConnsPerHost`); `prom_client.go:233` gọi `http.DefaultClient` vào local `/metrics`; 2 `setInterval` phụ trên Web (`SchemaChanges.tsx:72`, `SourceToMasterWizard.tsx:109`, chỉ gọi local CMS) chưa chặn `document.hidden`.
