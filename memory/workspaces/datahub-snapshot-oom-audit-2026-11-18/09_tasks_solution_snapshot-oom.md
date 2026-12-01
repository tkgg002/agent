# 09 Solution — Hiệu chỉnh theo Hiện trạng Sống Testing `v1.1.0` & PostgreSQL `18.3` (Propose-Only, chờ APPROVE)

> **Thu hồi đề xuất sai ở lượt trước:** Bản `1.1.0` đang chạy trên testing đã có `default_query_exec_mode=cache_describe` (`pgx_exec_mode.go:8-31`), `snapshotFlushPause` (`snapshot_runner_pacing.go:118-126`), `TableDebouncer` backpressure (`debounce.go:129-141`), và `SystemHealthPanels.tsx:204-560` **đã có sẵn** thẻ `Worker BatchBuffers & Pacing`, `DB Pools`, `NATS Queues`, `Debouncers`. Hủy toàn bộ các task trùng lặp/suy diễn cũ; chỉ giải quyết đúng **3 khoảng trống thật (`F1 -> F3`)**.

## Ánh xạ 1-1 (`F1 -> F3`)
- **Giải pháp cho `F1` (`cdc-cms-service.yaml:98` làm mù cụm chỉ số Worker đã có sẵn):** Đổi `system.workerUrl` sang `http://centralized-data-service-v1.data-hub:8082` (cùng lúc áp alias route `/api/v1/system/health/snapshot` của workspace `datahub-system-health-neterr-2026-11-18`). Không cần viết lại phần lấy stats của Worker.
- **Giải pháp cho `F2` (`probes/postgres.go:16-57` chưa đo áp lực nhồi-xả cache `shared_buffers` / ring buffer của PostgreSQL):** Bổ sung truy vấn nhẹ (<1ms, dùng quyền đọc mặc định của `cdc-cms-user` đã kiểm chứng tại biên lai `EV-20261118T145229-3dcb`) đọc `pg_stat_checkpointer`, `pg_stat_bgwriter` và `pg_stat_io`, tính tốc độ tăng theo giây giữa 2 kỳ thu thập của `Collector` (`backend_writes_per_sec`, `backend_evictions_per_sec`, `forced_checkpoints_delta`, `maxwritten_clean_delta`, `fsync_ms_delta`) để phát hiện sớm hiện tượng cache DB bị nhồi bẩn và xả xuống đĩa không kịp.
- **Giải pháp cho `F3` (`SystemHealthPanels.tsx:215-239` & thẻ PG Cache Flush):** Hiển thị tỷ lệ nhồi vượt ngưỡng `cur > max` màu đỏ (`#ff4d4f`) khi `BatchBuffer` bị dồn ứ trong lúc chờ DB flush, và hiển thị dòng chỉ số **PG Buffer Flush Pressure** (`Backend Writes/Evictions`, `Forced Ckpt`, `BgWriter MaxWritten`) ngay trong `PipelineStatsBody`.

## Code Demo (Chỉ phần thiếu thật — chờ APPROVE)

### 1. `cdc-cms-service/internal/infra/observability/probes/postgres_buffer_flush.go` & `probes/postgres.go` (hỗ trợ PG 17+/18 và fallback PG <= 16 0 lỗi SQL)
```go
// cdc-cms-service/internal/infra/observability/probes/postgres_buffer_flush.go
package probes

import "gorm.io/gorm"

type pgBufferFlushStats struct {
	CheckpointsReq     int64   `gorm:"column:checkpoints_req"`
	CheckpointerWrites int64   `gorm:"column:ckpt_writes"`
	CheckpointerSyncMs float64 `gorm:"column:ckpt_sync_ms"`
	BgWriterClean      int64   `gorm:"column:bg_clean"`
	MaxWrittenClean    int64   `gorm:"column:maxwritten_clean"`
	BackendWrites      int64   `gorm:"column:backend_writes"`
	BackendEvictions   int64   `gorm:"column:backend_evictions"`
}

func queryPGBufferFlushStats(gdb *gorm.DB) map[string]any {
	var hasCheckpointerView bool
	if err := gdb.Raw(`SELECT to_regclass('pg_catalog.pg_stat_checkpointer') IS NOT NULL`).Scan(&hasCheckpointerView).Error; err != nil {
		return nil
	}
	var bufStats pgBufferFlushStats
	var qErr error
	if hasCheckpointerView {
		qErr = gdb.Raw(`
			SELECT
				(SELECT COALESCE(num_requested, 0) FROM pg_stat_checkpointer) AS checkpoints_req,
				(SELECT COALESCE(buffers_written, 0) FROM pg_stat_checkpointer) AS ckpt_writes,
				(SELECT COALESCE(sync_time, 0) FROM pg_stat_checkpointer) AS ckpt_sync_ms,
				(SELECT COALESCE(buffers_clean, 0) FROM pg_stat_bgwriter) AS bg_clean,
				(SELECT COALESCE(maxwritten_clean, 0) FROM pg_stat_bgwriter) AS maxwritten_clean,
				(SELECT COALESCE(SUM(writes), 0)::bigint FROM pg_stat_io WHERE backend_type = 'client backend' AND object = 'relation') AS backend_writes,
				(SELECT COALESCE(SUM(evictions), 0)::bigint FROM pg_stat_io WHERE backend_type = 'client backend' AND object = 'relation') AS backend_evictions
		`).Scan(&bufStats).Error
	} else {
		qErr = gdb.Raw(`
			SELECT
				COALESCE(checkpoints_req, 0) AS checkpoints_req,
				COALESCE(buffers_checkpoint, 0) AS ckpt_writes,
				COALESCE(checkpoint_sync_time, 0) AS ckpt_sync_ms,
				COALESCE(buffers_clean, 0) AS bg_clean,
				COALESCE(maxwritten_clean, 0) AS maxwritten_clean,
				COALESCE(buffers_backend, 0) AS backend_writes,
				0::bigint AS backend_evictions
			FROM pg_stat_bgwriter
		`).Scan(&bufStats).Error
	}
	if qErr != nil {
		return nil
	}
	return map[string]any{
		"checkpoints_req":   bufStats.CheckpointsReq,
		"ckpt_writes":       bufStats.CheckpointerWrites,
		"ckpt_sync_ms":      bufStats.CheckpointerSyncMs,
		"bg_clean":          bufStats.BgWriterClean,
		"maxwritten_clean":  bufStats.MaxWrittenClean,
		"backend_writes":    bufStats.BackendWrites,
		"backend_evictions": bufStats.BackendEvictions,
	}
}
```

### 2. `cdc-cms-service/internal/infra/observability/system_health_pg_delta.go` + `router.go` (tính tốc độ nhồi-xả mỗi kỳ & alias route tránh `/health`)
```go
// router.go: giữ route cũ, thêm alias /api/system/health/snapshot, /api/v1/system/health/snapshot và /sync/health/summary
app.Get("/api/system/health/snapshot", h.System.SystemHealth.Health)
app.Get("/api/v1/system/health/snapshot", h.System.SystemHealth.Health)
dual("GET", shared, "/sync/health/summary", h.Source.Registry.SyncHealth)
```

### 3. `cdc-cms-web/src/pages/SystemHealthBufferCards.tsx` & `SystemHealthPanels.tsx` (tách SRP `< 600` dòng, báo đỏ `cur > max` + thẻ PG Buffer Cache Flush)
```tsx
// useSystemHealth.ts -> '/api/v1/system/health/snapshot'; Dashboard.tsx -> '/api/v1/sync/health/summary'
const rawPct = Math.round((cur / max) * 100);
const pct = Math.min(100, rawPct);
const overloaded = cur > max;
const stroke = overloaded ? '#ff4d4f' : flushMs > 200 || pct > 80 ? '#faad14' : '#52c41a';
```
