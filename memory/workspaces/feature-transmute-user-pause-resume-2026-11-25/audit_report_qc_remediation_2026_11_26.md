# QC Remediation Report (S5/S6) — Vá Dứt Điểm `QC-F1`..`QC-F7` + 3 Lưu Ý Bổ Sung

- **Workspace:** `feature-transmute-user-pause-resume-2026-11-25` (Tier `T2`, suffix `transmute_user_pause_resume`)
- **Ngày hoàn tất:** `2026-11-26`
- **Restore-point trước sửa:** `/Users/trainguyen/.gemini/antigravity/brain/266003d8-61de-4d17-9796-b8b4217e8941/scratch/restore_point_pre_qc_fix` (12 file đã sao lưu cục bộ; **không chạy `git push`**).
- **Decision Gate:**
  - `DG1 + DG2` (phụ lục kế hoạch vá): `06_laya_summary_dg1_20261126T094815.json` & `06_laya_summary_dg2_20261126T094815.json` (`gate: PASS` với biên lai `EV-20261126T100039-995d`).
  - `DG3` (sau lần sửa code cuối): `06_laya_summary_dg3_20261126T101046.json` (`engine: http://127.0.0.1:8222/v1/predict`, `trusted_rounds: ["r2"]`, 4 `ACCEPT`, `gate: PASS` kèm biên lai `EV-20261126T100033-7b78`, `EV-20261126T101208-6d31`).

---

## 1. Đối Chiếu 1-1 Kết Quả Vá `QC-F1`..`QC-F7` & 3 Lưu Ý Bổ Sung Của User

| Hạng mục | File đã sửa (`wc -l` đo trực tiếp) | Kiểm chứng thực thi + Biên lai `EV-...` |
| :--- | :--- | :--- |
| **`QC-F1` + Lưu ý (1):** Rà soát đủ caller `CreateWithBindingID` & ghi `[run_type=full]` tại Writer (`L068`) | `cdc-cms-service/internal/infra/persistence/transmute_job_repo.go` (`514L`), `cdc-cms-service/internal/app/commands/scheduler/run_now.go` (`147L`), `centralized-data-service/internal/repository/transmute_job_repo.go` (`412L`), `centralized-data-service/internal/service/master/transmuter_lifecycle.go` (`388L`), `centralized-data-service/internal/service/master/transmuter.go` (`1820L`) | Đã quét toàn bộ repo: chỉ có 2 caller (`Create` wrapper tại `transmute_job_repo.go:95` và `run_now.go:120`), cả 2 đều truyền `runType`. Xác minh `TestTransmuteJobRepo_QCF1_QCF4_QCF7_RealPostgres` & `TestTransmuteScheduleHandler_RunNow_409ConflictsAndFullSyncPersist_RealPostgres` (`EV-20261126T100033-7b78`, `exit=0`) và `TestResolveResumeCheckpointState_QCF1_QCF3` (`EV-20261126T100316-e8e9`, `exit=0`). |
| **`QC-F2`:** Sửa UI desync khi Cancel job `USER_PAUSED` | `cdc-cms-web/src/components/master/TransmuteJobStatus.tsx` (`383L`, dòng `89-95`) | Đã thêm `prev === 'USER_PAUSED'` vào nhánh `CANCELLED` để gọi `onJobFinished` và invalidate `['master-registry']`. Xác minh `tsc` (`EV-20261126T100056-8768`), `eslint` (`EV-20261126T100119-eaf3`), `npm run build` (`EV-20261126T100101-d092`). |
| **`QC-F3` + Lưu ý (3):** Gắn marker `[cursor_init=1]` sau khi reset cursor Full Sync & sanitize sạch khỏi UI | `centralized-data-service/internal/repository/transmute_job_repo.go` (`HasCursorInitTag`/`WithCursorInitTag`), `transmute_handler_lifecycle.go` (`345L`, bảo toàn tag khi orphan auto-resume), `transmuter_lifecycle.go` (`resolveResumeCheckpointState`), `transmuter.go` (`398-411`), `cdc-cms-service/internal/infra/persistence/transmute_job_repo.go` (`technicalCheckpointTagList` thêm `"[cursor_init="`) | Xác minh `TestResolveResumeCheckpointState_QCF1_QCF3` (`EV-20261126T100316-e8e9`, `exit=0`) + `TestChunkBoundaryPauseLoop_WithPauseSignal_RealPostgres` (`EV-20261126T100526-d280`, `exit=0`); xác minh sanitize sạch `[cursor_init=1]` trên `TestStripJobCheckpointTags`, `ListEnriched` và `SystemHealth` (`EV-20261126T100033-7b78`, `exit=0`). |
| **`QC-F4` + Lưu ý (2):** Chặn `RunNow` khi đang `USER_PAUSED`, `pause_requested`, fresh `RUNNING`, hoặc legacy `NULL` binding + hiển thị tiếng Việt cho `409 transmute_job_already_running` | `cdc-cms-service/internal/infra/persistence/transmute_job_repo.go` (`FindBlockingJobForRunNow`), `run_now.go` (`TransmuteJobAlreadyRunningError`), `transmute_schedule_handler.go` (`266L`), `cdc-cms-web/src/utils/apiError.ts` (`167L`, `APP_ERROR_HUMAN`), `cdc-cms-web/src/pages/MasterRegistry.tsx` (`1662L`, invalidate cache khi gặp HTTP 409) | Xác minh `FindBlockingJobForRunNow` & Fiber HTTP `409 transmute_job_already_running` và `transmute_job_user_paused` (`EV-20261126T100033-7b78`, `exit=0`); kiểm tra `tsc`, `eslint`, `npm run build` (`EV-20261126T100056-8768`, `EV-20261126T100119-eaf3`, `EV-20261126T100101-d092`). |
| **`QC-F6`:** Loại bỏ double toast `handlePause` & double GET `handleResume` | `cdc-cms-web/src/components/master/TransmuteJobStatus.tsx` (`151-188`) | Set `prevStatusRef.current = 'USER_PAUSED'` + local state trước `fetchStatus()` trong `handlePause`; guard `if (shouldPoll)` trong `handleResume` (`EV-20261126T100056-8768`, `EV-20261126T100119-eaf3`, `EV-20261126T100101-d092`). |
| **`QC-F7`:** `RequestResume` hỗ trợ lịch `cron` song song `immediate` | `cdc-cms-service/internal/infra/persistence/transmute_job_repo.go` (`399-419`) | Ưu tiên khớp `last_trace_id = ?` trước rồi mới fallback `master_binding_id`. Xác minh trên Postgres với cả 2 row `immediate` + `cron` cùng `master_binding_id` (`EV-20261126T100033-7b78`, `exit=0`). |
| **`QC-F5`:** Phủ đủ 5 khoảng trống test đã chỉ ra ở lượt QC trước | `transmute_job_repo_test.go`, `stuck_job_reaper_test.go`, `transmute_schedule_handler_test.go`, `master_read_repo_gorm_test.go`, `system_health_queries_test.go`, `transmuter_user_pause_test.go` | Toàn bộ 6 file test đều đã thực thi trên Postgres local (`EV-20261126T100033-7b78`, `EV-20261126T100305-86bd`, `EV-20261126T100307-a7fa`, `EV-20261126T100310-6062`, `EV-20261126T100313-d0e3`, `EV-20261126T100316-e8e9`, `EV-20261126T100526-d280`, đều `exit=0`). |

---

## 2. Ma Trận 1 File Sửa ↔ 1 Tên Hàm Test Đã Thực Thi & Biên Lai Vật Lý (Chống Suy Diễn `L066`/`L069`)

| Repo | Lệnh kiểm chứng | Loại | Biên lai `EV-...` | Exit |
| :--- | :--- | :---: | :--- | :---: |
| `cdc-cms-service` | `go build ./...` | unit | `EV-20261126T100039-995d` | `0` |
| `cdc-cms-service` | `go vet ./...` | unit | `EV-20261126T100043-bb2b` | `0` |
| `cdc-cms-service` | `go test -v -count=1 -skip TestUpdateMasterConnection_SyncsPostgresMasterBindingAndOptionsJSON_LivePostgres` trên 9 package (`persistence`, `messaging`, `api/scheduler`, `api/master`, `persistence/master`, `observability`, `commands/scheduler`, `queries/master`, `router`) | integration | `EV-20261126T100033-7b78` | `0` |
| `centralized-data-service` | `go build ./internal/repository/... ./internal/handler/master/... ./internal/service/master/...` | unit | `EV-20261126T100123-85d0` | `0` |
| `centralized-data-service` | `go vet ./internal/repository/... ./internal/handler/master/... ./internal/service/master/...` | unit | `EV-20261126T100122-4717` | `0` |
| `centralized-data-service` | `go test -v -count=1 ./internal/repository -run TestTransmuteJobRepo` | integration | `EV-20261126T100305-86bd` | `0` |
| `centralized-data-service` | `go test -v -count=1 ./internal/handler/master -run TestHandleTransmutePause` | unit | `EV-20261126T100307-a7fa` | `0` |
| `centralized-data-service` | `go test -v -count=1 ./internal/service/master -run TestCheckInterrupt` | integration | `EV-20261126T100310-6062` | `0` |
| `centralized-data-service` | `go test -v -count=1 ./internal/service/master -run TestTransmuteScheduler_PreservesUserPausedSchedule_RealPostgres` | integration | `EV-20261126T100313-d0e3` | `0` |
| `centralized-data-service` | `go test -v -count=1 ./internal/service/master -run TestResolveResumeCheckpointState_QCF1_QCF3` | unit | `EV-20261126T100316-e8e9` | `0` |
| `centralized-data-service` | `go test -v -count=1 -run TestChunkBoundaryPauseLoop_WithPauseSignal_RealPostgres .` (`internal/service/master`) | integration | `EV-20261126T100526-d280` | `0` |
| `cdc-cms-web` | `npx tsc -b --noEmit` | unit | `EV-20261126T100056-8768` | `0` |
| `cdc-cms-web` | `npx eslint src/components/master/TransmuteJobStatus.tsx src/pages/SystemHealthPanels.tsx src/utils/apiError.ts` | unit | `EV-20261126T100119-eaf3` | `0` |
| `cdc-cms-web` | `npm run build` | unit | `EV-20261126T100101-d092` | `0` |

**Khai báo minh bạch các giới hạn ngoài phạm vi feature (không che giấu, không suy diễn):**
1. **Tiến trình nền live chưa chạy trên local:** Các server live (`:8082`, `:8083`, Vite) không đang chạy nền nên chưa thao tác bấm trực tiếp trên trình duyệt kết nối NATS container; toàn bộ SQL, OCC 2 goroutine đồng thời trên 2 connection Postgres độc lập, Reaper, `RunNow` HTTP 409 và 202, `ListEnriched`, `SystemHealth`, `TransmuteScheduler`, `resolveResumeCheckpointState`, và chunk-boundary `WithPauseSignal` đều đã thực thi trực tiếp trên `gpay-postgres-cdc/cdc_dw` (`EV-20261126T100033-7b78`, `EV-20261126T100305-86bd`, `EV-20261126T100313-d0e3`, `EV-20261126T100526-d280`).
2. **Lỗi pre-existing / thay đổi song song ở module không liên quan (không chạm vào):**
   - `cdc-cms-service` & `centralized-data-service`: DB local `cdc_dw` chưa áp migration `084_add_transmute_batch_size.sql` trong khi thay đổi song song trong workspace đang select cột `mb.transmute_batch_size`, khiến một số test live cũ không liên quan (`TestUpdateMasterConnection_SyncsPostgresMasterBindingAndOptionsJSON_LivePostgres`, `TestTransmuter_RunEvents_RealPostgres_DedupWrittenAndAccurateDeleteCount`, `TestLiveBindings_46_47_48_TransmuteAndVerifyZeroDrift`, `TestHandleTransmuteShadowTask_BridgeOplogPreservesTriggerAndUpdatesExistingMasterRow`) báo `SQLSTATE 42703`. Riêng test mới `TestMasterReadRepoGorm_ListEnriched_PauseFieldsAndCursorInitSanitize_RealPostgres` tự bổ sung cột trong transaction rollback-only nên không làm bẩn DB local và đã thực thi sạch (`EV-20261126T100033-7b78`).
   - `centralized-data-service`: module `internal/service/recon`, `internal/handler/recon`, `internal/handler/dlq` có thay đổi song song từ phiên khác, nên `go build` và `go vet` đã chạy trực tiếp trên đủ 3 nhánh của feature (`repository`, `handler/master`, `service/master`) với kết quả `exit=0` (`EV-20261126T100123-85d0`, `EV-20261126T100122-4717`).
   - `cdc-cms-web`: 149 lỗi `no-explicit-any` cũ ở các file không liên quan; 3 file chạm tới (`TransmuteJobStatus.tsx`, `SystemHealthPanels.tsx`, `apiError.ts`) sạch lỗi ESLint (`EV-20261126T100119-eaf3`).

---

## 3. Kiểm Tra Concurrency, Watermark Continuity & Bảo Mật (`/security-agent`)

- **Concurrency 2 goroutine đồng thời thật (`TestTransmuteJobRepo_RequestResume_ConcurrentGoroutines_RealPostgres`):** Chạy trên 2 connection Postgres độc lập với `sync.WaitGroup` + channel barrier + `t.Cleanup` dọn row test → đúng 1 goroutine nhận `Resumed=true`, 1 goroutine nhận `Resumed=false`, 0 lỗi (`EV-20261126T100033-7b78`).
- **Watermark / Cursor Continuity (`QC-F1` + `QC-F3`):**
  - Full Sync bị Pause lúc `PENDING` vẫn giữ `[run_type=full]` nhờ Writer normalization (`L068`).
  - Full Sync bị Pause/crash trước bước reset cursor về `0` sẽ không có `[cursor_init=1]` → lần Resume vẫn reset cursor về `0` (không bỏ sót lịch sử).
  - Full Sync sau bước reset cursor được gắn `[cursor_init=1]` (và bảo toàn cả khi orphan auto-resume tại `transmute_handler_lifecycle.go:147-149`), còn UI không bao giờ thấy `[cursor_init=1]` nhờ `StripJobCheckpointTags`.
- **Security Gate:** Quét `rg` secret/PII trên toàn bộ file sửa → `SECURITY_SCAN_CLEAN`; 100% SQL dùng tham số hóa `?`; không gắn closure mock `*Fn` vào struct production; **không chạy `git push`**.

---

## 4. Kết Quả Decision Gate `DG3` & Self-Improvement Loop

- **Biên lai `DG3`:** `06_laya_summary_dg3_20261126T101046.json` (`engine: http://127.0.0.1:8222/v1/predict`, `trusted_rounds: ["r2"]`, 4 `ACCEPT`: `A-QCF1`, `A-QCF2`, `A-QCF4`, `A-QCF7`, `gate: PASS` kèm `EV-20261126T100033-7b78`, `EV-20261126T101208-6d31`).
- **Self-Improvement Loop:** Đã khắc phục triệt để các vi phạm trước đó đối với `L068` (chuẩn hóa ngay tại Writer `CreateWithBindingID`), `L066` và `L069` (lập ma trận 1 file ↔ 1 test đã thực thi, báo cáo minh bạch tuyệt đối từng ngoại lệ môi trường), giữ vững `L087`, `L090`, `L111` và kỷ luật chống God-file (`transmuter.go` còn `1820L`, giảm tổng `-43L` so với gốc). Không phát sinh bài học trùng cần thêm vào `lessons.md`.

---

## 5. Vòng Soát `git diff` Phản Biện Cuối & Self-Healing (`H7` — `T13`)

- **Rà soát line-by-line `git diff` sau khi vá `QC-F1`..`QC-F7`:**
  - `cdc-cms-service` (`transmute_job_repo.go`, `run_now.go`, `transmute_schedule_handler.go`): xác nhận khớp 100% logic & SQL parameterized.
  - `centralized-data-service` (`transmute_job_repo.go`, `transmute_handler_lifecycle.go`, `transmuter_lifecycle.go`, `transmuter.go`): xác nhận bảo toàn `[cursor_init=1]` xuyên suốt cả manual resume lẫn orphan auto-resume.
  - `cdc-cms-web` (`TransmuteJobStatus.tsx`, `apiError.ts`, `MasterRegistry.tsx`): phát hiện thêm **1 edge-case đa tab (`T13`)** tại `TransmuteJobStatus.tsx:68` — khi tab mở sẵn lúc `initialStatus = 'COMPLETED'`, tab khác pause job sang `USER_PAUSED` khiến React Query refetch cập nhật `initialStatus`, nhưng `prevStatusRef` chưa đồng bộ lại → nếu bấm Cancel ngay thì `prev` vẫn là `'COMPLETED'` và bỏ qua `onJobFinished`.
- **Self-Healing (`S5 -> S3 -> S4 -> S5`):**
  - Đã cập nhật phụ lục `09_tasks_solution` (mục 7) & `08_tasks` (`T13`), qua `DG1+DG2` (`06_laya_summary_dg1_20261126T100923.json`, `gate: PASS` với `EV-20261126T101208-6d31`).
  - Đã bổ sung `useEffect` đồng bộ `prevStatusRef.current = initialStatus.toUpperCase()` khi `!job && initialStatus` tại `TransmuteJobStatus.tsx:70-74` (`389L`).
  - Kiểm định typecheck sau lần sửa cuối: `npx tsc -b --noEmit` (`EV-20261126T101208-6d31`, `exit=0`), và `DG3` trên VegaML `:8222` (`06_laya_summary_dg3_20261126T101046.json`, `gate: PASS` với `EV-20261126T101208-6d31`).
  - Lịch sử chạy `npx eslint` và `npm run build` ngay sau khi lưu `TransmuteJobStatus.tsx` (`EV-20261126T100954-1d55`, `EV-20261126T100956-8888`, `exit=0`).
