# Technical Solution & Code Demo: User Pause / Resume thực thụ cho Transmute

- **Workspace:** `feature-transmute-user-pause-resume-2026-11-25`
- **Tier:** `T2` (Propose-Only — **CHỜ USER `APPROVE`**, chưa chỉnh sửa bất kỳ source code nào)
- **Ngày thiết kế:** `2026-11-25`
- **Phạm vi 3 repos:** `cdc-cms-service`, `centralized-data-service`, `cdc-cms-web`

---

## 1. Kết quả Pre-Plan Critique (`S2.5 — DG0`)

- **Biên lai:** `06_laya_summary_dg0_20261125T171944.json` — **Verdict: `PASS`** (`6/6` claims `ACCEPT`, `trusted_rounds: ["r3"]`).
- **Các điểm phản biện thực tế đã chốt trước khi thiết kế:**
  1. **Không tái sử dụng `status = 'PAUSED'` cho User Pause:** `ClaimRecoverableJobs` (`centralized-data-service/internal/repository/transmute_job_repo.go:304-310`) tự động claim mọi job `cancel_requested = false AND status = 'PAUSED'` mỗi 30 giây. Bắt buộc tách trạng thái **`USER_PAUSED`** + cờ **`pause_requested BOOLEAN`**.
  2. **Không gọi `cancelFn()` của `bgCtx` khi User Pause:** `HandleTransmuteCancel` (`centralized-data-service/internal/handler/master/transmute_handler_lifecycle.go:46-60`) hủy `bgCtx` ngay lập tức để cắt query đang chạy. User Pause **không** được hủy `bgCtx` giữa chunk (tránh dở dang ghi DB/Mongo/ClickHouse) mà phải dùng cờ atomic không hủy context (`*atomic.Bool`) để dừng sạch tại **ranh giới chunk** sau khi đã lưu checkpoint `last_gpay_id`.
  3. **Bảo toàn `[run_type=full]` trong `error_message`:** `GetByID` / `GetLatestByTable` / `GetLatestByMasterBindingID` trên `cdc-cms-service` (`internal/infra/persistence/transmute_job_repo.go:132,148,196`) gọi `StripJobCheckpointTags` xóa `[run_type=full]` trên struct trả về. Do đó `RequestPause` **không ghi đè `error_message`**, còn `RequestResume` phải đọc raw `error_message` để parse `run_type` gốc trước khi dispatch NATS.
  4. **Không ghi `'paused'` / `'user_paused'` vào `cdc_system.transmute_schedule.last_status`:** Cột này có `CHECK (last_status IS NULL OR last_status IN ('success','failed','running','skipped'))` (`cdc-cms-service/migrations/schema/cdc_system_model/036_v2_transmute_schedule.sql:11-12`). Thay vào đó bảo vệ `cleanupStuckSchedules` không đánh `'failed'` oan khi có job `USER_PAUSED` và chặn `TransmuteScheduler.tick` (cron) không chen vào `master_binding_id` đang có job active/paused.
  5. **DDL scope thực tế:** Bảng `cdc_system.transmute_jobs` hiện chỉ định nghĩa tại `cdc-cms-service/migrations/schema/recon_dlq/` (`101`, `103`, `104`; migration mới nhất trong thư mục là `105_alter_failed_sync_logs_dlq_v2.sql`), không có bản sao trùng trong `centralized-data-service/deployments/sql/`. Migration mới là `106_add_user_pause_to_transmute_jobs.sql`.
  6. **Chống phình God-File (`.agent-project.json`):** `transmuter.go` và `MasterRegistry.tsx` nằm trong danh sách `forbidden_ifelse_files` (`god_file_loc: 600`). Do đó gom logic kiểm tra gián đoạn vào helper `checkInterrupt` trong `transmuter_lifecycle.go` (giảm số dòng `transmuter.go`), và tách `<TransmuteJobStatus />` ra component riêng `src/components/master/TransmuteJobStatus.tsx` (giảm ~180 dòng của `MasterRegistry.tsx`).

---

## 2. Phương án Tối ưu Duy nhất — Ánh xạ 1-1 (`F1..F8`)

### Kiến trúc State Machine & Thứ tự ưu tiên

```
               ┌───────────────────────────────────────────────────┐
               │                  User Resume (OCC)                │
               │   WHERE status='USER_PAUSED' AND cancel_req=false │
               ▼                                                   │
  [PENDING] ──► [RUNNING] ──(pause_requested=true at chunk end)──► [USER_PAUSED]
      │             │                                              ▲     │
      │             ├──(t.IsStopping / reaper >10m)──► [PAUSED] ───┘     │
      │             │     ▲ (auto-resume 30s)              │(User Pause) │
      │             │     └────────────────────────────────┘             │
      │             ├──(done)──► [COMPLETED] / [FAILED]                  │
      └─────────────┴──────────(User Cancel: ALWAYS WINS)────────────────┴──► [CANCELLED]
```

**Thứ tự ưu tiên bất biến:** `CANCELLED` > `USER_PAUSED` > `PAUSED` (auto-resume).
- Nếu User bấm Pause đúng lúc Pod restart (`t.IsStopping()`), job vẫn vào `USER_PAUSED` (tôn trọng ý muốn người dùng, không tự chạy lại sau khi pod sống lại).
- Nếu User bấm Cancel khi đang `pause_requested=true` hoặc `USER_PAUSED`, `Cancel` luôn thắng và xóa `pause_requested=false`.

### Bảng ánh xạ 1-1 (Findings → Thay đổi)

| ID | Vấn đề / Khoảng trống (`REF: file:line`) | Giải pháp cụ thể | File sửa / tạo mới |
| :---: | :--- | :--- | :--- |
| **F1** | `transmute_jobs` chưa có metadata User Pause (`101_create_transmute_jobs.sql:7-21`) | Thêm cột `pause_requested BOOLEAN NOT NULL DEFAULT FALSE`, `paused_at TIMESTAMPTZ`, `paused_by VARCHAR(128)` + index hỗ trợ truy vấn trạng thái (zero-downtime `IF NOT EXISTS`). | `cdc-cms-service/migrations/schema/recon_dlq/106_add_user_pause_to_transmute_jobs.sql` *(mới)* |
| **F2** | CMS Repo chưa có `RequestPause` / `RequestResume` / `RollbackResume` / `HasUserPausedJob`, `RequestCancel` chưa nhận `USER_PAUSED`, `StripJobCheckpointTags` chưa lọc `USER_PAUSED` (`cdc-cms-service/internal/infra/persistence/transmute_job_repo.go:13-78,255-308`) | Bổ sung trường struct, `RequestPause` (bảo toàn `updated_at` khi fresh `RUNNING` theo bài học E2, không ghi đè `error_message`), `RequestResume` (OCC atomic `RowsAffected == 1`, trả raw `run_type` + `schedule_id`), `RollbackResume` (bù khi NATS lỗi theo `L111`), cập nhật `RequestCancel` & `StripJobCheckpointTags`. | `cdc-cms-service/internal/infra/persistence/transmute_job_repo.go`, `transmute_job_repo_test.go` |
| **F3** | CMS API & Router chưa có endpoint Pause/Resume; `RunNow` không chặn khi đang có `USER_PAUSED` (`router.go:421-422`, `master_transmute_job_handler.go:42-147`, `run_now.go:52-115`, `transmute_schedule_handler.go:224-230`) | Bổ sung `POST /v1/masters/:name/transmute-pause`, `/transmute-resume` và `/v1/master-bindings/:id/transmute-pause`, `/transmute-resume` (nhóm `admin`), trả `pause_requested`/`paused_at`/`paused_by` ở `TransmuteJobStatus`, cho phép `CancelTransmute` trên `USER_PAUSED`, chặn `RunNow` bằng `409 transmute_job_user_paused` khi đã có job `USER_PAUSED`. | `cdc-cms-service/internal/api/master/master_transmute_job_handler.go`, `internal/router/router.go`, `internal/app/commands/scheduler/run_now.go`, `internal/api/scheduler/transmute_schedule_handler.go` |
| **F4** | `stuck_job_reaper` & `system_health_queries` & `master_read_repo_gorm` chưa nhận diện `pause_requested` / `USER_PAUSED` (`stuck_job_reaper.go:135-155`, `system_health_queries.go:174-175`, `master_read_repo_gorm.go:74-104`, `list_masters.go:48-54`) | Reaper: `WHEN pause_requested = true THEN 'USER_PAUSED'` (sau `cancel_requested`, trước `[auto-resume #3]`), không bao giờ đụng hàng đã `USER_PAUSED`. Health: đưa `'USER_PAUSED'` vào tập active. ListMasters: trả thêm `last_transmute_pause_requested`. | `cdc-cms-service/internal/infra/messaging/stuck_job_reaper.go`, `internal/infra/observability/system_health_queries.go`, `internal/infra/persistence/master/master_read_repo_gorm.go`, `internal/app/queries/master/list_masters.go` |
| **F5** | Worker Repo: `ClaimRecoverableJobs` tự claim `PAUSED` và chưa sweep `pause_requested` stale; `TouchHeartbeat` vẫn kéo dài `updated_at`; `UpdateStatus` không cập nhật `progress_percent` khi `PAUSED`/`USER_PAUSED` (`centralized-data-service/internal/repository/transmute_job_repo.go:14-30,135-329`) | Thêm `PauseRequested/PausedAt/PausedBy`, `IsPauseRequested` (3s background ctx), thêm `pause_requested = false` vào guard của `UpdateStatus(RUNNING/PAUSED)`, `TouchHeartbeat`, và `ClaimRecoverableJobs`; sweep `pause_requested = true` stale >45s sang `USER_PAUSED`; cập nhật `progress_percent` (tối đa 99%) khi `USER_PAUSED`/`PAUSED`. | `centralized-data-service/internal/repository/transmute_job_repo.go` |
| **F6** | Worker NATS & Handler chưa có kênh `cdc.cmd.transmute-pause`, chưa có cờ pause không hủy context, và `activeTables` cho phép cùng `JobID` chạy chồng trong cửa sổ cleanup (`server_setup.go:336-338`, `transmute_handler.go:42-81,285-289,346-450`, `transmute_handler_lifecycle.go:45-60`) | Đăng ký `Subscribe(SubjectTransmutePause, HandleTransmutePause)` (fan-out tới mọi pod worker); lưu `activeJobPauses map[string]*atomic.Bool` và bơm vào `bgCtx` qua `master.WithPauseSignal`; chặn `activeTables` bất kể cùng hay khác `JobID` khi goroutine cũ chưa giải phóng; log activity rõ `"user_paused"` vs `"paused"`. | `centralized-data-service/internal/server/server_setup.go`, `internal/handler/master/transmute_handler.go`, `internal/handler/master/transmute_handler_lifecycle.go` |
| **F7** | `Transmuter.Run`, `syncUpdatedShadowRowsBeforeCursor`, `syncLaggingSecondaryShadowRows` chưa check `IsPauseRequested`; `TransmuteScheduler` không tránh job `USER_PAUSED` (`transmuter.go:130-133,205-225,475-590,709-738`, `transmuter_lifecycle.go:158-218`, `transmuter_multi_shadow_catchup.go:34-103`, `transmute_scheduler.go:118-132,220-239`) | Thêm `UserPaused bool` vào `TransmuteResult`, gom `checkInterrupt` + `WithPauseSignal` trong `transmuter_lifecycle.go` (giảm lặp trong `transmuter.go`), gắn kiểm tra vào cả `syncUpdatedShadowRowsBeforeCursor` và `syncLaggingSecondaryShadowRows`. Thêm guard `NOT EXISTS` vào `TransmuteScheduler.tick` và `cleanupStuckSchedules`. | `centralized-data-service/internal/service/master/transmuter.go`, `transmuter_lifecycle.go`, `transmuter_multi_shadow_catchup.go`, `transmute_scheduler.go` |
| **F8** | UI `MasterRegistry.tsx` (1774 dòng, `forbidden_ifelse_files`) & `SystemHealthPanels.tsx` chỉ có nút `Cancel`, chưa hỗ trợ `Pause` / `Pausing...` / `USER_PAUSED` (`Resume` + `Cancel`) (`MasterRegistry.tsx:43-225,1079-1097,1390-1465`, `SystemHealthPanels.tsx:370-384`) | Tách `<TransmuteJobStatus />` ra `src/components/master/TransmuteJobStatus.tsx` hỗ trợ đủ trạng thái `RUNNING`/`PENDING`/`PAUSED`/`USER_PAUSED` kèm nút Pause/Resume/Cancel; thêm cảnh báo trong modal Sync của `MasterRegistry.tsx` khi đang `USER_PAUSED`; thêm tag cam `USER PAUSED` trong `SystemHealthPanels.tsx`. | `cdc-cms-web/src/components/master/TransmuteJobStatus.tsx` *(mới)*, `src/pages/MasterRegistry.tsx`, `src/pages/SystemHealthPanels.tsx`, `src/components/master/MasterGroupedCollapse.tsx` |

---

## 3. Code Demo Chi tiết

### 3.1. Migration DDL (`cdc-cms-service/migrations/schema/recon_dlq/106_add_user_pause_to_transmute_jobs.sql`)

```sql
-- ============================================================
-- 106_add_user_pause_to_transmute_jobs.sql
-- Add explicit user-initiated pause tracking columns to cdc_system.transmute_jobs
-- Keeps internal 'PAUSED' (graceful-shutdown/reaper auto-resume) isolated from 'USER_PAUSED'.
-- ============================================================

ALTER TABLE cdc_system.transmute_jobs
    ADD COLUMN IF NOT EXISTS pause_requested BOOLEAN      NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS paused_at       TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS paused_by       VARCHAR(128);

CREATE INDEX IF NOT EXISTS idx_transmute_jobs_binding_user_paused
    ON cdc_system.transmute_jobs(master_binding_id, created_at DESC)
    WHERE status = 'USER_PAUSED';
```

### 3.2. CMS Persistence (`cdc-cms-service/internal/infra/persistence/transmute_job_repo.go`)

```go
// Bổ sung vào struct TransmuteJob:
PauseRequested bool       `gorm:"column:pause_requested;default:false" json:"pause_requested"`
PausedAt       *time.Time `gorm:"column:paused_at"                     json:"paused_at,omitempty"`
PausedBy       *string    `gorm:"column:paused_by"                     json:"paused_by,omitempty"`

// RequestPause đánh dấu yêu cầu pause từ người dùng.
// - PENDING / PAUSED (auto-resume) / stale RUNNING (>45s): chuyển ngay sang USER_PAUSED.
// - Fresh RUNNING (<45s): đặt pause_requested=true, GIỮ NGUYÊN updated_at (bài học E2) và KHÔNG ghi đè error_message ([run_type=full]).
func (r *TransmuteJobRepo) RequestPause(ctx context.Context, jobID, actor string) (bool, error) {
	res := r.db.WithContext(ctx).Exec(`
		UPDATE cdc_system.transmute_jobs
		   SET pause_requested = true,
		       paused_by = COALESCE(NULLIF(?, ''), paused_by),
		       status = CASE
		           WHEN status IN ('PENDING', 'PAUSED')
		             OR updated_at < NOW() - INTERVAL '45 seconds' THEN 'USER_PAUSED'
		           ELSE status
		       END,
		       paused_at = CASE
		           WHEN status IN ('PENDING', 'PAUSED')
		             OR updated_at < NOW() - INTERVAL '45 seconds' THEN COALESCE(paused_at, NOW())
		           ELSE paused_at
		       END,
		       updated_at = CASE
		           WHEN status IN ('PENDING', 'PAUSED')
		             OR updated_at < NOW() - INTERVAL '45 seconds' THEN NOW()
		           ELSE updated_at
		       END
		 WHERE job_id = ?
		   AND cancel_requested = false
		   AND status IN ('PENDING', 'RUNNING', 'PAUSED')
	`, actor, jobID)
	return res.RowsAffected > 0, res.Error
}

type ResumeDispatchMeta struct {
	Resumed         bool
	RunType         string
	ScheduleID      int64
	MasterBindingID int64
	MasterTable     string
	TraceID         string
}

// RequestResume chuyển nguyên tử USER_PAUSED -> PENDING (OCC guard chống double-click)
// đồng thời trích raw run_type từ error_message TRƯỚC khi StripJobCheckpointTags.
func (r *TransmuteJobRepo) RequestResume(ctx context.Context, jobID string) (*ResumeDispatchMeta, error) {
	var row struct {
		MasterBindingID *int64 `gorm:"column:master_binding_id"`
		MasterTable     string `gorm:"column:master_table"`
		TraceID         string `gorm:"column:trace_id"`
		ErrorMessage    string `gorm:"column:error_message"`
	}
	res := r.db.WithContext(ctx).Raw(`
		UPDATE cdc_system.transmute_jobs
		   SET status = 'PENDING',
		       pause_requested = false,
		       paused_at = NULL,
		       paused_by = NULL,
		       updated_at = NOW()
		 WHERE job_id = ?
		   AND status = 'USER_PAUSED'
		   AND cancel_requested = false
		RETURNING master_binding_id, master_table, COALESCE(trace_id, '') AS trace_id, COALESCE(error_message, '') AS error_message
	`, jobID).Scan(&row)
	if res.Error != nil {
		return nil, res.Error
	}
	if res.RowsAffected == 0 {
		return &ResumeDispatchMeta{Resumed: false}, nil
	}
	var bID int64
	if row.MasterBindingID != nil {
		bID = *row.MasterBindingID
	}
	runType := "incremental"
	if strings.Contains(row.ErrorMessage, "[run_type=full]") {
		runType = "full"
	}
	var schedID int64
	if bID > 0 {
		_ = r.db.WithContext(ctx).Raw(`
			SELECT id FROM cdc_system.transmute_schedule
			 WHERE master_binding_id = ? AND mode = 'immediate'
			 LIMIT 1
		`, bID).Scan(&schedID).Error
		if schedID > 0 {
			_ = r.db.WithContext(ctx).Exec(`
				UPDATE cdc_system.transmute_schedule
				   SET last_status = 'running', last_error = NULL, updated_at = NOW()
				 WHERE id = ?
			`, schedID).Error
		}
	}
	return &ResumeDispatchMeta{
		Resumed:         true,
		RunType:         runType,
		ScheduleID:      schedID,
		MasterBindingID: bID,
		MasterTable:     row.MasterTable,
		TraceID:         row.TraceID,
	}, nil
}

// RollbackResume hoàn tác PENDING -> USER_PAUSED nếu publish NATS thất bại (L111).
func (r *TransmuteJobRepo) RollbackResume(ctx context.Context, jobID, actor string) error {
	return r.db.WithContext(ctx).Exec(`
		UPDATE cdc_system.transmute_jobs
		   SET status = 'USER_PAUSED',
		       pause_requested = true,
		       paused_at = NOW(),
		       paused_by = COALESCE(NULLIF(?, ''), paused_by),
		       updated_at = NOW()
		 WHERE job_id = ?
		   AND status = 'PENDING'
		   AND cancel_requested = false
	`, actor, jobID).Error
}
```

### 3.3. CMS Handler & Router (`cdc-cms-service/internal/api/master/master_transmute_job_handler.go` & `router.go`)

```go
// router.go (admin group):
admin.Post("/v1/masters/:name/transmute-pause", h.Master.TransmuteJob.PauseTransmute)
admin.Post("/v1/master-bindings/:id/transmute-pause", h.Master.TransmuteJob.PauseTransmute)
admin.Post("/v1/masters/:name/transmute-resume", h.Master.TransmuteJob.ResumeTransmute)
admin.Post("/v1/master-bindings/:id/transmute-resume", h.Master.TransmuteJob.ResumeTransmute)

// master_transmute_job_handler.go:
func (h *MasterTransmuteJobHandler) PauseTransmute(c *fiber.Ctx) error {
	job, statusCode, errPayload := h.resolveLatestJob(c)
	if errPayload != nil {
		return c.Status(statusCode).JSON(errPayload)
	}
	if job.Status != "PENDING" && job.Status != "RUNNING" && job.Status != "PAUSED" {
		return c.Status(409).JSON(fiber.Map{"error": "job_not_pausable", "status": job.Status})
	}
	actor := middleware.GetUsername(c)
	ok, err := h.transmuteJobRepo.RequestPause(c.UserContext(), job.JobID, actor)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "pause_request_failed"})
	}
	if !ok {
		return c.Status(409).JSON(fiber.Map{"error": "job_not_pausable", "status": job.Status})
	}
	if h.publisher != nil {
		payload, _ := json.Marshal(map[string]string{
			"job_id":       job.JobID,
			"master_table": job.MasterTable,
		})
		_ = h.publisher.Publish(c.UserContext(), "cdc.cmd.transmute-pause", payload)
	}
	updatedJob, _ := h.transmuteJobRepo.GetByID(c.UserContext(), job.JobID)
	finalStatus := "RUNNING"
	pauseReq := true
	if updatedJob != nil {
		finalStatus = updatedJob.Status
		pauseReq = updatedJob.PauseRequested
	}
	h.activityLogger.LogAsync(ports.ActivityEntry{
		Operation: "transmute-pause", TargetTable: job.MasterTable, Status: "requested",
		Details: map[string]any{"user": actor, "job_id": job.JobID, "status": finalStatus},
	})
	return c.JSON(fiber.Map{
		"message":         "pause requested",
		"job_id":          job.JobID,
		"status":          finalStatus,
		"pause_requested": pauseReq,
	})
}

func (h *MasterTransmuteJobHandler) ResumeTransmute(c *fiber.Ctx) error {
	if h.publisher == nil {
		return c.Status(503).JSON(fiber.Map{"error": "command_bus_unavailable"})
	}
	job, statusCode, errPayload := h.resolveLatestJob(c)
	if errPayload != nil {
		return c.Status(statusCode).JSON(errPayload)
	}
	if job.Status != "USER_PAUSED" {
		return c.Status(409).JSON(fiber.Map{"error": "job_not_resumable", "status": job.Status})
	}
	actor := middleware.GetUsername(c)
	meta, err := h.transmuteJobRepo.RequestResume(c.UserContext(), job.JobID)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "resume_request_failed"})
	}
	if !meta.Resumed {
		return c.Status(409).JSON(fiber.Map{"error": "job_not_resumable", "status": job.Status})
	}
	payload, _ := json.Marshal(map[string]any{
		"schedule_id":       meta.ScheduleID,
		"job_id":            job.JobID,
		"master_table":      meta.MasterTable,
		"master_binding_id": meta.MasterBindingID,
		"triggered_by":      actor,
		"correlation_id":    "resume-" + job.JobID + "-" + strconv.FormatInt(time.Now().UnixNano(), 10),
		"trace_id":          meta.TraceID,
		"run_type":          meta.RunType,
	})
	if err := h.publisher.Publish(c.UserContext(), "cdc.cmd.transmute", payload); err != nil {
		_ = h.transmuteJobRepo.RollbackResume(c.UserContext(), job.JobID, actor)
		return c.Status(500).JSON(fiber.Map{"error": "resume_dispatch_failed"})
	}
	h.activityLogger.LogAsync(ports.ActivityEntry{
		Operation: "transmute-resume", TargetTable: meta.MasterTable, Status: "dispatched",
		Details: map[string]any{"user": actor, "job_id": job.JobID, "run_type": meta.RunType},
	})
	return c.JSON(fiber.Map{
		"message": "resume dispatched",
		"job_id":  job.JobID,
		"status":  "PENDING",
	})
}
```

### 3.4. Worker Repository, Handler & Transmuter (`centralized-data-service`)

```go
// 1) internal/repository/transmute_job_repo.go:
// IsPauseRequested (independent 3s context, tương tự IsCancelRequested)
func (r *TransmuteJobRepo) IsPauseRequested(_ context.Context, jobID string) bool {
	if jobID == "" {
		return false
	}
	qCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	var result struct {
		PauseRequested bool   `gorm:"column:pause_requested"`
		Status         string `gorm:"column:status"`
	}
	if err := r.db.WithContext(qCtx).
		Raw("SELECT pause_requested, status FROM cdc_system.transmute_jobs WHERE job_id = ?", jobID).
		Scan(&result).Error; err != nil {
		return false
	}
	return result.PauseRequested || result.Status == "USER_PAUSED"
}

// UpdateStatus: cập nhật progress_percent cho RUNNING/PAUSED/USER_PAUSED, set paused_at khi USER_PAUSED,
// bảo vệ OCC:
//   - status == "RUNNING" || status == "PAUSED":
//       WHERE job_id = ? AND cancel_requested = false AND pause_requested = false
//         AND status NOT IN ('CANCELLED', 'COMPLETED', 'FAILED', 'USER_PAUSED')
//   - status == "USER_PAUSED":
//       WHERE job_id = ? AND cancel_requested = false
//         AND status NOT IN ('CANCELLED', 'COMPLETED', 'FAILED')
//       (kèm updates["paused_at"] = gorm.Expr("COALESCE(paused_at, NOW())"))
//
// TouchHeartbeat:
//   WHERE job_id = ? AND cancel_requested = false AND pause_requested = false AND status IN ('PENDING', 'RUNNING')
//
// ClaimRecoverableJobs:
//   (a) Sweep pause_requested = true stale >45s -> status = 'USER_PAUSED', paused_at = COALESCE(paused_at, NOW())
//   (b) CTE claimed: thêm `AND j.pause_requested = false` (loại trừ hoàn toàn USER_PAUSED và job đang chờ pause!)
```

```go
// 2) internal/service/master/transmuter_lifecycle.go:
type pauseSignalCtxKey struct{}

func WithPauseSignal(ctx context.Context, flag *atomic.Bool) context.Context {
	if flag == nil {
		return ctx
	}
	return context.WithValue(ctx, pauseSignalCtxKey{}, flag)
}

func (t *TransmuterModule) isPauseRequested(ctx context.Context, jobID string) bool {
	if flag, ok := ctx.Value(pauseSignalCtxKey{}).(*atomic.Bool); ok && flag != nil && flag.Load() {
		return true
	}
	return jobID != "" && t.transmuteJobRepo != nil && t.transmuteJobRepo.IsPauseRequested(ctx, jobID)
}

// checkInterrupt kiểm tra ngắt theo thứ tự ưu tiên bất biến:
// CANCELLED > USER_PAUSED > PAUSED (IsStopping).
func (t *TransmuterModule) checkInterrupt(
	ctx context.Context,
	jobID string,
	cumulativeRows, totalShadowRows int64,
	resumeErrNote string,
	masterBindingID int64,
	res *TransmuteResult,
) bool {
	if jobID != "" && t.transmuteJobRepo != nil && t.transmuteJobRepo.IsCancelRequested(ctx, jobID) {
		res.Cancelled = true
		t.finishTransmuteJob(ctx, jobID, "CANCELLED", cumulativeRows, totalShadowRows, "cancelled by user", masterBindingID)
		return true
	}
	if t.isPauseRequested(ctx, jobID) {
		res.Paused = true
		res.UserPaused = true
		t.finishTransmuteJob(ctx, jobID, "USER_PAUSED", cumulativeRows, totalShadowRows, resumeErrNote, masterBindingID)
		return true
	}
	if t.IsStopping() {
		res.Paused = true
		t.finishTransmuteJob(ctx, jobID, "PAUSED", cumulativeRows, totalShadowRows, resumeErrNote, masterBindingID)
		return true
	}
	return false
}
```

```go
// 3) internal/handler/master/transmute_handler_lifecycle.go & server_setup.go:
// server_setup.go:
natsClient.Conn.Subscribe(handlermaster.SubjectTransmutePause, transmuteHandler.HandleTransmutePause)

// HandleTransmutePause sets the non-cancelling atomic pause flag so the current chunk completes
// cleanly, commits its last_gpay_id checkpoint, and exits into USER_PAUSED at the chunk boundary.
func (h *TransmuteHandler) HandleTransmutePause(msg *nats.Msg) {
	var payload struct {
		JobID       string `json:"job_id"`
		MasterTable string `json:"master_table"`
	}
	if err := json.Unmarshal(msg.Data, &payload); err != nil || payload.JobID == "" {
		return
	}
	h.activeJobsMu.Lock()
	pauseFlag, ok := h.activeJobPauses[payload.JobID]
	h.activeJobsMu.Unlock()
	if ok && pauseFlag != nil {
		pauseFlag.Store(true)
	}
}
```

```sql
-- 4) internal/service/master/transmute_scheduler.go (guard trong tick & cleanupStuckSchedules):
-- Trong tick(): thêm điều kiện tránh cron chen vào master_binding đang chạy/tạm dừng:
AND NOT EXISTS (
    SELECT 1 FROM cdc_system.transmute_jobs tj
     WHERE tj.status IN ('PENDING', 'RUNNING', 'PAUSED', 'USER_PAUSED')
       AND (
           (tj.master_binding_id IS NOT NULL AND tj.master_binding_id = ts.master_binding_id)
           OR (tj.master_binding_id IS NULL AND tj.master_table IN (
               mb.master_table,
               COALESCE(NULLIF(mb.master_schema, ''), 'public') || '.' || mb.master_table
           ))
       )
)
-- Trong cleanupStuckSchedules(): không đánh 'failed' oan schedule đang có job USER_PAUSED hoặc heartbeat còn mới (<10m).
```

### 3.5. Frontend (`cdc-cms-web/src/components/master/TransmuteJobStatus.tsx` + `SystemHealthPanels.tsx`)

```tsx
// Trích xuất từ MasterRegistry.tsx ra src/components/master/TransmuteJobStatus.tsx
export interface TransmuteJobInfo {
  job_id: string;
  master_table: string;
  status: 'PENDING' | 'RUNNING' | 'PAUSED' | 'USER_PAUSED' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  progress_percent: number;
  rows_affected: number;
  total_rows?: number;
  pause_requested?: boolean;
  paused_at?: string | null;
  paused_by?: string | null;
  trace_id?: string;
  error_message?: string;
}

// - Khi RUNNING / PENDING:
//   * Nếu pause_requested === true: hiển thị "Pausing..." (disabled nút Pause, giữ nút Cancel hoạt động).
//   * Nếu pause_requested === false: hiển thị nút [Pause] (PauseCircleOutlined) + [Cancel] (StopOutlined).
// - Khi PAUSED (worker auto-resume): hiển thị "Resuming..." + nút [Pause] (chuyển sang USER_PAUSED) + [Cancel].
// - Khi USER_PAUSED: dừng polling, hiển thị thanh Progress màu vàng/cam (status="normal", strokeColor="#fa8c16")
//   + nút [Resume] (PlayCircleOutlined -> POST .../transmute-resume) + nút [Cancel] (StopOutlined).
```

---

## 4. Kế hoạch Kiểm thử & Nghiệm thu (S4/S5 sau `APPROVE`)

1. **`cdc-cms-service`:**
   - Unit + real local Postgres rollback-tx integration tests trong `transmute_job_repo_test.go`:
     - `RequestPause` trên fresh `RUNNING` (giữ `updated_at`, giữ `[run_type=full]` trong `error_message`), `PENDING`/`PAUSED`/stale `RUNNING` (chuyển ngay `USER_PAUSED`).
     - `RequestResume` OCC chống concurrent double-click (1 goroutine thắng `Resumed=true`, goroutine kia `Resumed=false`), giữ nguyên `run_type=full`, `RollbackResume` khi NATS lỗi.
     - `RequestCancel` thắng trên `USER_PAUSED` và trên fresh `RUNNING` đã có `pause_requested=true`.
     - `StripJobCheckpointTags("USER_PAUSED", "[run_type=full]") == ""`.
   - `go build ./...`, `go vet ./...`, `go test ./... -count=1` qua `evidence_run.py`.
2. **`centralized-data-service`:**
   - Real Postgres rollback-tx + unit tests:
     - `ClaimRecoverableJobs` **không** claim job `USER_PAUSED` và **không** claim job `RUNNING` có `pause_requested=true`; sweep `pause_requested=true` stale >45s thành `USER_PAUSED`.
     - `checkInterrupt` ưu tiên đúng `CANCELLED > USER_PAUSED > PAUSED`, `WithPauseSignal` dừng sạch tại ranh giới chunk và giữ `last_gpay_id`.
     - `TransmuteScheduler.tick` bỏ qua cron khi `master_binding_id` có job `USER_PAUSED`.
   - `go build ./...`, `go vet ./...`, `go test ./... -count=1` qua `evidence_run.py`.
3. **`cdc-cms-web`:**
   - `npx tsc -b --noEmit`, `npm run lint`, `npm run build` qua `evidence_run.py`.

---

## 5. Kết quả Decision Gate `DG1 + DG2` (`laya_gate.py --stage dg1`)

- **Biên lai:** `06_laya_summary_dg1_20261125T172435.json` & `06_laya_summary_dg2_20261125T172435.json` (đồng bộ cả 2 cổng)
- **Engine:** System 2 adjudicate (`:8222` → `:8200`, `trusted_rounds: ["r2"]`) — **Verdict: `PASS`**

| Claim ID | Nhóm | Kết quả | Giải trình / Biên lai (`04_decisions_dg1.md`) |
| :--- | :---: | :---: | :--- |
| `S-RC1` | `DG1` | `FLAG → RESOLVED` | Đã kiểm chứng nguyên văn `ClaimRecoverableJobs` tại `transmute_job_repo.go:302-310` |
| `S-FIX1` | `DG1` | `FLAG → RESOLVED` | Đã kiểm chứng SQL `RequestPause` (giữ `updated_at` trên fresh `RUNNING`) tại `09_tasks_solution:92-117` |
| `S-IMPACT1` | `DG1` | `ACCEPT` | `r2=0.5321`, `r3=0.8057` (`server_setup.go:336-338`) |
| `S-PATTERN1` | `DG1` | `ACCEPT` | `r2=0.5184`, `r3=0.9040` (`router.go:421-422`) |
| `D-BEHAV1` | `DG2` | `ACCEPT` | `r1=0.7344`, `r2=0.5364`, `r3=0.6509` (`checkInterrupt` ưu tiên `CANCELLED > USER_PAUSED > PAUSED`) |
| `D-EDGE1` | `DG2` | `ACCEPT` | `r1=0.6911`, `r2=0.5763`, `r3=0.7999` (`RollbackResume` khi NATS publish lỗi) |
| `D-API1` | `DG2` | `FLAG → RESOLVED` | Đã kiểm chứng đủ 8 JSON tags wire-compatible trên `TransmuteRequest` (`transmute_handler.go:264-277`) |

**Trạng thái hiện tại:** `DG0 = PASS`, `DG1 = PASS`, `DG2 = PASS`. **DỪNG CHỜ LỆNH `APPROVE` CỦA USER TRƯỚC KHI BẮT ĐẦU `S4 EXECUTE`.**

---

## 6. Phụ Lục Sửa Lỗi QC (`QC-F1`..`QC-F7` — APPROVED 2026-11-26)

Đối chiếu phát hiện từ `audit_report_qc_deep_audit_2026_11_26.md` và 3 yêu cầu bổ sung của User:
1. **Rà soát mọi caller `CreateWithBindingID` (`QC-F1`):** Đã quét toàn repo `cdc-cms-service`: chỉ có 2 điểm gọi là `TransmuteJobRepo.Create` (`transmute_job_repo.go:95`) và `RunNowTransmuteScheduleHandler.Handle` (`run_now.go:106`). Cập nhật cả 2 để nhận/truyền variadic `runType ...string` và ghi `[run_type=full]` ngay tại thời điểm INSERT `PENDING` (`L068`); đồng thời worker `transmuter.go:212-216` giữ `FormatTransmuteCheckpointNote(..., runType)` khi `existingJob.ErrorMessage == ""`.
2. **Hiển thị rõ lỗi HTTP `409 transmute_job_already_running` trên `cdc-cms-web` (`QC-F4`):**
   - Backend `run_now.go` + `transmute_schedule_handler.go` dùng `FindBlockingJobForRunNow` (chặn `USER_PAUSED`, `pause_requested=true`, fresh `PENDING/RUNNING <45s`, và legacy `master_binding_id IS NULL`) trả về `409 transmute_job_user_paused` hoặc `409 transmute_job_already_running` kèm trường `detail` tiếng Việt.
   - Frontend `cdc-cms-web/src/utils/apiError.ts` bổ sung bảng `APP_ERROR_HUMAN` ánh xạ rõ `transmute_job_already_running`, `transmute_job_user_paused`, `job_not_pausable`, `job_not_resumable` (đề phòng trường hợp không có `detail`), và `MasterRegistry.tsx` (`syncMut.onError`) tự động invalidate `['master-registry']` khi gặp `409`.
3. **Sanitize sạch `[cursor_init=1]` khỏi `error_message` hiển thị ra UI (`QC-F3`):**
   - `centralized-data-service`: thêm `WithCursorInitTag` trong `transmute_job_repo.go`; trong `transmuter.go` chỉ đặt `isResumedJob = true` cho Full Sync khi `existingJob.RowsAffected > 0 || strings.Contains(existingJob.ErrorMessage, "[cursor_init=1]")`, và gắn `[cursor_init=1]` + `UpdateStatus` ngay sau khi reset `LastCursorJSON` về `{"last_gpay_id":0}` tại dòng 411.
   - `cdc-cms-service`: thêm `"[cursor_init="` vào `technicalCheckpointTagList` (`transmute_job_repo.go:36-43`) để mọi luồng đọc ra UI (`GetByID`, `GetLatestBy*`, `ListEnriched`, `CollectSystemHealth`) tự động lọc sạch `[cursor_init=1]` qua `StripJobCheckpointTags`.
4. **Sửa UI state desync & double toast/fetch (`QC-F2`, `QC-F6`):**
   - `TransmuteJobStatus.tsx:89`: thêm `prev === 'USER_PAUSED'` vào nhánh `CANCELLED`.
   - `TransmuteJobStatus.tsx:146-176`: cập nhật `prevStatusRef.current = 'USER_PAUSED'` trước `fetchStatus()` trong `handlePause`; chỉ gọi `await fetchStatus()` trực tiếp trong `handleResume` khi `shouldPoll` đã đang bật sẵn.
5. **Sửa `RequestResume` lookup schedule cho `cron` (`QC-F7`):**
   - `transmute_job_repo.go:392-409`: ưu tiên khớp `last_trace_id = ?` trước rồi mới fallback `master_binding_id = ? ORDER BY CASE WHEN mode = 'immediate' THEN 0 ELSE 1 END, updated_at DESC`.
6. **Phủ đủ test thực thi cho 5 khoảng trống (`QC-F5`):**
   - 2 goroutine song song thật trên 2 connection Postgres cho `RequestResume` OCC (`t.Cleanup` dọn row), test `QC-F1`/`QC-F4`/`QC-F7`, `stuck_job_reaper.Reap()`, `ListEnriched` + `CollectSystemHealth` (kèm verify sanitize `[cursor_init=1]`), và `transmuter_user_pause_test.go` (`QC-F1`, `QC-F3`, chunk-boundary `WithPauseSignal`).
7. **S5 H7 Self-Healing (`TransmuteJobStatus.tsx:68`):**
   - Đồng bộ `prevStatusRef.current = initialStatus.toUpperCase()` khi `job === null` và `initialStatus` thay đổi qua React Query refetch (tránh trường hợp tab mở sẵn khi job đang `COMPLETED`, tab khác chuyển sang `USER_PAUSED`, rồi bấm Cancel bị lỡ `onJobFinished`).
