# 09. Technical Solution — Khắc phục Smoke Check Segment A Drop & 3s COLLSCAN (`seg_a_fix`)

## 1. Bảng Ánh xạ Phát hiện → Giải pháp (1-1)

| ID | Phát hiện thực tế (`VERIFIED` `file:line`) | Giải pháp duy nhất tối ưu |
| :--- | :--- | :--- |
| `F1` | `RunTotalOnlyA` gọi `rc.withTableLock(ctx, entry.TargetTable)` (`recon_smoke.go:169-173`) trùng khoá `advisoryLockKey("recon_" + table)` với `RunTierA`/`RunDeepCheck` (`recon_tier_a.go:36, 446, 1038`) và `return nil` im lặng khi trùng lock hoặc `ctx.Done()` (`recon_smoke.go:908, 938`). | Tách `withScopedTableLock(ctx, scope, table)` (`recon_tier_a.go`) dùng key `scope + "_" + table` nhưng giữ sạch label `table` cho `ReconLockContention` và log; Smoke A dùng `scope="smokeA"` + `entry.QualifiedTarget()`, Smoke B dùng `scope="smokeB"` + `ref.runName()`. |
| `F2` | `smokeErrorReportA` (`recon_smoke.go:1095-1118`) truyền trực tiếp `ctx` vào `CreateSmokeResult` (chết ngầm khi `ctx.Done()`) và thiếu `TraceID`, `MasterSchema`, `MasterTable`; ghi `.Set(3)` lên health gauge khi `skipped` sẽ gây báo động giả trên `PipelineTableStatus` / `ReconSmokeStatus` (`recon_smoke.go:993-1025`). | Tạo `recon_smoke_skip.go` với `persistSmokeResultDetached` bọc `context.WithoutCancel(ctx)` + timeout `2s`, bổ sung `smokeSkippedReportA` (không ghi đè `ReconSmokeStatus` / `PipelineTableStatus` khi `skipped`), cập nhật `smokeErrorReportA` truyền đủ `TraceID` + `ref`, và tách riêng `semA` / `semB` trong `CheckAllUnified`. |
| `F3` | `adjustSourceCountAtFreezeCutoff` (`recon_smoke_guard.go:253-280`) gọi mù `CountInWindow(..., srcTS)` với timeout `3s` gây COLLSCAN/SeqScan mỗi chu kỳ khi `srcTS` thiếu index; nhánh fallback dùng `!isPostgres(entry.SourceURL)` và `HashObjectIDWindow` kéo cursor thừa. | Tạo `recon_source_index_probe.go` với `isMongoSource(entry)` tường minh, `HasSourceFieldIndexCached` (tra `pg_indexes` cho PG và `Indexes().List` cho Mongo với negative cache `false` TTL `30m` khi `Unauthorized`/lỗi), và `CountObjectIDWindow` (`CountDocuments` O(log N) trên `_id_`). |
| `F4` | Trên MongoDB có `_id` kiểu `string`/`UUID`, `HashObjectIDWindow` (`recon_window_index_probe.go:99-129`) trả `Count=0, XorHash=0, err=nil` dẫn tới trừ 0 giả ở `adjustSourceCountAtFreezeCutoff` và khớp giả `0 == 0` nuốt drift thật ở `verifySegmentAAtFreezeCutoff` (`recon_smoke_guard.go:144-154`). | Cài đặt `HasMongoObjectIDPKCached` (probe 1 document với `FindOne` projection `{"_id": 1}`, quyền `find` cơ bản) và chặn cứng nhánh ObjectID ở cả `adjustSourceCountAtFreezeCutoff` lẫn `verifySegmentAAtFreezeCutoff` khi `_id` không phải `bson.TypeObjectID`. |

---

## 2. Code Demo (Thiết kế V2.1)

### 2.1. `internal/service/recon/recon_tier_a.go`
```go
func (rc *ReconCore) withTableLock(ctx context.Context, table string) (bool, func()) {
	return rc.withScopedTableLock(ctx, "recon", table)
}

func (rc *ReconCore) withScopedTableLock(ctx context.Context, scope, table string) (bool, func()) {
	key := advisoryLockKey(scope + "_" + table)
	sqlDB, err := rc.db.DB()
	if err != nil {
		observability.Ctx(ctx, rc.logger).Warn("advisory lock: cannot get sql.DB from GORM",
			zap.String("scope", scope), zap.String("table", table), zap.Error(err))
		return false, func() {}
	}
	conn, err := sqlDB.Conn(ctx)
	if err != nil {
		observability.Ctx(ctx, rc.logger).Warn("advisory lock: cannot acquire pinned connection",
			zap.String("scope", scope), zap.String("table", table), zap.Error(err))
		return false, func() {}
	}
	var acquired bool
	if err = conn.QueryRowContext(ctx, "SELECT pg_try_advisory_lock($1)", key).Scan(&acquired); err != nil {
		_ = conn.Close()
		observability.Ctx(ctx, rc.logger).Warn("advisory lock: query failed",
			zap.String("scope", scope), zap.String("table", table), zap.Error(err))
		return false, func() {}
	}
	if !acquired {
		_ = conn.Close()
		metrics.ReconLockContention.WithLabelValues(table).Inc()
		return false, func() {}
	}
	unlock := func() {
		_, _ = conn.ExecContext(context.Background(), "SELECT pg_advisory_unlock($1)", key)
		_ = conn.Close()
	}
	return true, unlock
}
```

### 2.2. `internal/service/recon/recon_smoke_skip.go`
```go
func (rc *ReconCore) persistSmokeResultDetached(ctx context.Context, result *recon.SmokeResult) {
	if rc.smokeRepo == nil || result == nil {
		return
	}
	persistCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	if err := rc.smokeRepo.CreateSmokeResult(persistCtx, result); err != nil {
		rc.logger.Error("failed to persist smoke result",
			zap.String("segment", result.Segment),
			zap.String("status", result.Status),
			zap.Error(err))
	}
}

func (rc *ReconCore) smokeSkippedReportA(
	ctx context.Context,
	entry source.TableRegistry,
	ref *MasterBindingRef,
	traceID, reason string,
	dur int,
) *recon.SmokeResult {
	result := &recon.SmokeResult{
		RunID:        entry.RunID,
		TraceID:      traceID,
		Segment:      "source_shadow",
		SourceType:   ptr(entry.SourceType),
		SourceHost:   ptr(extractHost(entry.SourceURL)),
		SourceDB:     ptr(entry.SourceDB),
		SourceTable:  ptr(entry.SourceTable),
		ShadowSchema: ptr(entry.ShadowSchema),
		ShadowTable:  ptr(entry.TargetTable),
		Status:       "skipped",
		ErrorMessage: ptr(reason),
		DurationMs:   &dur,
		CheckedAt:    time.Now().UTC(),
	}
	if ref != nil {
		result.MasterSchema = ptr(ref.MasterSchema)
		result.MasterTable = ptr(ref.MasterTable)
	}
	rc.persistSmokeResultDetached(ctx, result)
	return result
}
```

### 2.3. `internal/service/recon/recon_source_index_probe.go` & `recon_smoke_guard.go`
```go
func isMongoSource(entry source.TableRegistry) bool {
	if st := strings.ToLower(strings.TrimSpace(entry.SourceType)); st != "" {
		return st == "mongodb" || st == "mongo"
	}
	u := strings.ToLower(strings.TrimSpace(entry.SourceURL))
	return strings.HasPrefix(u, "mongodb://") || strings.HasPrefix(u, "mongodb+srv://")
}
```

---

## 3. Bổ sung Wave 2 Remediation (`G-1..G-4` sau Kiểm toán Phản biện 2026-11-26)

| ID | Phát hiện Wave 2 (`file:line`) | Giải pháp duy nhất tối ưu |
| :--- | :--- | :--- |
| `G-1` | `ReconPipelineGrid.tsx:510-551, 638-640` đưa cả dòng `skipped` (`COALESCE` về `0 -> 0` tại `recon_read_repo_gorm.go:264-265`) vào `chartData`/`yDomain` làm sập trục tung về `0` và tô màu `volcano` không có Tooltip. | Lọc `isPlottableSmokeRow` (`status === 'ok' \|\| status === 'drift'`) cho `chartData` và `yDomain`; hiển thị Tag `default` (`BỎ QUA`) bọc `Tooltip` `r.error_message`. |
| `G-2` | `recon_smoke.go:526, 554, 669, 785-834, 988, 1036, 1085-1091`: `CreateCycleSummary`/`LinkSmokeResultsToCycle` và `RunTotalOnlyB` chưa dùng context tách huỷ; `tableCtxs` và `PipelineTableStatus` Segment A dùng tên bảng trần. | Thêm `persistCycleSummaryDetached` và `smokeSkippedReportB` (`recon_smoke_skip.go`); đồng bộ `persistSmokeResultDetached` cho `RunTotalOnlyB`; dùng `QualifiedTarget()` / `ShadowRel()` cho `tableCtxs` và `PipelineTableStatus`. |
| `G-3` | `recon_smoke.go:940, 960, 967` truyền `&ref` vào khối dedup Segment A gây đóng cứng `MasterTable` đầu tiên khi `1 Shadow -> N Master` (`recon_smoke_model.go:8`). | Trả tham số `ref` của Segment A trong `CheckAllUnified` về `nil`. |
| `G-4` | `recon_source_index_probe.go:107-122, 219-272` ghi cache âm `30m` ngay cả khi `ctx.Canceled` hoặc lỗi mạng tạm thời; `CountObjectIDWindow` thiếu `sa.queryWithRetry`. | Không ghi cache khi `ctx.Err() != nil` / `context.Canceled`; dùng TTL `1m` cho lỗi mạng tạm thời, `30m` cho thiếu index thật hoặc lỗi phân quyền (`isAuthOrPermError`); bọc `sa.queryWithRetry` cho `CountObjectIDWindow`. |

### 3.1. Code Demo 1-1 cho `ReconPipelineGrid.tsx`
```tsx
  const isPlottableSmokeRow = (r: ReconReport) =>
    (r.check_type === 'smoke' || r.check_type === 'segment_b_smoke') &&
    (r.status === 'ok' || r.status === 'drift');

  const chartData = useMemo(() => {
    const smokeRows = (history?.data || []).filter(isPlottableSmokeRow);
    const rows = smokeRows.slice().reverse();
    return rows.map((r) => ({
      time: new Date(r.checked_at).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      [r.segment === 'shadow_master' ? 'shadow' : 'source']: r.source_count,
      [r.segment === 'shadow_master' ? 'master' : 'shadow']: r.dest_count,
    }));
  }, [history]);

  const yDomain = useMemo(() => {
    const smokeRows = (history?.data || []).filter(isPlottableSmokeRow);
```
```tsx
        {
          title: 'Kết quả', dataIndex: 'status', width: 90,
          render: (s: string, r: ReconReport) => {
            const tag = (
              <Tag color={s === 'ok' ? 'green' : s === 'drift' ? 'red' : s === 'skipped' ? 'default' : 'volcano'}>
                {s === 'ok' ? 'KHỚP' : s === 'drift' ? 'LỆCH' : s === 'skipped' ? 'BỎ QUA' : s.toUpperCase()}
              </Tag>
            );
            return r.error_message ? <Tooltip title={r.error_message}>{tag}</Tooltip> : tag;
          },
        },
```

### 3.2. Code Demo 1-1 cho `recon_smoke_skip.go` & `recon_source_index_probe.go`
```go
func (rc *ReconCore) persistCycleSummaryDetached(ctx context.Context, runID string, summary *recon.CycleSummary) error {
	if rc.smokeRepo == nil || summary == nil {
		return nil
	}
	baseCtx := context.Background()
	if ctx != nil {
		baseCtx = context.WithoutCancel(ctx)
	}
	persistCtx, cancel := context.WithTimeout(baseCtx, 3*time.Second)
	defer cancel()

	if err := rc.smokeRepo.CreateCycleSummary(persistCtx, summary); err != nil {
		return err
	}
	return rc.smokeRepo.LinkSmokeResultsToCycle(persistCtx, runID, summary.ID)
}
```

