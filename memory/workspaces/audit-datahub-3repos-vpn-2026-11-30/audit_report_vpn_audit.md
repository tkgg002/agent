---
tier: T2
suffix: vpn_audit
project: data-hub
mode: audit-propose-only
status: DONE
created_at: 2026-11-30T16:06:40+07:00
---

# Audit & Validation Report — Kiểm Tra Luồng Bắn VPN Gây Nghẽn / Chết VPN Công Ty Trên 3 Repo `data-hub`

## Tóm Tắt Kết Luận Điều Tra (Verdict: **CÓ — 3 Luồng CRITICAL/HIGH Đánh Trực Tiếp Qua OpenVPN Công Ty**)

1. **Bản đồ định tuyến OpenVPN thực tế trên máy (`utun4`, `172.16.15.10 -> 172.16.15.1`) [`EV-20261130T160525-1fd0`]:**
   - Các dải mạng nội bộ `10.200.184.*`, `10.200.185.*`, `10.200.186.*`, `10.200.187.*`, `10.200.188.61`, `10.200.198.100-102`, `10.200.199.16-17` định tuyến trực tiếp qua giao diện OpenVPN `utun4` (`EV-20261130T160525-1fd0`).
   - `/etc/hosts:12-14` ánh xạ cả 3 Kafka broker (`dbz-kafka-pool-kafka-dbz-0..2`) về duy nhất 1 IP K8s LoadBalancer `10.200.186.203` trên VPN (`EV-20261130T160525-1fd0`).
   - Tại thời điểm kiểm tra (`16:03`), không có tiến trình `centralized-data-service` hay `cdc-cms-service` nào đang chạy nền; các socket đang mở trên `utun4` chỉ là 6 socket của `MongoDB Compass` tới `10.200.186.11-13:27017` (`EV-20261130T160340-2666`). Tuy nhiên bảng `cdc_worker_schedule` và `cdc_activity_log` xác nhận `centralized-data-service` vừa chạy liên tục từ `08:50` đến `15:42` hôm nay (`2026-11-30`) (`EV-20261130T160525-1fd0`).

2. **Tổng hợp các luồng nguy hiểm nhất đã xác minh (`VERIFIED`):**

| ID | Mức độ | Repo | Luồng & `file:line` | Đích trên OpenVPN | Tác động thực tế tới OpenVPN |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **F1** | **CRITICAL** | `centralized-data-service` | `pkgs/mongodb/client.go:27-34` + `internal/service/recon/recon_query.go:99-106` + `recon_source_agent.go:238-241` | `10.200.187.11-13:27017` (mọi Mongo nguồn timeout) | `mongodb.NewClient` KHÔNG gọi `client.Disconnect()` khi `Ping` lỗi + `getClient` gọi ngoài `gobreaker` + `reconcile` trong DB đang bật `interval_minutes=1` (`run_count=65,019`, `EV-20261130T160525-1fd0`). Hôm nay `2026-11-30` xảy ra `1,072` lần connect fail (`536`×2 bảng, `EV-20261130T160340-2666`), trong 1 phiên `08:50–15:42` (`413` chu kỳ) rò rỉ `~826` `*mongo.Client` bất tử × 3 node = `~2,478` cặp SDAM monitor (~4,956 goroutines) bắn TCP SYN & heartbeat `500ms` mỗi node không ngừng qua OpenVPN (`EV-20261130T160340-2666`). |
| **F2** | **CRITICAL** | `centralized-data-service` | `config/config.go:172` (`config-local.yml:53-63,103`) + `internal/handler/shadow/topic_helper.go:61-86,225-229` + `kafka_consumer.go:350-396` + `avro_helper.go:20-31` | `10.200.186.203:9092`, `10.200.186.201:8081`, `10.200.186.203:8083` | Default `config-local.yml` bật `kafka.enabled: true` trỏ thẳng VPN; `topic_helper.go:225` fail-open khi `len(debeziumTables)==0` hút ồ ạt 16+ topic từ `FirstOffset` (10MB mỗi fetch, `EV-20261130T160525-1fd0`); `RefreshTopics` bỏ mặc `kafka.Reader` cũ nếu `Close()` > 5s (`EV-20261130T160525-1fd0`); lỗi `Not Leader For Partition` qua LB ngủ `200ms` và force-rebuild mỗi 10 lần (~2s); `avro_helper.go` không có negative cache → hôm nay lúc `15:38:51` bắn 16 timeout nối đuôi vào `10.200.186.201:8081/schemas/ids/76` (`EV-20261130T160525-1fd0`). |
| **F3** | **CRITICAL / HIGH** | `cdc-cms-service` × `cdc-cms-web` | `cdc-cms-service/internal/infra/observability/system_health_collector.go:114-120,198-208` + `probes/debezium.go:26-57` + `list_connectors.go:68-80` + `cdc-cms-web/src/pages/TableRegistry.tsx:114-139,1235` + `SourceConnectors.tsx:635-645` | `http://10.200.186.203:8083` (Kafka Connect) | `system_health_collector` bị hạ từ `15s` xuống `5s` (commit `8065db7`), bắn `2+N` HTTP GET mỗi 5s (`N=14` → `192` request mỗi phút chạy liên tục không ngừng, không backoff, không tổng timeout); `GET /api/v1/system/connectors` spawn `2*M` goroutines không giới hạn trên `http.DefaultTransport` (`MaxIdleConnsPerHost=2`, `580` dòng log `[KafkaConnect]` trong `cms_startup.log`, `EV-20261130T160525-1fd0`); `cdc-cms-web` `SyncStatusIndicator` gọi uncached `/api/v1/system/connectors` cho từng dòng bảng trên `/shadow` (`N` hoặc `2N` ở dev `<StrictMode>`) và `SourceConnectors.tsx` poll mỗi `15s` với `retry: 2` (`EV-20261130T160525-1fd0`). |
| **F4** | **HIGH / MEDIUM** | `centralized-data-service` | `internal/service/recon/recon_hash.go:78-84`, `recon_tier_a.go:803`, `source_count_runner.go:373`, `snapshot_runner_handler.go:473,489`, `sync_handler.go:415` | `10.200.186.11-13:27017`, `10.200.187.11-13:27017`, `10.200.187.110:5432`, `10.200.186.203:8083` | `HashWindow` bỏ rate limiter (`limiter.Wait intentionally removed`), Tier-2 chạy 4 luồng quét 672 window 15 phút (7 ngày) qua VPN; `source_count` fan-out không giới hạn lúc 00:05; `sync_handler.go:415` dùng `http.DefaultClient` không timeout; `devpaymentv2` (`10.200.187.110:5432`) dial lỗi `2,144` lượt hôm nay do cooldown `20s < 60s` (`EV-20261130T160340-2666`). |
| **F5** | **MEDIUM** | `cdc-cms-service` & `cdc-cms-web` | CMS: `master_registry_handler_connections_probe.go:223-239`, `introspection_handler_postgres.go:140-158`, `system_connectors_credentials.go:57-65`, `probe_sql.go:93-118`; Web: `TransmuteJobStatus.tsx:149-154`, `TableRegistry.tsx:182-238`, `SnapshotMonitor.tsx:96-101`, `services/api.ts:11` | Remote DB probes (on-demand) & Local CMS/DB | 3 Postgres probe ở CMS rò rỉ `*sql.DB` (`connectionOpener`) khi `gorm.Open` trả lỗi; MySQL probe thiếu `readTimeout`/`writeTimeout`. Phía Web: `TransmuteJobStatus` (mở rộng sang `TransmuteSchedules` ở `5f43024`) và `TransformJobStatus` dùng raw `setInterval(3s)` per-row không pause tab nền + inline callbacks reset-burst + `cmsApi` không cấu hình `timeout` (đánh local CMS & DB, không gọi thẳng VPN từ browser). |

3. **Các luồng đã xác minh AN TOÀN / LOCAL-ONLY / DEAD CODE (không phải nguyên nhân làm chết VPN):**
   - **Commit mới nhất `update pause transmute` (`244f738`, `931fe1f`, `5f43024`):** KHÔNG tạo thêm luồng bắn VPN mới (các lỗ hổng CRITICAL F1, F2, F3 đã tồn tại từ các commit trước; `5f43024` chỉ thêm polling 3s và 15s vào local CMS).
   - `centralized-data-service`: `connection_manager_lifecycle.go:103` (`200ms` ticker chỉ đọc in-memory `Stats().InUse` tối đa 15s khi invalidate pool), `server_scheduler.go:60` (`2s` ticker chỉ đọc Redis và PG local), `wal_monitor.go` (dead code), `event_bridge.go` (dead code), `pkgs/kafka/avro.go` (`NewAvroDecoder` dead code), `sonyflake.go:88` (UDP route lookup 1 lần lúc boot, không gửi gói tin), `otel.go` (`localhost:4318`), `confluence` (`https://goopay.atlassian.net` 1 lần mỗi ngày, đang tắt).
   - `cdc-cms-service`: `signalKafkaBootstrap: 10.200.186.203:9092` (CMS không dial Kafka, chỉ nhúng JSON config), `alert_manager.go` (PG local, không webhook), `stuck_job_reaper.go` (PG local), `audit.go` (PG local), NATS, Redis, OTel (`localhost`).
   - `cdc-cms-web`: trình duyệt không bao giờ gọi trực tiếp tới `10.200.186.201:8081` hay `10.200.186.203:9092` (chỉ đưa vào payload gửi `cmsApi`), không có `WebSocket`, `EventSource`, Vite proxy hay Nginx proxy ra VPN.

---

## (a) Phản biện từng dòng `git diff` / Codebase & Kiểm soát phạm vi Read-Only (`line-by-line`)
- Kiểm chứng trạng thái VCS của cả 3 repo (`EV-20261130T160340-2666`):
  - `centralized-data-service` (`HEAD=244f738`, working tree sạch, 0 file sửa đổi, `EV-20261130T160340-2666`).
  - `cdc-cms-service` (`HEAD=931fe1f`, working tree sạch, 0 file sửa đổi, `EV-20261130T160340-2666`).
  - `cdc-cms-web` (`HEAD=5f43024`, working tree sạch, 0 file sửa đổi, `EV-20261130T160340-2666`).
- Toàn bộ các điểm phát hiện F1–F5 đã được đọc trực tiếp từng dòng (`read_file`) trên mã nguồn thật, đồng thời đối chiếu `git log -n 6` của cả 3 repo để phân tách chính xác đâu là bug cũ (F1, F2, F3 — riêng `system_health_collector` giảm `15s → 5s` từ `8065db7`) và đâu là phần mở rộng mới ở `update pause transmute`.

## (b) Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật
- Không dùng bất kỳ giả lập hay suy diễn nào từ unit test in-memory; mọi phát hiện đều đối chiếu với runtime thật (`EV-20261130T160340-2666`, `EV-20261130T160525-1fd0`):
  1. Bảng định tuyến `netstat -rn -f inet` (`utun4` → `172.16.15.1` cho dải `10.200.186.*`, `10.200.187.*`) và `/etc/hosts:12-14` (`EV-20261130T160525-1fd0`).
  2. Trạng thái socket sống `lsof -nP -i` lọc `172.16.15.` (`EV-20261130T160340-2666`).
  3. Dữ liệu thật trong `cdc_dw` hôm nay `2026-11-30`: `cdc_worker_schedule` (`reconcile` `interval_minutes=1`, `run_count=65,019`, `last_run_at=15:42:17+07:00`, `EV-20261130T160525-1fd0`), `cdc_recon_smoke_result` (`1,072` lỗi Mongo `10.200.187.11-13:27017` + `2,144` lỗi PG `10.200.187.110:5432` trong ngày, `EV-20261130T160340-2666`), `cdc_activity_log` (`16` lỗi `kafka-consumer` timeout Schema Registry `10.200.186.201:8081` trong 3 giờ gần nhất, `EV-20261130T160525-1fd0`).
  4. Log runtime đã lưu trong repo: `centralized-data-service/scripts/worker.log:827-828,966-968` (fail-open `old_count=16 -> new_count=1`, `old reader close timed out continuing timeout_ms=5000`, `[16] Not Coordinator For Group`) và `cdc-cms-service/scratch/cms_startup.log` (`580` dòng `[KafkaConnect]` tương đương `290` request tới `10.200.186.203:8083`, `EV-20261130T160525-1fd0`).

## (c) Kiểm tra Concurrency, Multi-Worker, Timeout-Heartbeat, Data Continuity & Bằng chứng Vật lý (`EV-...`)
- **Concurrency & Timeout-Heartbeat:**
  - `pkgs/mongodb/client.go:27-34`: khi `Ping` timeout 5s hoặc 10s, `mongo.Client` bị rò rỉ giữ nguyên 6 SDAM heartbeat goroutines (`MinHeartbeatFrequency = 500ms`) vĩnh viễn → tích lũy tuyến tính theo số chu kỳ `reconcile` (`+6` goroutines mỗi phút, `EV-20261130T160340-2666`).
  - `cdc-cms-service/internal/app/queries/source/list_connectors.go:68-80`: `2*M` goroutines không semaphore + `http.DefaultTransport` (`MaxIdleConnsPerHost=2`) tạo bão mở và đóng TCP socket qua OpenVPN; `system_health_collector.go:115,198-208` + `probes/debezium.go:44-45` timeout theo từng connector `2s` không có timeout tổng cho vòng lặp, khi VPN chậm chạy gối đầu 0ms nghỉ (`EV-20261130T160525-1fd0`).
  - `kafka_consumer.go:350-385` + `topic_helper.go:61-86`: `Close()` timeout 5s bỏ mặc reader cũ chạy song song với reader mới + force-rebuild mỗi 10 lỗi `Not Leader` (`200ms` mỗi lần) gây bão rebalance (`EV-20261130T160525-1fd0`).
  - `cdc-cms-web`: `SyncStatusIndicator` nhân cấp số `N` hoặc `2N` lần gọi `/api/v1/system/connectors`; `TransmuteJobStatus` và `TransformJobStatus` dùng raw `setInterval(3s)` không `AbortController`, `cmsApi` không có `timeout` (`src/services/api.ts:11`).
- **Biên lai thực thi vật lý:** `EV-20261130T160340-2666` (`exit=0`) và `EV-20261130T160525-1fd0` (`exit=0`), lưu tại `06_evidence/`.

## (d) Kiểm tra suy diễn & báo cáo trung thực (Anti-Speculation & Honesty Check)
- Phân tách rõ các phần `VERIFIED` (có `file:line` + log và DB thật) khỏi phần AN TOÀN / DEAD CODE (không đổ oan cho `connection_manager_lifecycle.go` 200ms, `wal_monitor.go`, `event_bridge.go`, `sonyflake.go`, hay commit `update pause transmute`).
- Ghi nhận trung thực: máy local hiện không có binary `centralized-data-service` hoặc `cdc-cms-service` nào đang chạy tại phút `16:03` (`EV-20261130T160340-2666`), nên số goroutine rò rỉ trong phiên `08:50–15:42` được tính từ `413` chu kỳ và `1,072` dòng lỗi ghi trong `cdc_recon_smoke_result` (chưa chụp trực tiếp `/debug/pprof/goroutine` vì process đã dừng).
- Tuân thủ Rule #20: toàn bộ mật khẩu và token trong `connection_registry` và `cdc_worker_schedule.params` đã được che tuyệt đối, không lưu thô bất kỳ credential nào vào workspace.

## (e) Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons)
- **Lessons đã áp dụng:**
  - Boot S0: Đã đọc `GEMINI.md`, `lessons/INDEX.md`, `lessons/topics/04_pipeline_cdc_and_kafka.summary.md` (và các subagent đọc `05_frontend_and_ui.summary.md`).
  - Tuân thủ `L097–L104`, `L119`, `L122` (tập trung đúng các điểm nóng Kafka `RefreshTopics`, `DialLeader`, Recon, DLQ, Debezium Connect, NATS).
  - Tuân thủ tuyệt đối Rule #1 và #13 (Propose-Only, 0 sửa code), Rule #17 (không ghi đè file memory), Rule #20 (che sạch mật khẩu và token trong mọi báo cáo).
- **Self-Healing ở bước DG3:** Lần chạy DG3 đầu (`06_laya_summary_dg3_20261130T160151.json`) bị `BLOCK` vì `A-F7` chứa dấu `...` trong trích dẫn và `A-F5` gom 2 ý vào 1 đoạn trích chưa chứa hàm gọi. Đã sửa trích dẫn nguyên văn khớp từng dòng và tách `A-F5` cùng `A-F5b` → đạt `PASS` toàn bộ 9 audit claims `ACCEPT` (`06_laya_summary_dg3_20261130T160402.json`, `EV-20261130T160525-1fd0`).

## (f) Kết quả QC & Nhận xét từ `/laya_router` (`laya_gate.py` — DG1 & DG3)
- **Artifacts:** `06_laya_summary_dg1_20261130T161018.json` (DG1 — Propose-Only Solution) & `06_laya_summary_dg3_20261130T160402.json` (DG3 — Audit Findings).
- **Engine:** Primary VegaML `:8222` bị timeout `<= 3.0s` (`GATE_FALLBACK`) → tự động chuyển sang Laya `:8200` (`engine_mode: auto`).
- **Kết quả DG1:** `gate: "PASS"`, `trusted_rounds: ["r2", "r3"]`, toàn bộ 4 solution claims (`S-RC1`, `S-FIX1`, `S-IMPACT1`, `S-PATTERN1`) đạt `ACCEPT` (`EV-20261130T160340-2666`).
- **Kết quả DG3:** `gate: "PASS"`, `trusted_rounds: ["r3"]`, toàn bộ 9 audit claims (`A-F1`, `A-F2`, `A-F3`, `A-F4`, `A-F5`, `A-F5b`, `A-F6`, `A-F7`, `A-F8`) đều đạt `ACCEPT` với 0 lỗi trích dẫn (`evidence_error: ""`) và vượt qua bộ đối chứng `K1`, `K2` (`control_false`) + `K3` (`control_true`) (`EV-20261130T160340-2666`, `EV-20261130T160525-1fd0`).
- **Tổng kết Definition of Done (Read-Only Audit):** Hoàn tất kiểm tra cả 3 repo (`centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`), đối chiếu cấu hình, định tuyến OpenVPN và DB runtime thật (`EV-20261130T160340-2666`, `EV-20261130T160525-1fd0`), lập phương án khắc phục Propose-Only trong `09_tasks_solution_vpn_audit.md` và giữ nguyên trạng toàn bộ source code chờ anh `APPROVE`.
