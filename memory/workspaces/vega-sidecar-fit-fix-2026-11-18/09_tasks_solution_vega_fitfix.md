tier: T1
# 09. Solution (PROPOSE-ONLY, chờ APPROVE) — Giải phóng RAM cho Vega/Laya trên máy 16GB

## Bằng chứng (VERIFIED, 2026-11-18)
- Host RAM 16GB, swap dùng ~19.8/20GB. `com.apple.Virtualization` (Docker Desktop VM) 12GB.
- `~/Library/Group Containers/group.com.docker/settings-store.json`: MemoryMiB=12288, SwapMiB=2048. `docker info`: MemTotal=12.5GB.
- 13 container chạy, tổng dùng thật theo `docker stats` ~4.7GB (clickhouse 2.6GB, mongo 0.64, mysql 0.44, postgres-shadow 0.30, cdc 0.20, mariadb 0.15, còn lại <60MB mỗi cái). Không container nào có mem limit (limit=0).
- gpay-clickhouse: 115-183% CPU liên tục lúc rảnh, text_log cho thấy chỉ có merge (MergeTreeSequentialSource, MergeTask). Bảng system không TTL: trace_log 14.5M dòng (254MB), text_log 6.9M (234MB), asynchronous_metric_log 300M dòng.
- Vega fit peak 7.8GB footprint, Vega idle 4.7GB, Laya 3.1GB.
- Compose: /Users/trainguyen/Documents/work-backup/cdc-system/cdc-docker-dev/docker-compose.yml (label compose của gpay-clickhouse).

## Phương án
1. ClickHouse dev: tắt system log nặng (trace_log, text_log, processors_profile_log, asynchronous_metric_log, metric_log) bằng config.d `remove="1"` + đặt mem_limit. Mục đích: dừng merge nền ngốn CPU/RAM. Cần đọc compose để biết mount config trước khi sửa.
2. Docker Desktop MemoryMiB 12288 -> 6144 (containers dùng ~4.7GB, chừa headroom). Cần restart Docker Desktop => 13 container dừng ~1-2 phút; dữ liệu nằm trong volume nên giữ.
3. Đặt mem_limit cho container nặng (clickhouse 2g, mongo 1g).
4. Vega: sau khi RAM thoáng, đo lại thời lượng fit rồi mới đặt lịch 12:15.

## DoD
- swap used < 10GB, Vega /health ok trong < 3 phút sau start, fit_state.last_fit_ts cập nhật, predict < 3s.
