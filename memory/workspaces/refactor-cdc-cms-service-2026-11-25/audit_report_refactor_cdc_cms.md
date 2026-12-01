# Audit Report — Kế Hoạch v3 (Vá L1–L8) & ADR Track B `data-hub/cdc-cms-service` (Propose-Only)

> **Workspace:** `refactor-cdc-cms-service-2026-11-25` | **Tier:** `T2` | **Chế độ:** Propose-Only (0 dòng source code được chỉnh sửa — chờ User `APPROVE P0`)
> **Đối chiếu tài liệu:** `09_tasks_solution_refactor_cdc_cms.md` (Plan v3 — chỉ `cdc-cms-service`, 0 DDL breaking), `10_gap_analysis_refactor_cdc_cms.md` (v3-Revised đã vá L1–L8), & `04_decisions_track_b_data_plane_and_schema.md` (ADR Track B tách riêng)
> **Decision Gate:** `DG3` **PASS** (`06_laya_summary_dg3_20261127T152844.json`) & `DG1 + DG2 v3` **PASS** (`06_laya_summary_dg1_20261127T161012.json` & `dg2`, biên lai `EV-20261127T161147-19fc`)

---

## 1. Phản biện từng dòng update / git diff & từng task (Propose-Only Verification)
- **Source code `git diff`:** `0` file thay đổi trên `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service` và `/Users/trainguyen/Documents/work/data-hub/centralized-data-service` (Propose-Only tuyệt đối).
- **Trạng thái nhánh `recon-heal`:** Giữ nguyên hiện trạng dirty working tree (12 file modified + 4 file untracked `dlq_v2` từ trước phiên).
- **Đối chiếu từng task (`08_tasks_refactor_cdc_cms.md` & yêu cầu Audit tiền-v3):**
  - Task phân loại **63 trên tổng 83 file không có `if/switch`** + kiểm toán **Recon / Snapshot / DLQ / Governance / Shadow / DB Schema**: đã lưu chi tiết tại `10_gap_analysis_refactor_cdc_cms.md` §1 (kiểm định `DG3` qua biên lai `EV-20261127T153320-8987`).
  - Task thiết kế trên giấy **5 trục ISP** + **2 Litmus Tests** (`postgresql + direct_poll` song song `debezium` & đích `bigquery`/`elasticsearch`) đối chiếu `centralized-data-service`: đã lưu chi tiết tại `10_gap_analysis_refactor_cdc_cms.md` §2 (`EV-20261127T153320-8987`).

## 2. Phản biện Kiến trúc Chống Suy diễn (Anti-Smoke-Test & Cross-Plane Audit)
- **Không suy diễn từ chỉ số AST `if/switch` cục bộ:** Quét toàn bộ 83 file tham chiếu engine (20 có `if/switch`, **63 không có `if/switch`**) chứng minh việc chỉ đưa 20 file nhánh điều kiện vào Registry vẫn để lọt các điểm nghẽn chí mạng:
  1. SQL filter cứng `WHERE so.sync_engine = 'debezium'` (`source_object_read_repo_bindings.go:48,167`, `source_object_read_repo_gorm.go:102`) làm tàng hình mọi nguồn `direct_poll`.
  2. SQL `CASE WHEN lower(COALESCE(mc.engine_type,'')) IN ('mongodb','mysql','mariadb','clickhouse')` (`master_read_repo_gorm.go:34-38`).
  3. 4 DB `CHECK` constraints (`087:4`, `074:11`, `030:30`, `082:25`), `normalized_source_key UNIQUE` thiếu `capture_provider` (`030:22`, `source_object_v2_sync.go:123`), và `master_binding.master_schema NOT NULL` (`032:12`).
  4. Global flat type whitelist `dbutil.IsValidDataType` (`pkgs/utils/dbutil/validate.go:9-60`) & map literal `validTransformTypes` (`master_registry_handler_create.go:35-42`).
  5. Vùng vận hành Recon / Snapshot / DLQ / Schema Drift phụ thuộc sâu PG/Mongo/Debezium ở cả CMS lẫn CDS.
- **Không rơi vào Single-Repo Theater:** Đối chiếu trực tiếp mã nguồn thật của `centralized-data-service` (`snapshot_runner_handler.go:361-365`, `server_scheduler.go:24-29`, `metadata_registry_dsn.go:12-110`, `connection_manager.go:48-51`, `master_ddl_generator.go:126-160`, `recon_check_handler.go:22-35`, `dlq_master_replay.go:43-75`) cho thấy cả 2 bài Litmus Test **(a) `postgresql + direct_poll`** và **(b) `bigquery`/`elasticsearch`** đều đòi hỏi mở rộng Canonical Wire Contract v2 song hành ở Data Plane.

## 3. Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity & Bằng chứng Baseline
- **Concurrency & Graceful Shutdown (`L075`):**
  - `internal/server/server.go:97-109,491-495`: mở pool thứ hai `shadowDB` nhưng không lưu và không đóng trong `Shutdown()`.
  - `internal/infra/persistence/system/activity_logger.go:47` (`LogAsync`) và `internal/infra/persistence/master/master_swap.go:103` (`runSwapGoroutine`): spawn goroutine tách rời `Server.bgWg` → rủi ro race `sql: database is closed` khi shutdown.
  - Multi-pod scheduler (`CDS/internal/server/server_scheduler.go:64-75`): dùng Redis `SetNX` lock `1500ms` với ticker `2s`; khi mở rộng `"source-poll"` cho `direct_poll` phải bảo đảm TTL lock/lease khớp chu kỳ và tránh chạy chồng 2 pod (`L073`, `L074`).
- **Timeout-Heartbeat & StuckJobReaper:**
  - `internal/infra/messaging/stuck_job_reaper.go:48-50`: hardcode timeout theo chuỗi lệnh `debezium.{signal,snapshot,restart}`; cần chuyển sang registry theo Capture Provider để `direct_poll` không bị kẹt job hoặc bị reap sớm.
- **Data Continuity (Watermark / Cursor / OCC Replay):**
  - `direct_poll` trên PostgreSQL yêu cầu bảng watermark bền vững (`cdc_system.source_poll_watermarks`) với khóa `(source_object_id, capture_provider)` + đọc đơn điệu `(cursor_field, pk)` đẩy vào `CP-2 EventHandler.HandleRaw` để giữ continuity của `BatchBuffer` và OCC `_source_ts`.
  - DLQ Replay (`CDS/internal/service/recon/dlq_master_replay.go:43-75`): hiện giả định Shadow PG + OCC query SQL trên PG Master; khi thêm BigQuery/Elasticsearch bắt buộc tách `MasterOCCChecker` theo đích để không ghi đè bản ghi mới hơn.
- **Bằng chứng kiểm định baseline (Kèm Biên Lai `EV-`):**
  - `go build ./...` (`cdc-cms-service`): PASS — biên lai `EV-20261127T153302-cc05` (`exit=0`).
  - `go vet ./...` (`cdc-cms-service`): PASS — biên lai `EV-20261127T153307-41cb` (`exit=0`).
  - `go test ./... -count=1`: ghi nhận thực tế 3 package FAIL (`pkgs/natsconn`, `test/internal/api`, `test/internal/infra/observability/probes`) — chưa sửa vì đang Propose-Only.

## 4. Tự chữa lành & Cải tiến Mid-Session (Self-Healing)
- Đã ghi nhận bài học Mid-Session Fix #112 (v1→v2) và #113 (v2→tiền-v3) vào `agent/memory/global/lessons.md`.
- **Ghi nhận minh bạch giới hạn tooling:** Sau khi append bài học #113, `build_lessons_index.py` dừng vì `01_governance_and_workflow.summary.md` đạt kích thước 8,121 bytes vượt trần `MAX_SUMMARY_BYTES = 8000` (biên lai kiểm tra các cổng nằm tại `EV-20261127T153320-8987`). Không tự ý sửa `build_lessons_index.py` hay vượt Hook H2; đã báo rõ cho User quyết định.

## 5. Kết quả Decision Gate (`DG0`, `DG1/DG2`, `DG3` — Biên Lai `EV-20261127T153320-8987` & `EV-20261127T161147-19fc`)
- `DG0 v1` (`06_laya_summary_dg0_20261125T133805.json`): **PASS** (`EV-20261127T153320-8987`)
- `DG1 + DG2 v1` (`06_laya_summary_dg1_20261125T134124.json` & `dg2`): **PASS** (`EV-20261127T153320-8987`)
- `DG0 v2` (`06_laya_summary_dg0_20261125T135907.json`): **PASS** (`EV-20261127T153320-8987`)
- `DG1 + DG2 v2` (`06_laya_summary_dg1_20261125T140347.json` & `dg2`): **PASS** (`EV-20261127T153320-8987`)
- `DG3 (Pre-v3 Audit & Litmus Test)` (`06_laya_summary_dg3_20261127T152844.json`): **PASS** (`EV-20261127T153320-8987` & `EV-20261127T161147-19fc`)
- `DG1 + DG2 v3 (Plan v3 vá sạch L1–L8)` (`06_laya_summary_dg1_20261127T161012.json` & `06_laya_summary_dg2_20261127T161012.json`): **PASS** (`EV-20261127T161147-19fc`)
- `DG1 + DG2 v3-Full (Master Plan Đầy Đủ trên HEAD 931fe1f)` (`06_laya_summary_dg1_20261127T162359.json` & `06_laya_summary_dg2_20261127T162359.json`): **PASS** (`EV-20261127T162409-3514`)

## 6. Trạng thái Bàn giao & Hạng mục Chờ User Quyết định (`APPROVE P0`)
- **Trạng thái:** Đã hoàn thiện **Master Plan v3 Đầy Đủ (696 dòng, không cắt xén)** tại `09_tasks_solution_refactor_cdc_cms.md` đối chiếu live tại `HEAD 931fe1f` (`recon-heal`, working tree sạch), đồng bộ `01_requirements`, `08_tasks` (`P0→P5` + `B1→B4`), `10_gap_analysis` (vá `L1–L8`) và `04_decisions_track_b_data_plane_and_schema.md`. Vẫn giữ **Propose-Only tuyệt đối** (0 file source code sửa).
- **Chờ User chốt:**
  1. Xác nhận **`APPROVE P0`** để tạo nhánh `refactor/cms-v3-p0-safety-net` từ `HEAD 931fe1f` và triển khai đầy đủ Pha 0 (`P0.1 → P0.8`).
  2. Chốt hướng xử lý 2 file `cmd/dump/dump.go` & `cmd/sync_v2/main.go` trong `P0.6`: chuyển sang đọc `CMS_DB_DSN` env hay xóa hẳn.
