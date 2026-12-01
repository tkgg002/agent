# 08. Tasks — Kế hoạch Refactor `data-hub/cdc-cms-service`

## Task T1 — S2 Investigate: Audit Kiến trúc, Layer Boundaries, God-Files, Concurrency & Hygiene
- **Mô tả & Context:** Khảo sát toàn diện `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service` đối chiếu với kiến trúc chuẩn tại `/Users/trainguyen/Documents/work/agent/memory/global/project/data-hub/system_overview_and_design_pattern.md` và `.agent-project.json`.
- **Phạm vi kiểm tra:**
  1. Thống kê LOC, God-files (`>600 LOC`) & Near-God (`400–600 LOC`).
  2. Quét import graph toàn repo để phát hiện vi phạm hướng phụ thuộc Hexagonal/CQRS (`api` gọi thẳng `infra`/`gorm`, `domain` import `infra`/`gorm`, `app` import `api`/`infra`, vòng phụ thuộc ngầm).
  3. Kiểm tra trùng lặp tầng `internal/model/*` vs `internal/domain/*`, `internal/infra/persistence` file nằm ngoài nhóm chức năng, `internal/api/dto` vs handler local structs.
  4. Kiểm tra Composition Root (`cmd/server/main.go`, `internal/bootstrap/`, `internal/server/server.go`, `internal/router/router.go`) và quản lý lifecycle/graceful shutdown goroutines (`L075`, `L072`, `L078`).
  5. Kiểm tra bảo mật / money-path (`password`, `sensitive_fields`, `pending_fields`, `options_json`, `L077`) và SQL/GORM safety.
  6. Kiểm tra test baseline (`go build ./...`, `go vet ./...`, `go test ./... -count=1`), test split (`test/internal/...` vs co-located `*_test.go`), và repo hygiene (binary `main`/`server` >60MB, `scratch/`, `cmd/dump`, `cmd/sync_v2`, dirty git state).
- **DoD:** Có danh sách phát hiện `F1..Fn` gắn `file:line` và số liệu thực tế; phân biệt rõ `VERIFIED` vs `HYPOTHESIS`.

## Task T2 — S2.5 Pre-Plan Critique (DG0)
- **Mô tả:** Phản biện ngược giả định "đập đi refactor nguyên repo `cdc-cms-service`" dựa trên thực tế kiến trúc hiện tại (đã có khung Hexagonal + CQRS + 7 functional groups, đang chạy live production, có 16 file đang sửa dở `dlq_v2`). Chạy `laya_gate.py run --stage dg0`.
- **DoD:** `DG0` đạt `PASS`, các phản biện được ghi nhận trước khi chốt giải pháp.

## Task T3 — S3 Solution v3-Full & ADR Track B (`09_tasks_solution_refactor_cdc_cms.md` + `04_decisions_track_b_data_plane_and_schema.md`) + DG1/DG2
- **Mô tả:** Cập nhật đầy đủ `10_gap_analysis_refactor_cdc_cms.md` và hoàn thiện **Master Plan v3 Đầy Đủ (Không cắt xén)** tại `09_tasks_solution_refactor_cdc_cms.md` đối chiếu live tại `HEAD 931fe1f` (317 prod Go / 44,697 LOC, 93 test Go / 14,416 LOC), vá sạch 8 lỗ hổng `L1–L8`, ánh xạ từng file cho toàn bộ **Track A (`P0 → P5`, chỉ `cdc-cms-service`, 0 DDL breaking)** và gắn liền lộ trình nối tiếp **Track B (`B1 → B4`, ADR đã chốt tại `04_decisions_track_b_data_plane_and_schema.md`)**.
- **Kiểm định:** Chạy `laya_gate.py run --stage dg1` (gộp `S-*` + `D-*`), cập nhật `05_progress` & `audit_report`, chạy `verify_governance.py`.
- **DoD:** Toàn bộ bộ tài liệu `01`, `04`, `05`, `08`, `09`, `10`, `audit_report` đầy đủ chi tiết từng file/interface/ratchet, `DG1+DG2` `PASS`, `verify_governance.py` `PASSED 🟢`, trình bày kế hoạch đầy đủ + Code Demo trực tiếp trên chat và DỪNG chờ User `APPROVE P0`.

---

## BACKLOG THỰC THI TRACK A — `cdc-cms-service` (0 DDL Breaking, Chỉ Chạy Sau User `APPROVE` Từng Pha)

### Task P0 — Safety Net, Green CI, Tách Unit/Integration & Ratchet Guards
- **Context (`file:line` trên `HEAD 931fe1f`):**
  - Nhánh `recon-heal` tại `HEAD 931fe1f` (working tree sạch) → tạo nhánh `refactor/cms-v3-p0-safety-net`.
  - 3 unit test đang fail thực tế: `internal/api/system/nats_monitor_handler_test.go:323-324` (`TestNATSMonitorHandler_GovernanceEdgeCases_AF04_AF05_AF06`), `test/internal/api/master_connection_handler_test.go:232` (`TestMasterConnection_Update`), `test/internal/infra/observability/probes/worker_test.go:16,52` (`TestWorker_OK`, `TestWorker_TransportError`).
  - 5 integration/perf test đang chạm PG/NATS live không gắn build tag: `pkgs/natsconn/nats_client_test.go`, `internal/api/system/nats_monitor_handler_test.go:333`, `internal/app/commands/master/create_master_mongo_real_test.go:18-66`, `internal/infra/persistence/recon/recon_read_repo_perf_test.go`, `internal/infra/persistence/system/activity_log_daily_flow_perf_test.go`.
  - CI & Hygiene: `Makefile:13` (hiện chỉ chạy `./test/...`, bỏ sót 50+ co-located test), `.gitlab-ci.yml:4` (`enable_test: false`), `cmd/dump/dump.go:16` & `cmd/sync_v2/main.go:15` (hardcoded local DSN).
- **Lệnh kiểm chứng:** `go build ./...`, `go vet ./...`, `go test ./... -count=1 -short`, `go test ./internal -run 'TestArch|TestNoHardcoded' -v`, `go test ./internal/router -run TestRouterSnapshot -v`.
- **DoD:** 100% unit test (`go test ./... -count=1 -short`) PASS không chạm DB/NATS thật; tách rõ `make test-unit` vs `make test-integration`; bật CI `enable_test: true`; không còn hardcoded DSN trong `cmd/`; `router_snapshot_test.go` khóa 100% route hiện hành; `internal/arch_test.go` khóa đủ 8 chỉ số Ratchet ở ngưỡng baseline P0.

### Task P1 — 5 Trục ISP (DI) cho Master & Transform + Vá DDL/SQL Cứng
- **Context (`file:line`):**
  - Tạo mới 5 trục Pure Spec + DI Adapter tại `internal/platform/{datastore,pipeline,target,capability}`, `internal/infra/security/secret_resolver.go`, `internal/server/server_engines.go` (**0 `init()` cho Stateful I/O**).
  - Xóa 3 bản sao Master engine & các nhánh cứng (18 file): `internal/domain/master/connection_dsn.go` (300 LOC), `internal/api/master/master_registry_handler_connections.go:83,90`, `master_registry_handler_connections_probe.go` (259 LOC), `master_registry_handler_connections_probe_sql.go` (176 LOC), `internal/infra/persistence/master/master_connection_repo_gorm.go:116-129`, `master_connection_options_sync.go:107-115` (1 converter `Encode/DecodeConnectionRow` precedence cột quan hệ > `options_json`), `master_read_repo_gorm.go:34-38` (xóa SQL `CASE WHEN`), `master_registry_handler_create.go:35-42`, `create_master.go:76-154`, `update_master_connection.go:108-201`, `update_master_spec.go:76-135`, `pkgs/utils/dbutil/{validate,clickhouse_types}.go`, `master_mapping_rule_handler.go:110,226`, `provisioning_orchestrator.go:425-463`, `bootstrap/master_connection.go:23,66`.
  - Vá 4 chỗ Master/Governance DDL (`L7`): xóa dead code `DropPhysicalTable` (`master_repo_gorm.go:640-646`) & `MasterSwap` (`master_swap.go`); chuyển `schema_proposal_repo_gorm.go:87-94` (`case "master"`) sang `ports.MasterDDLPublisher`; cô lập `approval_service.go:85,105` theo `shadowDB` / `MasterDDLPublisher` & `targetConnID == controlPlaneConnID`.
- **Lệnh kiểm chứng:** `go test ./internal/platform/... ./internal/infra/security/... ./internal/api/master/... ./internal/app/commands/master/... ./internal/infra/persistence/master/... -v -race` + `go test ./internal -run TestArch`.
- **DoD:** Unit test chứng minh (1) đổi `sslmode=verify-full` → `disable` với `__KEEP__` bị reject 400; (2) `json.Marshal(ResolvedCredentials)` = `{}` và `fmt.Sprint` = `[REDACTED]`; (3) `Encode/DecodeConnectionRow` tuân thủ cột quan hệ > `options_json`; (4) `DialectCatalog` từ chối kiểu PG trên ClickHouse/Mongo; (5) Ratchet SQL `CASE WHEN` = 0, Master/Transform `if/switch` = 0 (`engine_branches <= 11`), `non_infra_gorm <= 7`.

### Task P2 — Trục Source & Capture Provider (DI) + Tháo SQL `WHERE sync_engine='debezium'` + Unified Discovery API
- **Context (`file:line`):**
  - Tạo mới `internal/platform/capture/{provider,registry}.go`, `capture/debezium/`, `capture/sftplazy/`, `datastore/sftp/`.
  - Chuyển toàn bộ 10 file nhánh Source/Connect vào `capture` + `datastore`: `system_connectors_credentials.go` (297 LOC — rút `gorm.Open` khỏi API, bổ sung MySQL/SFTP), `system_connectors_handler.go` (521 LOC), `debezium_connector.go` (535 LOC), `debezium_connector_secrets.go` (463 LOC), `kafka_connect.go` (323 LOC), `source_object_v2_sync.go` (349 LOC), `source_object_v2_sync_helpers.go` (193 LOC), `registry_mirror.go` (260 LOC), `registry_handler_register.go:90`, `registry_handler_update.go:86`.
  - Xóa sạch 12 điểm SQL/hardcode Debezium/PG: `source_object_read_repo_bindings.go:48,167` & `source_object_read_repo_gorm.go:102` (xóa `WHERE so.sync_engine = 'debezium'`), `source_object_actions_handler.go:419,435,445`, `shadow_automator.go:83`, `stuck_job_reaper.go:48-50`, `recon_async.go:105-114` (dời `DebeziumSignalCommand` về `commands/source`), `reconciliation_handler_tools.go`, `debezium_restart.go`, `introspection_handler.go`, `introspection_handler_postgres.go` (rút `gorm.Open` khỏi API), `nats_monitor_governance.go:83-86`, `table_registry.go:17`.
  - Thêm route mở rộng (additive, 0 breaking): `POST /v1/sources/test`, `PUT /v1/sources/:id`, `DELETE /v1/sources/:id`, `POST /v1/introspection/discover`, `GET /v1/engines/capabilities` (giữ nguyên 100% `/introspection/mongo/*` & `/introspection/postgres/tables`).
- **Lệnh kiểm chứng:** `go test ./... -count=1 -short -race` + `go test ./internal -run TestArch` + `TestRouterSnapshot`.
- **DoD:** Ratchet `engine_branches = 0` và `hardcoded_sql_filters = 0` ngoài `internal/platform/`; test mở rộng chứng minh 1 Source (`postgresql`) đăng ký song song 2 Capture Providers (`debezium` + mock `direct_poll`) trong `CompatibilityMatrix` với 0 sửa Core; `non_infra_gorm <= 5`.

### Task P3 — Hexagonal Layer Purity & Concurrency / Graceful Shutdown Hardening
- **Context (`file:line`):**
  - 25 file `api→infra/messaging`: chuyển `WithMetadata` từ `internal/infra/messaging/nats_command_bus.go:62-73` sang `internal/app/ports/command_bus.go`.
  - 8 file `api→infra/*`: `provisioning_handler.go`, `schema_change_handler.go`, `master_transmute_job_handler.go`, `registry_handler.go`, `source_object_actions_handler.go`, `system_connectors_handler.go`, `alerts_handler.go`, `system_health_handler.go` → phụ thuộc `ports` interfaces.
  - 5 file `non_infra_gorm` còn lại: `delete_master_binding.go`, `delete_shadow_binding.go`, `reconciliation_handler.go`, `snapshot_progress_handler.go`, `middleware/audit.go` (+ cô lập `scratch/`).
  - 3 `queries→api/dto` (`get_qa_summary.go`, `list_gaps.go`, `get_metric_health.go`) + 5 `app→infra` (`transmute_job_control.go`, `run_now.go`, `debezium_connector.go`, `register_registry.go`, `get_metric_health.go`).
  - Dời 3 file phẳng `internal/infra/persistence/{transform_job_repo.go,transmute_job_repo.go,transmute_job_repo_test.go}` vào đúng functional group.
  - Vá 3 lỗi Concurrency/Config: lưu & đóng `shadowDB` tại `server.go:97-109,491-495` (`L075`), chuyển `activity_logger.go:47` sang buffered worker + `sync.WaitGroup` + `Stop(ctx)` (`L075`), gỡ hardcode `http://localhost:18222` tại `nats_monitor_handler.go:42` (`L078`).
- **Lệnh kiểm chứng:** `go test -race ./... -count=1 -short` + `go test ./internal -run TestArch`.
- **DoD:** Ratchet `api→infra = 0`, `non_infra_gorm = 0`, `app→infra = 0`, `queries→api = 0`; shutdown test chứng minh `ActivityLogger.Stop` drain sạch trước khi đóng DB/NATS; 0 data race dưới `-race`.

### Task P4 — Tách 6 God-Files (`>600 LOC`) + Tách `ports/repository.go` + Dẹp 12 `infra→queries` + Hợp Nhất 16 `model/*` → `domain/*`
- **Context (`file:line`):**
  - 6 God-files `>600 LOC` + 2 Near-God sát ngưỡng: `source_object_actions_handler.go` (940), `recon_read_repo_gorm.go` (753), `pkgs/observability/otel.go` (729), `provisioning_orchestrator.go` (724), `nats_monitor_handler.go` (677), `master_repo_gorm.go` (646), `transmute_job_repo.go` (584), `activity_log_read_repo_gorm.go` (579) → tách mỗi file đích `≤400 LOC`.
  - `internal/app/ports/repository.go` (305 LOC) → tách thành 7 file `ports/<group>_ports.go`; tách 12 Read Port interfaces ra khỏi `internal/app/queries/*` vào `ports/<group>_read_ports.go` (xóa 12 `infra→queries`).
  - Di chuyển toàn bộ 16 file `internal/model/*` → `internal/domain/*` theo 5 batch (`scheduler` 2 → `system` 2 → `recon` 4 → `governance` 6 → `source` 2).
- **Lệnh kiểm chứng:** `go build ./... && go vet ./... && go test -race ./... -count=1 -short` + `go test ./internal -run TestArch`.
- **DoD:** Ratchet `god_files_gt_600 = 0`, `infra→queries = 0`, `internal/model/` = 0 file, mọi file `ports/` `≤150 LOC`.

### Task P5 — Modularize `server.go` / `router.go`, Xóa 5 Mutable `Set*` Setters & Phủ Test Vùng 0%
- **Context (`file:line`):**
  - `internal/server/server.go` (498 LOC) → tách thành `server.go`, `server_infra.go`, `server_engines.go`, `server_repos.go`, `server_commands.go`, `server_handlers.go`; xóa sạch 5 mutable setters (`server.go:207,333,346,355,360`).
  - `internal/router/router.go` (446 LOC) → tách thành `router.go` + 8 file `routes_{source,shadow,master,governance,recon,scheduler,system,engines}.go`.
  - Phủ unit test cho 6 vùng 0% trọng yếu: `api/governance`, `api/shadow`, `infra/persistence/governance` (`provisioning_orchestrator`, `schema_proposal`, `approval_service`), `infra/persistence/shadow`, `infra/messaging/nats`, `pkgs/observability`.
- **Lệnh kiểm chứng:** `go build ./... && go vet ./... && go test -race ./... -count=1 -short` + `TestRouterSnapshot` (0 diff route cũ) + `TestArch` (0 violations toàn repo) + `runtime_check`.
- **DoD:** Toàn bộ 8 chỉ số Ratchet về **0**, 0 mutable `Set*` setters, `router_snapshot_test` xanh 100%, coverage vùng trọng yếu tăng rõ rệt, sẵn sàng bàn giao hoặc nối tiếp sang Track B (`B1→B4`).

---

## BACKLOG THAM CHIẾU TRACK B — DB SCHEMA & `centralized-data-service` (CHƯA IMPLEMENT TRONG SPRINT NÀY — Xem `04_decisions_track_b_data_plane_and_schema.md`)
- **B1:** Migration FK Catalog tables (`engine_catalog`, `capture_provider_catalog`, `transform_type_catalog`) + atomic backfill 1 chuẩn `normalized_source_key` 5-khúc + `target_locator_json` & `canonical_target_key` `UNIQUE`.
- **B2:** DB `cdc_system.worker_instances` (heartbeat 15s / TTL 45s) + nối `CapabilitySource` vào CMS `CompatibilityMatrix` (thay thế NATS RPC).
- **B3:** CDS `DirectPollPGDriver` (composite keyset `(cursor, pk)` + MVCC overlap/safety-lag hoặc `xid8` + `CaptureReconPolicy` cho hard-DELETE) + CMS `capture/directpoll` plugin (0 sửa Core).
- **B4:** CDS `GetConnectionSpec` + generic `masterSinkClients map[string]io.Closer` + `W2`/`W5` drivers cho `bigquery`/`elasticsearch` + CMS `datastore/{bigquery,elasticsearch}` plugin (0 sửa Core).
