# 04. ADR Track B — Thiết Kế DB Schema Evolution & `centralized-data-service` Data Plane Contracts (CHƯA IMPLEMENT TRONG SPRINT REFACTOR CMS)

> **Trạng thái:** Accepted Design Reference (Chờ ticket nghiệp vụ thật khi mở engine/capture mới như `direct_poll`, `bigquery`, `elasticsearch`)
> **Mục tiêu:** Chốt sẵn hợp đồng liên-repo và DB schema chuẩn chỉnh (đã vá sạch L3, L4, L5, L6) để **Plan v3 (`cdc-cms-service`, 0 DDL breaking)** không bị trượt scope sang viết lại toàn bộ `data-hub` (L8).

---

## ADR-TB-01: Bảng Danh Mục FK Thay `CHECK` Cứng & Khóa Định Danh 1 Chuẩn Duy Nhất (Vá L3, L4)

1. **Thay hardcoded `CHECK` constraints bằng bảng danh mục FK (giữ 100% toàn vẹn dữ liệu PostgreSQL):**
   - `cdc_system.engine_catalog(engine_code VARCHAR(64) PRIMARY KEY, role_mask VARCHAR(64) NOT NULL, is_enabled BOOLEAN NOT NULL DEFAULT TRUE)`
   - `cdc_system.capture_provider_catalog(provider_code VARCHAR(64) PRIMARY KEY, is_enabled BOOLEAN NOT NULL DEFAULT TRUE)`
   - `cdc_system.transform_type_catalog(transform_code VARCHAR(64) PRIMARY KEY, is_enabled BOOLEAN NOT NULL DEFAULT TRUE)`
   - Gắn `FOREIGN KEY` từ `connection_registry.engine_type`, `source_object_registry.source_engine_type`, `source_object_registry.capture_provider`, `master_binding.transform_type` vào các bảng catalog này → vừa mở rộng được bằng `INSERT` (không cần `ALTER TABLE DROP/ADD CONSTRAINT`), vừa chặn tuyệt đối dữ liệu rác như `'postgres'` sai chuẩn từ script/worker.
2. **1 chuẩn khóa `normalized_source_key` duy nhất (CẤM sống chung 2 format 4-khúc / 5-khúc):**
   - Thêm cột tường minh `capture_provider VARCHAR(64) NOT NULL DEFAULT 'debezium'` + `capture_config_json JSONB NOT NULL DEFAULT '{}'::jsonb` trên `source_object_registry`.
   - Trong cùng 1 migration atomic có kiểm soát: backfill **100%** `normalized_source_key` sang 1 format tất định duy nhất 5 khúc `<engine>:<conn_code>:<capture_provider>:<namespace>:<object>` (không bao giờ rẽ `if capture_provider == "debezium"`).
3. **Giải quyết `UNIQUE` collision cho BigQuery multi-project & Elasticsearch multi-index/alias:**
   - Thêm `target_locator_json JSONB NOT NULL DEFAULT '{}'::jsonb` và `canonical_target_key VARCHAR(500) NOT NULL` trên `master_binding`.
   - Quy ước sinh `canonical_target_key` tất định theo `datastore.Spec.CanonicalTargetKey(addr)`:
     - PostgreSQL: `<schema>.<table>`
     - MongoDB / MySQL / ClickHouse: `<database>.<table>`
     - BigQuery: `<project>.<dataset>.<table>` (2 project khác nhau chung connection → 2 key khác nhau, 0 collision)
     - Elasticsearch: `index:<physical_index_name>` (phân biệt rạch ròi physical index với `alias` lưu trong `target_locator_json`, 2 index chung 1 alias → 0 collision)
   - Thay `UNIQUE (master_connection_id, master_schema, master_table)` bằng `UNIQUE (master_connection_id, canonical_target_key)` sau khi backfill 100% bản ghi hiện hữu.

---

## ADR-TB-02: Worker Capabilities Registry Qua DB Heartbeat Có TTL (Thay Thế NATS RPC — Vá L5)

- **Bác bỏ NATS RPC `cdc.cmd.worker.capabilities`:** NATS request-reply lỗi trong rolling upgrade (trả ngẫu nhiên pod cũ/mới), split worker pools, và downtime/restart.
- **Cơ chế chuẩn phân tán:**
  ```sql
  CREATE TABLE IF NOT EXISTS cdc_system.worker_instances (
    worker_id         VARCHAR(128) PRIMARY KEY,
    pool_role         VARCHAR(64)  NOT NULL DEFAULT 'default',
    service_version   VARCHAR(64)  NOT NULL,
    capabilities_json JSONB        NOT NULL DEFAULT '{}'::jsonb,
    started_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    last_seen_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS ix_worker_instances_seen ON cdc_system.worker_instances (pool_role, last_seen_at DESC);
  ```
- **Quy ước vận hành:**
  - Mỗi pod `centralized-data-service` upsert heartbeat mỗi `15s` (TTL sống = `45s`).
  - CMS query `WHERE last_seen_at > NOW() - INTERVAL '45 seconds'` theo `pool_role`:
    - Tính **giao (intersection)** của các pod đang sống trong cùng pool để biết năng lực **chắc chắn 100% mọi pod đều phục vụ được** (an toàn rolling update), đồng thời trả cờ `rolling: true` nếu tập hợp khác nhau và `worker_online: false` khi không có pod nào sống (UI không bao giờ sập).

---

## ADR-TB-03: PostgreSQL `direct_poll` Chuẩn MVCC & Chính Sách Hard DELETE Cho Recon (Vá L6)

1. **Composite Keyset Pagination (chống mất dòng trùng timestamp ở biên batch):**
   - Bảng watermark bền vững: `cdc_system.source_poll_watermarks(source_object_id BIGINT, capture_provider VARCHAR(64), last_cursor TEXT, last_pk TEXT, last_xid BIGINT, updated_at TIMESTAMPTZ, PRIMARY KEY (source_object_id, capture_provider))`.
   - Truy vấn bắt buộc dùng tuple comparison:
     ```sql
     WHERE (cursor_col, pk_col) > ($1, $2)
       AND cursor_col <= NOW() - ($3 * INTERVAL '1 second') -- safety lag
     ORDER BY cursor_col ASC, pk_col ASC
     LIMIT $4
     ```
2. **Chống mất MVCC In-Flight Transaction (PostgreSQL):**
   - **Chiến lược mặc định (tương thích mọi PG):** Kết hợp `safety_lag` (vd 5s) + **Lookback Overlap Window** (quét gối đầu lùi từ `last_cursor - overlap_window`, tận dụng idempotent OCC upsert ở Shadow PG qua `CP-2 EventHandler.HandleRaw` → `CP-3 BatchBuffer`).
   - **Chiến lược độ trễ thấp (PG 13+):** Lưu `pg_snapshot_xmin(pg_current_snapshot())` (`xid8`) làm ranh giới hiển thị transaction đã commit.
3. **Giới hạn Hard `DELETE` & `CaptureReconPolicy` (KHÔNG tái sử dụng nguyên xi SegA count check):**
   - `direct_poll` **không thể phát hiện bản ghi đã bị `DELETE` vật lý ở nguồn**.
   - Bắt buộc khai báo `recon_delete_policy` trong `capture_config_json`:
     - `append_only` / `soft_delete_column`: SegA Recon bỏ qua kiểm tra deleted-missing ở nguồn hoặc lọc theo cột soft-delete.
     - `periodic_pk_antijoin`: nếu nguồn có hard `DELETE`, SegA chạy chu kỳ đối chiếu tập PK (anti-join) định kỳ để thu hồi bản ghi đã xóa thay vì báo false-drift liên tục.

---

## ADR-TB-04: Hợp Đồng Mở Rộng `centralized-data-service` Cho Đích Non-DSN (BigQuery / Elasticsearch)

1. **`internal/service/source/metadata_registry_dsn.go`:** Bổ sung `GetConnectionSpec(ctx, code) (*ConnectionSpec, error)` + `SecretResolver` giải mã `secret_ref`/`options_json` thành `ResolvedCredentials` in-memory (giữ `GetSourceDSN` làm wrapper tương thích ngược cho 4 SQL/Mongo hiện có).
2. **`internal/service/source/connection_manager.go`:** Bổ sung `masterSinkClients map[string]io.Closer` quản lý vòng đời client ngoài GORM/Mongo (như `*bigquery.Client`, `*elasticsearch.Client`) cùng singleflight + cooldown + invalidation generation.
3. **`W2` (`MasterSinkDriver` + `MasterDDLDriver`) & `W5` (`ReconDestDriver` + `MasterOCCChecker`):** Nâng cấp payload NATS `cdc.cmd.master-create`, `cdc.cmd.master-alter-column`, `cdc.cmd.master-swap`, `cdc.cmd.recon-check` thêm các field optional `master_binding_id` và `target_locator_json` (100% backward-compatible `omitempty` theo `CMS-3`).
- [2026-11-27T16:11:38+07:00] [Agent:laya_gate] DG1 S-RC FLAG resolved (DG1+DG2): Verified verbatim at REF: /Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/master/master_connection_options_sync.go:107-115 (opts["dsn"], opts["url"], opts["uri"], opts["sslmode"], opts["engine_type"] written into options_json).
- [2026-11-27T16:11:38+07:00] [Agent:laya_gate] DG1 D-EDGE FLAG resolved (DG1+DG2): Verified verbatim at REF: /Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/master/master_read_repo_gorm.go:34-38 (CASE WHEN lower(COALESCE(mc.engine_type, '')) IN ('mongodb', 'mysql', 'mariadb', 'clickhouse')).
- [2026-11-27T16:24:09+07:00] [Agent:laya_gate] DG1 S-FIX FLAG resolved (DG1+DG2): Verified verbatim at REF: /Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/api/system/nats_monitor_handler.go:40-44 (if natsMonitorURL == "" { natsMonitorURL = "http://localhost:18222" }).
- [2026-11-27T16:24:09+07:00] [Agent:laya_gate] DG1 S-IMPACT FLAG resolved (DG1+DG2): Verified verbatim at REF: /Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/server/server.go:485-496 (Shutdown closes s.nats, s.redis, and s.db; shadowDB is never stored or closed).
- [2026-11-27T16:24:09+07:00] [Agent:laya_gate] DG1 D-EDGE FLAG resolved (DG1+DG2): Verified verbatim at REF: /Users/trainguyen/Documents/work/agent/memory/workspaces/refactor-cdc-cms-service-2026-11-25/09_tasks_solution_refactor_cdc_cms.md:616-636 (TestArch_NoHardcodedEngineSQLFilters scans infra/persistence for sync_engine = 'debezium' and COALESCE(mc.engine_type, '')).
