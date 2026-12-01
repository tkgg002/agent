# 09. Tasks Solution — Master Plan v3 Đầy Đủ (Không Cắt Xén) — Refactor `data-hub/cdc-cms-service` (Propose-Only)

> **Workspace:** `refactor-cdc-cms-service-2026-11-25` | **Tier:** `T2` | **Trạng thái:** Propose-Only — Chờ User **`APPROVE P0`**
> **Baseline đo thực tế tại `HEAD 931fe1f` (`recon-heal`, 2026-11-27, working tree sạch):** `317` prod Go files (`44,697 LOC`), `93` test Go files (`14,416 LOC`).
> **Phạm vi thực thi (chốt theo chỉ thị `L8`):**
> - **Track A (`P0 → P5` — Thực thi ngay sau khi duyệt từng pha):** Refactor toàn diện **`cdc-cms-service`** với **0 DDL breaking**, giữ 100% HTTP/NATS/DB contract (`INV-1`, `INV-2`), tái cấu trúc **5 trục ISP dùng DI tường minh (0 `init()` cho Stateful I/O)** cho **4 Source × 4 Master × 3 Transform** hiện hữu, tháo sạch SQL/DDL cứng, xóa sạch vi phạm Hexagonal, tách 6 God-files (`>600 LOC`), hợp nhất 16 `model/*` → `domain/*`, bỏ 5 mutable `Set*` setters và phủ test điểm mù.
> - **Track B (`B1 → B4` — Lộ trình nối tiếp đã chốt ADR, CHƯA implement trong sprint CMS này):** Tiến hóa DB Schema (FK catalog thay `CHECK`, backfill 1 chuẩn `normalized_source_key` 5-khúc, `canonical_target_key` cho BigQuery/ES, `worker_instances` heartbeat TTL 45s) và nâng cấp Data Plane `centralized-data-service` (`direct_poll` chuẩn MVCC + `CaptureReconPolicy`, `GetConnectionSpec`, `masterSinkClients`, `W2`/`W5`). Chi tiết thiết kế tại [04_decisions_track_b_data_plane_and_schema.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/refactor-cdc-cms-service-2026-11-25/04_decisions_track_b_data_plane_and_schema.md).

---

## 1. Bức Tranh Live Baseline (`HEAD 931fe1f`) & 5 Nguyên Tắc Kiến Trúc Cố Định (`L1–L8`)

### 1.1. Bảng Kiểm Kê Hiện Trạng (Đo trực tiếp trên `HEAD 931fe1f`)
| Nhóm chỉ số | Giá trị hiện tại | Bằng chứng vật lý (`file:line` / file list) | Pha xử lý |
| :--- | :---: | :--- | :---: |
| File `if/switch` tên engine/transform ngoài `platform/` | **19** | 8 file Master/Transform + 11 file Source/Capture/Obs (bảng chi tiết ở §4.2 & §4.3) | `P1` → `P2` |
| File SQL filter cứng `sync_engine='debezium'` / `CASE WHEN mc.engine_type` | **3** | `source_object_read_repo_bindings.go:48,167`, `source_object_read_repo_gorm.go:102`, `master_read_repo_gorm.go:34-38` | `P1` → `P2` |
| File Master/Governance DDL cứng hoặc dead DDL | **4** | Dead: `master_repo_gorm.go:640-646`, `master_swap.go:34,55`. Live: `schema_proposal_repo_gorm.go:87-94`, `approval_service.go:85,105` | `P1` |
| Vi phạm import `api → infra` | **33** | 25 file chỉ import `infra/messaging` (`WithMetadata`) + 8 file import trực tiếp `infra/{persistence,http,observability}` | `P3` |
| Vi phạm `gorm.io/gorm` ngoài `infra`/`bootstrap`/`server`/`migrate` | **9 prod** *(+5 `scratch/`)* | 4 file API Probe/Introspect/Creds (`P1–P2`) + 5 file Commands/API/Middleware (`P3`) | `P1` → `P3` |
| Vi phạm `app → infra` & `queries → api/dto` | **5 + 3 = 8** | `transmute_job_control.go`, `run_now.go`, `debezium_connector.go`, `register_registry.go`, `get_metric_health.go`, `get_qa_summary.go`, `list_gaps.go` | `P3` |
| Reverse import `infra → queries` | **12** | `kafka_connect.go` + 11 file `*_read_repo_gorm.go` / `bridge_status_repo_gorm.go` | `P4` |
| Hand-written God-files `>600 LOC` *(trừ `docs/docs.go` 2,280)* | **6** *(+6 Near-God 500–600)* | `source_object_actions_handler.go` (940), `recon_read_repo_gorm.go` (753), `otel.go` (729), `provisioning_orchestrator.go` (724), `nats_monitor_handler.go` (677), `master_repo_gorm.go` (646) | `P4` |
| Song song `internal/model/*` vs `internal/domain/*` | **16 model** | `scheduler` (2), `system` (2), `recon` (4), `governance` (6), `source` (2) | `P4` |
| File persistence nằm phẳng ngoài 7 group | **3** | `transform_job_repo.go`, `transmute_job_repo.go` (584 LOC), `transmute_job_repo_test.go` | `P3` → `P4` |
| Mutable `Set*` setters tại `internal/server/server.go` | **5** | `server.go:207,333,346,355,360` | `P5` |
| Lỗi Concurrency / Shutdown / Hardcoded Config | **3** | `server.go:97-109,491-495` (rò `shadowDB`), `activity_logger.go:47` (goroutine không `WaitGroup`), `nats_monitor_handler.go:42` (`http://localhost:18222`) | `P3` |
| Test packages fail / integration trộn unit trên `go test ./...` | **7** | 3 unit test lệch/lỗi (`nats_monitor_handler_test.go:323`, `master_connection_handler_test.go:232`, `probes/worker_test.go:16,52`) + 5 test chạm PG/NATS live chưa gắn `//go:build integration` | `P0` |

### 1.2. Năm Nguyên Tắc Kiến Trúc Bất Biến (Đã Vá Triệt Để `L1–L8`)
1. **`Shadow = PostgreSQL` là Platform Invariant (`L7`):** Chốt cứng tầng Shadow chạy trên PostgreSQL (bỏ hoàn toàn YAGNI `ShadowMode: "bypass"` / `source_direct`); chỉ chuẩn hóa `Inputs []ShadowInputRef` để hỗ trợ sạch `multi_shadow` (N:1). `bridge_status_repo_gorm.go` đọc Shadow PG nội bộ — hợp lệ, không nằm trong nợ chặn mở rộng.
2. **Tách Pure Spec khỏi DI Runtime Adapter — CẤM `init()` cho Stateful I/O (`L1`):**
   - `internal/platform/{datastore,capture,pipeline,target,capability}` chứa **Pure Specs** (stateless, 0 I/O, khởi tạo bằng constructor) và **Runtime Adapter Interfaces**.
   - Toàn bộ Stateful I/O Adapters (`Prober`, `CatalogBrowser` nhận `natsClient`, `PrereqChecker`, `ConnectArtifactRenderer`, `TargetSchemaEvolver` nhận `ddlPublisher`) được khởi tạo và tiêm dependency tường minh tập trung tại **`internal/server/server_engines.go`** — **0 `init()` toàn cục**.
3. **Ranh giới Secret chặt & chống MITM TLS Downgrade (`L2`):**
   - Tách cứng **`ConnectionSpec`** (lưu DB/wire/log — không plaintext secret) khỏi **`ResolvedCredentials`** (in-memory only, mọi field `json:"-"`, `String() => "[REDACTED]"`).
   - Duy nhất **`ports.SecretResolver`** (`internal/infra/security/secret_resolver.go`) giải mã `SecretRef` hoặc nhận `InlineSecretInput` cho `POST /v1/{sources,master-connections}/test` chưa lưu DB.
   - **`CanonicalNetworkIdentity`** chuẩn hóa lowercase host, sort `Addresses`, default port **VÀ khóa chặt `TLS.Mode`, `TLS.Insecure`, `AuthSource`, `ReplicaSet`** — đổi `sslmode=verify-full` xuống `disable` kèm `__KEEP__` bị từ chối `400` (fail-closed).
4. **Typed Config & 1 Quy tắc Precedence chống Dual-Source-of-Truth (`L3`):**
   - Dùng typed `Network *NetworkEndpoint` + `Extras json.RawMessage` giải mã vào struct riêng từng engine (không thả nổi `map[string]any`).
   - 1 converter duy nhất `EncodeConnectionRow` / `DecodeConnectionRow`: **cột quan hệ (`engine_type`, `host`, `port`, `default_database`, `default_schema`) luôn thắng `options_json`**; ngừng ghi trùng 3 khóa `dsn`/`url`/`uri` và `engine_type` vào `options_json` (`master_connection_options_sync.go:107-115`).
5. **Xử lý triệt để 4 chỗ Master/Governance DDL & 0 DDL Breaking trong Track A (`L4`, `L7`, `L8`):**
   - Xóa 2 chỗ dead code 0 caller production: `DropPhysicalTable` (`master_repo_gorm.go:640-646`) và `MasterSwap` (`master_swap.go:34,55`, production `Swap` đã phát `cdc.cmd.master-swap` tại `master_registry_handler_swap.go:57`).
   - `schema_proposal_repo_gorm.go:87-94`: `case "shadow"` chạy trên `shadowDB`; **`case "master"` chuyển sang phát qua `ports.MasterDDLPublisher` (`cdc.cmd.master-alter-column`)**.
   - `approval_service.go:85,105`: cô lập theo `shadowDB` (Shadow) hoặc `MasterDDLPublisher` (Master); phân biệt local control-plane PG vs remote PG bằng so sánh tường minh `targetConnID == controlPlaneConnID`.
   - Giữ **0 DDL breaking** trong Track A (`P0 → P5`); toàn bộ DB migration tiến hóa (FK catalog, 1 chuẩn `normalized_source_key` 5-khúc, `canonical_target_key`, `worker_instances`) nằm tại ADR Track B (`B1 → B4`).

---

## 2. Cấu Trúc Thư Mục Đích & Bảng Trần Ratchet 8 Chỉ Số (`P0 → P5`)

### 2.1. Cấu Trúc Thư Mục Đích Cho `cdc-cms-service`
```text
cdc-cms-service/
├── internal/
│   ├── arch_test.go                      <-- [P0] AST Engine-Branch + SQL Filter + Layer + LOC + Model Ratchet
│   ├── platform/                         <-- [P1–P2: 5 TRỤC ISP — PURE SPEC + DI RUNTIME ADAPTERS, 0 init()]
│   │   ├── datastore/
│   │   │   ├── spec.go                   (TLSConfig, NetworkEndpoint, ConnectionSpec, ResolvedCredentials, SecretResolver, CanonicalNetworkIdentity, ObjectAddress)
│   │   │   ├── interfaces.go             (Spec, Prober, CatalogBrowser, Bundle, Registry)
│   │   │   ├── row_codec.go              (EncodeConnectionRow / DecodeConnectionRow — 1 precedence duy nhất)
│   │   │   ├── postgresql/               (spec.go, prober.go, browser.go, bundle.go)
│   │   │   ├── mongodb/                  (spec.go, prober.go, browser_nats.go [DI natsClient], bundle.go)
│   │   │   ├── mysql/                    (spec.go, prober.go, browser.go, bundle.go)
│   │   │   ├── clickhouse/               (spec.go, prober.go, bundle.go)
│   │   │   └── sftp/                     (spec.go, prober.go, bundle.go)
│   │   ├── capture/
│   │   │   ├── provider.go               (CaptureSpec, PrereqChecker, ConnectArtifactRenderer, Provider, Registry)
│   │   │   ├── debezium/                 (spec.go, prereq_pg.go, prereq_mysql.go, prereq_mongo.go, connect_renderer.go)
│   │   │   └── sftplazy/                 (spec.go, prereq.go, connect_renderer.go)
│   │   ├── pipeline/
│   │   │   ├── topology.go               (ShadowInputRef, TopologySpec, TopologyValidator: copy_1_to_1 / flatten / multi_shadow)
│   │   │   └── dialect.go                (DialectCatalog per TargetEngine: postgresql / mongodb / mysql / clickhouse)
│   │   ├── target/
│   │   │   └── facets.go                 (TargetProvisioner, TargetSwapper, TargetSchemaEvolver, TargetReconDialect + Registry)
│   │   └── capability/
│   │       └── matrix.go                 (CompatibilityMatrix tĩnh + CapabilitySource seam cho Track B worker_instances)
│   ├── domain/<7 groups>/                <-- [P4] Hội tụ toàn bộ 16 file từ internal/model/* (0 file còn ở internal/model/)
│   ├── app/
│   │   ├── ports/                        <-- [P3–P4] command_bus.go (+WithMetadata), <group>_ports.go, <group>_read_ports.go (≤150 LOC/file)
│   │   ├── commands/<7 groups>/          <-- [P1–P3] 0 gorm.DB, 0 infra import, 0 if/switch engine
│   │   └── queries/<7 groups>/           <-- [P3–P4] 0 api/dto import, 0 infra import
│   ├── infra/
│   │   ├── security/secret_resolver.go   <-- [P1] Triển khai DUY NHẤT datastore.SecretResolver
│   │   ├── persistence/<7 groups>/       <-- [P1–P4] 0 SQL WHERE sync_engine='debezium', 0 SQL CASE WHEN, 0 file phẳng, 0 file >600 LOC
│   │   ├── messaging/  http/  observability/
│   ├── api/<7 groups>/                   <-- [P1–P4] 0 infra import, 0 gorm.DB, 0 file >600 LOC
│   ├── server/                           <-- [P1 & P5] server.go, server_{infra,engines,repos,commands,handlers}.go (0 Set* setters; đóng shadowDB)
│   └── router/                           <-- [P0 & P5] router.go, routes_<7 groups + engines>.go, router_snapshot_test.go
└── Makefile & .gitlab-ci.yml             <-- [P0] make test-unit (-short) vs make test-integration (-tags=integration); enable_test: true
```

### 2.2. Bảng Trần Ratchet Kiến Trúc Xuyên Suốt 6 Pha (Cưỡng Chế Bằng `internal/arch_test.go`)
| # | Chỉ số kiểm soát (`arch_test.go`) | Live `931fe1f` | Sau `P0` | Sau `P1` | Sau `P2` | Sau `P3` | Sau `P4` | Sau `P5` |
| :-: | :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| 1 | File `if/switch` tên engine/transform ngoài `internal/platform/` | 19 | `<=19` | `<=11` | **`0`** | `0` | `0` | `0` |
| 2 | File SQL hardcoded (`sync_engine = 'debezium'` / `CASE WHEN mc.engine_type`) | 3 | `<=3` | `<=2` | **`0`** | `0` | `0` | `0` |
| 3 | File `api → infra` | 33 | `<=33` | `<=33` | `<=33` | **`0`** | `0` | `0` |
| 4 | File prod `gorm.io/gorm` ngoài `infra`/`bootstrap`/`server`/`migrate` | 9 | `<=9` | `<=7` | `<=5` | **`0`** | `0` | `0` |
| 5 | File `app → infra` (5) + `queries → api` (3) | 8 | `<=8` | `<=8` | `<=8` | **`0`** | `0` | `0` |
| 6 | File `infra → queries` | 12 | `<=12` | `<=12` | `<=12` | `<=12` | **`0`** | `0` |
| 7 | File viết tay `>600 LOC` *(trừ `docs/docs.go` & `*_test.go`)* | 6 | `<=6` | `<=6` | `<=6` | `<=6` | **`0`** | `0` |
| 8 | File còn lại trong `internal/model/` / Mutable `Set*` tại `server.go` | 16 / 5 | 16 / 5 | 16 / 5 | 16 / 5 | 16 / 5 | **`0`** / 5 | **`0 / 0`** |

---

## 3. Kế Hoạch Thực Thi Chi Tiết Từng Pha — Ánh Xạ Đầy Đủ Từng File (`P0 → P5`)

### PHA 0 (`P0`) — Safety Net, Green CI, Tách Unit/Integration & Ratchet Guards
**Mục tiêu:** Dựng lưới an toàn tuyệt đối trên nhánh mới `refactor/cms-v3-p0-safety-net` tách từ `HEAD 931fe1f`, đưa `go test ./... -count=1 -short` về xanh 100% mà không đụng DB/NATS thật, khóa 100% route hiện hữu và kích hoạt `arch_test.go`.

| Bước | File cụ thể (`file:line`) | Hành động chi tiết |
| :---: | :--- | :--- |
| P0.1 | Git branch `refactor/cms-v3-p0-safety-net` | Tạo nhánh từ `HEAD 931fe1f` (`recon-heal`), tạo tag restore-point local trước khi sửa. |
| P0.2 | `internal/api/system/nats_monitor_handler_test.go:305-325` | Điều tra & sửa root cause fail tại `TestNATSMonitorHandler_GovernanceEdgeCases_AF04_AF05_AF06` (assertion `core_streams_synced` / `drift_streams_count` lệch sau commit `931fe1f`). |
| P0.3 | `test/internal/api/master_connection_handler_test.go:232` | Cập nhật `TestMasterConnection_Update`: tách rõ 2 case — (a) đổi host kèm password mới trả `200`, (b) đổi host với `__KEEP__`/rỗng bị host-bound guard từ chối `400`. |
| P0.4 | `test/internal/infra/observability/probes/worker_test.go:16,52` | Đồng bộ URL `/api/v1/internal/stats` và status `StatusDown` khớp `probes/worker.go:16,25`. |
| P0.5 | 5 file integration/perf đang chạm live DB/NATS:<br>- `pkgs/natsconn/nats_client_test.go`<br>- `internal/api/system/nats_monitor_handler_test.go:333` (tách sang `nats_monitor_handler_integration_test.go`)<br>- `internal/app/commands/master/create_master_mongo_real_test.go`<br>- `internal/infra/persistence/recon/recon_read_repo_perf_test.go`<br>- `internal/infra/persistence/system/activity_log_daily_flow_perf_test.go` | Gắn `//go:build integration` (hoặc `if testing.Short() { t.Skip(...) }`) và gỡ hardcoded local DSN fallback trong `create_master_mongo_real_test.go:21` (yêu cầu `TEST_SYSTEM_DB_DSN` env) để unit suite chạy song song không bao giờ flaky hoặc ghi bậy vào NATS/PG local. |
| P0.6 | `Makefile:13`, `.gitlab-ci.yml:4`, `cmd/dump/dump.go:16`, `cmd/sync_v2/main.go:15` | `Makefile`: tách `test-unit` (`go test ./... -count=1 -short`) và `test-integration` (`go test -tags=integration ./... -count=1`). `.gitlab-ci.yml`: bật `enable_test: true`. `cmd/dump` & `cmd/sync_v2`: chuyển sang đọc `CMS_DB_DSN` env (hoặc xóa nếu User chốt bỏ). |
| P0.7 | **Mới:** `internal/router/router_snapshot_test.go` | Khởi tạo Fiber app với handler stub, dump toàn bộ `(Method, Path)` đã đăng ký và so khớp với snapshot golden để khóa 100% route (`INV-1`). |
| P0.8 | **Mới:** `internal/arch_test.go` | Triển khai đầy đủ 8 bài test Ratchet (Demo 4 bên dưới) ở ngưỡng trần P0. |

- **Exit Gate P0:** `go build ./... && go vet ./... && go test ./... -count=1 -short` **PASS 100%** (0 chạm NATS/PG thật); `TestRouterSnapshot` & `TestArch*` PASS; 0 hardcoded credentials trong `cmd/`.
- **Rollback P0:** `git revert` commit P0 — không ảnh hưởng runtime production hay DB.

---

### PHA 1 (`P1`) — 5 Trục ISP (DI) Cho Master & Transform + Vá 4 Chỗ DDL/SQL Cứng
**Mục tiêu:** Thiết lập khung 5 trục ISP sạch DI tại `internal/platform/` + `internal/server/server_engines.go`, hợp nhất 3 bản sao Master engine, tách `DialectCatalog` per Target Engine, khóa ranh giới Secret/Precedence, xóa SQL `CASE WHEN`, và vá 4 điểm DDL Master/Governance.

| Bước | File cụ thể (`file:line`) | Hành động chi tiết |
| :---: | :--- | :--- |
| P1.1 | **Mới:** `internal/platform/datastore/{spec,interfaces,row_codec}.go`, `internal/platform/datastore/{postgresql,mongodb,mysql,clickhouse}/` | Hiện thực `ConnectionSpec`, `ResolvedCredentials` (`json:"-"` + `[REDACTED]`), `SecretResolver`, `CanonicalNetworkIdentity` (khóa TLS), `ObjectAddress`, `Spec`/`Prober`/`CatalogBrowser`/`Bundle`/`Registry`, và 1 converter `Encode/DecodeConnectionRow` (precedence cột quan hệ > `options_json`). |
| P1.2 | **Mới:** `internal/platform/pipeline/{topology,dialect}.go`, `internal/platform/target/facets.go`, `internal/platform/capability/matrix.go` | Hiện thực `ShadowInputRef` (`Shadow = PG` invariant, slice cho `multi_shadow`), `TopologyValidator` (`copy_1_to_1`, `flatten`, `multi_shadow`), `DialectCatalog` riêng cho `postgresql`/`mongodb`/`mysql`/`clickhouse`, `TargetProvisioner`/`TargetSwapper` (`SwapMode(targetConnID, controlPlaneConnID)`)/`TargetSchemaEvolver`/`TargetReconDialect`, `CompatibilityMatrix` tĩnh. |
| P1.3 | **Mới:** `internal/infra/security/secret_resolver.go` & `internal/server/server_engines.go` | Triển khai duy nhất `SecretResolver` (giải mã `SecretRef` + hỗ trợ `InlineSecretInput` cho `/test`); lắp ráp DI toàn bộ `PlatformRuntime` tại `server_engines.go` (**0 `init()`**). |
| P1.4 | **Thay thế 3 bản sao Master Engine (6 file):**<br>- `internal/domain/master/connection_dsn.go` (300 LOC)<br>- `internal/api/master/master_registry_handler_connections.go:83,90`<br>- `internal/api/master/master_registry_handler_connections_probe.go` (259 LOC)<br>- `internal/api/master/master_registry_handler_connections_probe_sql.go` (176 LOC)<br>- `internal/infra/persistence/master/master_connection_repo_gorm.go:116-129`<br>- `internal/app/commands/master/update_master_connection.go:108-201` | Gỡ sạch `switch engineType` khỏi 6 file; rút toàn bộ `gorm.Open` / `mongo.Connect` khỏi tầng `api/master` xuống `datastore/<engine>/prober.go`; dùng `CanonicalNetworkIdentity` thay `connection_secret_guard.go` cũ để khóa cả TLS downgrade. |
| P1.5 | **Vá Dual-Source-of-Truth & SQL `CASE WHEN` (2 file):**<br>- `internal/infra/persistence/master/master_connection_options_sync.go:107-115`<br>- `internal/infra/persistence/master/master_read_repo_gorm.go:34-38` | Thay `options_sync` bằng `Encode/DecodeConnectionRow` (ngừng ghi trùng `dsn`/`url`/`uri`/`engine_type` vào `options_json`, chỉ giữ khóa tối thiểu tương thích CDS). Xóa `CASE WHEN lower(COALESCE(mc.engine_type,'')) IN (...)` bằng cột chuẩn + formatter từ `datastore.Spec.FormatDisplayAddress`. |
| P1.6 | **Chuyển Transform & Dialect về `pipeline/` (6 file):**<br>- `internal/api/master/master_registry_handler_create.go:35-42`<br>- `internal/app/commands/master/create_master.go:76-154`<br>- `internal/app/commands/master/update_master_spec.go:76-135`<br>- `pkgs/utils/dbutil/{validate.go,clickhouse_types.go}`<br>- `internal/api/master/master_mapping_rule_handler.go:110,226`<br>- `internal/infra/persistence/governance/provisioning_orchestrator.go:425-463` & `internal/bootstrap/master_connection.go:23,66` | Xóa map literal `validTransformTypes` bản #3; rút toàn bộ nhánh `flatten`/`multi_shadow`/`copy_1_to_1` vào `pipeline.TopologyValidator`; thay global `dbutil.IsValidDataType` & `allowedMasterTransformFns` bằng `DialectCatalog` lookup theo `MasterConnection.Engine`; nâng `ProvisioningOrchestrator` dùng `TargetProvisioner.BuildDefaultAddress` + cho phép truyền `master_connection_code` tùy chọn. |
| P1.7 | **Vá 4 điểm Master/Governance DDL (`L7`):**<br>- `internal/infra/persistence/master/master_repo_gorm.go:640-646` (`DropPhysicalTable`)<br>- `internal/infra/persistence/master/master_swap.go` (`NewMasterSwap`/`SwapAsync`)<br>- `internal/infra/persistence/governance/schema_proposal_repo_gorm.go:87-94`<br>- `internal/infra/persistence/governance/approval_service.go:85,105` | Xóa 2 dead code 0 caller production (`DropPhysicalTable`, `master_swap.go`); đổi `schema_proposal_repo_gorm.go` `case "master"` sang phát lệnh qua `ports.MasterDDLPublisher` (`cdc.cmd.master-alter-column`); cô lập `approval_service.go` chạy Shadow qua `shadowDB` và Master qua `MasterDDLPublisher` (so sánh `targetConnID == controlPlaneConnID` khi xác định local PG). |

- **Exit Gate P1:**
  - Unit tests chứng minh: (1) đổi `sslmode=verify-full` → `disable` với `__KEEP__` trả `400`; (2) `json.Marshal(ResolvedCredentials)` = `{}` và `fmt.Sprint` = `[REDACTED]`; (3) `Encode/DecodeConnectionRow` ưu tiên cột quan hệ > `options_json`; (4) `DialectCatalog` từ chối kiểu PG trên ClickHouse/Mongo; (5) `schema_proposal` `case "master"` gọi `MasterDDLPublisher` thay vì `tx.Exec("ALTER TABLE public...")`.
  - Hạ trần Ratchet trong `arch_test.go`: `engine_branches <= 11`, `hardcoded_sql_filters <= 2`, `non_infra_gorm <= 7`.
- **Rollback P1:** Giữ nguyên 100% HTTP/NATS/DB schema → rollback bằng `git revert` nhánh P1 không mất dữ liệu.

---

### PHA 2 (`P2`) — Trục Source & Capture Provider (DI) + Tháo SQL `WHERE sync_engine='debezium'` + Unified Discovery API
**Mục tiêu:** Đưa toàn bộ nhánh Source/Debezium/SFTP về `internal/platform/capture` & `datastore/sftp`, tháo sạch SQL `WHERE so.sync_engine = 'debezium'`, đưa `engine_branches = 0` và `hardcoded_sql_filters = 0` ngoài `internal/platform/`, đồng thời mở Unified Discovery & Source CRUD/Test API.

| Bước | File cụ thể (`file:line`) | Hành động chi tiết |
| :---: | :--- | :--- |
| P2.1 | **Mới:** `internal/platform/datastore/sftp/`, `internal/platform/capture/{provider,registry}.go`, `capture/debezium/`, `capture/sftplazy/` | Hiện thực `datastore/sftp` (`Spec`, `Prober`) và 2 Capture Providers DI-injected (`debezium`: PG/MySQL/Mongo prereq + Connect renderer; `sftplazy`: DB-first lazy creation + SFTP prereq). |
| P2.2 | **Chuyển 10 file nhánh Source/Connect về `capture` + `datastore`:**<br>- `internal/api/source/system_connectors_credentials.go` (297 LOC)<br>- `internal/api/source/system_connectors_handler.go` (521 LOC)<br>- `internal/app/commands/source/debezium_connector.go` (535 LOC)<br>- `internal/app/commands/source/debezium_connector_secrets.go` (463 LOC)<br>- `internal/infra/http/kafka_connect.go:264-322`<br>- `internal/infra/persistence/source/source_object_v2_sync.go:84,105`<br>- `internal/infra/persistence/source/source_object_v2_sync_helpers.go:119-129`<br>- `internal/bootstrap/registry_mirror.go:115,215-223`<br>- `internal/api/source/registry_handler_register.go:90` & `registry_handler_update.go:86` | Rút `gorm.Open` khỏi `system_connectors_credentials.go` sang `capture/debezium/prereq_*.go` (bổ sung luôn MySQL & SFTP); gom `isSFTP` lazy flow tại `debezium_connector.go:110,456` vào `capture.Provider.ApplyLifecycle`; rút `sanitizeSFTPURI`/`mongoCredRe` khỏi `kafka_connect.go` vào `datastore.Spec.MaskSecretURI`; gỡ toàn bộ `switch` connector class tại `v2_sync*` & `registry_mirror`. |
| P2.3 | **Tháo sạch SQL `WHERE so.sync_engine = 'debezium'` & hardcode Debezium (12 điểm):**<br>- `internal/infra/persistence/source/source_object_read_repo_bindings.go:48,167`<br>- `internal/infra/persistence/source/source_object_read_repo_gorm.go:102`<br>- `internal/api/source/source_object_actions_handler.go:419,435,445`<br>- `internal/infra/persistence/shadow/shadow_automator.go:83`<br>- `internal/infra/messaging/stuck_job_reaper.go:48-50`<br>- `internal/app/commands/recon/recon_async.go:105-114`<br>- `internal/api/recon/reconciliation_handler_tools.go:33,61`<br>- `internal/app/commands/source/debezium_restart.go:21-24`<br>- `internal/api/system/introspection_handler.go` & `introspection_handler_postgres.go`<br>- `internal/api/system/nats_monitor_governance.go:83-86` & `internal/model/source/table_registry.go:17` | Xóa `WHERE so.sync_engine = 'debezium'` (thay bằng optional filter `capture_provider` khi query yêu cầu); gỡ hardcode `SyncEngine: "debezium"` tại `source_object_actions_handler.go`; bỏ default `'debezium'` cứng trong `shadow_automator.go:83` (nhận từ `capture.Spec.ID()`); đọc timeout reaper từ `capture.Registry.JobTimeout(cmdType)`; dời `DebeziumSignalCommand` ra khỏi `commands/recon` về `commands/source`; rút `gorm.Open` khỏi `introspection_handler_postgres.go` sang `datastore/postgresql/browser.go` (giữ route cũ ủy quyền sang `CatalogBrowser`). |
| P2.4 | **Mở rộng API (100% Additive, 0 Breaking):**<br>- `POST /v1/sources/test` (dùng `InlineSecretInput`)<br>- `PUT /v1/sources/:id`, `DELETE /v1/sources/:id`<br>- `POST /v1/introspection/discover`<br>- `GET /v1/engines/capabilities` | Dùng chung `SecretResolver` + `CanonicalNetworkIdentity` + `CatalogBrowser` + `CompatibilityMatrix`; giữ nguyên 100% `/v1/introspection/mongo/*` & `/v1/introspection/postgres/tables`. |

- **Exit Gate P2:**
  - Hạ trần Ratchet trong `arch_test.go`: **`engine_branches = 0`**, **`hardcoded_sql_filters = 0`**, `non_infra_gorm <= 5`.
  - Extensibility unit test: cắm `mock_direct_poll` chạy song song `debezium` trên cùng 1 Source `postgresql` và chứng minh `CompatibilityMatrix` + `source_object_read_repo` đọc được cả 2 với **0 dòng sửa Core**.
  - `TestRouterSnapshot` chứng minh 100% route cũ giữ nguyên; `go test -race ./... -count=1 -short` PASS.

---

### PHA 3 (`P3`) — Hexagonal Layer Purity & Concurrency / Graceful Shutdown Hardening
**Mục tiêu:** Xóa trắng mọi vi phạm hướng phụ thuộc (`api→infra = 0`, `non_infra_gorm = 0`, `app→infra = 0`, `queries→api = 0`), đưa file persistence phẳng về đúng group, và vá triệt để 3 lỗi Concurrency/Shutdown/Hardcoded URL.

| Bước | File cụ thể (`file:line`) | Hành động chi tiết |
| :---: | :--- | :--- |
| P3.1 | `internal/infra/messaging/nats_command_bus.go:62-73` → `internal/app/ports/command_bus.go` (+ 25 handler `api/*`) | Chuyển `WithMetadata` & `CommandMetadata` vào `ports/command_bus.go`; cập nhật import của 25 handler `api/*` (xóa ngay 25/33 lỗi `api→infra`). |
| P3.2 | 8 file `api → infra/*` còn lại:<br>- `api/governance/{provisioning_handler,schema_change_handler}.go`<br>- `api/master/master_transmute_job_handler.go`<br>- `api/source/{registry_handler,source_object_actions_handler,system_connectors_handler}.go`<br>- `api/system/{alerts_handler,system_health_handler}.go` | Định nghĩa port interface tương ứng tại `internal/app/ports/` (ví dụ `ProvisioningService`, `SchemaChangeService`, `TransmuteJobRepo`, `ConnectClient`, `AlertStore`, `HealthSnapshotReader`) và tiêm qua constructor. |
| P3.3 | 5 file prod `non_infra_gorm` còn lại:<br>- `app/commands/master/delete_master_binding.go`<br>- `app/commands/shadow/delete_shadow_binding.go`<br>- `api/recon/reconciliation_handler.go`<br>- `api/scheduler/snapshot_progress_handler.go`<br>- `middleware/audit.go`<br>*(+ 5 file `scratch/*.go`: gắn `//go:build ignore` hoặc tách khỏi module scan)* | Thay `*gorm.DB` trực tiếp bằng repository port trong `internal/app/ports/` (`DeleteMasterBindingTx`, `DeleteShadowBindingTx`, `ReconQueryPort`, `SnapshotProgressPort`, `AuditLogWriter`). |
| P3.4 | 3 file `queries → api/dto` & 5 file `app → infra`:<br>- `queries/governance/get_qa_summary.go`, `queries/recon/list_gaps.go`, `queries/system/get_metric_health.go`<br>- `commands/master/transmute_job_control.go`, `commands/scheduler/run_now.go`, `commands/source/{debezium_connector,register_registry}.go`, `queries/system/get_metric_health.go` | Đưa read-model DTO dùng chung vào `internal/app/queries/<group>` (API map sang response DTO nếu cần); thay mọi import `infra/{persistence,http}` trong `app/` bằng `ports` interfaces. |
| P3.5 | 3 file phẳng: `internal/infra/persistence/{transform_job_repo.go,transmute_job_repo.go,transmute_job_repo_test.go}` | Di chuyển về `internal/infra/persistence/master/` (đúng write-owner bảng `transmute_jobs` / `transform_jobs`) và cập nhật wiring tại `server.go`. |
| P3.6 | 3 lỗi Concurrency / Shutdown / Config:<br>- `internal/server/server.go:97-109,491-495`<br>- `internal/infra/persistence/system/activity_logger.go:47`<br>- `internal/api/system/nats_monitor_handler.go:42` | (1) Lưu `shadowDB *gorm.DB` vào struct `Server` và đóng sạch sau `bgWg.Wait()` trong `Shutdown()` (`L075`).<br>(2) Đổi `ActivityLogger.LogAsync` sang buffered worker channel + `sync.WaitGroup` + `Stop(ctx)` drain trước khi đóng DB (`L075`).<br>(3) Bắt buộc truyền `cfg.NATS.MonitorURL` (xóa fallback cứng `"http://localhost:18222"`, `L078`). |

- **Exit Gate P3:** Ratchet `arch_test.go`: **`api→infra = 0`**, **`non_infra_gorm = 0`**, **`app→infra = 0`**, **`queries→api = 0`**; `go test -race ./... -count=1 -short` PASS 100% (kèm unit test `ActivityLogger.Stop` không panic / không race).

---

### PHA 4 (`P4`) — Tách 6 God-Files (`>600 LOC`) + Tách `ports/repository.go` + Dẹp 12 `infra→queries` + Hợp Nhất 16 `model/*` → `domain/*`
**Mục tiêu:** Đưa toàn bộ file viết tay về `≤400 LOC` (trần cứng `<600 LOC`), xóa tầng `internal/model/` trùng lặp (hội tụ 100% vào `internal/domain/`), và xóa sạch 12 import ngược `infra→queries`.

#### 4.1. Bảng Kế Hoạch Tách Chi Tiết 6 God-Files (`>600 LOC`) + 2 Near-God Sát Ngưỡng
| File hiện tại | LOC live | Tách thành các file đơn trách nhiệm (mỗi file đích `≤400 LOC`) |
| :--- | :---: | :--- |
| `internal/api/source/source_object_actions_handler.go` | **940** | `source_object_actions_handler.go` (constructor + helpers), `source_object_actions_lifecycle.go` (pause/resume/toggle/delete), `source_object_actions_snapshot.go` (trigger snapshot/signal), `source_object_actions_bindings.go` (shadow/master quick actions) |
| `internal/infra/persistence/recon/recon_read_repo_gorm.go` | **753** | `recon_read_repo_gorm.go` (struct + overview/reports), `recon_read_repo_history.go` (table history + capped count), `recon_read_repo_dlq.go` (failed sync logs + DLQ v2 filters & retry scope) |
| `pkgs/observability/otel.go` | **729** | `otel.go` (provider init/shutdown), `otel_http_middleware.go` (Fiber tracing & metrics), `otel_nats_gorm.go` (NATS & GORM instrumentation hooks) |
| `internal/infra/persistence/governance/provisioning_orchestrator.go` | **724** | `provisioning_orchestrator.go` (orchestration flow), `provisioning_shadow_step.go` (Shadow PG binding & table setup), `provisioning_master_step.go` (Master binding via `TargetProvisioner` + compensation) |
| `internal/api/system/nats_monitor_handler.go` | **677** | `nats_monitor_handler.go` (overview + HTTP client), `nats_monitor_streams.go` (stream/consumer CRUD & heal), `nats_monitor_messages.go` (subject filter & message peek) |
| `internal/infra/persistence/master/master_repo_gorm.go` | **646** | `master_repo_gorm.go` (CRUD + lookup), `master_repo_schema_lifecycle.go` (approve/reject/revert/spec update), `master_repo_rules_clone.go` (clone rules + PK resolution + saga compensation) |
| `internal/infra/persistence/master/transmute_job_repo.go` *(Near-God)* | **584** | `transmute_job_repo.go` (CRUD + status query), `transmute_job_lock_tx.go` (advisory lock + pause/resume/cancel state machine) |
| `internal/infra/persistence/system/activity_log_read_repo_gorm.go` *(Near-God)* | **579** | `activity_log_read_repo_gorm.go` (feed/summary), `activity_log_daily_flow_gorm.go` (daily flow aggregation) |

#### 4.2. Tách `ports/repository.go` & Xóa 12 Reverse Imports `infra → queries`
- Tách `internal/app/ports/repository.go` (305 LOC) thành 7 file `internal/app/ports/{source,shadow,master,governance,recon,scheduler,system}_ports.go` (mỗi file `≤150 LOC`).
- Rút 12 Read-Port interfaces + Read-Model structs hiện đang khai báo trong `internal/app/queries/<group>` sang `internal/app/ports/<group>_read_ports.go`, cập nhật 12 file `infra/` (`kafka_connect.go` + 11 `*_read_repo_gorm.go` / `bridge_status_repo_gorm.go`) chỉ import `ports` → **`infra → queries = 0`**.

#### 4.3. Lộ Trình Hợp Nhất 16 File `internal/model/*` → `internal/domain/*` (5 Batch An Toàn)
Giữ nguyên 100% struct field name, JSON tag, GORM tag & `TableName()` để đảm bảo **0 breaking DB/API**:
1. **Batch 1 (`scheduler`, 2 file):** `wizard_session.go`, `worker_schedule.go` → `internal/domain/scheduler/`.
2. **Batch 2 (`system`, 2 file):** `activity_log.go`, `alert.go` → `internal/domain/system/`.
3. **Batch 3 (`recon`, 4 file):** `cdc_event.go`, `failed_sync_log.go` (hợp nhất với `domain/recon/failed_log.go`), `reconciliation_report.go` (hợp nhất với `domain/recon/report.go`), `internal/model/recon_smoke.go` → `internal/domain/recon/`.
4. **Batch 4 (`governance`, 6 file):** `mapping_rule.go`, `pending_field.go`, `qa_audit.go`, `schema_change_log.go`, `schema_proposal.go`, `sensitive_field.go` → `internal/domain/governance/`.
5. **Batch 5 (`source`, 2 file):** `source.go`, `table_registry.go` → `internal/domain/source/` + xóa sạch thư mục `internal/model/`.

- **Exit Gate P4:** Ratchet `arch_test.go`: **`god_files_gt_600 = 0`**, **`infra→queries = 0`**, **`internal/model/ = 0`**, mọi file `ports/` `≤150 LOC`; `go test -race ./... -count=1 -short` PASS 100%.

---

### PHA 5 (`P5`) — Modularize `server.go` / `router.go`, Xóa 5 Mutable `Set*` Setters & Phủ Test Vùng 0%
**Mục tiêu:** Hoàn thiện Composition Root gọn sạch (0 mutable setters), tách Router theo 7+1 nhóm, và phủ unit test cho các gói 0% rủi ro cao.

| Bước | File cụ thể (`file:line`) | Hành động chi tiết |
| :---: | :--- | :--- |
| P5.1 | `internal/server/server.go` (498 LOC) | Tách thành 6 file đơn trách nhiệm: `server.go` (struct + `New` + `Start`/`Shutdown`), `server_infra.go` (DB, `shadowDB`, Redis, NATS, Kafka Connect, OTel), `server_engines.go` (`PlatformRuntime`), `server_repos.go`, `server_commands.go`, `server_handlers.go`. |
| P5.2 | Xóa sạch 5 mutable `Set*` setters:<br>- `server.go:207` (`healthCollector.SetAlertManager`)<br>- `server.go:333` (`Introspection.SetConnectorSecretSources`)<br>- `server.go:346` (`ObjectActions.SetTransformJobRepo`)<br>- `server.go:355` (`runNowTransmuteCmdH.SetTransmuteJobRepo`)<br>- `server.go:360` (`TransmuteJob.SetPublisher`) | Chuyển toàn bộ sang tham số constructor (hoặc `Deps` struct) để loại bỏ trạng thái half-initialized và ngăn data race sau startup. |
| P5.3 | `internal/router/router.go` (446 LOC) | Tách thành `router.go` (middleware + mount) + 8 file `routes_{source,shadow,master,governance,recon,scheduler,system,engines}.go`; kiểm chứng bằng `router_snapshot_test.go` = **0 sai khác route cũ**. |
| P5.4 | Phủ unit test 6 cụm 0% rủi ro cao:<br>- `internal/api/governance/` (5 prod files)<br>- `internal/api/shadow/` (7 prod files)<br>- `internal/infra/persistence/governance/` (7 prod files: `provisioning_orchestrator`, `schema_proposal`, `approval_service`)<br>- `internal/infra/persistence/shadow/` (6 prod files)<br>- `internal/infra/messaging/nats/` (1 prod file)<br>- `pkgs/observability/` (1 prod file → 3 files sau P4) | Viết unit test tập trung money-path, state machine, DDL routing (`MasterDDLPublisher` vs `shadowDB`), lỗi validation, và graceful shutdown. |

- **Exit Gate P5 (Hoàn tất Track A):** Toàn bộ **8 chỉ số Ratchet = 0**; `go build ./... && go vet ./... && go test -race ./... -count=1 -short` PASS 100%; `TestRouterSnapshot` = 0 diff; chạy `runtime_check` kiểm chứng live boot & health check.

---

## 4. Code Demo Đầy Đủ 5 Trục ISP & `internal/arch_test.go` Chạy Được Ngay (Vá Sạch `L1–L7`)

### Demo 1 (`L2`, `L3`) — Trục 1 `datastore`: `ConnectionSpec`, `ResolvedCredentials`, TLS-Locked `CanonicalNetworkIdentity` & Single-Precedence `RowCodec` (`internal/platform/datastore/`)
```go
package datastore

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
)

type TLSConfig struct {
	Mode     string `json:"mode,omitempty"`     // disable | require | verify-ca | verify-full
	Insecure bool   `json:"insecure,omitempty"` // true = skip cert verify
}

type NetworkEndpoint struct {
	Host       string    `json:"host,omitempty"`
	Port       int       `json:"port,omitempty"`
	Addresses  []string  `json:"addresses,omitempty"`
	Database   string    `json:"database,omitempty"`
	Schema     string    `json:"schema,omitempty"`
	AuthSource string    `json:"auth_source,omitempty"`
	ReplicaSet string    `json:"replica_set,omitempty"`
	TLS        TLSConfig `json:"tls,omitempty"`
}

// ConnectionSpec an toàn để lưu DB, truyền DTO/NATS, và ghi log — TUYỆT ĐỐI KHÔNG chứa plaintext secret.
type ConnectionSpec struct {
	ID        int64            `json:"id,omitempty"`
	Code      string           `json:"connection_code"`
	Engine    string           `json:"engine_type"`
	Role      string           `json:"role_type"`
	Network   *NetworkEndpoint `json:"network,omitempty"`
	Extras    json.RawMessage  `json:"extras,omitempty"` // unmarshal vào typed struct riêng của từng engine
	SecretRef string           `json:"secret_ref,omitempty"`
}

// ResolvedCredentials CHỈ tồn tại trong memory ở call-frame Probe/Browse/CheckPrereqs.
type ResolvedCredentials struct {
	Username           string `json:"-"`
	Password           string `json:"-"`
	Token              string `json:"-"`
	ServiceAccountJSON []byte `json:"-"`
}

func (ResolvedCredentials) String() string { return "[REDACTED]" }

type InlineSecretInput struct {
	Username string `json:"-"`
	Password string `json:"-"`
	Token    string `json:"-"`
}

type SecretResolver interface {
	Resolve(ctx context.Context, spec ConnectionSpec, inline *InlineSecretInput) (ResolvedCredentials, error)
}

type ObjectAddress struct {
	Engine    string          `json:"engine"`
	Namespace string          `json:"namespace,omitempty"` // PG schema / Mongo db / MySQL db / BQ dataset
	Name      string          `json:"name"`                // table / collection / index
	Raw       json.RawMessage `json:"raw,omitempty"`       // typed locator bổ sung (vd BigQuery project_id)
}

// Pure Spec (Stateless, 0 I/O)
type Spec interface {
	Engine() string
	Aliases() []string
	DefaultPort() int
	ValidateSpec(spec ConnectionSpec) error
	EndpointIdentity(spec ConnectionSpec) string
	FormatDisplayAddress(addr ObjectAddress) string
	CanonicalTargetKey(addr ObjectAddress) (string, error)
	MaskSecretURI(raw string) string
}

// DI Runtime Adapters (Stateful I/O — tiêm qua constructor trong server_engines.go, 0 init())
type Prober interface {
	Probe(ctx context.Context, spec ConnectionSpec, creds ResolvedCredentials) error
}

type CatalogBrowser interface {
	Browse(ctx context.Context, spec ConnectionSpec, creds ResolvedCredentials, parent string) ([]ObjectAddress, error)
}

type Bundle struct {
	Spec    Spec
	Prober  Prober
	Browser CatalogBrowser // optional (nil nếu engine chưa hỗ trợ browse)
}

// CanonicalNetworkIdentity khóa cả host/port/addresses (đã sort) LẪN TLS params chống MITM downgrade.
func CanonicalNetworkIdentity(engine string, net *NetworkEndpoint, defaultPort int) string {
	if net == nil {
		return strings.ToLower(strings.TrimSpace(engine))
	}
	addrs := make([]string, 0, len(net.Addresses)+1)
	if h := strings.ToLower(strings.TrimSpace(net.Host)); h != "" {
		p := net.Port
		if p <= 0 {
			p = defaultPort
		}
		addrs = append(addrs, fmt.Sprintf("%s:%d", h, p))
	}
	for _, a := range net.Addresses {
		if norm := strings.ToLower(strings.TrimSpace(a)); norm != "" {
			addrs = append(addrs, norm)
		}
	}
	sort.Strings(addrs)
	tlsMode := strings.ToLower(strings.TrimSpace(net.TLS.Mode))
	if tlsMode == "" {
		tlsMode = "disable"
	}
	return fmt.Sprintf("%s|addrs=%s|db=%s|tls=%s|insecure=%t|auth=%s|rs=%s",
		strings.ToLower(strings.TrimSpace(engine)),
		strings.Join(addrs, ","),
		strings.TrimSpace(net.Database),
		tlsMode,
		net.TLS.Insecure,
		strings.TrimSpace(net.AuthSource),
		strings.TrimSpace(net.ReplicaSet),
	)
}

// ConnectionRow đại diện bản ghi DB cdc_system.connection_registry (0 DDL breaking).
// Precedence duy nhất: cột quan hệ (EngineType/Host/Port/DefaultDatabase/DefaultSchema) LUÔN THẮNG options_json;
// ngừng ghi trùng dsn/url/uri/engine_type vào options_json.
type ConnectionRow struct {
	ID              int64
	Code            string
	EngineType      string
	RoleType        string
	Host            string
	Port            int
	DefaultDatabase string
	DefaultSchema   string
	OptionsJSON     []byte
	SecretRef       string
}

func DecodeConnectionRow(row ConnectionRow) ConnectionSpec {
	opts := map[string]any{}
	_ = json.Unmarshal(row.OptionsJSON, &opts)
	pickStr := func(col string, key string) string {
		if s := strings.TrimSpace(col); s != "" {
			return s
		}
		if v, ok := opts[key].(string); ok {
			return strings.TrimSpace(v)
		}
		return ""
	}
	tlsMode, _ := opts["sslmode"].(string)
	tlsInsecure, _ := opts["tls_insecure"].(bool)
	authSource, _ := opts["auth_source"].(string)
	replicaSet, _ := opts["replica_set"].(string)
	return ConnectionSpec{
		ID:        row.ID,
		Code:      row.Code,
		Engine:    strings.ToLower(pickStr(row.EngineType, "engine_type")),
		Role:      strings.ToLower(strings.TrimSpace(row.RoleType)),
		SecretRef: row.SecretRef,
		Network: &NetworkEndpoint{
			Host:       pickStr(row.Host, "host"),
			Port:       row.Port,
			Database:   pickStr(row.DefaultDatabase, "database"),
			Schema:     pickStr(row.DefaultSchema, "schema"),
			AuthSource: strings.TrimSpace(authSource),
			ReplicaSet: strings.TrimSpace(replicaSet),
			TLS:        TLSConfig{Mode: strings.TrimSpace(tlsMode), Insecure: tlsInsecure},
		},
	}
}
```

### Demo 2 (`L1`) — Trục 2 `capture` + Composition Root DI Tường Minh (`internal/server/server_engines.go` — 0 `init()`)
```go
package server

import (
	"context"
	"net/http"
	"time"

	"cdc-cms-service/internal/app/ports"
	"cdc-cms-service/internal/platform/capability"
	"cdc-cms-service/internal/platform/capture"
	capdeb "cdc-cms-service/internal/platform/capture/debezium"
	capsftp "cdc-cms-service/internal/platform/capture/sftplazy"
	"cdc-cms-service/internal/platform/datastore"
	dsch "cdc-cms-service/internal/platform/datastore/clickhouse"
	dsmongo "cdc-cms-service/internal/platform/datastore/mongodb"
	dsmysql "cdc-cms-service/internal/platform/datastore/mysql"
	dspg "cdc-cms-service/internal/platform/datastore/postgresql"
	dssftp "cdc-cms-service/internal/platform/datastore/sftp"
	"cdc-cms-service/internal/platform/pipeline"
	"cdc-cms-service/internal/platform/target"
	"cdc-cms-service/pkgs/natsconn"
	"go.uber.org/zap"
)

// Trích yếu interface trục 2 (internal/platform/capture/provider.go):
// type CaptureSpec interface { ID() string; SupportedStores() []string; JobTimeout(cmdType string) time.Duration }
// type PrereqChecker interface { CheckPrereqs(ctx context.Context, spec datastore.ConnectionSpec, creds datastore.ResolvedCredentials, cfg map[string]string) error }
// type ConnectArtifactRenderer interface { MatchesConnectorClass(cls string) bool; RenderDefaults(name string, cfg map[string]string, signalBootstrap, signalTopic string) }

var _ = context.Background
var _ = time.Second

type PlatformRuntime struct {
	Stores        *datastore.Registry
	Captures      *capture.Registry
	Topologies    *pipeline.TopologyRegistry
	Dialects      *pipeline.DialectRegistry
	Targets       *target.Registry
	Matrix        *capability.CompatibilityMatrix
	SecretRes     datastore.SecretResolver
	ControlConnID int64
}

func wirePlatformRuntime(
	natsClient *natsconn.NatsClient,
	httpClient *http.Client,
	secretRes datastore.SecretResolver,
	ddlPub ports.MasterDDLPublisher,
	controlPlaneConnID int64,
	logger *zap.Logger,
) *PlatformRuntime {
	stores := datastore.NewRegistry(
		dspg.NewBundle(logger),
		dsmongo.NewBundle(natsClient, logger), // Mongo CatalogBrowser nhận natsClient qua DI!
		dsmysql.NewBundle(logger),
		dsch.NewBundle(logger),
		dssftp.NewBundle(logger),
	)
	captures := capture.NewRegistry(
		capdeb.NewProvider(stores, logger),
		capsftp.NewProvider(stores, logger),
	)
	topologies := pipeline.NewDefaultTopologyRegistry()
	dialects := pipeline.NewDefaultDialectRegistry()
	targets := target.NewDefaultRegistry(ddlPub, controlPlaneConnID, logger)
	matrix := capability.NewStaticMatrix(stores, captures, topologies, dialects, targets)

	_ = httpClient
	return &PlatformRuntime{
		Stores:        stores,
		Captures:      captures,
		Topologies:    topologies,
		Dialects:      dialects,
		Targets:       targets,
		Matrix:        matrix,
		SecretRes:     secretRes,
		ControlConnID: controlPlaneConnID,
	}
}
```

### Demo 3 (`L7`) — Trục 3 `pipeline`, Trục 4 `target` & Trục 5 `capability`
```go
package pipeline

import "context"

// ShadowInputRef chốt cứng Shadow = PostgreSQL là platform invariant của v3 (bỏ YAGNI bypass/source_direct),
// đồng thời hỗ trợ sạch multi_shadow (N:1) bằng slice thay vì 1 ShadowBindingID đơn.
type ShadowInputRef struct {
	ShadowBindingID int64  `json:"shadow_binding_id"`
	ShadowSchema    string `json:"shadow_schema"`
	ShadowTable     string `json:"shadow_table"`
	Role            string `json:"role"` // "primary" | "secondary"
}

type TopologySpec struct {
	Kind   string           `json:"kind"` // "copy_1_to_1" | "flatten" | "multi_shadow"
	Inputs []ShadowInputRef `json:"inputs"`
	Params []byte           `json:"params,omitempty"`
}

type TopologyValidator interface {
	Kind() string
	ValidateAndEnrich(spec TopologySpec) ([]byte, error)
}

// DialectCatalog scope hoàn toàn theo TargetEngine (thay thế global dbutil.IsValidDataType & allowedMasterTransformFns).
type DialectCatalog interface {
	TargetEngine() string
	ValidateDataType(rawType string) error
	NormalizeDataType(rawType string) string
	AllowedTransformFns() []string
}

// Trích yếu trục 4 (internal/platform/target/facets.go):
// TargetSwapper phân biệt local control-plane PG vs remote PG bằng so sánh tường minh targetConnID == controlPlaneConnID.
type SwapMode string

const (
	SwapModeWorkerRPC SwapMode = "worker_rpc" // Mặc định cho mọi đích (kể cả remote PG & production Swap hiện hành)
)

type TargetSchemaEvolver interface {
	AlterColumn(ctx context.Context, masterBindingID int64, column, dataType string) error
	DropColumn(ctx context.Context, masterBindingID int64, column string) error
	DropTarget(ctx context.Context, masterBindingID int64) error
}

// Trích yếu trục 5 (internal/platform/capability/matrix.go):
// Sẵn cổng CapabilitySource để Track B (B2) cắm DB cdc_system.worker_instances mà không sửa API/Core.
type CapabilitySource interface {
	ActiveWorkerEngines(ctx context.Context, poolRole string) (engines []string, rolling bool, online bool, err error)
}
```

### Demo 4 (`P0`) — `internal/arch_test.go` Chạy Được Ngay (AST `if/switch` + SQL Hardcoded Filter + Layer + LOC Ratchet)
```go
package internal_test

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

var engineLiterals = map[string]bool{
	"mongodb": true, "postgresql": true, "postgres": true,
	"mysql": true, "mariadb": true, "clickhouse": true,
	"sftp": true, "debezium": true,
	"copy_1_to_1": true, "flatten": true, "multi_shadow": true,
}

func TestArch_NoEngineBranchesOutsidePlatform(t *testing.T) {
	// Ratchet ceiling: P0=19 -> P1<=11 -> P2=0
	const maxEngineBranchFiles = 19
	var offending []string
	fset := token.NewFileSet()
	err := filepath.WalkDir(".", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		norm := filepath.ToSlash(path)
		if strings.HasPrefix(norm, "platform/") {
			return nil
		}
		file, parseErr := parser.ParseFile(fset, path, nil, 0)
		if parseErr != nil {
			return parseErr
		}
		found := false
		ast.Inspect(file, func(n ast.Node) bool {
			if found {
				return false
			}
			switch stmt := n.(type) {
			case *ast.CaseClause:
				for _, expr := range stmt.List {
					if hasEngineLiteral(expr) {
						found = true
						return false
					}
				}
			case *ast.IfStmt:
				if hasEngineLiteral(stmt.Cond) {
					found = true
					return false
				}
			}
			return true
		})
		if found {
			offending = append(offending, norm)
		}
		return nil
	})
	if err != nil {
		t.Fatalf("walk failed: %v", err)
	}
	if len(offending) > maxEngineBranchFiles {
		t.Fatalf("engine branch files=%d exceeds ceiling %d: %v", len(offending), maxEngineBranchFiles, offending)
	}
}

func hasEngineLiteral(node ast.Node) bool {
	hit := false
	ast.Inspect(node, func(n ast.Node) bool {
		if bl, ok := n.(*ast.BasicLit); ok && bl.Kind == token.STRING {
			val := strings.ToLower(strings.Trim(bl.Value, `"` + "`"))
			if engineLiterals[val] {
				hit = true
				return false
			}
		}
		return true
	})
	return hit
}

func TestArch_NoHardcodedEngineSQLFilters(t *testing.T) {
	// Ratchet ceiling: P0=3 -> P1<=2 -> P2=0
	const maxHardcodedSQLFiles = 3
	forbidden := []string{
		"sync_engine = 'debezium'",
		"COALESCE(mc.engine_type, '')",
	}
	var offending []string
	err := filepath.WalkDir("infra/persistence", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		raw, readErr := os.ReadFile(path)
		if readErr != nil {
			return readErr
		}
		src := string(raw)
		for _, pat := range forbidden {
			if strings.Contains(src, pat) {
				offending = append(offending, filepath.ToSlash(path))
				break
			}
		}
		return nil
	})
	if err != nil {
		t.Fatalf("walk failed: %v", err)
	}
	if len(offending) > maxHardcodedSQLFiles {
		t.Fatalf("hardcoded SQL filter files=%d exceeds ceiling %d: %v", len(offending), maxHardcodedSQLFiles, offending)
	}
}
```

---

## 5. Lộ Trình Nối Tiếp Track B (`B1 → B4`: DB Schema Evolution & `centralized-data-service` Data Plane)

*(Đã chốt đầy đủ thiết kế kỹ thuật tại [04_decisions_track_b_data_plane_and_schema.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/refactor-cdc-cms-service-2026-11-25/04_decisions_track_b_data_plane_and_schema.md); **KHÔNG trộn vào sprint Track A `P0 → P5`** để giữ 0 DDL breaking và tránh regression production; chỉ kích hoạt khi có ticket nghiệp vụ mở engine/capture mới.)*

| Pha Track B | Repo & Trọng tâm | Nội dung kỹ thuật đã chốt (vá sạch `L3–L6`) | Điều kiện kích hoạt |
| :---: | :--- | :--- | :--- |
| **B1** | DB Migrations (`cdc_system.*`) | Thay 4 `CHECK` cứng bằng 3 bảng danh mục FK (`engine_catalog`, `capture_provider_catalog`, `transform_type_catalog`); 1 migration atomic backfill **100% `normalized_source_key` về 1 chuẩn 5-khúc** + cột `capture_provider`; thêm `target_locator_json` + `canonical_target_key` với `UNIQUE (master_connection_id, canonical_target_key)` (giải quyết BigQuery multi-project & ES multi-index/alias). | Sau khi `P2` xong & có ticket mở engine mới |
| **B2** | DB + CDS + CMS Capabilities | Tạo bảng `cdc_system.worker_instances` (worker upsert heartbeat 15s, TTL sống 45s); CMS cắm `DBCapabilitySource` vào `CompatibilityMatrix` tính **giao (intersection)** các pod đang sống theo `pool_role` (an toàn rolling upgrade, thay hoàn toàn NATS RPC). | Song hành hoặc trước `B3`/`B4` |
| **B3** | CDS + CMS (`postgresql` + `direct_poll`) | CDS thêm `DirectPollPGDriver` dùng **composite keyset `(cursor_col, pk_col) > ($1, $2)`** + **MVCC `safety_lag` + overlap window** (hoặc `xid8` PG13+) + `CaptureReconPolicy` (`append_only` / `soft_delete_column` / `periodic_pk_antijoin`) cho giới hạn hard `DELETE`. CMS chỉ thêm 1 package `internal/platform/capture/directpoll` và đăng ký tại `server_engines.go` (**0 sửa Core**). | Khi có ticket nghiệp vụ bật `direct_poll` |
| **B4** | CDS + CMS (`bigquery` / `elasticsearch`) | CDS nâng `GetConnectionSpec` + `SecretResolver`, bổ sung `masterSinkClients map[string]io.Closer`, `W2` (`MasterSinkDriver`/`MasterDDLDriver`) & `W5` (`ReconDestDriver`/`MasterOCCChecker`), payload NATS thêm field `omitempty` backward-compatible. CMS chỉ thêm 1 package `internal/platform/datastore/{bigquery,elasticsearch}` và đăng ký tại `server_engines.go` (**0 sửa Core**). | Khi có ticket nghiệp vụ bật BigQuery / ES |

---

## 6. Quản Trị Rủi Ro, Kỷ Luật Branching & Chiến Lược Rollback

| Rủi ro | Biện pháp phòng ngừa bắt buộc | Cơ chế Rollback |
| :--- | :--- | :--- |
| **Vỡ HTTP/NATS contract (`INV-1`)** | `router_snapshot_test.go` (P0) khóa 100% `(Method, Path)`; giữ nguyên toàn bộ JSON tag/field cũ và NATS subject (`cdc.cmd.*`, `cdc.job.result`, `cdc.activity.log`). | `git revert` từng commit/pha; 0 thay đổi wire contract. |
| **Hỏng giải mã Secret / MITM TLS downgrade (`L2`)** | Duy nhất `SecretResolver` giải mã; `ResolvedCredentials` gắn `json:"-"` + `[REDACTED]`; `CanonicalNetworkIdentity` khóa cả `TLS.Mode`/`TLS.Insecure`; unit test bắt buộc ngay P1. | `git revert` commit P1; DB không đổi format secret. |
| **Dual-Source-of-Truth drift trên `connection_registry` (`L3`)** | 1 converter `Encode/DecodeConnectionRow` (cột quan hệ thắng `options_json`); giữ các key tối thiểu CDS đang đọc (`username`/`password`/`sslmode` theo `metadata_registry_dsn.go:79-97`) trong toàn bộ Track A. | 0 DDL thay đổi ở Track A → rollback sạch bằng code. |
| **Regression do test chạy chạm DB/NATS thật** | Tách cứng `//go:build integration` ở P0; CI chạy `go test -race ./... -count=1 -short` trên từng commit. | Phát hiện ngay trước khi merge nhánh pha. |
| **Xung đột nhánh đang phát triển (`recon-heal`)** | Mỗi pha tạo 1 nhánh nhỏ từ `HEAD 931fe1f` (`refactor/cms-v3-p0..p5`), tạo local git restore-point sau từng bước (KHÔNG `git push`). | Quay về tag restore-point local chỉ trong 1 lệnh. |

---

## 7. Điểm Chốt Để Bắt Đầu Thực Thi (`APPROVE P0`)
1. Anh **`APPROVE P0`** để em tạo nhánh `refactor/cms-v3-p0-safety-net` từ `HEAD 931fe1f` (`recon-heal`) và triển khai đầy đủ **Pha 0 (`P0.1 → P0.8`)** chứ ạ?
2. Riêng 2 file `cmd/dump/dump.go` và `cmd/sync_v2/main.go` trong P0.6: anh muốn em **chuyển sang đọc biến môi trường `CMS_DB_DSN`** hay **xóa hẳn** ạ?

