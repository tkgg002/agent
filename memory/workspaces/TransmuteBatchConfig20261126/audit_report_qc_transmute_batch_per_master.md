---
workspace: TransmuteBatchConfig20261126
suffix: transmute_batch_per_master
audit_type: independent_qc_propose_only
tier: T2
status: PROPOSED_FIXES
updated_at: 2026-11-26T10:45:00+07:00
---

# Independent Adversarial QC Audit Report — Per-Master `Transmute Batch Size` (`transmute_batch_per_master`)

> **Chế độ:** **PROPOSE-ONLY (`L035`, Rule #1, Rule #13)** — Không chỉnh sửa bất kỳ file source code nào trong phiên QC này. Mọi phát hiện đều gắn `file:line`, đối chiếu trực tiếp với kế hoạch đã duyệt (`09_tasks_solution_transmute_batch_per_master.md`), `review_profile.md` (`INV-1..INV-4`, `CP-4`) và biên lai kiểm chứng vật lý (`EV-20261126T104217-3af6`, `EV-20261126T100859-a986`, `EV-20261126T101643-3ec5`).

---

## 1. Executive Issues Summary Table (`L047`)

| ID | Mức độ | Repo & Vị trí (`file:line`) | Tóm tắt phát hiện QC | Trạng thái |
|---|---|---|---|---|
| **QC-F0** | **S0 (Runtime / L070)** | Local daemons `:8083` (`PID 33922`) & `:8082` (`PID 33818`) (`EV-20261126T104217-3af6`) | **2 backend daemon local đang chạy binary cũ từ `Wed Nov 25 13:36` (trước đợt sửa code ngày 2026-11-26)!** Báo cáo trước không kiểm tra `ps`/`lsof` và không cảnh báo cần restart. | Cần User restart sau khi duyệt |
| **QC-F1** | **S1 (Performance / GC)** | `centralized-data-service/internal/handler/master/debounce.go:123-124` + `debounce_lifecycle.go:9-29` | Khi master đặt `transmute_batch_size = 10000`, `td.maxSize` tăng lên `10000`, dẫn đến mỗi idle flush 100ms (dù chỉ 1 event) đều gọi `make([]NatsMsgTask, 0, 10000)` (~2 MB mỗi flush, tăng cấp phát rác GC gấp 20 lần). | Đề xuất fix |
| **QC-F2** | **S1 (Logic / CP-4)** | `centralized-data-service/internal/handler/master/transmute_handler.go:329-345` | Nhánh direct incremental `HandleTransmute` (`recon_execute_heal_segb.go` và core-NATS fallback dòng 242) gọi `getOrCreateDebouncer` rồi `td.Add(msg, req)` mà **không** cập nhật `SetMaxEventsPerBatch`, gây lệch ngưỡng hoặc dính ngưỡng cũ trong `TableDebouncer`. | Đề xuất fix |
| **QC-F3** | **S1 (Test Gap vs Plan §4)** | `centralized-data-service/internal/service/master/transmuter_batch_size_test.go:82-95` vs `09_tasks_solution_transmute_batch_per_master.md:339` | Plan §4 yêu cầu test chia sub-chunk `60000 / keysCount` **trong `runEventBatches` với bảng nhiều cột**, nhưng thực tế chỉ mới viết unit test gọi hàm toán học thuần `sqlSafeBatchChunkLimit`, chưa chạy vòng lặp multi-chunk thật và chưa test poison-pill ở chunk 2. | Đề xuất fix |
| **QC-F4** | **S2 (Silent No-Op Risk / L069)** | `cdc-cms-service/internal/app/commands/master/update_master_spec.go:112-121` & `create_master.go:234-241` | Khi `cmd.TransmuteBatchSize != nil` mà `h.masterRepo` (nếu về sau bị bọc decorator) không cài `masterSpecWithBatchSizeUpdater` hoặc `transmuteBatchSizeWriter`, handler âm thầm bỏ qua batch size và vẫn trả `200`/`201`. (Hiện tại `server.go:156` truyền trực tiếp `*masterRepoGorm` nên chưa lỗi ở prod.) | Đề xuất fix |
| **QC-F5** | **S2 (Frontend AntD v6 & Input)** | `cdc-cms-web/src/pages/MasterRegistry.tsx:808` & `MasterSpecFieldsControl.tsx:178-188` | (a) Dòng 808 dùng prop deprecated AntD v6 `<Space direction="vertical">` trong khi `package.json` chạy `"antd": "^6.3.5"` và dòng 1242, 1377 dùng `orientation="vertical"`; (b) `InputNumber` thiếu `precision={0}` nên gõ số thập phân (vd `500.5`) sẽ gửi float gây lỗi `invalid_body` chung chung từ backend. | Đề xuất fix |
| **QC-F6** | **S2 (Amplified Pre-existing Cap)** | `centralized-data-service/internal/service/master/transmuter.go:638-646` (và `transmuter_mysql.go:124`, `transmuter_clickhouse.go:126`) | Bước 3 xóa orphan truyền toàn bộ slice `orphansToDelete` không chunk vào `DELETE FROM ... WHERE _gpay_id IN (?)`. Khi nâng `transmute_batch_size` lên `10000` trên bảng `flatten` (nhiều phần tử con mỗi dòng), số ID vượt trần `65,535` bind params sẽ gây lỗi SQL. | Đề xuất fix |
| **QC-F7** | **S3 (Stale Comment)** | `cdc-cms-service/internal/app/commands/master/update_master_spec.go:16-17` | Comment đầu file vẫn ghi *"CHỈ sửa được khi schema_status <> 'approved'"*, trái ngược với code thật (`WHERE id = ?`) và Alert UI tại `MasterRegistry.tsx:1381`. | Đề xuất fix |

---

## 2. Kiểm tra Suy diễn, Báo cáo Thiếu Trung thực & Sai lệch so với Plan (`L028`, `L070`)

### 2.1. Sai sót trong Báo cáo Cũ (`audit_report_transmute_batch_per_master.md`)
1. **Vi phạm `L070` (Chưa kiểm tra tiến trình daemon đang hoạt động — `EV-20261126T104217-3af6`):**
   - Lệnh `ps -p 33801,33818,33922 -o pid,lstart,comm` (`EV-20261126T104217-3af6`) và `lsof` xác nhận:
     - `cdc-cms-service` (`PID 33922`, cổng `:8083`, `cwd: cdc-cms-service`) khởi chạy lúc **`Wed Nov 25 13:36:35`** → đang chạy **binary cũ**, chưa có API `transmute_batch_size`.
     - `centralized-data-service` (`PID 33818`, cổng `:8082`, `:9090`, `:6060`, `cwd: centralized-data-service`) khởi chạy lúc **`Wed Nov 25 13:36:31`** → đang chạy **binary cũ**, vẫn dùng `batchSize = 2000` cố định.
     - `cdc-cms-web` (`PID 33801`, Vite `:5173`, khởi chạy `Wed Nov 25 13:36:29`) → Vite HMR nạp FE mới, nhưng gọi vào `:8083` cũ sẽ không lưu được `transmute_batch_size`.
   - Báo cáo trước kết luận Done mà không kiểm tra PID và thời gian khởi chạy tiến trình local là **thiếu trung thực vận hành theo `L070`**.
2. **Đánh bóng phạm vi kiểm thử ở báo cáo cũ (Overclaiming):**
   - Báo cáo cũ ghi Gate G4 đã kiểm chứng `60000 / keysCount`, nhưng thực tế mới chỉ test hàm toán học thuần `sqlSafeBatchChunkLimit` (`transmuter_batch_size_test.go:82-95`), chưa test chạy vòng lặp multi-chunk trong `runEventBatches`.
   - Kế hoạch §4 ghi chạy `go test ./... -count=1` cho `cdc-cms-service`, nhưng báo cáo trước chỉ nêu 1 test fail sẵn có (`TestCreateMasterHandler_LivePostgres_EnforcesMongoDefaultDatabase`). Khi QC chạy toàn bộ `go test ./... -count=1` trên `cdc-cms-service`, ghi nhận tổng cộng 6 package đang fail sẵn có (tất cả đều ngoài diff của task này): `internal/api/system`, `internal/app/commands/master` (`MongoDefaultDatabase`), `internal/infra/persistence/system`, `pkgs/natsconn`, `test/internal/api` (`TestMasterConnection_Update`), `test/internal/infra/observability/probes`. Toàn bộ package chứa thay đổi của task (`internal/api/master`, `internal/infra/persistence/master`, `internal/domain/master`, `internal/router`, `test/internal/api/dto`, `test/internal/app/commands`, `test/internal/app/queries`) đều đạt `exit=0` (`EV-20261126T100458-de00`, `EV-20261126T100502-c5c3`, `EV-20261126T100506-1d03`, `EV-20261126T100552-2541`).

### 2.2. Đối chiếu Sai lệch Thực thi so với Plan (`09_tasks_solution_transmute_batch_per_master.md` — `L028`)
1. **`master_repo_gorm.go:368,386,404`:** Plan §3.2 dùng `updated_at = NOW()` và không liệt kê sửa `UpdateSpec`. Thực thi đã đổi sang `updated_at = CURRENT_TIMESTAMP` (cả hàm cũ `UpdateSpec`) để chạy SQLite test. *(Trên PostgreSQL, `CURRENT_TIMESTAMP` tương đương `NOW()` về kiểu `TIMESTAMPTZ` nên không phá `INV-1`, nhưng cần ghi nhận rõ là sai lệch so với Code Demo).*
2. **`cdc-cms-web`:** Plan §3.3 viết inline `if/else` và `<InputNumber>` trong `MasterRegistry.tsx`. Thực thi đã tách thành `src/components/master/masterBatchSize.ts` và `TransmuteBatchSizeField` trong `MasterSpecFieldsControl.tsx`. *(Đây là cải thiện đúng đắn vì `MasterRegistry.tsx` nằm trong `forbidden_ifelse_files` của `.agent-project.json` và tránh lỗi `react-refresh/only-export-components`, đạt `exit=0` tại `EV-20261126T101643-3ec5`).*
3. **`MasterRegistry.tsx:491`:** Tự bổ sung `setForm((prev) => ({ ...prev, transmute_batch_size: null }))` trong `createMut.onSuccess` (không có trong Plan §3.3) để tránh rò rỉ giá trị override sang lần tạo master kế tiếp — hợp lý và an toàn (`EV-20261126T101147-c612`, `EV-20261126T101151-17ec`).

---

## 3. Kiểm tra Tuân thủ Architecture, Core Systems & Design Pattern (`review_profile.md`)

| Tiêu chí | Đánh giá | Bằng chứng (`file:line` / `EV-...`) |
|---|---|---|
| **Layer order & Screaming/Clean Architecture (`INV-3`)** | **Đạt** | `cdc-cms-service`: `api → app/commands,queries → infra/persistence`; `centralized-data-service`: `handler → service → repository → model`; `cdc-cms-web`: `pages → components/master`. |
| **Backward compatibility & Open-Closed (`INV-1`, `INV-2`, `INV-4`)** | **Đạt** | Giữ nguyên chữ ký `ports.MasterRepo`, `NewTransmuterModule`, `NewTransmuteHandler`, `NewTableDebouncer`; field FE `transmute_batch_size?: number \| null` optional; fallback `NULL` giữ nguyên `2000`, `500`, `1000`. |
| **Write-owner `cdc_system.master_binding` (§3.4)** | **Đạt** | Chỉ `cdc-cms-service` ghi `transmute_batch_size`; `centralized-data-service` chỉ `SELECT`. |
| **Chokepoint `CP-4` (`TransmuteHandler` + `TableDebouncer` + `TransmuterModule`)** | **Chưa trọn vẹn (`QC-F1`, `QC-F2`)** | Nhánh JetStream (`handleTransmuteShadowWithOutcome:232`) đồng bộ đúng nhưng nhánh direct `HandleTransmute:329-344` chưa đồng bộ; `takeFlushBatchLocked:22` cấp phát thừa khi `maxSize = 10000`. |
| **4 Master Target Engines (`PG`, `Mongo`, `MySQL`, `ClickHouse`)** | **Đạt kèm lưu ý `QC-F6`** | `bulkUpsertMaster` phân nhánh cho cả 4 đích đều chạy qua `resolveBatchSize` / `resolveEventBatchSize` và `sqlSafeBatchChunkLimit`; riêng orphan hard-delete bước 3 (`transmuter.go:640`, `transmuter_mysql.go:124`, `transmuter_clickhouse.go:126`) cần chunk `orphansToDelete`. |
| **God-file & `forbidden_ifelse_files` (§4.5)** | **Đạt** | Không thêm `if/else` mới vào `MasterRegistry.tsx`, `transmuter.go` hay `transmuter_events_batch.go`. |
| **Security & PII (`B-SEC-02`, Rule #20)** | **Đạt** | 100% SQL parameterized (`?`), không log `_raw_data`, không lộ secret hoặc PII, không chạy `git push`. |

---

## 4. Kết quả Cổng Kiểm định `/laya_router` cho QC Audit (`DG3`)

- **Summary:** `06_laya_summary_dg3_20261126T104332.json` — chạy trên primary **VegaML** (`http://127.0.0.1:8222/v1/predict`, `trusted_rounds: ["r2"]`).
- **Kết quả xác thực từng phát hiện QC:**
  - `QC-F2`, `QC-F4`, `QC-F5B`: **ACCEPT** ngay vòng đầu (`r2` `CORRECT` và `r3` `YES`).
  - `QC-F1`, `QC-F3`, `QC-F5A`, `QC-F6`: đều được `r2` đánh giá `CORRECT` (0.464–0.492) và `r3` `YES` (0.736–0.905) → `FLAG` cận biên 0.50; đã resolve đầy đủ kèm `REF:` đường dẫn tuyệt đối trên đĩa (`EV-20261126T104217-3af6`, `EV-20261126T100859-a986`, `EV-20261126T101643-3ec5`) → **`gate: PASS`**.
- **Ghi nhận tự kiểm định bằng chứng trong lượt chạy DG3 đầu (`06_laya_summary_dg3_20261126T104259.json`):** Lần chạy đầu `QC-F1` bị `BLOCK` vì trích dẫn bắt đầu từ dòng 21 mà bỏ mất phần khai báo hàm và điều kiện `if len(td.tasks) == 0` ở dòng 9–12. Khi bổ sung đầy đủ dòng 9–30, VegaML xác nhận `CORRECT` và `YES`.

---

## 5. Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)

1. **Tự phê bình thẳng thắn sau vòng QC gắt gao:**
   - **Điểm làm tốt:** Sau khi bị nhắc ở đầu phiên, đã ghi bài học `L116`, bám sát chuẩn `Snapshot Batch Size (snapshot.v2)`, giữ nguyên backward compatibility (`INV-1..INV-4`), và viết được bài test Real Postgres End-to-End thật (`EV-20261126T100859-a986`) cùng `-race` (`EV-20261126T100927-845d`).
   - **Điểm làm ẩu / chủ quan cần chấn chỉnh ngay:**
     1. **Quên kiểm tra tiến trình sống (`L070`):** Đóng task mà không chạy `ps` và `lsof` kiểm tra `cdc-cms-service :8083` và `centralized-data-service :8082` đang chạy binary cũ từ `Wed Nov 25 13:36` (`EV-20261126T104217-3af6`). Nếu User mở web `:5173` thử ngay sẽ thấy API không nhận field mới.
     2. **Đọc thiếu file lân cận (`debounce_lifecycle.go`):** Khi nới `td.maxSize` lên `10000` trong `debounce.go`, đã không đọc `debounce_lifecycle.go:22` (`make([]NatsMsgTask, 0, td.maxSize)`), để lọt rủi ro cấp phát ~2 MB mỗi idle flush 100ms (`QC-F1`).
     3. **Bỏ sót đường nhánh phụ của Chokepoint `CP-4`:** Chỉ nối `SetMaxEventsPerBatch` ở `handleTransmuteShadowWithOutcome` mà quên kiểm tra `HandleTransmute` (`transmute_handler.go:329-345`, `QC-F2`).
     4. **Viết test chưa khớp 100% lời hứa trong Plan §4 (`L028` / `L067`):** Hứa test sub-chunk `60000 / keysCount` trong `runEventBatches` nhưng mới chỉ unit-test hàm tính `sqlSafeBatchChunkLimit` (`QC-F3`).
2. **Kiểm tra trùng lặp `lessons.md` (Rule #5):**
   - Toàn bộ 4 lỗi quy trình trên đều khớp trực tiếp các bài học đã có sẵn (`L070` kiểm tra PID/daemon sống, `L069` truy vết đủ mọi caller của chokepoint, `L028` đồng nhất 1-1 với Plan/Test Plan, `L067` test thực tế thay vì chỉ helper rời) → **KHÔNG** ghi trùng vào `lessons.md`, mà biến thẳng thành hành động khắc phục cụ thể cho đợt sửa kế tiếp (sau khi User `APPROVE`).

---

## 6. Đề xuất Khắc phục Cụ thể (Propose-Only — Chờ `APPROVE` trước khi sửa)

Nếu anh đồng ý **`approve`**, em sẽ thực hiện đúng 1-1 các hạng mục sau rồi chạy lại full verification + DG3:

1. **`QC-F1` (`centralized-data-service/internal/handler/master/debounce_lifecycle.go:22`):**
   ```go
   initCap := td.maxSize
   if td.baseMaxSize > 0 && initCap > td.baseMaxSize {
       initCap = td.baseMaxSize
   }
   td.tasks = make([]NatsMsgTask, 0, initCap)
   ```
2. **`QC-F2` (`centralized-data-service/internal/handler/master/transmute_handler.go:243,271,339`):**
   - Thêm `TransmuteBatchSize *int` (`json:"transmute_batch_size,omitempty"`) vào `TransmuteRequest` (truyền từ nhánh core-NATS fallback dòng 243).
   - Trong `HandleTransmute` (dòng 339): nếu `req.TransmuteBatchSize != nil` thì gọi `td.SetMaxEventsPerBatch(resolveDebouncerMaxEvents(req.TransmuteBatchSize))`; nếu `nil` và `req.MasterBindingID > 0` cùng `h.masterBindingRepo != nil` thì tra cứu `GetByID` để đồng bộ `SetMaxEventsPerBatch` (tránh stale threshold khi heal).
3. **`QC-F3` (`centralized-data-service/internal/service/master/transmuter_batch_size_test.go`):**
   - Thêm integration test trên Postgres thật cho `runEventBatches` với bảng rộng cột và số dòng kích hoạt nhiều hơn 1 sub-chunk `60000 / keysCount`, cộng 1 bản ghi poison-pill ở chunk 2 xác minh fallback tuần tự không đếm đúp `res.Written` và không vượt trần 65,535 bind params.
4. **`QC-F4` & `QC-F7` (`cdc-cms-service/internal/app/commands/master/update_master_spec.go` & `create_master.go`):**
   - Khi `cmd.TransmuteBatchSize != nil` mà `h.masterRepo` không cài `masterSpecWithBatchSizeUpdater` hoặc `transmuteBatchSizeWriter`, trả lỗi tường minh thay vì âm thầm bỏ qua; cập nhật comment cũ dòng 16–17 cho khớp hành vi thực tế; bổ sung test wiring từ `persistenceMaster.NewMasterRepo(db)`.
5. **`QC-F5` (`cdc-cms-web`):**
   - Đổi `<Space direction="vertical" size={4}>` sang `<Space orientation="vertical" size={4}>` tại `MasterRegistry.tsx:808`.
   - Thêm `precision={0}` vào `<InputNumber>` trong `MasterSpecFieldsControl.tsx:178-187`.
6. **`QC-F6` (`centralized-data-service/internal/service/master/transmuter.go:639`, `transmuter_mysql.go:124`, `transmuter_clickhouse.go:126`):**
   - Chunk `orphansToDelete` theo lô `5000` khi thực thi `DELETE ... WHERE _gpay_id IN (?)`.
7. **`QC-F0` (Vận hành local sau khi hoàn tất fix):**
   - Phối hợp cùng anh khởi động lại tiến trình `cdc-cms-service` (`:8083`) trước, sau đó `centralized-data-service` (`:8082`) để nạp binary mới.
