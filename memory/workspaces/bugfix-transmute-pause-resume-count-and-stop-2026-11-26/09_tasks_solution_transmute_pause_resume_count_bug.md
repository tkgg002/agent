# Technical Solution & Code Demo — Sửa lỗi Transmute Pause/Resume `71 / 36`, Nháy 67k Ảo, Sai Số 53-bit Snowflake Cursor & Thiếu `run_type` trên `/schedules`

- **Workspace:** `bugfix-transmute-pause-resume-count-and-stop-2026-11-26` (Tier `T2`, `mode: design-propose-only`)
- **Trạng thái:** Chờ User `APPROVE` (chưa sửa bất kỳ file source code nào)
- **Áp dụng ràng buộc từ Lessons:** `L068` (chuẩn hóa invariant tại Writer), `L111` (OCC state transition), `L048` (không suy diễn smoke/unit — verify trên Postgres local thật).

---

## 1. Bằng chứng Pháp y DB Thực tế (Binding `#46` — `payment_bills`)

Truy vấn Read-Only trực tiếp `gpay-postgres-cdc/cdc_dw`, `gpay-postgres-shadow/cdc_shadow`, và `gpay-postgres-dest/goopay_dest`:

| Nguồn kiểm chứng | Dữ liệu thực tế |
|---|---|
| `shadow_traitestpbs.payment_bills` (`cdc_shadow`) | **67,704 rows** (`_gpay_id` từ `118,974,717,397,827,622` đến `119,294,272,443,777,027`). Tồn tại row `_gpay_id = 119293525803139122`, **KHÔNG tồn tại** `119293525803139120`. |
| `master_payment_bill_service.payment_bills` (`goopay_dest`) | **67,704 rows** (đã được Full Sync trước đó bởi job `cfa19c74` lúc `11:19:52–11:20:01` với `67,656 / 67,656` + CDC realtime). |
| Job báo lỗi `0e89c2a4995c4ee58fe5fb5f9a8d01f3` (`11:29:28`) | `status = COMPLETED`, `rows_affected = 71`, `total_rows = 36`, `progress_percent = 100`. |
| `cdc_activity_log` `id=176181..176184` | `176181`: `user_paused` ở `rows_affected = 35` → `176182`: `transmute-pause` (`RUNNING`) → `176183`: `transmute-resume` với **`run_type: "incremental"`** → `176184`: hoàn tất với `scanned: 36, updated: 36, inserted: 0`, `trace_id: d74a1c2692b9464b804d6874271bf811`. |
| Job Full Sync trước đó `aea4570a28f24c44a913c2b6b0104a10` (`11:09:34`) | `status = COMPLETED`, **`rows_affected = 67618`, `total_rows = 67617`** (cũng bị `rows_affected > total_rows` do Kafka nạp thêm 1 row khi job đang chạy). |

---

## 2. Ánh xạ 1-1: 5 Nguyên nhân Gốc (`RC1`..`RC5`) → Phương án Khắc phục Duy nhất

| ID | Nguyên nhân gốc (`file:line`) | Cơ chế gây lỗi thực tế | Phương án sửa gốc rễ duy nhất |
|---|---|---|---|
| **RC1** | `centralized-data-service/internal/service/master/transmuter.go:244-255` | `Run()` gọi `countShadowRows(ctx, masterRow, 0)` (đếm cả ~67,690 dòng từ `0`) và ghi `total_rows = 67,690` **TRƯỚC** khi đọc `last_cursor_json` (tận dòng `414-439`). UI nháy lên `0 / 67,690` làm tưởng đang Full Sync 67k, rồi vài giây sau tụt về 35 dòng → bấm Pause dừng ở row 35. | Chỉ gọi `countShadowRows(..., 0)` ngay đầu hàm cho **Full Sync mới** (`runType == "full" && !isResumedJob`). Với **Incremental**, trì hoãn tính `totalShadowRows` cho tới ngay sau khi đọc `lastGpayID` và đếm đúng `remainingPhase1 + remainingPhase2`. |
| **RC2** | `transmuter.go:422-425, 475, 578-585, 690-703, 735` & `transmuter_lifecycle.go:313-388` & `repository/transmute_job_repo.go:172, 239` | (a) `totalShadowRows` chỉ tính `remainingRows` của Phase 1 (`_gpay_id > lastGpayID`), bỏ quên Phase 2 (`syncUpdatedShadowRowsBeforeCursor`). (b) Khi Pause sau Phase 1 và Resume, `initialCursor` lấy nhầm `lastGpayID` mới (`C1` thay vì `C0` gốc) và `scanCursor` của Phase 2 luôn reset về `0` không có checkpoint → Phase 2 quét lại đúng 35–36 dòng vừa xử lý trước Pause → cộng dồn `35 + 36 = 71` trong khi `total_rows = 36` (`71 / 36`)! (c) Không có invariant `total_rows >= rows_affected` nên Full Sync có CDC realtime chèn thêm 1 dòng cũng bị `67,618 / 67,617`. | (a) Thêm `countUpdatedShadowRowsBeforeCursor` dùng chung `resolveIncrementalUpdateCutoff` để `totalShadowRows = baseRowsAffected + remainingPhase1 + remainingPhase2`. (b) Lưu 2 checkpoint tag `[init_cursor=<C0>]` (giữ biên `maxCursor` gốc của job) và `[upd_cursor=<scanCursor>]` (checkpoint từng mẻ Phase 2 + `UpdateProgress`), bảo toàn trong `resolveResumeCheckpointState` & `recoverOrphanedTransmuteJobs`, và strip sạch trong `cdc-cms-service` `StripJobCheckpointTags`. (c) Ép invariant `totalRows >= rowsAffected` tại `transmuter.go` lẫn Writer `TransmuteJobRepo.UpdateStatus`/`UpdateProgress` (`L068`). |
| **RC3** | `cdc-cms-web/src/pages/TransmuteSchedules.tsx:280-288, 791-809` | Nút `Run now` ở `/schedules` chỉ gửi `{ reason }` (mặc định `incremental`), không cho chọn `Full Sync` dù backend `POST /api/v1/schedules/:id/run-now` (`transmute_schedule_handler.go:211-222`) đã hỗ trợ `run_type: "full"`. | Thêm `Radio.Group` chọn chế độ chạy trong modal `Run now`: **Tiếp theo (Incremental)** (mặc định) và **Toàn bộ (Full Sync)**, truyền `run_type` xuống API. |
| **RC4** | `transmuter.go:417-422` & `cdc-cms-service/internal/app/queries/scheduler/list_transmute_schedules.go:30` & `TransmuteSchedules.tsx:33, 555-558` | `json.Unmarshal` vào `map[string]any` + ép kiểu `val.(float64)` làm mất độ chính xác 53-bit IEEE-754 với Snowflake `_gpay_id` 57-bit (`119293525803139122` → `119293525803139120`, lệch `-2`, làm sai `countShadowRows`/`fetchShadowBatch` hoặc tệ hơn làm tròn lên gây **bỏ sót dòng** khi Resume!). FE `/schedules` nhận `last_seen_id` kiểu JSON number cũng bị JS `Number` cắt 53-bit tương tự. | Thêm `parseLastGpayIDCursor(raw json.RawMessage) int64` dùng `json.NewDecoder` + `UseNumber()` (giữ nguyên 64-bit chính xác). Đổi `TransmuteScheduleRow.LastSeenID` sang `*string` (giống `SnapshotMonitor`) + SQL `NULLIF(srs.last_cursor_json->>'last_gpay_id', '')` + format `BigInt` an toàn trên `TransmuteSchedules.tsx`. |
| **RC5** | `transmuter.go:118-135, 702` & `transmute_handler.go:546-555` & `TransmuteSchedules.tsx:82-96` | Khi job Resume hoàn tất, `publishCompleted` chỉ đẩy số dòng của đoạn Resume cuối (`36`) lên `transmute_schedule.last_stats`, lệch với tổng cộng dồn của `transmute_jobs` (gây cột `Rows Processed` hiện `36` còn cột Job hiện số cộng dồn). | Thêm `TotalRowsAffected int64` vào `TransmuteResult`, gửi `"total_rows_affected"` trong `publishCompleted`, và `parseLastStats` trên FE ưu tiên `total_rows_affected` khi `> 0`. |

---

## 3. Code Demo (Chi tiết các thay đổi cốt lõi)

### 3.1. `centralized-data-service/internal/repository/transmute_job_repo.go`
Thêm helper `[init_cursor=N]` / `[upd_cursor=N]` và khóa bất biến `totalRows >= rowsAffected` tại Writer (`L068`):

```go
const (
	initCursorTagPrefix    = "[init_cursor="
	updatedCursorTagPrefix = "[upd_cursor="
)

func parseInt64CheckpointTag(errMsg, prefix string) int64 {
	idx := strings.LastIndex(errMsg, prefix)
	if idx == -1 {
		return 0
	}
	rest := errMsg[idx+len(prefix):]
	end := strings.IndexByte(rest, ']')
	if end <= 0 {
		return 0
	}
	v, err := strconv.ParseInt(strings.TrimSpace(rest[:end]), 10, 64)
	if err != nil || v <= 0 {
		return 0
	}
	return v
}

func withInt64CheckpointTag(note, prefix string, val int64) string {
	trimmed := strings.TrimSpace(note)
	if val <= 0 {
		return trimmed
	}
	// Replace any existing occurrence of prefix...] idempotently
	for {
		start := strings.Index(trimmed, prefix)
		if start == -1 {
			break
		}
		endRel := strings.IndexByte(trimmed[start:], ']')
		if endRel == -1 {
			break
		}
		trimmed = strings.TrimSpace(trimmed[:start] + " " + trimmed[start+endRel+1:])
	}
	tag := fmt.Sprintf("%s%d]", prefix, val)
	if trimmed == "" {
		return tag
	}
	return trimmed + " " + tag
}

func ParseInitCursorTag(errMsg string) int64       { return parseInt64CheckpointTag(errMsg, initCursorTagPrefix) }
func WithInitCursorTag(note string, v int64) string { return withInt64CheckpointTag(note, initCursorTagPrefix, v) }
func ParseUpdatedCursorTag(errMsg string) int64     { return parseInt64CheckpointTag(errMsg, updatedCursorTagPrefix) }
func WithUpdatedCursorTag(note string, v int64) string {
	return withInt64CheckpointTag(note, updatedCursorTagPrefix, v)
}

// Inside UpdateStatus & UpdateProgress (L068 Writer Invariant):
if totalRows > 0 && rowsAffected > totalRows {
	totalRows = rowsAffected
}
if status == "COMPLETED" && rowsAffected > totalRows {
	totalRows = rowsAffected
}
```

### 3.2. `centralized-data-service/internal/service/master/transmuter_lifecycle.go`
Exact 64-bit `parseLastGpayIDCursor`, shared cutoff, `countUpdatedShadowRowsBeforeCursor`, và checkpoint Phase 2 trong `syncUpdatedShadowRowsBeforeCursor`:

```go
// parseLastGpayIDCursor parses {"last_gpay_id": ...} using json.Number (exact 64-bit integer)
// to prevent IEEE-754 float64 53-bit truncation on 57-bit Snowflake IDs (e.g. 119293525803139122 -> 119293525803139120).
func parseLastGpayIDCursor(raw json.RawMessage) int64 {
	if len(raw) == 0 {
		return 0
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	var cursorMap map[string]any
	if err := dec.Decode(&cursorMap); err != nil {
		return 0
	}
	val, ok := cursorMap["last_gpay_id"]
	if !ok || val == nil {
		return 0
	}
	switch v := val.(type) {
	case json.Number:
		if n, err := v.Int64(); err == nil && n > 0 {
			return n
		}
		if f, err := v.Float64(); err == nil && int64(f) > 0 {
			return int64(f)
		}
	case string:
		if n, err := strconv.ParseInt(strings.TrimSpace(v), 10, 64); err == nil && n > 0 {
			return n
		}
	}
	return 0
}

func (t *TransmuterModule) resolveIncrementalUpdateCutoff(ctx context.Context, masterBindingID int64) time.Time {
	cutoff := time.Now().UTC().Add(-24 * time.Hour)
	if t.runtimeRepo != nil {
		if st, errSt := t.runtimeRepo.GetByMasterBinding(ctx, masterBindingID); errSt == nil && st != nil && st.LastSuccessAt != nil && !st.LastSuccessAt.IsZero() {
			cand := st.LastSuccessAt.UTC().Add(-10 * time.Minute)
			if cand.After(cutoff) {
				cutoff = cand
			}
		}
	}
	return cutoff
}

func (t *TransmuterModule) countUpdatedShadowRowsBeforeCursor(
	ctx context.Context,
	masterRow *masterBindingRuntime,
	maxCursor, scanCursor int64,
	cutoff time.Time,
) int64 {
	if masterRow == nil || maxCursor <= 0 || scanCursor >= maxCursor || t.connMgr == nil {
		return 0
	}
	shadowDB, err := t.connMgr.GetShadowDB(ctx, masterRow.ShadowConnectionKey)
	if err != nil || shadowDB == nil {
		return 0
	}
	shadowPK := masterRow.ShadowPK
	if shadowPK == "" {
		shadowPK = "_gpay_id"
	}
	pkBigint := fmt.Sprintf("(%s)::bigint", quoteTransmuteIdent(shadowPK))
	shadowQT := quoteTransmuteQualified(masterRow.ShadowSchema, masterRow.ShadowTable)
	var total int64
	q := fmt.Sprintf(
		`SELECT COUNT(*) FROM %s WHERE %s > ? AND %s <= ? AND (COALESCE(_deleted, false) = true OR _updated_at >= ?)`,
		shadowQT, pkBigint, pkBigint,
	)
	if errQ := shadowDB.WithContext(ctx).Raw(q, scanCursor, maxCursor, cutoff).Scan(&total).Error; errQ != nil {
		fallbackQ := fmt.Sprintf(
			`SELECT COUNT(*) FROM %s WHERE %s > ? AND %s <= ? AND COALESCE(_deleted, false) = true`,
			shadowQT, pkBigint, pkBigint,
		)
		_ = shadowDB.WithContext(ctx).Raw(fallbackQ, scanCursor, maxCursor).Scan(&total).Error
	}
	return total
}
```

Trong `syncUpdatedShadowRowsBeforeCursor`, dùng `scanCursor := opts.StartScanCursor`, nếu `scanCursor >= maxCursor` thì bỏ qua vòng quét chính; sau mỗi mẻ sạch:
```go
scanCursor = batchRes.lastGpayID
if opts.ResumeErrNote != nil {
	*opts.ResumeErrNote = repository.WithUpdatedCursorTag(*opts.ResumeErrNote, scanCursor)
}
if jobID != "" && t.transmuteJobRepo != nil && opts.TotalShadowRows != nil {
	currentRows := opts.BaseRowsAffected + res.Inserted + res.Updated + res.Deleted
	if currentRows > *opts.TotalShadowRows {
		*opts.TotalShadowRows = currentRows
	}
	pct := 0
	if *opts.TotalShadowRows > 0 {
		pct = int(float64(currentRows) / float64(*opts.TotalShadowRows) * 100)
		if pct > 99 {
			pct = 99
		}
	}
	_ = t.transmuteJobRepo.UpdateProgress(ctx, jobID, pct, currentRows, *opts.TotalShadowRows, batchSize)
}
```
Và khi vòng quét kết thúc (`len(rows) == 0`), đánh dấu `*opts.ResumeErrNote = repository.WithUpdatedCursorTag(*opts.ResumeErrNote, maxCursor)` để nếu Pause ở cuối Phase 2 thì Resume không quét lại!

### 3.3. `centralized-data-service/internal/service/master/transmuter.go`
Trì hoãn `countShadowRows(0)` khi Incremental (xóa nháy 67k ảo), dùng `parseLastGpayIDCursor`, giữ `[init_cursor=C0]` ổn định qua Pause/Resume, và giữ invariant `totalShadowRows >= currentRows`:

```go
// Đầu Run() — CHỈ đếm full table khi thực sự là Full Sync mới!
var totalShadowRows int64
if len(onlySourceIDs) > 0 {
	totalShadowRows = int64(len(onlySourceIDs))
} else if preservedTotalRows > 0 {
	totalShadowRows = preservedTotalRows
} else if runType == "full" && !isResumedJob {
	totalShadowRows, _ = t.countShadowRows(ctx, masterRow, 0)
}
if jobID != "" && t.transmuteJobRepo != nil {
	_ = t.transmuteJobRepo.UpdateStatus(ctx, jobID, "RUNNING", baseRowsAffected, totalShadowRows, resumeErrNote, masterRow.ID)
}

// Tại bước đọc cursor (len(chunkIDs) == 0, không phải Full Sync mới):
if parsed := parseLastGpayIDCursor(state.LastCursorJSON); parsed > 0 {
	lastGpayID = parsed
}
// Giữ nguyên biên initCursor gốc của job (C0) thay vì ghi đè bằng lastGpayID mới (C1) sau Pause/Resume
phase2MaxCursor := savedInitCursor
if phase2MaxCursor <= 0 {
	phase2MaxCursor = lastGpayID
	if runType != "full" && phase2MaxCursor > 0 {
		resumeErrNote = repository.WithInitCursorTag(resumeErrNote, phase2MaxCursor)
	}
}
phase2Cutoff := t.resolveIncrementalUpdateCutoff(ctx, masterRow.ID)
remainingPhase1, _ := t.countShadowRows(ctx, masterRow, lastGpayID)
var remainingPhase2 int64
if runType != "full" && phase2MaxCursor > 0 {
	remainingPhase2 = t.countUpdatedShadowRowsBeforeCursor(ctx, masterRow, phase2MaxCursor, savedUpdatedCursor, phase2Cutoff)
}
computedTotal := baseRowsAffected + remainingPhase1 + remainingPhase2
if runType == "full" && preservedTotalRows > computedTotal {
	computedTotal = preservedTotalRows
}
totalShadowRows = computedTotal
if jobID != "" && t.transmuteJobRepo != nil {
	_ = t.transmuteJobRepo.UpdateStatus(ctx, jobID, "RUNNING", baseRowsAffected, totalShadowRows, resumeErrNote, masterRow.ID)
}
```

### 3.4. `cdc-cms-service` (`transmute_job_repo.go` & `list_transmute_schedules.go` & `transmute_schedule_read_repo_gorm.go`)
- Thêm `"[init_cursor="` và `"[upd_cursor="` vào `technicalCheckpointTagList` (`cdc-cms-service/internal/infra/persistence/transmute_job_repo.go:36-44`) để UI không bao giờ hiển thị tag kỹ thuật.
- Đổi `LastSeenID *int64` → `LastSeenID *string` (`list_transmute_schedules.go:30`) + `NULLIF(srs.last_cursor_json->>'last_gpay_id', '') AS last_seen_id` (`transmute_schedule_read_repo_gorm.go:47`) để bảo toàn nguyên vẹn 64-bit Snowflake ID ra JSON.

### 3.5. `cdc-cms-web/src/pages/TransmuteSchedules.tsx`
- Bổ sung chọn `runType` (`'incremental' | 'full'`) bằng `Radio.Group` trong Modal `Run now`, truyền `{ reason: args.reason, run_type: args.runType === 'full' ? 'full' : undefined }` xuống `POST /api/v1/schedules/:id/run-now`.
- Format `last_seen_id` bằng `BigInt` an toàn để không bị JS `Number` cắt 53-bit.
- Cập nhật `parseLastStats` ưu tiên `total_rows_affected` khi `> 0` để cột `Rows Processed` khớp hoàn toàn với `Synced (X / Y)` sau Pause/Resume.
- **S5 Self-Healing (H7 Pass #1 — Tooltip Consistency):** Xuất thêm `denom = Math.max(scanned, rowsProcessed)` và `isCumulative = totalRowsAffected > (inserted + updated + deleted)` từ `parseLastStats` để: (a) tooltip fallback tiến độ (`TransmuteSchedules.tsx:556`) hiển thị `rowsProcessed / denom` thay vì `rowsProcessed / scanned` (tránh hiển thị ngược kiểu `67,000 / 37,000` sau Resume); (b) tooltip cột `Rows Processed` (`TransmuteSchedules.tsx:476`) ghi rõ tổng cộng dồn vs đoạn chạy cuối.

---

## 4. Kế hoạch Kiểm chứng Sau `APPROVE` (Red → Green trên Postgres Thật)

1. **Test tái hiện trực tiếp 4 lỗi trên Postgres local thật (`centralized-data-service`):**
   - `TestParseLastGpayIDCursor_Exact64BitSnowflake`: tái hiện `119293525803139122` trước sửa bị lệch thành `119293525803139120`, sau sửa khớp tuyệt đối `119293525803139122` (và ID làm tròn lên `119293525803139125` không bị bỏ sót dòng).
   - `TestIncrementalPauseResume_NoDoubleCountAndValidDenominator_RealPostgres`: tái hiện đúng kịch bản `0e89c2a4` (Phase 1 chạy 35 dòng → Pause → Resume có Phase 2 updated rows): kiểm chứng `[init_cursor=]` ngăn quét trùng 35 dòng Phase 1, `[upd_cursor=]` nối tiếp đúng mẻ Phase 2, `rows_affected <= total_rows` tuyệt đối, không còn `71 / 36`.
   - `TestTransmuteJobRepo_WriterEnforcesTotalRowsFloor_RealPostgres`: kiểm chứng `UpdateStatus`/`UpdateProgress` tự nâng `total_rows = rows_affected` khi CDC chèn thêm dòng lúc Full Sync (xóa lỗi `67,618 / 67,617`).
2. **Test `cdc-cms-service` (`go test`):**
   - Mở rộng `TestStripJobCheckpointTags` kiểm chứng strip sạch `[init_cursor=...]` & `[upd_cursor=...]`.
   - Kiểm chứng `ListSchedules` trả `last_seen_id` dạng `*string` giữ chính xác `119293525803139122`.
3. **Build & Lint `cdc-cms-web`:** `npx tsc -b && npx vite build && npx eslint src/pages/TransmuteSchedules.tsx`.
