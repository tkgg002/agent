# QC Deep Audit Report (Propose-Only) — Transmute User Pause / Resume

- **Workspace:** `feature-transmute-user-pause-resume-2026-11-25` (Tier `T2`)
- **Ngày Audit:** `2026-11-26`
- **Chế độ:** **STRICTLY PROPOSE-ONLY** (`L034`, Rule #1A, Rule #13 — chỉ đọc, phản biện, báo cáo và đề xuất Code Demo; **0 file source code bị sửa** trong lượt audit này, xác minh qua `EV-20261126T093352-54ac`, `EV-20261126T093759-b70d`, `EV-20261126T093800-cc0d`)
- **Phạm vi kiểm định:** Toàn bộ 21 file đã tạo/chỉnh sửa thuộc feature trên 3 repo (`cdc-cms-service`, `centralized-data-service`, `cdc-cms-web`), đối chiếu ngược 1-1 với `01_requirements_transmute_user_pause_resume.md`, `09_tasks_solution_transmute_user_pause_resume.md`, `audit_report_transmute_user_pause_resume.md`, kiến trúc hệ thống (`.agent-project.json`, CQRS/DDD, OCC, NATS broadcast vs queue) và hệ thống bài học (`lessons/INDEX.md`, `L034`, `L066`, `L068`, `L069`, `L087`, `L090`, `L111`).
- **Kết luận QC (Verdict):** **`REQUEST_CHANGES`** — Phát hiện **7 lỗi thực tế đã xác minh (`VERIFIED` 100% qua `file:line`)**: **1 P0 (Critical)**, **4 P1 (High)**, **2 P2 (Medium)**; bao gồm **1 lỗi nói quá / suy diễn (`QC-F5`)** trong báo cáo `audit_report_transmute_user_pause_resume.md:73`.
- **Decision Gate `DG3`:** Đã kiểm định qua `laya_gate.py run --stage dg3` (`06_laya_summary_dg3_20261126T093731.json`, `trusted_rounds: ["r3"]`, 4 `ACCEPT` + 2 `FLAG -> RESOLVED` kèm `REF:` tuyệt đối tại `04_decisions_feature-transmute-user-pause-resume-2026-11-25.md`, `gate: PASS` với biên lai `EV-20261126T093352-54ac`, `EV-20261126T093759-b70d`, `EV-20261126T093800-cc0d`).

---

## 1. Bảng Tổng Hợp Phát Hiện QC (`QC-F1`..`QC-F7`)

| ID | Mức độ | Repo / Vị trí chính (`file:line`) | Phân loại | Trạng thái | Tóm tắt lỗi thực tế |
| :--- | :---: | :--- | :--- | :---: | :--- |
| **`QC-F1`** | **P0 Critical** | `cdc-cms-service/internal/app/commands/scheduler/run_now.go:105-118` & `centralized-data-service/internal/service/master/transmuter.go:212-216` | Data Semantics / `L068` | `VERIFIED` | `CreateWithBindingID` không ghi `[run_type=full]` khi tạo job `PENDING`. Nếu bấm Pause lúc còn `PENDING`, `error_message` rỗng → khi bấm Resume, `RequestResume` (`transmute_job_repo.go:387-390`) âm thầm hạ cấp Full Sync thành `incremental`. |
| **`QC-F2`** | **P1 High** | `cdc-cms-web/src/components/master/TransmuteJobStatus.tsx:83-98` | UI State Desync | `VERIFIED` | Nhánh `CANCELLED` chỉ kiểm tra `activeJobId \|\| prev === 'RUNNING' \|\| prev === 'PENDING' \|\| prev === 'PAUSED'`, **thiếu `prev === 'USER_PAUSED'`**. Bấm Cancel trên job `USER_PAUSED` không gọi `onJobFinished` → cache `['master-registry']` không invalidate → modal Đồng bộ vẫn kẹt cảnh báo `USER_PAUSED` và khóa nút `Chạy ngay` cho tới khi F5. |
| **`QC-F3`** | **P1 High** | `centralized-data-service/internal/service/master/transmuter.go:222-263`, `405-413` | Cursor Race Window | `VERIFIED` | `isResumedJob` lấy điều kiện `existingJob.TotalRows > 0`, nhưng `UpdateStatus` ở dòng `262` đã ghi `totalShadowRows > 0` vào DB **trước** dòng `405-411` (nơi reset `sync_runtime_state.last_cursor_json` về `0`). Nếu job dừng/pause/crash giữa dòng `263-404`, lần Resume sau tưởng đã khởi tạo cursor nên **bỏ qua reset cursor về 0** → Full Sync bỏ sót toàn bộ lịch sử cũ. |
| **`QC-F4`** | **P1 High** | `cdc-cms-service/internal/app/commands/scheduler/run_now.go:74-82` & `transmute_job_repo.go:445-454` | Lệch Plan `R4(d)` | `VERIFIED` | `01_requirements:21` yêu cầu chặn `RunNow` khi bảng đích đang có job `USER_PAUSED` **hoặc đang chạy**. Thực tế `FindUserPausedByBindingID` chỉ lọc `master_binding_id = ? AND status = 'USER_PAUSED'` → lọt job đang `pause_requested = true`, job `RUNNING` fresh (`<45s`), và job legacy `master_binding_id IS NULL`. |
| **`QC-F5`** | **P1 High** | `audit_report_transmute_user_pause_resume.md:73` & `09_tasks_solution:459-475` | Báo cáo nói quá / Thiếu test | `VERIFIED` | Báo cáo cũ khẳng định quá đà *"toàn bộ SQL/OCC/Fiber handler/worker repo/scheduler đều đã chạy trực tiếp với PostgreSQL thật"*. Kiểm chứng thực tế: **5 nhánh code mới/sửa chưa từng chạy trong bất kỳ test nào** (`stuck_job_reaper.go`, `run_now.go` HTTP 409, `ListEnriched` + `system_health_queries.go`, `RequestResume` test chạy tuần tự thay vì 2 goroutine song song, và chưa có test end-to-end `TransmuterModule.Run` chunk-boundary pause→resume). |
| **`QC-F6`** | **P2 Medium** | `cdc-cms-web/src/components/master/TransmuteJobStatus.tsx:99-103`, `145-153`, `174-175` | Duplicate Toast / Fetch | `VERIFIED` | Khi `POST /transmute-pause` chuyển ngay sang `USER_PAUSED`, `handlePause` hiện toast + gọi `onJobPaused` mà **không cập nhật `prevStatusRef.current = 'USER_PAUSED'`**, sau đó gọi `await fetchStatus()` → nổ toast thứ 2 + gọi `onJobPaused` lần 2. Ở `handleResume:174-175`, `onJobResumed` kích `useEffect` gọi `fetchStatus()` cùng lúc dòng 175 gọi `fetchStatus()` → bắn đúp 2 GET liên tiếp. |
| **`QC-F7`** | **P2 Medium** | `cdc-cms-service/internal/infra/persistence/transmute_job_repo.go:392-409` & `036_v2_transmute_schedule.sql:8-20` | Cron Schedule Stuck | `VERIFIED` | `transmute_schedule` có `UNIQUE(master_binding_id, mode)` tách riêng `immediate` và `cron`. `RequestResume` lại viết `if bID > 0 { ... mode = 'immediate' } else if row.TraceID != "" { ... last_trace_id = ? }`. Nếu job được kích bởi **Cron** (`mode='cron'`), `bID > 0` chặn luôn nhánh fallback `last_trace_id` → trả `ScheduleID=0` (hoặc lấy nhầm schedule `immediate`) → lịch Cron bị kẹt `last_status='running'` sau khi Resume chạy xong. |

---

## 2. Đối Chiếu Truy Vết 1-1 Với Tài Liệu Kế Hoạch (`01_requirements` & `09_tasks_solution`)

### 2.1. Đối chiếu Yêu cầu `01_requirements_transmute_user_pause_resume.md`

| Mục | Nội dung yêu cầu | Kết quả kiểm định thực tế | Bằng chứng / Sai lệch |
| :---: | :--- | :--- | :--- |
| **R1** | User Pause sạch tại ranh giới chunk, bảo toàn `last_gpay_id`, `rows_affected`, `total_rows`, `run_type` | **Đạt một phần (Lỗi P0 `QC-F1` + P1 `QC-F3`)** | Worker chunk loop + `HandleTransmutePause` không cancel `bgCtx` là chuẩn (`transmuter_lifecycle.go:56-68`, `transmute_handler_lifecycle.go:108-124`). Nhưng khi Pause lúc còn `PENDING` làm mất `[run_type=full]` (`QC-F1`), và Pause/crash giữa dòng `263-404` làm lỗi reset cursor Full Sync (`QC-F3`). |
| **R2** | Cách ly tuyệt đối `USER_PAUSED` & `pause_requested=true` khỏi Auto-Resume 30s & Stuck Job Reaper | **Đạt thiết kế SQL (Thiếu test Reaper — `QC-F5`)** | `ClaimRecoverableJobs` (`centralized-data-service/internal/repository/transmute_job_repo.go:291-354`) đã có test với Postgres (`EV-20261126T091742-8e66`). `stuck_job_reaper.go:135-161` SQL đúng logic (`WHEN pause_requested = true THEN 'USER_PAUSED'`, giữ `USER_PAUSED` ngoài `WHERE status IN ('PENDING','RUNNING')`) nhưng chưa có integration test thực thi SQL này. |
| **R3** | User Resume giữ đúng `job_id`, kế thừa `rows_affected`, `total_rows`, `[run_type=full]` không reset cursor | **Đạt một phần (Lỗi `QC-F1`, `QC-F3`, `QC-F7`)** | OCC `RequestResume` + `RollbackResume` + wire contract 8 trường khớp `TransmuteRequest` (`transmute_handler.go:264-277`). Tuy nhiên bị lỗi mất `run_type=full` khi pause lúc `PENDING` (`QC-F1`), race cursor window (`QC-F3`), và sai lookup schedule nếu job xuất phát từ Cron (`QC-F7`). |
| **R4(a-c)** | Cancel thắng trên `USER_PAUSED` & `pause_requested=true`; ưu tiên `CANCELLED > USER_PAUSED > PAUSED`; OCC chống double-click Resume | **Đạt logic (Thiếu test goroutine song song — `QC-F5`)** | `checkInterrupt` (`transmuter_lifecycle.go:38-80`) và `RequestCancel` (`transmute_job_repo.go:258-311`) đúng thứ tự ưu tiên (`EV-20261126T091750-51c8`, `EV-20261126T091758-9cdb`). Test OCC `RequestResume` mới gọi tuần tự trong 1 tx thay vì 2 goroutine đồng thời. |
| **R4(d)** | Chặn `TransmuteScheduler` (Cron) và `RunNow` chen vào khi bảng đích đang `USER_PAUSED` **hoặc đang chạy** | **Lệch yêu cầu ở `RunNow` (`QC-F4`)** | `TransmuteScheduler.tick` (`transmute_scheduler.go:118-141`) đã chặn đủ `PENDING/RUNNING/PAUSED/USER_PAUSED` (`EV-20261126T091754-2b38`). Riêng `RunNow` (`run_now.go:74-82`) mới chặn `USER_PAUSED` theo `master_binding_id`, bỏ sót `RUNNING` fresh, `pause_requested=true`, và legacy `master_binding_id IS NULL`. |
| **R4(e)** | Hỗ trợ các nhánh transmute khác (`syncUpdatedShadowRowsBeforeCursor`, multi-shadow) | **Đạt** | `transmuter.go:1080-1091` (updated rows loop) và `transmuter_multi_shadow_catchup.go:72-85` đều gọi `checkInterrupt` tại đầu mỗi chunk. |
| **R5** | Migration zero-downtime + DDL Parity giữa `cdc-cms-service/migrations/` và `centralized-data-service/deployments/sql/` | **Đạt (có xác minh phạm vi)** | `106_add_user_pause_to_transmute_jobs.sql` dùng `ADD COLUMN IF NOT EXISTS` + partial index `WHERE status = 'USER_PAUSED'` đã áp lên `cdc_dw` (`EV-20261126T092446-0a16`). Đã `rg` kiểm chứng lại `centralized-data-service/deployments/sql/` hoàn toàn không khai báo bảng `transmute_jobs` (bảng này do `cdc-cms-service/migrations/schema/recon_dlq/101..106` sở hữu duy nhất). |

### 2.2. Đối chiếu Kế hoạch Test (`09_tasks_solution_transmute_user_pause_resume.md:459-476`)

| Hạng mục trong Plan Section 4 | Cam kết trong Plan | Thực tế kiểm chứng trên mã nguồn test |
| :--- | :--- | :--- |
| `RequestResume` concurrent double-click | *"1 goroutine thắng `Resumed=true`, goroutine kia `Resumed=false`"* (`09_tasks_solution:464`) | **CHƯA ĐẠT:** `transmute_job_repo_test.go:272-279` gọi `RequestResume #1` rồi mới gọi `#2` tuần tự trong 1 transaction. |
| `WithPauseSignal` chunk-boundary + giữ `last_gpay_id` | *"`WithPauseSignal` dừng sạch tại ranh giới chunk và giữ `last_gpay_id`"* (`09_tasks_solution:471`) | **CHƯA ĐẠT:** `transmuter_user_pause_test.go` mới unit-test trực tiếp `checkInterrupt` rời rạc, chưa chạy vòng lặp chunk đầy đủ chứng minh chunk 1 lưu `last_gpay_id` rồi dừng trước chunk 2. |
| `cdc-cms-web` `npm run lint` | *"`npx tsc -b --noEmit`, `npm run lint`, `npm run build`"* (`09_tasks_solution:475`) | **Minh bạch:** File mới/sửa (`TransmuteJobStatus.tsx`, `SystemHealthPanels.tsx`) sạch lỗi ESLint (`EV-20261126T091748-a4bc`); toàn repo có 149 lỗi `no-explicit-any` pre-existing ở file không liên quan (đã khai báo ở `audit_report:74`). |
| `stuck_job_reaper.go`, `run_now.go` 409, `ListEnriched`, `SystemHealth` | Chỉnh sửa SQL & CQRS handler trực tiếp | **CHƯA CÓ TEST THỰC THI:** 4 nhánh này chỉ biên dịch qua `go build` / `go vet`, chưa có test chạy thực tế. |

---

## 3. Đánh Giá Tuân Thủ Kiến Trúc, Core Systems & Design Patterns

1. **CQRS / Layered Architecture (`cdc-cms-service`):**
   - **Đạt:** HTTP Handler (`MasterTransmuteJobHandler`) chỉ gọi repo/publisher/activityLogger, không viết SQL raw trong API layer; 4 route mới (`transmute-pause`, `transmute-resume`) đặt trong nhóm `admin` (`router.go:423-426`); `Operation` log dùng `"transmute-pause"` / `"transmute-resume"` đồng bộ với `"transmute-cancel"`.
   - **Điểm cần chỉnh:** `run_now.go` (Application Command layer) cần nhận kết quả phân biệt trạng thái từ `TransmuteJobRepo` (Infra Persistence) để trả đúng typed error (`TransmuteJobUserPausedError` vs `TransmuteJobAlreadyRunningError`) cho API layer map HTTP `409`.
2. **Core Systems & Worker Isolation (`centralized-data-service`):**
   - **Đạt:** Giữ nguyên kiến trúc broadcast `natsClient.Conn.Subscribe("cdc.cmd.transmute-pause", ...)` (fan-out tới mọi replica giống `transmute-cancel`) và `QueueSubscribe("cdc.cmd.transmute", "transmute-workers", ...)` khi Resume. Không đụng luồng realtime JetStream `cdc.cmd.transmute-shadow` (`L087`, `L090`). `HandleTransmutePause` chỉ lật `*atomic.Bool` (không cancel `bgCtx`).
   - **Điểm yếu cần vá:** `QC-F1` (vi phạm `L068`: phải chuẩn hóa `[run_type=full]` ngay tại Writer khi tạo job thay vì trông chờ worker ghi muộn) và `QC-F3` (dựa vào `TotalRows > 0` làm tín hiệu đã reset cursor trong khi `TotalRows` được ghi trước bước reset cursor).
3. **Chống God-File & React Component Hygiene (`.agent-project.json`):**
   - **Đạt:** `transmuter.go` giảm `-42` dòng (`1863 → 1821`), `MasterRegistry.tsx` giảm `-151` dòng (`1774 → 1623`), component tách mới `TransmuteJobStatus.tsx` gọn 371 dòng, 0 `any`, 0 ESLint error (`EV-20261126T091748-a4bc`).
   - **Điểm yếu cần vá:** Quản lý state chuyển tiếp qua `prevStatusRef` trong `TransmuteJobStatus.tsx` bị thiếu nhánh `USER_PAUSED` khi Cancel (`QC-F2`) và thiếu cập nhật `prevStatusRef.current` khi Pause trả về `USER_PAUSED` ngay (`QC-F6`).
4. **Bảo mật & VCS Safety (`Rule #15`, `Rule #20`):**
   - **Đạt:** 0 hardcoded secret/PII, 100% SQL dùng tham số hóa `?`, 0 closure mock `*Fn` gắn vào struct production, chưa từng chạy `git push`, bản backup pre-S4 còn nguyên vẹn.

---

## 4. Phản Tỉnh Chống Suy Diễn & Báo Cáo Láo (Anti-Speculation Self-Critique)

Soát từng dòng trong `audit_report_transmute_user_pause_resume.md`, ghi nhận trung thực **1 phát ngôn nói quá cần đính chính công khai (`QC-F5`)**:
- **Nguyên văn đã viết tại `audit_report_transmute_user_pause_resume.md:73`:**
  > *"toàn bộ SQL/OCC/Fiber handler/worker repo/scheduler đều đã chạy trực tiếp với PostgreSQL thật (`gpay-postgres-cdc:5433/cdc_dw`) qua rollback-tx"*
- **Sự thật đối chiếu mã nguồn & biên lai test (`EV-20261126T091758-9cdb`, `EV-20261126T091742-8e66`, `EV-20261126T091754-2b38`):**
  - **ĐÚNG là đã thực thi trên Postgres local (`EV-20261126T091758-9cdb`, `EV-20261126T091742-8e66`, `EV-20261126T091754-2b38`):** `TransmuteJobRepo` CMS (`RequestPause`, `RequestResume` tuần tự, `RollbackResume`, `RequestCancel`, `FindUserPausedByBindingID`), `TransmuteJobRepo` Worker (`ClaimRecoverableJobs`, `IsPauseRequested`, `TouchHeartbeat`), `TransmuteScheduler.tick` & `cleanupStuckSchedules`.
  - **SAI / NÓI QUÁ khi dùng từ "toàn bộ":**
    1. `MasterTransmuteJobHandler` (`master_transmute_job_handler_test.go`, `EV-20261126T091758-9cdb`) chỉ kiểm tra guard HTTP 400 và HTTP 503 khi publisher nil trong bộ nhớ, **chưa kết nối Postgres**.
    2. `stuck_job_reaper.go` (`135-161`), `run_now.go` (`74-82`) + `transmute_schedule_handler.go` (`229-236`), `master_read_repo_gorm.go` (`ListEnriched`), `system_health_queries.go` (`159-181`) **chưa từng chạy trong bất kỳ test nào**.
    3. Test OCC `RequestResume` chưa chạy 2 goroutine đồng thời trên 2 connection Postgres độc lập (rollback-tx chỉ có 1 connection, nên test concurrency đúng nghĩa phải tạo row prefix test riêng trên 2 connection rồi dọn bằng `t.Cleanup`).
    4. Chưa chạy live end-to-end 3 tiến trình (`cdc-cms-service` + `centralized-data-service` + `cdc-cms-web` + NATS container) — điểm này đã khai báo trung thực ở nửa đầu dòng 73, nhưng nửa sau dùng chữ "toàn bộ" đã che khuất 5 khoảng trống kiểm thử nêu trên.

---

## 5. Vòng Lặp Phản Tỉnh & Tự Cải Thiện (Self-Improvement Loop — Rules #5, #6)

| Sai sót QC phát hiện | Bài học Global đã có trong `lessons/INDEX.md` | Bài học rút ra & Kiểm tra chống trùng lặp |
| :--- | :--- | :--- |
| **`QC-F1`** (không ghi `[run_type=full]` ở Writer `run_now.go`, ỷ lại vào Worker ghi sau) | **`L068`** (*Chuẩn hóa dữ liệu ngay tại Writer thay vì vá chắp ở Reader/Consumer*) | **Vi phạm `L068`** khi thiết kế S3/S4. Không cần thêm bài học trùng; bắt buộc sửa trực tiếp tại Writer (`CreateWithBindingID`). |
| **`QC-F5`** (dùng chữ *"toàn bộ"* cho SQL/handler dù 5 nhánh mới chỉ biên dịch) | **`L066` & `L069`** (*Cấm suy diễn / nói quá phạm vi test; đối chiếu từng nhánh diff trước khi báo Done*) | **Vi phạm `L066` và `L069`** ở phần diễn đạt dòng 73 của báo cáo trước. Từ nay ở S5 bắt buộc lập ma trận **1 file sửa ↔ 1 tên hàm test đã thực thi** thay vì tóm tắt chung. |
| **Tuân thủ Propose-Only khi User yêu cầu Audit sau Done** | **`L034`** (*Tách bạch Audit Propose-Only và Execute — cấm tự ý sửa source code khi chưa có APPROVE*) | **Áp dụng đúng `L034`:** dù phát hiện lỗi P0 `QC-F1` và 6 lỗi khác, dừng hoàn toàn ở bước báo cáo + Code Demo, chờ `APPROVE` mới sửa. |
| **Không thêm bài học trùng vào `lessons.md`** | Rule #5 & Rule #6 | Đã đối chiếu `INDEX.md`, `01_governance_and_workflow.summary.md` và `04_pipeline_cdc_and_kafka.summary.md`: toàn bộ mẫu lỗi (`L034`, `L066`, `L068`, `L069`) đã tồn tại chuẩn Global, nên **không chèn thêm mục trùng lặp**. |

---

## 6. Đề Xuất Phương Án Khắc Phục Duy Nhất & Code Demo (CHỜ USER `APPROVE`)

Ánh xạ 1-1 xử lý triệt để toàn bộ 7 phát hiện (`QC-F1`..`QC-F7`) theo đúng kiến trúc hiện có, không thêm migration mới:

### 6.1. Vá `QC-F1`, `QC-F4`, `QC-F7` tại `cdc-cms-service`

1. **`QC-F1` — Ghi `[run_type=full]` ngay tại Writer (`CreateWithBindingID` + `run_now.go`):**
```go
// cdc-cms-service/internal/infra/persistence/transmute_job_repo.go
// Thêm tham số variadic runType ...string (backward-compatible 100% với mọi caller cũ)
func (r *TransmuteJobRepo) CreateWithBindingID(
	ctx context.Context, jobID, masterTable, traceID string, masterBindingID int64, runType ...string,
) error {
	now := time.Now()
	var bindingIDPtr *int64
	if masterBindingID > 0 {
		bindingIDPtr = &masterBindingID
	}
	var initialNote string
	if len(runType) > 0 && strings.EqualFold(strings.TrimSpace(runType[0]), "full") {
		initialNote = "[run_type=full]"
	}
	job := &TransmuteJob{
		JobID:           jobID,
		MasterBindingID: bindingIDPtr,
		MasterTable:     masterTable,
		Status:          "PENDING",
		ErrorMessage:    initialNote,
		TraceID:         traceID,
		StartedAt:       now,
		CreatedAt:       now,
		UpdatedAt:       now,
	}
	return r.db.WithContext(ctx).Create(job).Error
}

// cdc-cms-service/internal/app/commands/scheduler/run_now.go:105-107
if h.transmuteJobRepo != nil {
	_ = h.transmuteJobRepo.CreateWithBindingID(ctx, jobID, masterTableFQN, traceID, header.MasterBindingID, cmd.RunType)
}
```

2. **`QC-F4` — Chặn `RunNow` đủ cả `USER_PAUSED`, `pause_requested=true`, fresh `RUNNING` (`<45s`), và fallback legacy `master_binding_id IS NULL`:**
```go
// cdc-cms-service/internal/infra/persistence/transmute_job_repo.go
func (r *TransmuteJobRepo) FindBlockingJobForRunNow(ctx context.Context, bindingID int64, masterTableFQN string) (*TransmuteJob, error) {
	if bindingID <= 0 && masterTableFQN == "" {
		return nil, nil
	}
	var job TransmuteJob
	q := r.db.WithContext(ctx).
		Where(`(
			status = 'USER_PAUSED'
			OR (status IN ('PENDING', 'RUNNING', 'PAUSED') AND pause_requested = true)
			OR (status IN ('PENDING', 'RUNNING') AND cancel_requested = false AND updated_at >= NOW() - INTERVAL '45 seconds')
		)`).
		Order("CASE WHEN status = 'USER_PAUSED' OR pause_requested = true THEN 0 ELSE 1 END, created_at DESC")

	pureTable := masterTableFQN
	if idx := strings.LastIndex(masterTableFQN, "."); idx != -1 {
		pureTable = masterTableFQN[idx+1:]
	}
	if bindingID > 0 && masterTableFQN != "" {
		q = q.Where("(master_binding_id = ? OR (master_binding_id IS NULL AND master_table IN (?, ?)))", bindingID, masterTableFQN, pureTable)
	} else if bindingID > 0 {
		q = q.Where("master_binding_id = ?", bindingID)
	} else {
		q = q.Where("master_table IN (?, ?)", masterTableFQN, pureTable)
	}
	if err := q.First(&job).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) || strings.Contains(err.Error(), "record not found") {
			return nil, nil
		}
		return nil, err
	}
	job.ErrorMessage = StripJobCheckpointTags(job.Status, job.ErrorMessage)
	return &job, nil
}

// run_now.go: gọi FindBlockingJobForRunNow trước UpdateStatusRunning ->
//   - Nếu status == 'USER_PAUSED' || pause_requested -> trả TransmuteJobUserPausedError (HTTP 409 transmute_job_user_paused)
//   - Ngược lại (fresh PENDING/RUNNING) -> trả TransmuteJobAlreadyRunningError (HTTP 409 transmute_job_already_running)
```

3. **`QC-F7` — `RequestResume` ưu tiên khớp `last_trace_id` trước để hỗ trợ cả job do `cron` lẫn `immediate` kích hoạt:**
```go
// cdc-cms-service/internal/infra/persistence/transmute_job_repo.go:392-409
	var schedID int64
	if row.TraceID != "" {
		_ = r.db.WithContext(ctx).Raw(`
			SELECT id
			  FROM cdc_system.transmute_schedule
			 WHERE last_trace_id = ?
			 ORDER BY updated_at DESC
			 LIMIT 1
		`, row.TraceID).Scan(&schedID).Error
	}
	if schedID == 0 && bID > 0 {
		_ = r.db.WithContext(ctx).Raw(`
			SELECT id
			  FROM cdc_system.transmute_schedule
			 WHERE master_binding_id = ?
			 ORDER BY CASE WHEN mode = 'immediate' THEN 0 ELSE 1 END, updated_at DESC
			 LIMIT 1
		`, bID).Scan(&schedID).Error
	}
```

4. **Đồng bộ `technicalCheckpointTagList` (`transmute_job_repo.go:36-43`):** thêm `"[cursor_init="` để ẩn marker nội bộ của `QC-F3` khỏi UI.

---

### 6.2. Vá `QC-F1` (Worker side) & `QC-F3` tại `centralized-data-service`

```go
// centralized-data-service/internal/repository/transmute_job_repo.go
func WithCursorInitTag(note string) string {
	if strings.Contains(note, "[cursor_init=1]") {
		return note
	}
	if strings.TrimSpace(note) == "" {
		return "[cursor_init=1]"
	}
	return strings.TrimSpace(note) + " [cursor_init=1]"
}

// centralized-data-service/internal/service/master/transmuter.go
// (1) Vá QC-F1 nhánh early-exit USER_PAUSED (dòng 212-217):
if existingJob.PauseRequested || existingJob.Status == "USER_PAUSED" {
	res.Paused = true
	res.UserPaused = true
	note := existingJob.ErrorMessage
	if note == "" {
		note = repository.FormatTransmuteCheckpointNote(repository.ParseAutoResumeCount(existingJob.ErrorMessage), runType)
	}
	t.finishTransmuteJob(ctx, jobID, "USER_PAUSED", existingJob.RowsAffected, existingJob.TotalRows, note, masterRow.ID)
	return res, nil
}

// (2) Vá QC-F3 phân biệt chính xác Full Sync đã reset cursor hay chưa (dòng 222-224):
cursorInitialized := strings.Contains(existingJob.ErrorMessage, "[cursor_init=1]")
if existingJob.RowsAffected > 0 || cursorInitialized ||
	(runType != "full" && (existingJob.Status == "PAUSED" || existingJob.Status == "USER_PAUSED" || existingJob.TotalRows > 0 || resumeAttempts > 0)) {
	isResumedJob = true
}

// (3) Giữ [cursor_init=1] xuyên suốt vòng chạy & đánh dấu ngay sau khi dòng 405-411 reset LastCursorJSON về {"last_gpay_id":0}:
if cursorInitialized {
	resumeErrNote = repository.WithCursorInitTag(resumeErrNote)
}
// ... bên trong nhánh if runType == "full" && !isResumedJob && len(chunkIDs) == 0 sau persistRuntimeState:
resumeErrNote = repository.WithCursorInitTag(resumeErrNote)
if jobID != "" && t.transmuteJobRepo != nil {
	_ = t.transmuteJobRepo.UpdateStatus(ctx, jobID, "RUNNING", baseRowsAffected, totalShadowRows, resumeErrNote, masterRow.ID)
}
```

---

### 6.3. Vá `QC-F2` & `QC-F6` tại `cdc-cms-web`

```tsx
// cdc-cms-web/src/components/master/TransmuteJobStatus.tsx
// (1) Vá QC-F2 (dòng 89): bổ sung prev === 'USER_PAUSED'
if (
  activeJobId ||
  prev === 'RUNNING' ||
  prev === 'PENDING' ||
  prev === 'PAUSED' ||
  prev === 'USER_PAUSED'
) {
  // ... giữ nguyên các toast COMPLETED / FAILED / CANCELLED
  onJobFinished?.(res.data.status, res.data.rows_affected, res.data.error_message);
}

// (2) Vá QC-F6 ở handlePause (dòng 145-153): cập nhật prevStatusRef trước fetchStatus để không nổ toast/callback đúp
const res = await cmsApi.post<{ status?: string; pause_requested?: boolean }>(buildUrl('transmute-pause'));
if (res.data?.status === 'USER_PAUSED') {
  prevStatusRef.current = 'USER_PAUSED';
  setJob((prev) =>
    prev ? { ...prev, status: 'USER_PAUSED', pause_requested: true } : prev,
  );
  message.info(`Đã tạm dừng transmute [${masterName}]`);
  onJobPaused?.();
} else {
  message.info('Đã gửi yêu cầu tạm dừng — job sẽ dừng sau khi hoàn tất chunk hiện tại');
}
await fetchStatus();

// (3) Vá QC-F6 ở handleResume (dòng 168-175): chỉ gọi fetchStatus() trực tiếp khi shouldPoll đã bật sẵn để tránh double GET
prevStatusRef.current = 'PENDING';
setJob((prev) =>
  prev
    ? { ...prev, status: 'PENDING', pause_requested: false, paused_at: null, paused_by: null }
    : null,
);
onJobResumed?.(resumedJobId);
if (shouldPoll) {
  await fetchStatus();
}
```

---

### 6.4. Vá `QC-F5` — Kế Hoạch Bổ Sung Bộ Integration & Concurrency Test (0 suy diễn)

1. **`cdc-cms-service` (đề xuất bổ sung test kết nối Postgres local):**
   - `transmute_job_repo_test.go`:
     - Bổ sung test `RequestResume` với **2 goroutine đồng thời** trên 2 kết nối độc lập (`sync.WaitGroup` + barrier channel + `t.Cleanup` xóa row test): khẳng định đúng 1 goroutine nhận `Resumed=true`, goroutine còn lại nhận `Resumed=false`.
     - Bổ sung test `CreateWithBindingID(..., "full")` → `RequestPause` lúc `PENDING` → `RequestResume` bảo toàn `RunType == "full"` (verify `QC-F1`).
     - Bổ sung test `RequestResume` trên job do `cron` schedule kích hoạt (`mode='cron'`, `last_trace_id`) khớp đúng `ScheduleID` (verify `QC-F7`).
     - Bổ sung test `FindBlockingJobForRunNow` chặn đủ `USER_PAUSED`, `pause_requested=true`, fresh `RUNNING`, và legacy `master_binding_id IS NULL` (verify `QC-F4`).
   - `stuck_job_reaper_test.go`: đề xuất bổ sung test `Reap()` trên Postgres rollback-tx với 3 row (`RUNNING + pause_requested=true >10m` → `USER_PAUSED`; `USER_PAUSED >1h` → giữ nguyên `USER_PAUSED`; `RUNNING + auto-resume #3 >10m` → `FAILED`).
   - `master_read_repo_gorm_test.go` & `system_health_queries_test.go`: đề xuất bổ sung test query `ListEnriched` và `CollectSystemHealth` verify scan sạch 3 cột `pause_requested`, `paused_at`, `paused_by`.
   - `run_now_test.go` + `transmute_schedule_handler_test.go`: đề xuất bổ sung test verify HTTP `409 transmute_job_user_paused` và `409 transmute_job_already_running`.
2. **`centralized-data-service`:**
   - `transmuter_user_pause_test.go`: đề xuất bổ sung test cho `QC-F1` (early-exit `USER_PAUSED` giữ `[run_type=full]`), `QC-F3` (Full Sync bị pause trước reset cursor → lần resume reset cursor về `0`; Full Sync bị pause sau `[cursor_init=1]` → lần resume giữ cursor), và test vòng lặp chunk-boundary với `WithPauseSignal`.

---

## 7. Biên Lai Decision Gate `DG3` & Inventory (Propose-Only)

- **Biên lai `DG3`:** `06_laya_summary_dg3_20261126T093731.json` (`engine: http://127.0.0.1:8200/v1/predict`, `trusted_rounds: ["r3"]`, `gate: PASS` kèm `EV-20261126T093352-54ac`, `EV-20261126T093759-b70d`, `EV-20261126T093800-cc0d`)
- **Bảng chi tiết Claim `DG3`:**

| Claim ID | Phát hiện | Kết quả `DG3` | Giải trình / `REF:` |
| :--- | :---: | :---: | :--- |
| `A-F1` | `QC-F1` | `ACCEPT` (`r3=0.7130`) | `cdc-cms-service/internal/app/commands/scheduler/run_now.go:105-118` |
| `A-F2` | `QC-F2` | `ACCEPT` (`r3=0.7879`) | `cdc-cms-web/src/components/master/TransmuteJobStatus.tsx:83-98` |
| `A-F3` | `QC-F3` | `FLAG -> RESOLVED` | `centralized-data-service/internal/service/master/transmuter.go:222-263`, `405-413` (`04_decisions_feature-transmute-user-pause-resume-2026-11-25.md`) |
| `A-F4` | `QC-F4` | `ACCEPT` (`r3=0.8901`) | `cdc-cms-service/internal/infra/persistence/transmute_job_repo.go:445-454` |
| `A-F6` | `QC-F6` | `ACCEPT` (`r3=0.8991`) | `cdc-cms-web/src/components/master/TransmuteJobStatus.tsx:145-153` |
| `A-F7` | `QC-F7` | `FLAG -> RESOLVED` | `cdc-cms-service/internal/infra/persistence/transmute_job_repo.go:392-409` & `036_v2_transmute_schedule.sql:8-20` (`04_decisions_feature-transmute-user-pause-resume-2026-11-25.md`) |

- **Biên lai tồn kho diff (xác nhận không sửa file code nào trong lượt Audit):**
  - `cdc-cms-service`: `EV-20261126T093352-54ac` (`exit=0`)
  - `centralized-data-service`: `EV-20261126T093759-b70d` (`exit=0`)
  - `cdc-cms-web`: `EV-20261126T093800-cc0d` (`exit=0`)

**Trạng thái hiện tại:** Đã hoàn tất QC Deep Audit (`PROPOSE-ONLY`), **KHÔNG sửa bất kỳ file source code nào**. Chờ lệnh **`APPROVE`** của User để bắt đầu triển khai vá dứt điểm `QC-F1`..`QC-F7` cùng bộ integration/concurrency test bổ sung.
