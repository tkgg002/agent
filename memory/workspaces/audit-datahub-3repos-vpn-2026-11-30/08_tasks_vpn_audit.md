# 08. Tasks — Audit Luồng Bắn VPN Trên 3 Repo `data-hub`

- [x] **T1 — Kiểm tra Cấu hình Môi trường, Network Endpoints & Runtime hiện tại:**
  - Kiểm tra `.env*`, `config*`, `docker-compose*`, và các host/IP/port (masked secret) mà 3 repo trỏ tới (local vs internal VPN/staging/prod).
  - Kiểm tra trạng thái bảng metadata kết nối nguồn/đích (nếu local DB chạy) và các tiến trình cục bộ đang mở socket (`lsof -i`) để xem có tiến trình nào đang bắn qua VPN ngay lúc này không.
- [x] **T2 — Audit toàn diện `centralized-data-service`:**
  - Kiểm kê toàn bộ background goroutines, `time.NewTicker`, `time.Sleep`, `for { ... }`, retry/reconnect loops, `http.Client`, `net.Dial`, DB connection openings (`sql.Open`, `gorm.Open`, `mongo.Connect`, `clickhouse.Open`, `sftp`), Kafka/Debezium/NATS/Redis/Webhook/Confluence clients.
  - Kiểm tra riêng commit gần nhất (`244f738 update pause transmute` và các commit trong tháng 11/2026).
  - Đánh giá từng luồng về: tần suất, connection reuse vs leak, concurrency fan-out, timeout/backoff, và đường đi mạng (có đi qua VPN tới source/dest DB, Kafka, SFTP, API ngoài/nội bộ hay không).
- [x] **T3 — Audit toàn diện `cdc-cms-service`:**
  - Kiểm kê toàn bộ background workers, scheduler, healthcheck/observability polling, stuck job reaper, DLQ recovery, recon/heal, connector proxy/probe, source introspect/test-connection, external HTTP clients (Kafka Connect, Debezium, Confluence, Alert/Webhook, Auth).
  - Kiểm tra riêng commit gần nhất (`931fe1f update pause transmute` và các commit gần đây).
- [x] **T4 — Audit toàn diện `cdc-cms-web`:**
  - Kiểm kê toàn bộ `setInterval`, `setTimeout`, `refetchInterval`, `EventSource`/SSE, `WebSocket`, `useEffect` fetch loops, `axios`/`fetch` retry interceptors, proxy config (`vite.config.*`, `nginx*`).
  - Kiểm tra riêng commit gần nhất (`5f43024 update pause transmute`).
- [x] **T5 — Tổng hợp, Phân loại Mức độ Rủi ro, Chạy Decision Gate (`DG3`) & Viết `audit_report_vpn_audit.md`:**
  - Tổng hợp các phát hiện có `file:line` thật, phân biệt rõ `VERIFIED` (luồng thật sự bắn qua VPN gây nguy cơ quá tải/rớt VPN) vs `LOW/LOCAL-ONLY`.
  - Chạy `laya_gate.py run --stage dg3` (và `review` nếu cần) + `verify_governance.py`.
  - Append `DONE` vào `05_progress_vpn_audit.md` và trình bày rõ ràng, trung thực cho User.
