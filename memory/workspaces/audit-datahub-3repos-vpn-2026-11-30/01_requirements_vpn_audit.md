---
tier: T2
suffix: vpn_audit
project: data-hub
mode: audit-propose-only
status: INTAKE
created_at: 2026-11-30T15:48:15+07:00
---

# 01. Requirements — Audit Luồng Mạng/VPN Có Nguy Cơ Làm Quá Tải Hoặc Chết VPN Công Ty Trên 3 Repo `data-hub`

## 1. Mục tiêu & Phạm vi (Read-Only Audit)
- Kiểm tra toàn diện 3 repository đang hoạt động của `data-hub` (nhánh `recon-heal`):
  1. `cdc-cms-service` (`/Users/trainguyen/Documents/work/data-hub/cdc-cms-service`)
  2. `cdc-cms-web` (`/Users/trainguyen/Documents/work/data-hub/cdc-cms-web`)
  3. `centralized-data-service` (`/Users/trainguyen/Documents/work/data-hub/centralized-data-service`)
- Xác định mọi luồng nền (background workers, tickers, cron, polling, reconnect loops, connection pool, concurrent fan-out, frontend polling/SSE/WS, HTTP/DB/Kafka/Debezium/NATS/Redis/SFTP/Confluence/Webhook) và cấu hình kết nối (`.env`, `config`, DB registry, active processes) có khả năng:
  - Tạo **connection storm / TCP/TLS handshake flood** (mở/đóng kết nối liên tục không reuse hoặc không backoff).
  - Tạo **polling / retry loop dày đặc** hoặc goroutine/interval leak bắn traffic liên tục qua đường hầm VPN công ty (OpenVPN / internal subnet).
  - Tạo **băng thông / concurrency burst lớn** (snapshot, backfill, recon, transmute, DLQ retry, batch flush, health check fan-out) làm nghẽn hoặc rớt phiên VPN công ty (state table exhaustion, bandwidth saturation, TCP RST / timeout cascade).
  - Bắn nhầm ra host nội bộ/VPN công ty từ môi trường local hoặc từ các thay đổi gần đây (`update pause transmute` và các commit gần nhất).

## 2. Ràng buộc Thực thi (Technical Constraints từ Lessons & Core Rules)
- **Propose-Only / Read-Only Audit (Rule #1, #13, G2):** TUYỆT ĐỐI KHÔNG sửa bất kỳ file source code hay config nào của 3 repo.
- **Zero Speculation (Rule #0, #12):** Mọi kết luận (có hoặc không có luồng gây chết VPN) phải chứng minh bằng `file:line`, config thật (đã mask secret theo Rule #20), và/hoặc bằng chứng kiểm tra runtime/DB read-only.
- **L097–L104, L119, L122:** Kiểm tra kỹ các điểm nóng CDC/NATS/Kafka/Recon/DLQ/Transmute/Webhook/Confluence (đặc biệt vòng lặp retry, `RefreshTopics`, `DialLeader`, healthcheck, DLQ recovery, recon source/dest pool, frontend polling).
- **Rule #20 (Secret/PII Masking):** Cấm ghi thô password, token, credential, URI có mật khẩu vào bất kỳ file nào trong workspace.
- **Decision Gate (Rule #10, G3):** Mọi kết luận kiểm toán phải qua `laya_gate.py` (`DG3`) kèm `REF:` thật trước khi báo cáo.
