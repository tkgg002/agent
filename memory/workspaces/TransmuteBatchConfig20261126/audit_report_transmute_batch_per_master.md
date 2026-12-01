---
workspace: TransmuteBatchConfig20261126
suffix: transmute_batch_per_master
tier: T2
status: DONE
updated_at: 2026-11-26T10:17:00+07:00
---

# Audit Report, Validation & Delivery Summary — Per-Master `Transmute Batch Size` (`transmute_batch_per_master`)

## 1. Executive Summary & Truy vết Yêu cầu (Gate G1)

| Yêu cầu (`01_requirements_transmute_batch_per_master.md`) | Kết quả thực thi | Bằng chứng vật lý (`EV-...` / `file:line`) |
|---|---|---|
| Kiểm kê batch size hiện hữu của Transmute | Đã đối chiếu 3 đường chạy: `TransmuterModule.batchSize=2000`, `TableDebouncer` (`500 tasks`, `1000 events`), `runEventBatches` (`500 events` mỗi sub-batch). | `centralized-data-service/internal/service/master/transmuter.go:151`, `debounce.go:66`, `transmuter_events_batch.go:50,218` |
| DB Migration chuẩn Shadow (`059`) cho từng master | Tạo `084_add_transmute_batch_size.sql` (`INTEGER DEFAULT NULL`, `ADD COLUMN IF NOT EXISTS`) và apply + ghi tracker `cdc_system.schema_migrations` trên Postgres thật `cdc_dw`. | `cdc-cms-service/migrations/schema/cdc_system_model/084_add_transmute_batch_size.sql:8-12`, `EV-20261126T100947-1199` |
| CMS API (`GET /v1/masters`, `POST /v1/masters`, `PATCH /v1/masters/:name/spec`) | Trả về `transmute_batch_size`; nhận và validate `nil` (giữ nguyên), `0` (clear về `NULL`), `[50, 10000]` (override), trả HTTP `400` khi ngoài biên; giữ nguyên interface `ports.MasterRepo` (INV-1, INV-2). | `EV-20261126T100938-24a4`, `EV-20261126T100944-3d5b`, `EV-20261126T100458-de00`, `EV-20261126T100502-c5c3`, `EV-20261126T100506-1d03`, `EV-20261126T100552-2541` |
| CMS Web (`MasterRegistry` + `CreateMasterModal`) | Bổ sung trường `Transmute Batch Size` (`InputNumber`, `50..10000`, `step=500`, clear-to-0 chuẩn `TableRegistry.tsx`), badge `<Tag color="cyan">batch: N</Tag>`, reset về `null` sau khi create thành công, không thêm `if/else` vào `MasterRegistry.tsx`. | `EV-20261126T101147-c612`, `EV-20261126T101643-3ec5`, `EV-20261126T101151-17ec` |
| Worker (`centralized-data-service`) đọc động không cần restart | `TransmuterModule` (`Run`, `fetchShadowBatch`, `UpdateProgress`, `syncUpdatedShadowRowsBeforeCursor`, `syncLaggingSecondaryShadowRows`, `runEventBatches`) và `TableDebouncer.SetMaxEventsPerBatch` đọc động theo từng `master_binding`, clamp `[50, 10000]`, fallback mặc định (`2000`, `500`, `1000`) khi `NULL`, kèm guard SQL `60000 / keysCount`. | `EV-20261126T100859-a986`, `EV-20261126T100903-1d68`, `EV-20261126T100907-ddac`, `EV-20261126T100910-e62c`, `EV-20261126T100912-f077`, `EV-20261126T100927-845d`, `EV-20261126T101627-7204`, `EV-20261126T101638-0846` |

---

## 2. S5(a) — Rà soát Line-by-Line `git diff` & `wc -l` sau lần sửa code cuối

### 2.1. `cdc-cms-service`
| File | `wc -l` | Thay đổi chính |
|---|---:|---|
| `migrations/schema/cdc_system_model/084_add_transmute_batch_size.sql` (new) | 14 | `ALTER TABLE cdc_system.master_binding ADD COLUMN IF NOT EXISTS transmute_batch_size INTEGER DEFAULT NULL;` |
| `internal/api/dto/master_dto.go` | 49 | Thêm `TransmuteBatchSize *int` vào `CreateRequest` và `UpdateMasterSpecRequest`. |
| `internal/app/queries/master/list_masters.go` | 94 | Thêm `TransmuteBatchSize *int` vào `MasterListItem`. |
| `internal/infra/persistence/master/master_read_repo_gorm.go` | 126 | Chọn thêm `mb.transmute_batch_size` trong `ListEnriched`. |
| `internal/app/commands/master/update_master_spec.go` | 146 | Thêm `validateTransmuteBatchSize`, `ErrMasterInvalidTransmuteBatchSize`, narrow interfaces `masterSpecWithBatchSizeUpdater` & `transmuteBatchSizeWriter`, dispatch `UpdateSpecAndBatchSize`. |
| `internal/app/commands/master/create_master.go` | 327 | Validate `TransmuteBatchSize`, ghi `UpdateTransmuteBatchSize` kèm compensation `DeleteMasterBinding` khi lỗi. |
| `internal/api/master/master_registry_handler_update_spec.go` | 70 | Nối `req.TransmuteBatchSize` vào `UpdateMasterSpecCommand`, map `ErrMasterInvalidTransmuteBatchSize` sang HTTP 400. |
| `internal/api/master/master_registry_handler_create.go` | 103 | Nối `req.TransmuteBatchSize` vào `CreateMasterCommand`, validate sớm trả HTTP 400 khi sai biên. |
| `internal/infra/persistence/master/master_repo_gorm.go` | 646 | Cài đặt `UpdateSpecAndBatchSize` và `UpdateTransmuteBatchSize` (`0` ghi SQL `NULL`, `>0` ghi integer, `CURRENT_TIMESTAMP`). |
| `internal/app/commands/master/transmute_batch_size_test.go` (new) | 123 | Unit test validation biên (`nil`, `0`, `49`, `50`, `10000`, `10001`, `-1`) và dispatch `UpdateSpecAndBatchSize` (`EV-20261126T100506-1d03`, `EV-20261126T100552-2541`). |
| `internal/infra/persistence/master/transmute_batch_size_repo_test.go` (new) | 90 | Real SQLite test `UpdateSpecAndBatchSize` & `UpdateTransmuteBatchSize` (`EV-20261126T100458-de00`). |

### 2.2. `cdc-cms-web`
| File | `wc -l` | Thay đổi chính |
|---|---:|---|
| `src/components/master/masterBatchSize.ts` (new) | 12 | Tách hằng `TRANSMUTE_BATCH_SIZE_MIN=50`, `TRANSMUTE_BATCH_SIZE_MAX=10000` và `resolveTransmuteBatchSizePatchPayload` ra file `.ts` thuần (`EV-20261126T101643-3ec5`). |
| `src/components/master/MasterSpecFieldsControl.tsx` | 189 | Thêm component `TransmuteBatchSizeField` (`InputNumber`, tooltip mô tả mặc định `2000` cho Full/Incremental và `500`, `1000` cho Realtime) (`EV-20261126T101147-c612`, `EV-20261126T101151-17ec`). |
| `src/components/master/CreateMasterModal.tsx` | 326 | Thêm `transmute_batch_size: number | null` vào `CreateMasterFormState` và render `<TransmuteBatchSizeField />` (`EV-20261126T101643-3ec5`). |
| `src/pages/MasterRegistry.tsx` | 1662 | Nối state `form` và `editForm`, payload create và patch, badge `<Tag color="cyan">batch: N</Tag>`, reset `transmute_batch_size: null` trong `createMut.onSuccess` (`EV-20261126T101147-c612`, `EV-20261126T101151-17ec`). Không thêm câu lệnh `if/else` mới. |

### 2.3. `centralized-data-service`
| File | `wc -l` | Thay đổi chính |
|---|---:|---|
| `internal/model/master/master_binding.go` | 31 | Thêm trường `TransmuteBatchSize *int`. |
| `internal/repository/master/master_binding_repo.go` | 245 | Thêm `TransmuteBatchSize *int` vào `MasterTargetIdentity`, chọn `mb.transmute_batch_size` trong `ListMasterTargetsByShadowTable` và `ListMasterTargetsByShadowIdentity`. |
| `internal/service/master/transmuter_lifecycle.go` | 388 | Thêm `clampTransmuteBatchSize`, `resolveBatchSize`, `resolveEventBatchSize`; dùng `t.resolveBatchSize(masterRow)` trong `syncUpdatedShadowRowsBeforeCursor`. |
| `internal/service/master/transmuter.go` | 1820 | Thêm `TransmuteBatchSize *int` vào `masterBindingRuntime`, `SELECT mb.transmute_batch_size` trong `loadMaster`, dùng `effectiveBatchSize := t.resolveBatchSize(masterRow)` cho `onlySourceIDs`, `UpdateProgress`, `fetchShadowBatch`. |
| `internal/service/master/transmuter_multi_shadow_catchup.go` | 118 | Dùng `t.resolveBatchSize(masterRow)` thay cho `t.batchSize`. |
| `internal/service/master/transmuter_events_batch.go` | 347 | Thêm `sqlSafeBatchChunkLimit` (`60000 / keysCount`), dùng `t.resolveEventBatchSize(masterRow)`, chunk vòng lặp trong `upsertWithRetry`. |
| `internal/handler/master/debounce.go` | 213 | Thêm `baseMaxSize`, `maxEventsPerBatch`, `SetMaxEventsPerBatch(n int)` khóa `td.mu.Lock()`, giữ nguyên `baseMaxSize` khi mặc định `NULL`. |
| `internal/handler/master/transmute_handler.go` | 806 | Thêm `resolveDebouncerMaxEvents`, gọi `td.SetMaxEventsPerBatch(...)` trong `handleTransmuteShadowWithOutcome`. |
| `internal/service/master/transmuter_batch_size_test.go` (new) | 296 | Unit test clamp, fallback, SQL chunk limit (`EV-20261126T100903-1d68`, `EV-20261126T100907-ddac`) và Real Postgres E2E test `TestTransmuter_PerMasterBatchSize_RealPostgres_EndToEnd` (`EV-20261126T100859-a986`). |
| `internal/handler/master/debounce_test.go` | 305 | Thêm `TestTableDebouncer_SetMaxEventsPerBatch_DynamicPerMasterOverride` và `TestResolveDebouncerMaxEvents` (`EV-20261126T100927-845d`, `EV-20261126T101627-7204`). |

---

## 3. S5(b) — Phản biện Kiến trúc Thực tế (Anti-Smoke-Test Speculation, Gate G4/G5/G6)

1. **Multi-worker & Concurrency Safety:**
   - `TransmuterModule` không ghi đè trường shared `t.batchSize` trên struct mà đọc `masterRow.TransmuteBatchSize` cục bộ cho từng lượt chạy `Run` và `RunEvents`, đảm bảo 2 master chạy song song với batch size khác nhau (ví dụ M1=100, M2=5000) cách ly hoàn toàn.
   - `TableDebouncer` được key theo `masterTable#masterBindingID`; hàm `SetMaxEventsPerBatch` khóa `td.mu.Lock()` đồng bộ với `AddTask`, đã chạy `go test -race` không race (`EV-20261126T100927-845d`).
   - Khi `TransmuteBatchSize == nil`, `resolveDebouncerMaxEvents(nil)` trả `1000` (`maxDebouncedEventsPerBatch`) nên nhánh `n > maxDebouncedEventsPerBatch` là `false` và `td.maxSize` giữ nguyên `td.baseMaxSize` (`500`), bảo toàn nguyên vẹn hành vi mặc định.
2. **NATS `AckWait` vs `InProgress()` Heartbeat:**
   - Trên luồng JetStream `cdc.cmd.transmute-shadow`, `shadowMsgTracker` (`transmute_handler_lifecycle.go:298,320`) định kỳ gửi `msg.InProgress()` mỗi `policy.AckWait / 3` (10s cho `AckWait=30s`) cho tới khi toàn bộ DB upsert hoàn tất — kể cả khi master cấu hình `transmute_batch_size = 10000`. Đã kiểm chứng thực tế qua `TestTransmuteShadowTask_RealPostgres_InProgressHeartbeatsKeepSlowBatchAlivePastAckWait` trong `EV-20261126T101627-7204`.
3. **Watermark & Cursor Continuity:**
   - `fetchShadowBatch` phân trang theo `WHERE (_gpay_id)::bigint > ? ORDER BY 1 LIMIT ?` và cập nhật `lastCursor = shadowRows[len(shadowRows)-1].GpayID`. Đổi `transmute_batch_size` giữa các lượt chạy hoặc giữa Pause và Resume vẫn tiếp nối đúng `_gpay_id`, không sót và không trùng bản ghi.
4. **SQL Wire Protocol Cap (65,535 bind params) & Poison-Pill Isolation:**
   - Khi một master đặt `transmute_batch_size = 10000` trên bảng rộng cột (ví dụ 40 cột), `upsertWithRetry` tự chia nhỏ `deduped` theo `sqlSafeBatchChunkLimit(keysCount) = 60000 / keysCount` (= 1,500 dòng mỗi câu SQL INSERT, dưới trần 65,535 bind params).
   - Nếu chunk 1 thành công và chunk 2 gặp lỗi dữ liệu (poison pill), `flushPendingUpserts` chuyển về fallback tuần tự từng event (`ON CONFLICT DO UPDATE` idempotent) và chỉ cộng `res.Written` theo kết quả fallback, không cộng đúp `totalIns` của mẻ lỗi.
5. **Tự phát hiện & Khắc phục trong S5 (Self-Healing):**
   - Phát hiện #1: `eslint` báo lỗi `react-refresh/only-export-components` khi export helper từ `MasterSpecFieldsControl.tsx` → đã tách sang `src/components/master/masterBatchSize.ts` (`EV-20261126T101643-3ec5`).
   - Phát hiện #2: `createMut.onSuccess` trong `MasterRegistry.tsx` chưa reset `form.transmute_batch_size` về `null` sau khi tạo master xong → đã bổ sung `setForm((prev) => ({ ...prev, transmute_batch_size: null }))` tại `MasterRegistry.tsx:491` và chạy lại `tsc` (`EV-20261126T101147-c612`) cùng `npm run build` (`EV-20261126T101151-17ec`).
6. **Ghi chú vận hành & Ngoại lệ trung thực (Pre-existing ngoài phạm vi task):**
   - **Thứ tự deploy (Rolling Deploy):** Khởi động `cdc-cms-service` (chạy migration `084_add_transmute_batch_size.sql`) trước khi deploy bản mới của `centralized-data-service` để cột `transmute_batch_size` tồn tại trước khi worker query `SELECT mb.transmute_batch_size`.
   - **Luồng core-NATS fallback (`HandleTransmute` dòng 329-344):** Khi không chạy JetStream, `TableDebouncer` giữ ngưỡng mặc định 1000 event, còn `Run` và `RunEvents` vẫn đọc trực tiếp `master_binding.transmute_batch_size` từ DB.
   - **Các tệp dirty sẵn có trước phiên (không chỉnh sửa để tránh ảnh hưởng nhánh việc khác của User):**
     1. `centralized-data-service/internal/handler/recon/recon_sysops_handler.go:155` có lỗi biên dịch `row.ResolvedBy (*string)` từ trước phiên; toàn bộ 4 package master thuộc phạm vi task biên dịch sạch (`EV-20261126T100912-f077`, `EV-20261126T100910-e62c`).
     2. `cdc-cms-service/internal/api/master`: `TestCreateMasterHandler_LivePostgres_EnforcesMongoDefaultDatabase` gặp `shadow_binding_not_found` do seed DB cục bộ, không thuộc diff này; live Postgres test `TestUpdateMasterConnection_SyncsPostgresMasterBindingAndOptionsJSON_LivePostgres` đạt `exit=0` (`EV-20261126T100502-c5c3`).
     3. `centralized-data-service/internal/service/master`: `TestClickHouseLiveDDLAndTypeModify` bị `connection refused` do ClickHouse cục bộ `:9000` không chạy (`EV-20261126T100555-7e64`); toàn bộ các bài test Postgres, SQLite và MultiShadow trong phạm vi đều đạt `exit=0` (`EV-20261126T100859-a986`, `EV-20261126T101638-0846`, `EV-20261126T100903-1d68`, `EV-20261126T100907-ddac`).
     4. `cdc-cms-web`: `MasterSpecFieldsControl.tsx` (dòng 9, 33, 129) và `MasterRegistry.tsx` (7 dòng `any` cũ) có cảnh báo eslint từ trước phiên; các file mới và file sạch đạt `exit=0` (`EV-20261126T101643-3ec5`).

---

## 4. S5(c) — Bảng Biên lai Bằng chứng Vật lý (`EV-...` — Gates G2, G3, G6, G8)

| Biên lai (`EV-...`) | Repo | Lệnh thực thi | Loại | Kết quả |
|---|---|---|---|---|
| `EV-20261126T100947-1199` | `cdc-cms-service` | `psql` kiểm tra cột `cdc_system.master_binding.transmute_batch_size` & `schema_migrations` | `runtime` | `exit=0` (`transmute_batch_size\|integer\|YES`, `084_add_transmute_batch_size`) |
| `EV-20261126T100938-24a4` | `cdc-cms-service` | `go build ./...` | `unit` | `exit=0` |
| `EV-20261126T100944-3d5b` | `cdc-cms-service` | `go vet ./...` | `unit` | `exit=0` |
| `EV-20261126T100458-de00` | `cdc-cms-service` | `go test ./internal/infra/persistence/master/... -count=1 -v` (Real Postgres `ListEnriched` + Real SQLite `UpdateSpecAndBatchSize`) | `integration` | `exit=0` (`PASS`) |
| `EV-20261126T100502-c5c3` | `cdc-cms-service` | `go test ./internal/api/master/... -run TestUpdateMasterConnection_SyncsPostgresMasterBindingAndOptionsJSON_LivePostgres -count=1 -v` | `integration` | `exit=0` (`PASS`) |
| `EV-20261126T100506-1d03` | `cdc-cms-service` | `go test ./internal/app/commands/master/... -run TransmuteBatchSize -count=1 -v` | `unit` | `exit=0` (`PASS`) |
| `EV-20261126T100552-2541` | `cdc-cms-service` | `go test ./internal/app/commands/master/... -run TestUpdateMasterSpecHandler_DispatchesBatchSizeUpdater -count=1 -v` | `unit` | `exit=0` (`PASS`) |
| `EV-20261126T101147-c612` | `cdc-cms-web` | `npx tsc -b --noEmit` (sau lần sửa cuối cùng) | `unit` | `exit=0` |
| `EV-20261126T101643-3ec5` | `cdc-cms-web` | `npx eslint src/components/master/masterBatchSize.ts src/components/master/CreateMasterModal.tsx` (sau lần sửa cuối cùng) | `unit` | `exit=0` |
| `EV-20261126T101151-17ec` | `cdc-cms-web` | `npm run build` (sau lần sửa cuối cùng) | `unit` | `exit=0` (`built in 603ms`) |
| `EV-20261126T100912-f077` | `centralized-data-service` | `go build ./internal/model/master/... ./internal/repository/master/... ./internal/service/master/... ./internal/handler/master/...` | `unit` | `exit=0` |
| `EV-20261126T100910-e62c` | `centralized-data-service` | `go vet ./internal/model/master/... ./internal/repository/master/... ./internal/service/master/... ./internal/handler/master/...` | `unit` | `exit=0` |
| `EV-20261126T100903-1d68` | `centralized-data-service` | `go test ./internal/service/master/... -run TestTransmuterModule_ResolveBatchSize -count=1 -v` | `unit` | `exit=0` (`PASS`) |
| `EV-20261126T100907-ddac` | `centralized-data-service` | `go test ./internal/service/master/... -run TestSqlSafeBatchChunkLimit -count=1 -v` | `unit` | `exit=0` (`PASS`) |
| `EV-20261126T100859-a986` | `centralized-data-service` | `go test ./internal/service/master/... -run TestTransmuter_PerMasterBatchSize_RealPostgres_EndToEnd -count=1 -v` | `integration` | `exit=0` (`PASS`, 120 full + 75 events = 195 rows khớp tuyệt đối) |
| `EV-20261126T101638-0846` | `centralized-data-service` | `go test ./internal/service/master/... -run TestTransmuter_RunEvents_RealPostgres -count=1 -v` | `integration` | `exit=0` (`PASS`) |
| `EV-20261126T101627-7204` | `centralized-data-service` | `go test ./internal/handler/master/... -count=1 -v` (Real Postgres JetStream heartbeat, DLQ, Debouncer) | `integration` | `exit=0` (`PASS`) |
| `EV-20261126T100927-845d` | `centralized-data-service` | `go test -race ./internal/handler/master/... -run TestTableDebouncer -count=1 -v` | `integration` | `exit=0` (`PASS`) |

---

## 5. S5(e) — Cổng Kiểm định DG3 & Security Gate (`/security-agent`, Gate G7)

- **Decision Gate DG3 (`laya_gate.py run --stage dg3`):**
  - Summary: `06_laya_summary_dg3_20261126T101409.json` (chạy sau lần sửa code cuối cùng; VegaML `:8222` timeout 3s → auto-fallback sang Laya `:8200`, `trusted_rounds: ["r2"]`).
  - Kết quả: `A-WRK-3` được `ACCEPT`; 6 claims `FLAG` (`A-DB-1`, `A-CMS-1`, `A-CMS-2`, `A-WEB-1`, `A-WRK-1`, `A-WRK-2`) đã được xác minh trực tiếp bằng mã nguồn và biên lai (`EV-20261126T100947-1199`, `EV-20261126T100458-de00`, `EV-20261126T101151-17ec`, `EV-20261126T100859-a986`), resolve qua `laya_gate.py resolve` kèm `REF:` đường dẫn tuyệt đối → `gate: PASS`.
- **Security Gate (`/security-agent`):**
  - Quét Secret/PII trên workspace `TransmuteBatchConfig20261126` và toàn bộ diff 3 repo: không phát hiện secret, mật khẩu, token hay PII rò rỉ.
  - Quét SQL Injection: mọi câu `UPDATE` và `SELECT` đều dùng bind placeholder `?` (`UpdateSpecAndBatchSize`, `UpdateTransmuteBatchSize`, `fetchShadowBatch` `LIMIT ?`), tên bảng lấy từ struct constant `dbMasterBinding{}.TableName()`.
  - Quyền truy cập & Audit: giữ nguyên middleware auth, RBAC và idempotency của `POST /api/v1/masters` và `PATCH /api/v1/masters/:name/spec`.
  - Rule #15: không chạy `git push`, không chạy `git reset --hard` hay `git clean -f`.

---

## 6. Kiểm tra Definition of Done (Gates G1–G8)

- **G1 (Requirements traceability):** Đạt — đối chiếu đủ mục tiêu trong `01_requirements_transmute_batch_per_master.md` (`EV-20261126T100947-1199`, `EV-20261126T101151-17ec`, `EV-20261126T100859-a986`).
- **G2 (Red→Green):** Đạt — trước migration 084 live Postgres báo `SQLSTATE 42703 column mb.transmute_batch_size does not exist`; sau migration 084 toàn bộ live Postgres tests chuyển xanh (`EV-20261126T100458-de00`, `EV-20261126T100502-c5c3`, `EV-20261126T100859-a986`).
- **G3 (Real runtime & integration test):** Đạt — chạy thật trên Docker Postgres `gpay-postgres-cdc`, `gpay-postgres-shadow`, `gpay-postgres-master-2` và Vite build (`EV-20261126T100947-1199`, `EV-20261126T100859-a986`, `EV-20261126T101151-17ec`).
- **G4 (Concurrency & edge cases):** Đạt — `-race` xanh trên `TableDebouncer` (`EV-20261126T100927-845d`), biên `[50, 10000]`, `0`, `NULL`, `60000 / keysCount`, `InProgress` heartbeat đã kiểm chứng (`EV-20261126T100903-1d68`, `EV-20261126T100907-ddac`, `EV-20261126T101627-7204`).
- **G5 (Regression & callers):** Đạt — bảo toàn chữ ký `ports.MasterRepo`, `NewTransmuterModule`, `NewTransmuteHandler`, `NewTableDebouncer`; test hồi quy xanh (`EV-20261126T100458-de00`, `EV-20261126T101627-7204`, `EV-20261126T101638-0846`).
- **G6 (Output correctness `count nguồn == count đích`):** Đạt — `TestTransmuter_PerMasterBatchSize_RealPostgres_EndToEnd` xác nhận 120 shadow rows sinh đủ 120 master rows (3 mẻ 50 + 50 + 20) cộng 75 realtime events (2 mẻ 50 + 25) bằng đúng 195 master rows (`EV-20261126T100859-a986`).
- **G7 (Adversarial audit + DG3 + Security):** Đạt — `06_laya_summary_dg3_20261126T101409.json` (`gate: PASS`) cùng biên lai `EV-20261126T100947-1199`, `EV-20261126T101151-17ec`, `EV-20261126T100859-a986`, 0 lỗ hổng bảo mật.
- **G8 (Physical evidence):** Đạt — toàn bộ 18 biên lai `EV-...` sau lần sửa code cuối được lưu vật lý trong `06_evidence/`.

---

## 7. Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)

1. **Sai lầm đã mắc ở đầu phiên & Bài học mới (`L116`):**
   - Ban đầu chỉ đọc worker (`centralized-data-service`) và đề xuất cấu hình tĩnh qua YAML/ENV (`transmute_batch_config`), bỏ qua chuẩn cấu hình động theo từng thực thể (`Snapshot Batch Size (snapshot.v2)` trên DB/CMS/UI) của hệ thống.
   - **Khắc phục (Rule #5/#6):** Dừng ngay khi User góp ý, ghi bài học chuẩn Global vào `agent/memory/global/lessons.md` (trừu tượng hóa `A/B/X/Y`, đồng bộ 116 mục qua `build_lessons_index.py`), điều tra đầy đủ 3 repo và thiết kế lại toàn bộ theo mẫu `snapshot_batch_size` (`suffix: transmute_batch_per_master`).
2. **Tự phát hiện & Khắc phục trong S5 (Self-Healing):**
   - Tách `src/components/master/masterBatchSize.ts` để xử lý dứt điểm lỗi eslint `react-refresh/only-export-components` (`EV-20261126T101643-3ec5`).
   - Bổ sung reset `transmute_batch_size: null` sau `createMut.onSuccess` tại `MasterRegistry.tsx:491` để tránh mang nhầm override sang master tiếp theo (`EV-20261126T101147-c612`, `EV-20261126T101151-17ec`).
   - Bổ sung `TestTransmuter_PerMasterBatchSize_RealPostgres_EndToEnd` chạy trên Postgres thật (`EV-20261126T100859-a986`) thay vì chỉ dừng ở unit test in-memory.
3. **Rà soát cuối phiên:** Không vi phạm thêm bài học nào trong S4–S6; tuân thủ tuyệt đối Rule #15 (không `git push`), Rule #17 (append-only memory), Rule #20 (không rò rỉ secret/PII).

---

## 8. Cập nhật Sau Khi Khắc phục Đầy đủ `QC-F1`..`QC-F7` (Approved 2026-11-26)

Toàn bộ các phát hiện từ phiên QC độc lập ([audit_report_qc_transmute_batch_per_master.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/TransmuteBatchConfig20261126/audit_report_qc_transmute_batch_per_master.md)) đã được khắc phục đúng 1-1 sau khi User `APPROVE` (kèm `DG1+DG2` tại `06_laya_summary_dg1_20261126T105219.json` và `DG3` sau lần sửa cuối tại `06_laya_summary_dg3_20261126T105657.json` đều đạt `gate: PASS` với biên lai `EV-20261126T105444-bf72`, `EV-20261126T105456-04ef`, `EV-20261126T105527-da00`, `EV-20261126T105544-c4bc`):

| Hạng mục | File & Dòng (`wc -l` đo lại sau sửa cuối) | Bằng chứng Vật lý mới (`EV-...`) |
|---|---|---|
| **QC-F1** (Cap initial slice trong `takeFlushBatchLocked`) | `centralized-data-service/internal/handler/master/debounce_lifecycle.go:22-26` (219 dòng) + `debounce_test.go:307-333` (370 dòng) | `EV-20261126T105456-04ef` (`go test -race ./internal/handler/master/...` exit=0) |
| **QC-F2** (Đồng bộ `SetMaxEventsPerBatch` ở direct `HandleTransmute`) | `centralized-data-service/internal/handler/master/transmute_handler.go:246,274,345,613-629` (827 dòng) + `debounce_test.go:335-370` | `EV-20261126T105456-04ef` (`go test -race ./internal/handler/master/...` exit=0) |
| **QC-F3** (Real Postgres Multi-Chunk 74,400 params + Poison-Pill Chunk 2) | `centralized-data-service/internal/service/master/transmuter_batch_size_test.go:298-506` (506 dòng) — bảng 124 cột, 600 events (483 + 117) và 500 events có poison-pill #495 ở chunk 2, tổng đúng 1099 dòng trên Postgres thật | `EV-20261126T105444-bf72`, `EV-20261126T105451-930e` (exit=0) |
| **QC-F4 & QC-F7** (Chặn silent drop + cập nhật stale comment) | `cdc-cms-service/internal/app/commands/master/update_master_spec.go:12-38,113-121` (146 dòng), `create_master.go:234-245` (330 dòng), `transmute_batch_size_test.go:125-144` (144 dòng), `transmute_batch_size_repo_test.go:91-103` (103 dòng) | `EV-20261126T105531-747c`, `EV-20261126T105527-da00`, `EV-20261126T105535-fa45`, `EV-20261126T105606-7ec5` (exit=0) |
| **QC-F5** (AntD v6 `orientation="vertical"` + `precision={0}`) | `cdc-cms-web/src/pages/MasterRegistry.tsx:808` (1663 dòng), `MasterSpecFieldsControl.tsx:182` (190 dòng) | `EV-20261126T105539-bb55` (`tsc` exit=0), `EV-20261126T105608-a290` (`eslint` exit=0), `EV-20261126T105544-c4bc` (`vite build` exit=0) |
| **QC-F6** (Chunk `orphansToDelete` theo `deleteChunkSize = 5000`) | `centralized-data-service/internal/service/master/transmuter.go:639-662` (1834 dòng), `transmuter_mysql.go:124-139` (338 dòng), `transmuter_clickhouse.go:126-141` (362 dòng) | `EV-20261126T105522-06e5`, `EV-20261126T105507-e555`, `EV-20261126T105508-ff1c` (exit=0) |
| **QC-F0** (Cảnh báo vận hành theo `L070`) | 2 tiến trình local `cdc-cms-service` (`PID 33922`, `:8083`) và `centralized-data-service` (`PID 33818`, `:8082`) đang chạy binary khởi động từ `Wed Nov 25 13:36` (`EV-20261126T104217-3af6`); cần User khởi động lại `:8083` trước rồi `:8082` để nạp bản mới. | `EV-20261126T104217-3af6` |

