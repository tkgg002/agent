---
tier: T2
project: data-hub
suffix: qc_audit_20261126
parent_suffix: recon_in_flight
created_at: 2026-11-26T13:51:50+07:00
status: APPROVED
---

# 09. Technical Solution (QC Follow-up — APPROVED) — Khắc phục các phát hiện `QC-F1`, `QC-F2`, `QC-F4`, `QC-F6`

> User đã gửi `approve` (`2026-11-26T14:09:32+07:00`). Đối chiếu trạng thái đĩa hiện tại trước khi triển khai (`QC-F3`): phiên song song `TransmuteBatchConfig20261126` (`conn_mgr_lock_free`) đã `DONE` lúc `14:10:00` và đã tự triển khai `singleflight.DoChan` + `select <-baseCtx.Done()` + Mongo backoff trong `connection_manager.go`, `recon_engine.go`, `recon_stream_bucket_engine.go` và bổ sung `timeout=5s` cho MySQL native `@tcp(...)` trong `connection_manager_sql_masters.go:80-86`. Do đó lượt S4 này KHÔNG đụng `connection_manager.go` / `pkgs/database/multi*.go` / `recon_engine.go`, chỉ xử lý phần còn thiếu thực sự: `QC-F1` (`recon_engine_run.go`), `QC-F2` (7 caller còn fallback tại `recon_stream_bucket_engine.go`, `recon_smoke.go`, `recon_tier_b.go`), `QC-F4` (`recon_smoke.go` STEP 2 `ctx.Err()` + dedup theo `MasterConnectionKey`, và vá biên substring `readTimeout=`/`writeTimeout=` tại `connection_manager_sql_masters.go:80`), và `QC-F6` (xóa dead closure `handleError` tại `recon_smoke.go:556-588`).

---

## 1. Phương án khắc phục duy nhất (ánh xạ 1-1 theo phát hiện QC)

| Mã QC | File mục tiêu | Thay đổi tối thiểu & đúng chuẩn kiến trúc |
| :--- | :--- | :--- |
| **`QC-F1`** (S1) | `internal/service/recon/recon_engine_run.go:110-149` | Dùng `finishCtx, cancel := context.WithTimeout(baseCtx, 3*time.Second)` từ `context.WithoutCancel(ctx)` cho `UPDATE cdc_system.recon_runs` trong `finishRun`, tương đồng với `persistSmokeResultDetached` (`recon_smoke_skip.go:28-30`) và `L022`. |
| **`QC-F2`** (S1) | `internal/service/recon/recon_stream_bucket_engine.go:822-829`, `recon_smoke.go:1235-1240`, `recon_tier_b.go:37-45,345-353,536-545,604-616,779-793` | Bỏ silent fallback sang `rc.masterAgent` / `e.masterAgent` / `rc.masterPlane` khi `ref.MasterConnectionKey` là named connection (khác `""`/`"default"`) và `GetMasterAgent`/`GetMasterDB` trả lỗi — trả lỗi rõ ràng hoặc skip có log thay vì query nhầm `default_master`. |
| **`QC-F4`** (S2) | `internal/service/recon/recon_smoke.go:861-875`, `internal/service/source/connection_manager_sql_masters.go:73-80` (+ `connection_manager.go` sau khi đồng bộ `QC-F3`) | (a) Kiểm `if ctx.Err() != nil` trong STEP 2 `CheckAllUnified`; (b) Bổ sung `timeout=5s` cho nhánh MySQL native DSN `@tcp(...)`; (c) Chuyển `singleflight.Do` -> `DoChan` + `select <-ctx.Done()` sau khi chốt merge với phiên song song `audit-cdc-transmute-dlq-recovery-2026-11-26`. |
| **`QC-F6`** (S3) | `internal/service/recon/recon_smoke.go:556-588` | Xóa dead closure `handleError` + `_ = handleError` trong `RunTotalOnlyB`. |

---

## 2. Code Demo (Verbatim-grounded)

### Fix `QC-F1` — `internal/service/recon/recon_engine_run.go:110-149`
```go
const reconFinishRunDetachedTimeout = 3 * time.Second

func (rc *ReconCore) finishRun(ctx context.Context, h *reconRunHandle, status, errMsg string) {
	finished := time.Now().UTC()
	dur := finished.Sub(h.started).Seconds()
	errMsg = governance.SanitizeFreeformText(errMsg, 2000)

	dbStatus := status
	if dbStatus == "skipped" {
		dbStatus = "cancelled"
	}

	// Tách cancellation từ cycleCtx đã hết hạn để luôn chốt status khỏi 'running' (L022),
	// đồng thời giữ nguyên trace context từ ctx cha.
	baseCtx := context.Background()
	if ctx != nil {
		baseCtx = context.WithoutCancel(ctx)
	}
	finishCtx, cancel := context.WithTimeout(baseCtx, reconFinishRunDetachedTimeout)
	defer cancel()

	if err := rc.db.WithContext(finishCtx).Exec(
		`UPDATE cdc_system.recon_runs
		 SET status=?, finished_at=?, docs_scanned=?, windows_checked=?,
		     mismatches_found=?, heal_actions=?, error_message=?
		 WHERE id=?`,
		dbStatus, finished, h.docsScanned,
		h.windowsCount, h.mismatches,
		h.healActions, errMsg, h.id,
	).Error; err != nil {
		observability.Ctx(ctx, rc.logger).Warn("finish recon_runs row failed", zap.Error(err))
	}
	// ... giữ nguyên phần emit metrics phía dưới ...
}
```

### Fix `QC-F2` — Loại bỏ silent fallback sang `default_master` tại 7 caller còn lại
```go
// 1. recon_stream_bucket_engine.go:822-829 (executeSegmentB):
	msAgent, errA := e.GetMasterAgent(ctx, ref.MasterConnectionKey)
	if errA != nil {
		e.logger.Error("executeSegmentB: master agent unavailable for connection",
			zap.String("table", ref.runName()),
			zap.String("master_connection_key", ref.MasterConnectionKey),
			zap.Error(errA))
		return nil, fmt.Errorf("segment B master connection %q unavailable: %w", ref.MasterConnectionKey, errA)
	}
	if msAgent == nil {
		e.logger.Warn("executeSegmentB: msAgent not wired, skipping Segment B check", zap.String("table", entry.TargetTable))
		return e.Execute(ctx, entry, startTime, endTime)
	}

// 2. recon_smoke.go:1235-1240 (runLookbackCheckB):
	masterAgent, errMA := rc.GetMasterAgent(ctx, ref.MasterConnectionKey)
	if errMA != nil || masterAgent == nil {
		rc.logger.Warn("smoke lookback check B: master agent unavailable",
			zap.String("master_connection_key", ref.MasterConnectionKey), zap.Error(errMA))
		return nil
	}

// 3. recon_tier_b.go:37-45 & L345-353:
	msAgent, errA := rc.GetMasterAgent(ctx, ref.MasterConnectionKey)
	if errA != nil || msAgent == nil {
		observability.Ctx(ctx, rc.logger).Error("recon segment B: master agent unavailable — abort without fallback",
			zap.String("table", ref.runName()),
			zap.String("master_connection_key", ref.MasterConnectionKey),
			zap.Error(errA))
		return nil
	}

// 4. recon_tier_b.go:604-616 (RunRowDiffB) & L779-793 (TimeBoundedDiffMissingFromMaster):
	msAgent, errA := rc.GetMasterAgent(ctx, ref.MasterConnectionKey)
	if errA != nil {
		observability.Ctx(ctx, rc.logger).Error("recon segment B: master agent unavailable",
			zap.String("master_connection_key", ref.MasterConnectionKey), zap.Error(errA))
		return nil // ở TimeBoundedDiffMissingFromMaster: return nil, 0, 0, errA
	}
	// Khi ref.MasterConnectionKey != "" && != "default" và !isMongoMaster:
	// nếu GetMasterDB trả lỗi -> return error/nil ngay, KHÔNG âm thầm giữ masterPlane = rc.masterPlane!
```

### Fix `QC-F4` — `recon_smoke.go:861-875` & `connection_manager_sql_masters.go:73-80`
```go
// recon_smoke.go STEP 2: kiểm tra ctx.Err() trước khi dial từng MasterConnectionKey
	for _, r := range validRefs {
		addTarget(r.ShadowRel(), r.ShadowRel(), rc.destAgent, "shadow", r.ShadowRel(), nil)
		masterKey := masterScanKey(r.MasterConnectionKey, r.MasterRel())
		if ctx.Err() != nil {
			addTarget(masterKey, r.MasterRel(), nil, "master", r.ShadowRel(), ctx.Err())
			continue
		}
		agent, errMA := rc.GetMasterAgent(ctx, r.MasterConnectionKey)
		// ... giữ nguyên nhánh xử lý errMA ...
	}

// connection_manager_sql_masters.go:73-80 (native MySQL DSN @tcp(...)):
		if !strings.Contains(normalized, "timeout=") {
			sep := "?"
			if strings.Contains(normalized, "?") {
				sep = "&"
			}
			normalized += sep + "timeout=5s"
		}
```

---

## 3. Kế hoạch kiểm chứng (sau khi User `APPROVE`)
1. Unit test `TestReconCore_FinishRun_DetachedCtxSucceedsWhenCallerCanceled` chứng minh `finishRun` cập nhật được `cdc_system.recon_runs` ngay cả khi `ctx` đã `context.DeadlineExceeded`.
2. Unit test cho `RunRowDiffB` / `TimeBoundedDiffMissingFromMaster` / `runLookbackCheckB` / `ChunkStreamBucketEngine` chứng minh khi `devpaymentv2` lỗi thì trả lỗi ngay, không đụng `rc.masterAgent` / `rc.masterPlane`.
3. Unit test end-to-end chứng minh nhánh `timedOut == true` của `server_jobs.go` + `CheckAllUnified(cycleCtx)`.
4. Đồng bộ hợp nhất sạch với các chỉnh sửa ở phiên song song `audit-cdc-transmute-dlq-recovery-2026-11-26` (kiểm tra `connection_manager.go` không vượt `god_file_loc: 600`), chạy lại toàn bộ `-race` tests qua `evidence_run.py` và `DG3` Mode A + Mode B đủ 100% file.
