# 10. Gap Analysis & Architectural Litmus Test (v3-Revised — Đã vá toàn bộ L1–L8)

> **Workspace:** `refactor-cdc-cms-service-2026-11-25` | **Chế độ:** Audit & Paper Litmus Test (Propose-Only, 0 chỉnh sửa source code)
> **Cập nhật sau review `REQUEST_CHANGES` (2026-11-27):** Đã vá triệt để 8 lỗi kỹ thuật `L1–L8` (bỏ `init()` cho Stateful I/O; tách `ResolvedCredentials` + `SecretResolver` + `EndpointIdentity` khóa cả TLS; chốt Typed Config + Precedence cột legacy vs `options_json` + `canonical_target_key`; bác 2-format `normalized_source_key` & xóa trắng `CHECK`; đổi Worker Capabilities từ NATS RPC sang DB Heartbeat TTL; sửa `direct_poll` sang composite keyset + MVCC overlap + hard-DELETE recon policy; bỏ YAGNI `bypass`/`source_direct`; đưa `bridge_status_repo_gorm.go` khỏi Nhóm A; bổ sung xử lý `DropPhysicalTable`, `MasterSwap`, `schema_proposal`, `approval_service`; tách rạch ròi **Plan v3 CMS [0 DDL breaking]** khỏi **ADR Track B**).

---

## PHẦN 1 — PHÂN LOẠI TOÀN BỘ 63/83 FILE KHÔNG CÓ `if/switch` + KIỂM TOÁN VÙNG VẬN HÀNH & DB SCHEMA

*(Quét toàn repo kể cả `cmd/`: **83 file** nhắc tới engine/connector/transform = **20 file có `if/switch`** + **63 file không có `if/switch`**.)*

### 1.1. Bảng Phân Loại 63 File Không Có `if/switch` (Đã hiệu chỉnh L7)

| Nhóm | Số file | Mức độ cản trở Mở rộng | Danh sách & Bằng chứng Vật lý (`file:line`) |
| :--- | :---: | :---: | :--- |
| **Nhóm A — Hardcoded SQL Filter / DDL / Dialect (Chặn Multi-Source & Multi-Master)** | **9** *(đã rút `bridge_status_repo_gorm.go` — thuộc Shadow PG invariant)* | **CRITICAL** | 1. `internal/infra/persistence/source/source_object_read_repo_bindings.go:48,167` — **`WHERE so.sync_engine = 'debezium'`**.<br>2. `internal/infra/persistence/source/source_object_read_repo_gorm.go:102` — lặp **`WHERE so.sync_engine = 'debezium'`**.<br>3. `internal/infra/persistence/master/master_read_repo_gorm.go:34-38` — **`CASE WHEN lower(COALESCE(mc.engine_type,'')) IN ('mongodb','mysql','mariadb','clickhouse')`**.<br>4. `internal/infra/persistence/shadow/shadow_automator.go:83` — `"_source" VARCHAR(20) NOT NULL DEFAULT 'debezium'` (tạo bảng Shadow PG là invariant hợp lệ, chỉ bỏ default cứng `'debezium'`).<br>5. `internal/infra/persistence/governance/provisioning_orchestrator.go:460-463` — hardcode `'copy_1_to_1'` và FQN 3 cấp kiểu PG (`:425-437`).<br>6. `internal/infra/persistence/master/master_repo_gorm.go:640-646` (`DropPhysicalTable`: `DROP TABLE IF EXISTS %s CASCADE` — **đã xác minh 0 caller production, dead code** cần gỡ!) & `internal/infra/persistence/master/master_swap.go:173-189` (`ALTER TABLE public."..."` — **đã xác minh 0 caller production**, production `Swap` đã dispatch NATS `cdc.cmd.master-swap` tại `master_registry_handler_swap.go:57`!).<br>7. `internal/api/system/introspection_handler_postgres.go:13-243` — tự `gorm.Open` & raw SQL ngay tầng API.<br>8. `internal/bootstrap/master_connection.go:23,66` — hardcode `'postgresql'` và `<> 'flatten'`.<br>9. `internal/bootstrap/shadow_connection.go:39` — hardcode `'postgresql'` (hợp lệ cho Shadow PG invariant, chỉ giữ minh bạch).<br>*(Bổ sung từ audit Governance DDL — L7: `internal/infra/persistence/governance/schema_proposal_repo_gorm.go:87-94` chạy `ALTER TABLE public.%q ADD COLUMN` cho `case "master"` trực tiếp trên `tx` control-plane; `internal/infra/persistence/governance/approval_service.go:85,105` chạy `ALTER TABLE %s ADD COLUMN` trực tiếp trên `s.db`!)* |
| **Nhóm B — Debezium / Mongo Wire, Route, Reaper & Map Literal** | **12** | **HIGH** | `source_object_actions_handler.go:419,435,445` (hardcode `SyncEngine: "debezium"`), `master_registry_handler_create.go:35-42` (bản sao #3 map literal `validTransformTypes`), `recon_async.go:105-114` (`DebeziumSignalCommand` nằm trong gói `recon`), `reconciliation_handler_tools.go:33,61`, `debezium_restart.go:21-24`, `introspection_handler.go:80-275`, `stuck_job_reaper.go:48-50`, `nats_monitor_governance.go:83-86`, `router.go:198,207,346-350`, `middleware/audit.go:312-314`, `system_health_handler.go:131`, `list_connectors.go:97`. |
| **Nhóm C — Struct / DTO / Dual-Source-of-Truth / Flat Global Type Whitelist** | **14** | **MED–HIGH** | - **Dual-Source-of-Truth đang tồn tại thực tế:** `master_connection_options_sync.go:107-115` ghi trùng 3 khóa `dsn`/`url`/`uri` + `engine_type` vào `options_json` song song cột `host`/`port`/`default_database`/`engine_type`!<br>- **Global flat type whitelist:** `pkgs/utils/dbutil/{validate.go,clickhouse_types.go}` (gọi tại `master_mapping_rule_handler.go:110,226`) trộn PG + ClickHouse + Mongo.<br>- `recon_enrichment.go:15-20`, `table_registry.go:17` (`default:debezium`), `domain/source/object.go:34`, `domain/master/{multi_shadow_spec.go,binding.go,connection_secret_guard.go}`, cùng 6 file DTO/ReadModel/Repo. |
| **Nhóm D — Shadow PG Invariant, Control-Plane PG & Health Probes** | **10** *(gồm `bridge_status_repo_gorm.go`)* | **LOW (Hợp lệ)** | `bridge_status_repo_gorm.go:35-64` (đọc Shadow PG nội bộ — hợp lệ theo invariant `Shadow = PostgreSQL`), `pkgs/database/postgres.go`, `server.go`, `migrate/runner.go`, 4 file `observability`, `cmd/dump/dump.go` & `cmd/sync_v2/main.go` (hardcoded credential). |
| **Nhóm E — Comment-Only & PG Helpers** | **18** | **NONE / LOW** | 15 file comment-only + 3 PG helper (`pkgs/utils/{pg_ident,pg_validator,type_inference}.go`). |

### 1.2. Kết quả Kiểm toán Recon / Snapshot / DLQ / Governance / DB Schema (Bản chỉnh lý)
- **Shadow = PostgreSQL là Platform Invariant của v3:** Toàn bộ `recon_pipeline_key` (`085:14-17`), `failed_sync_logs` retry scope (`recon_read_repo_gorm.go:520-545`), `dlq_master_replay` (`CDS/internal/service/recon/dlq_master_replay.go:43-75`), và `master_binding.shadow_binding_id` (`032:10`) bám chặt vào Shadow PG → **chốt cứng `Shadow = PostgreSQL`, bỏ hoàn toàn ý tưởng `bypass` / `source_direct`**.
- **2 chỗ PG DDL trực tiếp ở Governance & 2 chỗ Dead Code Master DDL:**
  1. `master_repo_gorm.go:640` (`DropPhysicalTable`) & `master_swap.go` (`NewMasterSwap`/`SwapAsync`): **0 caller production** (`Swap` đã phát `cdc.cmd.master-swap` tại `master_registry_handler_swap.go:57`; `DropTable` phát `cdc.cmd.master-alter-column action="drop_table"`) → xóa dead code trong Plan v3.
  2. `schema_proposal_repo_gorm.go:87-94`: `case "shadow"` chạy trên `shadowDB` (đúng invariant Shadow PG); `case "master"` đang tự chạy `ALTER TABLE public.%q` trên PG control-plane → **chuyển sang phát qua `ports.MasterDDLPublisher` (`cdc.cmd.master-alter-column`)** trong Plan v3!
  3. `approval_service.go:85,105` (`pending_fields` legacy): cô lập chạy qua `ShadowDDLAdapter` trên `shadowDB` khi target là Shadow, hoặc ủy quyền `MasterDDLPublisher` khi target là Master (không tự chạy `ALTER TABLE` trên control-plane `s.db`, phân biệt local vs remote PG bằng so sánh tường minh `targetConnID == controlPlaneConnID`).
- **4 DB `CHECK` constraints, `normalized_source_key`, `master_binding.master_schema NOT NULL`:** Ghi nhận đầy đủ tại **ADR Track B (`04_decisions_track_b_data_plane_and_schema.md`)**, **KHÔNG chạy breaking DDL trong sprint refactor CMS (Plan v3)**.

---

## PHẦN 2 — KIẾN TRÚC 5 TRỤC ISP ĐÃ VÁ SẠCH `L1–L7` (PURE SPEC vs DI RUNTIME ADAPTER)

### 2.1. Quy tắc Tách 2 Lớp Chống `init()` Cho Stateful I/O (`L1`)
1. **Tầng Pure Spec (Stateless, 0 I/O, khởi tạo tường minh bằng constructor — KHÔNG `init()` global):**
   - `datastore.Spec`: `Engine()`, `Aliases()`, `DefaultPort()`, `ValidateSpec(ConnectionSpec)`, `EndpointIdentity(ConnectionSpec)` (canonicalize addresses + khóa TLS), `SecretKeys()`, `FormatDisplayAddress(ObjectAddress)`, `CanonicalTargetKey(ObjectAddress)`.
   - `capture.Spec`: `ID()`, `SupportedStores()`, `Mode()`, `ValidateCaptureConfig(...)`.
   - `pipeline.TopologySpecValidator` (`Inputs []ShadowInputRef` — bỏ `bypass`/`source_direct`) + `pipeline.DialectCatalog` (scope theo `TargetEngine`: `ValidateDataType`, `NormalizeDataType`, `AllowedTransformFns`).
   - `target.CapabilitySpec`: `DefaultAddress(...)`, `SupportsDDLAutoApply()`, `SupportsAlterColumn()`, `SupportsDropColumn()`, `RequiredSystemFields()`, `SwapMode(targetConnID, controlPlaneConnID)`.
   - `capability.CompatibilityMatrix`: rule tĩnh `(Source × Capture × Topology × Master)` cho CMS (và sẵn đầu nối đọc `worker_instances` DB ở Track B).
2. **Tầng DI Runtime Adapter (Stateful I/O — khởi tạo tường minh trong `internal/server/server_engines.go`, 0 `init()`):**
   - `datastore.Prober`: `Probe(ctx, ConnectionSpec, ResolvedCredentials)` (nhận `httpClient`/`tracer`).
   - `datastore.CatalogBrowser`: `Browse(ctx, ConnectionSpec, ResolvedCredentials, parent)` (Mongo browser nhận `natsClient` qua DI!).
   - `capture.PrereqChecker`: `CheckPrereqs(ctx, ConnectionSpec, ResolvedCredentials, captureCfg)`.
   - `capture.ConnectArtifactRenderer`: `MatchesConnectorClass`, `RenderConnectorConfig`, `ParseConnectorFingerprint` (chỉ Debezium / SFTP Kafka Connect implement).
   - `target.SchemaEvolver`: `AlterColumn` / `DropColumn` / `DropTarget` / `SwapTarget` (nhận `ports.MasterDDLPublisher` qua DI).

### 2.2. Ranh Giới Secret & Precedence Cột Legacy vs `options_json` (`L2`, `L3`)
- **Tách cứng `ConnectionSpec` vs `ResolvedCredentials`:**
  - `ConnectionSpec` chứa `ID`, `Engine`, `Role`, `Network *NetworkEndpoint` (`Host`, `Port`, `Addresses []string`, `Database`, `Schema`, `TLS TLSConfig`), `Extras json.RawMessage` (unmarshal vào typed struct riêng của từng engine), `SecretRef string`. **Tuyệt đối không chứa plaintext secret.**
  - `ResolvedCredentials` chứa `Username`, `Password`, `Token`, `ServiceAccountJSON` — gắn `json:"-"` trên MỌI field + `String() string { return "[REDACTED]" }` để không thể vô tình log/marshal ra DB hay NATS.
  - **Duy nhất `ports.SecretResolver`** (`internal/infra/security/`) giải mã `SecretRef` hoặc nhận `InlineSecretInput` cho luồng `POST /v1/sources/test` / `POST /v1/master-connections/test` chưa lưu DB (kèm check `EndpointIdentity` trước khi reuse secret cũ với `__KEEP__`/`***`).
  - **`EndpointIdentity(spec)` khóa chặt chống MITM downgrade:** lowercase scheme/host, sort `Addresses`, normalize default port, **VÀ khóa luôn `TLS.Mode` (`sslmode`), `TLS.Insecure`, `AuthSource`, `ReplicaSet`** (hoặc `ProjectID`/`Location` cho cloud store).
- **Quy tắc Precedence khóa Dual-Source-of-Truth (0 DDL breaking trong v3):**
  - 1 converter duy nhất `EncodeConnectionRow` / `DecodeConnectionRow`:
    - **Đọc:** Cột quan hệ (`engine_type`, `host`, `port`, `default_database`, `default_schema`) có ưu tiên cao nhất; chỉ fallback đọc `options_json` khi cột quan hệ NULL/rỗng (tương thích bản ghi cũ).
    - **Ghi:** Ghi các trường chuẩn vào cột quan hệ; `options_json` chỉ lưu tham số bổ sung (`sslmode`, `auth_source`, `replica_set`, và legacy `username` nếu chưa migrate vault) — **ngừng ghi trùng 3 bản `dsn`/`url`/`uri` và `engine_type` vào `options_json`** (chỉ giữ tương thích tối thiểu cho CDS nếu CDS đọc `options_json["username"/"password"/"sslmode"]` theo `metadata_registry_dsn.go:79-97`).

---

## PHẦN 3 — TÓM TẮT 2 LITMUS TEST (ĐÃ SỬA LỖI L3–L6, CHUYỂN CHI TIẾT DATA PLANE & DDL SANG ADR TRACK B)

*(Chi tiết kỹ thuật đầy đủ của Track B — DB Schema Evolution + CDS Data Plane — được tách riêng tại [04_decisions_track_b_data_plane_and_schema.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/refactor-cdc-cms-service-2026-11-25/04_decisions_track_b_data_plane_and_schema.md), **KHÔNG triển khai trong sprint refactor CMS v3**.)*

1. **Litmus Test (a) — `postgresql` chạy `direct_poll` song song `debezium`:**
   - **CMS Go code (sau Plan v3):** Tạo `capture/directpoll` và đăng ký tường minh vào `server_engines.go` (**0 sửa Core/API/Commands/Queries**).
   - **Yêu cầu Track B (ADR, chưa implement):** (1) Bảng danh mục FK `capture_provider_catalog` thay `CHECK sync_engine`; (2) 1 migration atomic thêm cột `capture_provider` + backfill 100% `normalized_source_key` về **1 chuẩn 5-khúc duy nhất** (cấm sống chung 2 format!); (3) CDS `DirectPollPGDriver` bắt buộc dùng **Composite Keyset `(cursor_field, pk) > ($cursor, $pk)`** + **MVCC Safety-Lag / Lookback Overlap Window** (hoặc `xid8` barrier trên PG 13+) để không mất in-flight transaction; (4) Khai báo tường minh `CaptureReconPolicy` cho giới hạn **không bắt được hard `DELETE`** (chỉ hỗ trợ append-only / soft-delete hoặc bật full-PK anti-join prune ở SegA, không tuyên bố dùng lại nguyên xi SegA count check).
2. **Litmus Test (b) — Đích `bigquery` hoặc `elasticsearch`:**
   - **CMS Go code (sau Plan v3):** Tạo `datastore/bigquery` (typed `BigQueryOptions`, `BigQueryAddress`, `DialectCatalog`, `TargetProvisioner`, `Prober`) và tiêm vào `server_engines.go` (**0 sửa Core**).
   - **Yêu cầu Track B (ADR, chưa implement):** (1) Bảng danh mục FK `engine_catalog` thay `CHECK engine_type`; (2) Thêm `target_locator_json JSONB` + **`canonical_target_key VARCHAR(500) NOT NULL`** với `UNIQUE (master_connection_id, canonical_target_key)` (`project.dataset.table` cho BigQuery multi-project; `index:<name>` phân biệt với `alias` cho Elasticsearch); (3) CDS nâng `GetConnectionSpec`, generic `masterSinkClients map[string]io.Closer`, `W2`/`W5` drivers + `MasterOCCChecker`; (4) Worker Capabilities đăng ký qua **DB Heartbeat table `cdc_system.worker_instances` (TTL 45s)** thay cho NATS RPC.

