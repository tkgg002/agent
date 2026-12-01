---
tier: T2
suffix: vpn_audit
project: data-hub
mode: audit-propose-only
status: PROPOSE_ONLY_AWAITING_APPROVE
created_at: 2026-11-30T16:04:30+07:00
---

# 09. Proposed Remediation Plan (Propose-Only) — Chặn Toàn Bộ Luồng Gây Quá Tải / Chết OpenVPN Trên 3 Repo `data-hub`

> **Trạng thái:** **PROPOSE-ONLY** — Phiên này là Read-Only Audit, **CHƯA sửa bất kỳ dòng source code hay config nào** trên cả 3 repo (`EV-20261130T160340-2666`). Chỉ thực thi khi anh duyệt `APPROVE` các hạng mục mong muốn.

## Phương Án Khắc Phục Tối Ưu Duy Nhất (Ánh Xạ 1-1 Theo `F1..F5`)

### F1 — Vá rò rỉ vô hạn `*mongo.Client` + SDAM Heartbeat Storm (`centralized-data-service`)
- **Điểm sửa 1 (`pkgs/mongodb/client.go:27-35`):** Khi `client.Ping(ctx, nil)` trả lỗi, BẮT BUỘC gọi `client.Disconnect(discCtx)` (timeout 3s trên `context.Background()`) trước khi `return nil, err`.
- **Điểm sửa 2 (`internal/service/recon/recon_source_agent.go:195-241` + `recon_query.go:59,99,133,192,276` + `recon_hash.go:50`):**
  - Thêm `dialFail map[string]dialFailureEntry` (cooldown exponential `30s → 60s → 5m`) ngay trong `getClient` & `getPGClient` tương tự `ConnectionManager` (và đặt kết nối nguồn trong `gobreaker` hoặc share cooldown theo `host` thay vì phân mảnh theo path DB).
  - Thêm kiểm soát cấu hình DB local: tắt hoặc nâng `cdc_system.cdc_worker_schedule` id=`5` (`reconcile`) từ `interval_minutes = 1` lên `30` (và pause các `connection_registry` VPN dev không cần dùng khi chạy local).

### F2 — Vá Fail-Open Topic Subscription, Leak `kafka.Reader` & Rebalance Storm qua K8s LB (`centralized-data-service`)
- **Điểm sửa 1 (`internal/handler/shadow/topic_helper.go:225-229`):** Đổi điều kiện từ fail-open (`len(debeziumTables) > 0 && !debeziumTables[tableName]`) sang **fail-closed** (`!debeziumTables[tableName]`) với mọi topic non-SFTP để không bao giờ kéo ồ ạt 16+ topic từ `FirstOffset` khi registry rỗng.
- **Điểm sửa 2 (`internal/handler/shadow/kafka_consumer.go:350-396` & `topic_helper.go:61-88`):**
  - Áp exponential backoff (`500ms → 2s → 5s → 30s`) cho cả nhánh transient (`Not Leader For Partition`) và fatal (`Not Coordinator For Group`); thêm cooldown tối thiểu `60s` giữa hai lần force-rebuild `RefreshTopics`.
  - Khi `r.Close()` vượt 5s trong `RefreshTopics`, KHÔNG tạo `newReader` chồng lên reader cũ đang treo.
- **Điểm sửa 3 (`internal/handler/shadow/avro_helper.go:20-35`):** Dùng 1 `*http.Client` dùng chung (thay vì tạo mới mỗi lần) + bổ sung negative cache (`TTL 15–30s`) cho lỗi Schema Registry để tránh bắn nối đuôi khi `10.200.186.201:8081` timeout.
- **Điểm sửa 4 (`config/config-local.yml`):** Khi chạy dev local chỉ cần trỏ `CFG_PATH=./config/config-local_dev.yml` (hoặc đổi default sang `localhost` / đặt `kafka.enabled: false` nếu không cố ý nối Kafka VPN).

### F3 — Chặn Bão HTTP/TCP vào Kafka Connect `10.200.186.203:8083` (`cdc-cms-service` + `cdc-cms-web`)
- **`cdc-cms-service/internal/infra/observability/system_health_collector.go:114-120` & `probes/debezium.go:26-57`:**
  - Trả default `cfg.Interval` từ `5s` về `>= 30s` (hoặc `15s` kèm backoff `30s → 60s → 120s` khi `KafkaConnect` lỗi), bọc tổng timeout `5s` cho toàn bộ `DebeziumAll` thay vì `N × 2s` không chặn.
  - Cấu hình `http.Transport` dùng chung với `MaxIdleConnsPerHost: 16`, `MaxConnsPerHost: 16`.
- **`cdc-cms-service/internal/app/queries/source/list_connectors.go:51-103` & `internal/infra/http/kafka_connect.go:80-85`:**
  - Bọc `ListConnectorsHandler.Handle` bằng `singleflight.Group` + TTL cache `10–15s` + semaphore giới hạn tối đa `4` goroutines đồng thời (hoặc dùng Kafka Connect REST `?expand=status&expand=info` để giảm từ `1 + 2N` request xuống **1 HTTP GET duy nhất**!).
  - Đặt `Transport` có `MaxIdleConnsPerHost: 16`, `MaxConnsPerHost: 16` trên `KafkaConnectClient`.
- **`cdc-cms-web/src/pages/TableRegistry.tsx:114-139` & `SourceConnectors.tsx:635-645`:**
  - Thay `cmsApi.get('/api/v1/system/connectors')` trong `SyncStatusIndicator` bằng `useQuery({ queryKey: ['debezium-connectors'], staleTime: 30_000 })` (đồng bộ 1 query dùng chung cho cả 100 dòng → giảm từ `2N` request xuống **1 request**!).
  - Nâng `SourceConnectors.tsx:644` `refetchInterval` từ `15_000` lên `30_000–60_000` và `retry: 0` để tránh 3× retry amplification khi VPN chập chờn.

### F4 — Vá Leak `*sql.DB` & Timeout ở DB Probes (`cdc-cms-service`) và Bounded Concurrency / Timeout FE (`cdc-cms-web`)
- **`cdc-cms-service`:** Đóng `sqlDB.Close()` khi `gorm.Open(postgres.Open(...))` trả `err != nil` tại `master_registry_handler_connections_probe.go:223-231`, `introspection_handler_postgres.go:140-148`, `system_connectors_credentials.go:57-60`; bổ sung `readTimeout=5s&writeTimeout=5s` cho MySQL probe (`connection_dsn.go:115`) và `context.WithTimeout(context.Background(), 5*time.Second)` khi `client.Disconnect` ở Mongo probe (`probe.go:190`).
- **`cdc-cms-web`:**
  - Đặt `timeout: 15_000` cho `cmsApi` tại `src/services/api.ts:11`.
  - Chuyển `TransmuteJobStatus.tsx:149-154` và `TransformJobStatus` (`TableRegistry.tsx:182-238`) sang React Query (tự pause tab nền, chống overlap, dùng `useRef` cho `onJobPaused`/`onJobFinished` để loại bỏ reset-burst mỗi khi parent re-render).
  - Bổ sung guard `if (!hasRunningRef.current) return;` cho `SnapshotMonitor.tsx:96-101`.

### F5 — Kiểm Soát Băng Thông Burst Trên VPN (`centralized-data-service`)
- Bọc `recon_hash.go:78-84` (`HashWindow`) và `source_count_runner.go` bằng semaphore giới hạn concurrency (ví dụ max 2 concurrent source scans) + `sync_handler.go:415` thay `http.DefaultClient` bằng `&http.Client{Timeout: 10 * time.Second}`.
