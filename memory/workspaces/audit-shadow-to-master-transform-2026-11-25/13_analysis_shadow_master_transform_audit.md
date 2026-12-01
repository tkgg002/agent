# Analysis Report — Kiểm tra chức năng Transform từ Shadow sang Master

- **Workspace:** `audit-shadow-to-master-transform-2026-11-25`
- **Tier:** `T1` (`mode: read-only-audit`)
- **Ngày kiểm tra:** `2026-11-25`
- **Phạm vi:** 3 repo chính trong `/Users/trainguyen/Documents/work/data-hub`: `centralized-data-service`, `cdc-cms-service`, `cdc-cms-web` (Read-Only, không sửa source code).

## 1. Kết luận tổng quan (Direct Findings)
Chức năng transform từ **Shadow → Master** **ĐÃ CÓ ĐẦY ĐỦ** dưới tên **Transmute (`TransmuterModule`)**, bao phủ xuyên suốt Worker engine, Control Plane API và CMS Web UI. Tuy nhiên có một điểm chênh lệch giữa danh sách `transform_type` khai báo ở CMS/UI (8 loại) và số lượng strategy thực tế đã cài đặt trong Worker (3 loại).

## 2. Chi tiết các phát hiện (VERIFIED với `file:line`)

### F1 — Worker Engine hỗ trợ đầy đủ Batch/Incremental, Realtime Events và 4 loại DB đích Master (`VERIFIED`)
- **Cấu trúc core:** `TransmuterModule` ([transmuter.go:34-50](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter.go#L34-L50)) chạy batch/incremental qua `Run(...)` ([transmuter.go:159-198](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter.go#L159-L198)) và chạy realtime event batch qua `RunEvents(...)` ([transmute_handler.go:83-93](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_handler.go#L83-L93)).
- **Quản lý vòng đời job:** Hỗ trợ checkpoint `last_gpay_id`, auto-resume, heartbeat định kỳ 15s và hủy job (`CANCELLED`) ([transmuter.go:204-241](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter.go#L204-L241)).
- **4 DB đích Master:** Phân nhánh kiểm tra DDL/đích cho **MongoDB**, **MySQL**, **ClickHouse**, và mặc định **PostgreSQL/SQL** qua `connMgr.GetMasterDB` ([transmuter.go:314-347](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter.go#L314-L347)).

### F2 — 3 chiến lược transform (`transform_type`) đã có implementation thật (`VERIFIED`)
Kiến trúc pluggable strategy tại `internal/service/master/transmute/` ([strategy.go:80-149](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmute/strategy.go#L80-L149)):
1. **`copy_1_to_1`**: 1 dòng Shadow → 1 dòng Master ([copy_1_to_1.go:10-37](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmute/copy_1_to_1.go#L10-L37)).
2. **`flatten`**: 1 dòng Shadow → N dòng Master theo `transform_spec.explode_path`, dùng `fanoutSep = "::idx::"` tạo khóa duy nhất và có `OrphanKeySuffixes` để dọn dòng mồ côi khi mảng co lại ([flatten.go:35-80](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmute/flatten.go#L35-L80), [flatten.go:364](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmute/flatten.go#L364)).
3. **`multi_shadow`**: Gộp/join dữ liệu từ nhiều bảng Shadow (primary + secondary shadow sources) về 1 Master ([multi_shadow.go:9-61](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmute/multi_shadow.go#L9-L61), [transmuter_multi_shadow.go:22-80](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter_multi_shadow.go#L22-L80)).

### F3 — Field-level transform (`transform_fn`) và Directives (`VERIFIED`)
- **11 hàm `transform_fn` whitelisted** trong `transformRegistry` ([transform_registry.go:31-43](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transform_registry.go#L31-L43)):
  `mongo_date_ms`, `oid_to_hex`, `bigint_str`, `numeric_cast`, `lowercase`, `jsonb_passthrough`, `null_if_empty`, `extjson_unwrap_plain`, `extjson_unwrap_num_str`, `extjson_relaxed`, `extjson_relaxed_num_str`.
- **Field Directives (`@`):** `@other_fields`, `@type_presence:{...}`, `@type_presence:@other_fields` ([directive_registry.go:26-66](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/directive_registry.go#L26-L66), [directive_other_fields.go:29-80](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/directive_other_fields.go#L29-L80)).

### F4 — 3 cơ chế kích hoạt (Trigger) và tầng CMS API + UI (`VERIFIED`)
- **Realtime CDC:** Nhận trigger `cdc.cmd.transmute-shadow` từ SinkWorker qua JetStream consumer pool `transmute-shadow-consumer-v2`, có debounce, cổng lọc `transmute_realtime_gate` và poison-pill DLQ ([server_setup.go:282-325](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/server/server_setup.go#L282-L325), [transmute_handler.go:108-119](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_handler.go#L108-L119), [transmute_realtime_gate.go:14-100](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_realtime_gate.go#L14-L100)).
- **Manual / Batch & Preview:** Qua NATS `cdc.cmd.transmute` và `cdc.cmd.transmute-preview` ([transmute_handler.go:6-8](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_handler.go#L6-L8), [server.go:282](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/server/server.go#L282)).
- **Cron Scheduler:** `TransmuteScheduler` quét `cdc_system.transmute_schedule` dùng `FOR UPDATE SKIP LOCKED` + fencing token ([transmute_scheduler.go:20-120](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmute_scheduler.go#L20-L120)).
- **CMS API (`cdc-cms-service`):** Quản trị Master (`/v1/masters`, approve/reject/spec/swap), mapping rules (`/v1/master-mapping-rules*`, `sync-from-shadow`), preview (`/v1/mapping-rules/preview`), schedules (`/v1/schedules`, `run-now`), job status & cancel ([router.go:235-253](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/router/router.go#L235-L253), [router.go:308-327](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/router/router.go#L308-L327), [router.go:410-422](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/router/router.go#L410-L422)).
- **CMS UI (`cdc-cms-web`):** [MasterRegistry.tsx](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/MasterRegistry.tsx), [MasterMappingFieldsPage.tsx](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/MasterMappingFieldsPage.tsx), [SourceToMasterWizard.tsx](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/SourceToMasterWizard.tsx), [TransmuteSchedules.tsx](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/TransmuteSchedules.tsx).

### F5 — Khoảng trống (Gap): 5 `transform_type` có trong enum/UI nhưng chưa có strategy riêng (`VERIFIED` · Mức độ: `P2`)
- CMS `cmdValidTransformType` chấp nhận 8 giá trị: `copy_1_to_1`, `filter`, `aggregate`, `group_by`, `join`, `custom_sql`, `flatten`, `multi_shadow` ([create_master.go:47-51](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/app/commands/master/create_master.go#L47-L51)); UI `MasterRegistry.tsx` liệt kê 6 giá trị gồm cả `filter`, `aggregate`, `group_by` ([MasterRegistry.tsx:271](file:///Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/MasterRegistry.tsx#L271)).
- Tuy nhiên, ở Worker (`internal/service/master/transmute/`) chỉ có đúng 3 file đăng ký strategy (`copy_1_to_1`, `flatten`, `multi_shadow`). Nếu truyền loại chưa đăng ký, `transmute.Get(...)` sẽ fallback về `copy_1_to_1` ([strategy.go:107-129](file:///Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmute/strategy.go#L107-L129)).

## 3. Kết quả Decision Gate DG3 (`laya_gate.py`)
- **Engine:** VegaML (`http://127.0.0.1:8222/v1/predict`) · **Summary:** `06_laya_summary_dg3_20261125T171736.json`
- **Trusted rounds:** `["r1", "r2"]` · **Verdict:** **`PASS`** (4 `ACCEPT` + 1 `FLAG` đã giải trình kèm `REF:` trong `04_decisions_audit-shadow-to-master-transform-2026-11-25.md`).

| Claim | Nội dung kiểm chứng | Quyết định | Ghi chú |
| :--- | :--- | :---: | :--- |
| `A-F1` | `TransmuterModule.Run` phân nhánh 4 đích Master (MongoDB, MySQL, ClickHouse, default SQL) | `ACCEPT` | `transmuter.go:314-343` |
| `A-F2` | `transformRegistry` đăng ký 11 hàm `transform_fn` whitelisted | `FLAG → RESOLVED` | Đã resolve kèm `REF: transform_registry.go:31-43` |
| `A-F3` | `transmute.Get` fallback về `copy_1_to_1` khi gặp `transform_type` chưa đăng ký | `ACCEPT` | `strategy.go:107-129` |
| `A-F4` | `cmdValidTransformType` ở CMS chấp nhận 8 `transform_type` | `ACCEPT` | `create_master.go:47-51` |
| `A-F5` | `HandleTransmuteShadow` xử lý trigger realtime và bỏ qua khi `stopping` | `ACCEPT` | `transmute_handler.go:114-119` |

## 4. Đề xuất tiếp theo (Propose-Only)
- Đây là phiên kiểm tra hiện trạng (read-only), **không có thay đổi source code**.
- Nếu anh cần triển khai thêm một trong 5 `transform_type` chưa có strategy (`filter`, `aggregate`, `group_by`, `join`, `custom_sql`) hoặc bổ sung hàm `transform_fn` mới, chỉ cần xác nhận yêu cầu cụ thể để em lập phương án chi tiết (`09_tasks_solution`) và chờ `APPROVE`.
