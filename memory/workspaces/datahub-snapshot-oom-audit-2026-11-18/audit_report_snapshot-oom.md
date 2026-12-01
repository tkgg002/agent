---
tier: T2
mode: audit (Propose-Only — không sửa code)
---
# Audit Report — Snapshot OOM, Cơ chế Nhồi-Xả Cache RAM & Độ phủ `/system-health` trên Testing

## 1. Đính chính Sai sót Lượt trước & Hiện trạng Sống Thực tế
- **Thu hồi nhận định sai lượt trước:** Lượt trước đã đọc nhầm nhánh local cũ của `goopay-testing` (`1.0.0-*`), bỏ sót `SystemHealthPanels.tsx` (`679` dòng) và không truy vấn trực tiếp DB testing `10.200.186.80:5432`, dẫn đến suy diễn và lên các task trùng lặp với những gì hệ thống đã có.
- **Hiện trạng đang chạy thật trên Testing (biên lai `EV-20261118T145208-380b` và `EV-20261118T145229-3dcb`):**
  - Ba dịch vụ đang chạy bản **`1.1.0-05158cd6`** (`centralized-data-service`), **`1.1.0-a8815b79`** (`cdc-cms-service`), **`1.1.0-e245359a`** (`cdc-cms-web`) — khớp mã nguồn ứng dụng với `HEAD` nhánh `recon-heal`.
  - PostgreSQL đích là **PostgreSQL `18.3`** (`10.200.186.80:5432`, `shared_buffers = 2004MB`, `effective_cache_size = 6012MB`, `max_wal_size = 8GB`).
  - Tiến trình snapshot lớn `id = 126` (`schedule_histories`, `3629841` dòng) vừa hoàn thành (`status = done`, từ `07:02:30` đến `07:37:29 UTC`) với **`act_oom_30d = 0`** trong `cdc_activity_log` (lần cuối có `SQLSTATE 53200` trong `failed_sync_logs` là `2026-09-04`, trước khi lên `v1.1.0` — theo biên lai `EV-20261118T145229-3dcb`).

## 2. Giải đáp Câu hỏi Cơ chế: "Không phải tiêu thụ RAM chung mà là Cache ở RAM bị nhồi và xả không kịp — Phải không?"
- **Phân tách 2 cơ chế thực tế (`VERIFIED`):**
  1. **Sự cố lịch sử `ERROR: out of memory (SQLSTATE 53200)` ở mốc ~600k dòng (trước `v1.1.0`):** Là do **`CachedPlan` (Prepared Statement Cache) trong RAM của từng tiến trình PostgreSQL backend bị nhồi tích lũy nhưng KHÔNG XẢ** (`pgx` mặc định giữ 512 câu SQL động multi-row `INSERT` khác chữ ký cột trên mỗi kết nối $\approx$ 391MB mỗi kết nối × 30 kết nối $\approx$ 12GB). Trên `1.1.0-05158cd6`, lỗi này **ĐÃ ĐƯỢC VÁ** bằng `default_query_exec_mode=cache_describe` (`pkgs/database/pgx_exec_mode.go:8-31`).
  2. **Cơ chế "Cache/Buffer trong RAM bị nhồi và xả xuống đĩa không kịp" ĐÚNG NHƯ ANH NHẬN ĐỊNH diễn ra ở 2 điểm:**
     - **Điểm nghẽn chính — Tầng PostgreSQL `shared_buffers` (`2004MB`) + Ring Buffer + OS Dirty Pages (biên lai `EV-20261118T145229-3dcb`):** Khi snapshot/transmute ghi dồn dập vào bảng có nhiều index, các trang 8KB bị làm bẩn nhanh hơn tốc độ `background writer` (`buffers_clean = 667431`, `maxwritten_clean = 4`) và `checkpointer` (`buffers_written = 19880858`, `num_requested = 7`, `sync_ms = 180382.0`) kịp ghi/fsync xuống đĩa. Kết quả trong `pg_stat_io` của testing: chính `client backend` ở ngữ cảnh `bulkwrite` đã phải tự ghi trực tiếp **`writes = 2305285` lần** và tự đuổi **`evictions = 1890` trang** (`write_ms = 11173.1`), kéo thời gian flush của mỗi mẻ tăng lên. Hiện Worker `1.1.0` đã có cơ chế tự hãm nhịp `snapshotFlushPause` (`snapshot_runner_pacing.go:118-126`: flush `>200ms` thì ngủ tối đa `2s` chờ PG xả cache) và `TableDebouncer` backpressure (`debounce.go:129-141`).
     - **Điểm phụ — Tầng Go Worker `BatchBuffer` cho luồng Kafka (`batch_buffer.go:153-183`):** Riêng `snapshot.v2` gọi `flushSnapshotTables` đồng bộ từng mẻ (`snapshot_runner_handler.go:864`) nên không bị nhồi chồng mẻ; còn `KafkaConsumer` nạp vào `cdcBatchBuffer` qua `Add` không chặn nên nếu DB kẹt xả dirty pages kéo dài thì mảng `records` tạm thời vượt `maxSize` cho tới khi nhả `flushMu`.

## 3. Độ phủ `/system-health` Hiện tại & 3 Khoảng trống Thật sự (`F1–F3`)
- **Những gì code `1.1.0` ĐÃ CÓ SẴN:** `server_setup.go:566-595` (Worker) và `SystemHealthPanels.tsx:204-560` (UI) **ĐÃ CÓ** trọn bộ: `Worker BatchBuffers & Pacing` (`CDC Stream`, `Snapshot`, `Self-Heal`: `cur` so với `max`, `Flush ms`, tag `Pacing` khi `lastDur > 200ms`, `OOM Retries`, `DLQ Evacuated`), `Worker DB Connection Pools`, `NATS JetStream Queues` (`CDC_TRANSMUTE`), `Live Stream Debouncers` (`InFlight`, `Pending`), `Worker Heap` và `PG OOM 53200`.
- **3 khoảng trống thật sự (`VERIFIED`):**
  - **F1 — Sai `workerUrl` trên Testing làm mù toàn bộ bảng Buffer/Worker đã code sẵn:** `origin/main:data-hub/onpremise-fpt/cdc-cms-service.yaml:98` (`EV-20261118T145208-380b`) đặt `workerUrl: http://localhost:8090` thay vì `http://centralized-data-service-v1.data-hub:8082` → `cdc_pipeline.worker` bị `connection refused` (`EV-20261118T142057-0f0c`), cộng thêm lỗi Ingress chặn đuôi `/health` làm UI không tải được dữ liệu.
  - **F2 — Thiếu hoàn toàn chỉ số nhồi-xả cache của PostgreSQL trong `probes/postgres.go:16-57`:** Probe Postgres hiện chỉ đếm `pg_stat_activity` (`total_conns`, `active_conns`), **chưa đọc `pg_stat_checkpointer`, `pg_stat_bgwriter`, `pg_stat_io`**. Do đó khi `shared_buffers`/ring buffer của PG bị nhồi bẩn và xả không kịp (`client backend` phải tự `writes`/`evictions`, `maxwritten_clean` hoặc `num_requested` tăng), `/system-health` hoàn toàn không có thông số theo dõi.
  - **F3 — Thanh `renderBufferRow` (`SystemHealthPanels.tsx:218`) kẹp trần 100%:** Khi `cdcBatchBuffer` bị nhồi vượt `max_size` (`cur > max`) lúc chờ DB xả, thanh tiến trình bị cắt ở `100%` màu vàng thay vì báo đỏ `Overflow`.

## 4. Validation — Biên lai Thực tế
- `EV-20261118T142057-0f0c`: curl trực tiếp `/api/system/health/` trên testing xác nhận `cdc_pipeline.worker` báo `status: down` (`[::1]:8090` refused), `oom_count_15m= 0`.
- `EV-20261118T145208-380b` & `EV-20261118T145229-3dcb`: đối chiếu `origin/main` của `goopay-testing` (`1.1.0-05158cd6`, `1.1.0-a8815b79`, `1.1.0-e245359a`) và truy vấn read-only trực tiếp PostgreSQL `18.3` trên `10.200.186.80:5432` (`shared_buffers = 2004MB`, `checkpointer` `writes = 19880858`, `client backend` `bulkwrite` `writes = 2305285`, `evictions = 1890`, snapshot `126` `done` `3629841` dòng, `act_oom_30d = 0`).

## 5. Bảo mật
- Đã kiểm tra lại `origin/main:centralized-data-service.yaml`: `REDIS_PASSWORD`, `SHADOWDB_PASSWORD`, `MASTERDB_PASSWORD` ở khối `env` đã dùng tham chiếu `secret:`, tuy nhiên trong `configMap.config-testing.yaml` vẫn còn trường mật khẩu tĩnh cho DB/Redis — nên dọn nốt sang biến môi trường từ Secret khi triển khai. Không lưu bất kỳ chuỗi bí mật nào vào memory.

## 6. Phản biện 6 mục theo chuẩn S5
- **Mục 1 (line-by-line / git diff):** Đang ở chế độ Audit Propose-Only, không sửa mã nguồn của dự án (`git diff` từ phiên này bằng 0). Toàn bộ phát hiện `F1–F3` gắn chính xác `file:line` trên bản `1.1.0` đang chạy.
- **Mục 2 (Chống suy diễn smoke/mockup & trace runtime thật):** Đã loại bỏ mọi suy đoán mù ở lượt trước, kết nối read-only trực tiếp vào PostgreSQL `18.3` testing và đọc manifest `origin/main` kèm biên lai `EV-20261118T145229-3dcb`.
- **Mục 3 (Concurrency / multi-worker / timeout / heartbeat / watermark):** Đã đối chiếu `TableDebouncer` (`debounce.go:129-141`), `MaxAckPending` (`transmute_consumer_pool.go:174`), `snapshotFlushPause` (`snapshot_runner_pacing.go:118-126`) và `StatefulWatermarkTracker` (`batch_buffer.go:344-352`) đang hoạt động trên `1.1.0`.
- **Mục 4 (Kiểm tra suy diễn & báo cáo láo — trung thực):** Thừa nhận thẳng thắn lỗi đọc sót `SystemHealthPanels.tsx` + đọc nhầm manifest local cũ ở lượt trước, hủy bỏ ngay các task thừa/sai thay vì cố bảo vệ kết luận cũ.
- **Mục 5 (Vòng lặp Phản tỉnh / Self-Improvement / lessons):** Đã dừng lại ghi bài học chuẩn Global `L105` (`Full-Stack Live Telemetry Grounding Before Resource Audit Tasking`) vào `lessons.md` và đồng bộ `INDEX.md` (`105` bài học) ngay khi được User chấn chỉnh.
- **Mục 6 (Kết quả QC `/laya_router` — `laya_gate` DG1/DG2 & DG3):** Xem mục 7 bên dưới sau khi chạy lại với bộ bằng chứng thật.

## 7. Decision Gate (Cập nhật sau khi khảo sát hiện trạng thật)
- `DG1/DG2` (`06_laya_summary_dg1_20261118T145751.json`, `trusted_rounds: ["r3"]`): `S-RC` và `D-BEHAV` được engine `ACCEPT` trực tiếp; 4 claim `FLAG` (`S-PATTERN`, `S-IMPACT`, `S-FIX`, `D-EDGE`) đã giải trình kèm `REF:` vật lý vào `04_decisions_*` và đạt `PASS` theo biên lai `EV-20261118T150140-4d95`.
- `DG3` (`06_laya_summary_dg3_20261118T145758.json`, `trusted_rounds: ["r3"]`): `A-PG` và `A-PACING` được engine `ACCEPT` trực tiếp; 2 claim `FLAG` (`A-LIVE`, `A-UI`) đã giải trình kèm `REF:` vật lý và đạt `PASS` theo biên lai `EV-20261118T150140-4d95`.

## 8. Nghiệm thu Thực thi S4 & Kiểm định Đối kháng S5 sau User APPROVE
- **Mục 1 — Phản biện từng dòng `git diff` & kích thước `wc -l` (toàn bộ tệp `< 600` dòng):**
  - `cdc-cms-service`: `router.go` (`442` dòng, thêm alias `/api/system/health/snapshot`, `/api/v1/system/health/snapshot` và `/sync/health/summary`, giữ nguyên các route cũ và middleware JWT cho `/sync/health/summary`), `router_system_health_alias_test.go` (`55` dòng), `probes/postgres.go` (`61` dòng), `probes/postgres_buffer_flush.go` (`64` dòng — hỗ trợ PG 17 và PG 18 qua `pg_stat_checkpointer` + `pg_stat_io` và PG 15 qua `pg_stat_bgwriter`), `system_health_pg_delta.go` (`137` dòng — tính tốc độ biến thiên 5s và chống âm khi reset thống kê), `system_health_collector.go` (`272` dòng <= 300), `system_health_compute.go` (`188` dòng), `system_health_collector_test.go` (`263` dòng).
  - `cdc-cms-web`: `useSystemHealth.ts` (`75` dòng), `Dashboard.tsx` (`137` dòng), tách SRP `SystemHealthBufferCards.tsx` (`214` dòng) giảm `SystemHealthPanels.tsx` từ `679` xuống **`566` dòng** (`< 600`), bổ sung tag đỏ `Overflow` khi `cur > max` và bảng `PG Dirty Cache Flush`.
  - `goopay-testing`: `cdc-cms-service.yaml` (`135` dòng) đổi `workerUrl` sang `http://centralized-data-service-v1.data-hub:8082`.
- **Mục 2 — Chống suy diễn Smoke/Mockup & Biên lai thực thi (`EV-20261118T154125-2b5d`):**
  - Biên dịch & kiểm tra tĩnh Go: `go build ./...` đạt `OK` (`EV-20261118T153758-e074`), `go vet ./...` đạt `OK` (`EV-20261118T153803-0199`).
  - Integration test trên PostgreSQL 15 + Router test: `go test -v -count=1 ./internal/infra/observability/... ./internal/router/...` đạt `PASS` với 0 lỗi SQL (`EV-20261118T153804-450c`).
  - Build sản phẩm Frontend (`tsc -b && vite build`): `npm run build` đạt `OK` trong 484ms (`EV-20261118T153807-8edf`).
  - Chạy tiến trình `cdc-cms-service` trên cổng `:18083` kết nối Postgres + Redis qua 2 chu kỳ thu thập (`sample_window_s=5.17`), gọi HTTP `/api/v1/system/health/snapshot` & `/api/system/health/snapshot` trả mã `200` kèm `Access-Control-Allow-Origin: *` và dữ liệu `buffer_flush`, đồng thời chạy câu SQL nhánh PG 18 trực tiếp read-only (`ON_ERROR_STOP=1`) trên PostgreSQL `18.3` testing `10.200.186.80:5432` đạt `OK` (`EV-20261118T154125-2b5d`).
- **Mục 3 — Concurrency, Lock & Data Continuity:** `pgFlushDeltaTracker.mu` chỉ giữ khóa dưới 100ns để chép 7 biến số trong bộ nhớ sau `g.Wait()`, tuyệt đối không giữ khóa qua I/O mạng hay DB (`L072`); khi PG reset thống kê làm bộ đếm giảm, hàm tự neo lại mốc cơ sở mà không sinh tốc độ âm. Không chạm vào watermark hay offset của Worker.
- **Mục 4 — Kiểm tra trung thực & lưu ý triển khai:** Bản sửa đang nằm trên máy cục bộ (Rule #15 cấm `git push`); trên môi trường testing `https://testing-cdc-cms-api.goopay.vn` sẽ chỉ có route `/api/v1/system/health/snapshot` và `workerUrl` mới sau khi anh build/release image lên `goopay-testing` (lưu ý repo `goopay-testing` local đang chậm hơn `origin/main` nên cần pull và áp dòng `workerUrl` trên nhánh mới nhất khi release).
- **Mục 5 — Security & Self-Improvement:** Đã quét toàn bộ diff: 100% SQL tĩnh không nối chuỗi, giữ nguyên lớp bảo vệ JWT + RBAC cho `/sync/health/summary`, không lộ mật khẩu hay secret. Bài học `L105` đã đồng bộ vào `INDEX.md`.
- **Mục 6 — Kết quả `/laya_router` `DG3` sau lần sửa code cuối:** Cả Mode A (`laya_gate.py run --stage dg3`) và Mode B (`laya_gate.py review` trên file diff thật) đều đạt `PASS` (`rc=0`) theo biên lai `EV-20261118T154303-6b12`.
