---
tier: T2
suffix: vpn_fix
project: data-hub
mode: brain-delegate
status: INTAKE
created_at: 2026-11-30T16:17:15+07:00
---

# 01. Requirements — Giải Pháp Hoàn Chỉnh Bịt Ngay Lập Tức Các Lỗi Gây Quá Tải / Chết OpenVPN Trên 3 Repo `data-hub`

## 1. Mục tiêu
Xây dựng **01 giải pháp hoàn chỉnh duy nhất kèm Code Demo kiểm chứng từng dòng** (Propose-Only, chờ User `APPROVE` mới thực thi) để bịt triệt để toàn bộ các lỗi nghiêm trọng và thứ cấp đã xác minh tại audit `audit-datahub-3repos-vpn-2026-11-30`:

- **F1 (`centralized-data-service` — CRITICAL):** Bịt lỗ hổng rò rỉ vô hạn `*mongo.Client` + SDAM heartbeat storm (`500ms/node`) trong `pkgs/mongodb/client.go:27-35` và `internal/service/recon/recon_source_agent.go` (`getClient`/`getPGClient` không có dial-failure cooldown & gọi ngoài circuit breaker; đồng thời dọn client trên `Close()`).
- **F2 (`centralized-data-service` — CRITICAL):** Bịt chuỗi lỗi Kafka/Schema Registry trên VPN:
  - Fail-open topic subscription (`topic_helper.go:225`) khi `len(debeziumTables) == 0` hút ồ ạt 16+ topic từ `FirstOffset`;
  - Rò rỉ `kafka.Reader` khi `Close()` vượt 5s (`topic_helper.go:61-86`);
  - Vòng lặp `200ms` / force-rebuild mỗi 10 lỗi `Not Leader For Partition` qua K8s LB + vòng lặp `1s` không backoff ở nhánh fatal (`kafka_consumer.go:350-396`);
  - `avro_helper.go:20-35` thiếu negative cache + tạo `&http.Client` mới mỗi lần + thiếu mutex bảo vệ cache.
- **F3 (`cdc-cms-service` × `cdc-cms-web` — CRITICAL/HIGH):** Bịt bão HTTP/TCP vào Kafka Connect (`10.200.186.203:8083`):
  - `cdc-cms-service/internal/infra/observability/system_health_collector.go:114-120` & `probes/debezium.go:26-57`: tăng default `Interval` từ `5s` → `30s`, thêm exponential backoff khi Kafka Connect lỗi, bọc tổng timeout cho vòng lặp `DebeziumAll`, cấu hình `http.Transport` tái sử dụng kết nối;
  - `cdc-cms-service/internal/app/queries/source/list_connectors.go:51-103` & `internal/infra/http/kafka_connect.go:80-85`: bọc `singleflight.Group` + TTL cache (`10s`) + semaphore giới hạn tối đa `4` goroutines + `http.Transport` có `MaxIdleConnsPerHost: 16, MaxConnsPerHost: 16`;
  - `cdc-cms-web/src/pages/TableRegistry.tsx:114-139` (`SyncStatusIndicator`): đổi sang dùng chung `useQuery(['debezium-connectors'])` thay vì bắn `N`/`2N` HTTP request song song; và `SourceConnectors.tsx:635-645`: tăng `refetchInterval` `15s → 30s`, đặt `retry: 0`.
- **F4 (`centralized-data-service` — HIGH/MEDIUM):**
  - `sync_handler.go:414-416`: thay `http.DefaultClient` (không timeout) bằng client có timeout `10s`;
  - `source_count_runner.go:377`, `mongo_introspection.go:87,105,153,241`, `bridge_mongo.go:36`, `recon_heal.go:454`: dùng fresh `context.WithTimeout(context.Background(), 5*time.Second)` khi `client.Disconnect(...)` tránh bỏ dở đóng kết nối khi `ctx` chính đã hết hạn;
  - `server_scheduler.go:135`: giới hạn concurrency khi nhiều schedule `source_count` nổ cùng lúc `00:05`.
- **F5 (`cdc-cms-service` & `cdc-cms-web` — MEDIUM):**
  - `cdc-cms-service`: đóng `*sql.DB` khi `gorm.Open(postgres.Open(...))` trả lỗi tại `master_registry_handler_connections_probe.go:223-231`, `introspection_handler_postgres.go:140-148`, `system_connectors_credentials.go:57-60`; bổ sung `readTimeout=5s&writeTimeout=5s` ở `connection_dsn.go:115`; bounded `Disconnect` timeout `5s` ở `probe.go:190`.
  - `cdc-cms-web`: đặt `timeout: 15_000` cho `cmsApi` (`src/services/api.ts:11`); chống reset-burst inline callback & pause khi tab ẩn cho `TransmuteJobStatus.tsx:149-154` và `TransformJobStatus` (`TableRegistry.tsx:232-237`); bỏ poll vô điều kiện ở `SnapshotMonitor.tsx:96-101`.

## 2. Ràng buộc Kỹ thuật (Technical Constraints từ Lessons)
- **Propose-Only (Rule #1, #9, #13):** TUYỆT ĐỐI chưa sửa bất kỳ file source code nào của 3 repo. Phải hoàn thành `DG0` + `09_tasks_solution_vpn_fix.md` kèm Code Demo chi tiết + `DG1/DG2` (`PASS`) và chờ User `APPROVE`.
- **L075 / L076 / L079:** Không giữ `sync.Mutex` xuyên qua network I/O; clean teardown qua `Close()` khi shutdown; dùng `singleflight` chống thundering herd.
- **L081 / Rule #20:** Mask 100% credentials trong log/error/memory.
- **L082:** Bảo toàn 100% chữ ký interface công khai (`ConnectorReader`, API wire contract FE↔BE) để không vỡ caller hay unit test hiện hữu.
- **L097–L104:** Bảo toàn hành vi CDC/Kafka/Recon hiện có (không phá luồng SFTP, không phá unit test `FilterMatchingTopicsForTest` hoặc có cập nhật rõ ràng nếu đổi hợp đồng fail-closed).
