---
tier: T2
project: data-hub
suffix: transmute_batch_per_master
parent_suffix: transmute_batch_config
status: PROPOSED
created_at: 2026-11-26T09:50:00+07:00
---

# 09. Solution Design — Bổ sung `Transmute Batch Size` động cho từng Master (Chuẩn `Snapshot Batch Size` trên Shadow)

## 1. Đối chiếu Mẫu chuẩn Hệ thống (Shadow vs Master — S2 + DG0 PASS)

Hệ thống `data-hub` quản trị tham số vận hành theo từng bảng ngay trong DB `cdc_system.*` + CMS API + CMS Web (KHÔNG nhét vào YAML/ENV tĩnh):
- **Mẫu chuẩn ở Shadow (`snapshot.v2`):**
  - DB: `cdc-cms-service/migrations/schema/core/059_add_snapshot_batch_size.sql` → cột `cdc_system.source_object_registry.snapshot_batch_size INTEGER DEFAULT NULL`.
  - CMS API: `update_source_object_v2.go:48-49,65-69,141-147` → `SnapshotBatchSize *int` (`nil` = giữ nguyên, `0` = clear về `NULL`, `[50, 10000]` = lưu giá trị).
  - CMS Web: `cdc-cms-web/src/pages/TableRegistry.tsx:975,986-992,1776-1781` → `<InputNumber min={50} max={10000} step={500} placeholder="Để trống = mặc định ..." />`, xóa trắng → gửi `0`.
  - Worker: `centralized-data-service/internal/handler/orchestration/snapshot_runner_handler.go:404-415` → đọc từ DB theo từng bảng, clamp `[50, 10000]`, fallback global default khi `NULL`.

- **Hiện trạng ở Master (các điểm cần thay thế bằng cấu hình per-master):**
  - **F1 (Batch / Full / Incremental / Manual / Cron / Multi-Shadow Catchup):** `TransmuterModule.batchSize` gán cứng `2000` (`internal/service/master/transmuter.go:151`), `masterBindingRuntime` & `loadMaster` (`transmuter.go:78-99,858-875`) chưa đọc `mb.transmute_batch_size`.
  - **F2 (Realtime CDC — `RunEvents` & `TableDebouncer`):** `runEventBatches` gán cứng `500` (`transmuter_events_batch.go:190`) và chưa có guard `60000 / keysCount` (rủi ro vượt `65,535` bind params SQL khi tăng batch size); `TableDebouncer` gán cứng `maxDebouncedEventsPerBatch = 1000` (`debounce.go:66`) / `maxSize = 500` (`transmute_handler.go:600`), chưa đọc `transmute_batch_size` theo từng master từ `MasterTargetIdentity`.
  - **F3 (DB + CMS API + CMS Web):** Bảng `cdc_system.master_binding` chưa có cột `transmute_batch_size`; `GET /api/v1/masters`, `POST /api/v1/masters`, `PATCH /api/v1/masters/:name/spec` và UI `MasterRegistry.tsx` / `CreateMasterModal.tsx` chưa hỗ trợ trường này.

---

## 2. Phương án Tối ưu Duy nhất (Single Best Solution — Full-Stack 3 Repos)

### 2.1. Quy tắc Thống nhất (Parity 100% với `Snapshot Batch Size`)
- **Cột DB:** `cdc_system.master_binding.transmute_batch_size INTEGER DEFAULT NULL`.
- **Biên hợp lệ:** `transmuteBatchSizeMin = 50`, `transmuteBatchSizeMax = 10000` (clamp ở cả CMS API lẫn Worker runtime).
- **Quy ước clear:** `nil` (không gửi) = giữ nguyên giá trị cũ; `0` = clear về `NULL` (dùng mặc định); `[50, 10000]` = lưu override riêng cho master đó.
- **Mặc định khi `NULL`:** giữ nguyên 100% baseline hiện hành (`2000` cho `Run`/Full/Incremental/Manual/Cron/Catchup; `500` cho `RunEvents` sub-batch; `1000` cho `TableDebouncer`) → **zero breaking change (`INV-1`)**.
- **Khi master có giá trị override `N` (`50..10000`):** áp dụng **động ngay lập tức** (không cần restart worker) cho chính master đó ở cả:
  1. `TransmuterModule.Run` (`fetchShadowBatch` `LIMIT ?`, chia chunk `onlySourceIDs`, `UpdateProgress`, `syncUpdatedShadowRowsBeforeCursor`, `syncLaggingSecondaryShadowRows`).
  2. `TransmuterModule.RunEvents` (`runEventBatches` flush threshold = `N`, luôn được bảo vệ bởi guard `60000 / keysCount` trong `upsertWithRetry` để không vượt trần `65,535` SQL bind params trên bảng nhiều cột).
  3. `TableDebouncer` riêng của master đó (`debouncerKey = masterTable#masterBindingID`): tự động đồng bộ `maxEventsPerBatch = N` (và nới `maxSize = max(500, N)` khi `N > 1000`) từ `MasterTargetIdentity.TransmuteBatchSize` mà không cần restart worker, giữ nguyên `concurrencyLimit = 1` & FIFO (`L094`).

### 2.2. Danh sách File Thay đổi (Ánh xạ 1-1 trên 3 Repos)

| Repo | File | Thay đổi cụ thể |
| :--- | :--- | :--- |
| **`cdc-cms-service`** | `migrations/schema/cdc_system_model/084_add_transmute_batch_size.sql` *(mới)* | `ALTER TABLE cdc_system.master_binding ADD COLUMN IF NOT EXISTS transmute_batch_size INTEGER DEFAULT NULL;` + `COMMENT ON COLUMN`. (Tự chạy qua `internal/migrate/runner.go` sau `083_*`). |
| **`cdc-cms-service`** | `internal/app/queries/master/list_masters.go`, `internal/infra/persistence/master/master_read_repo_gorm.go` | Thêm `TransmuteBatchSize *int` (`json:"transmute_batch_size,omitempty"`) vào `MasterListItem`; thêm `mb.transmute_batch_size` vào SQL `ListEnriched`. |
| **`cdc-cms-service`** | `internal/api/dto/master_dto.go` | Thêm `TransmuteBatchSize *int` (`json:"transmute_batch_size,omitempty"`) vào `CreateRequest` và `UpdateMasterSpecRequest`. |
| **`cdc-cms-service`** | `internal/app/commands/master/update_master_spec.go`, `create_master.go` | Thêm `TransmuteBatchSize *int`, hằng `transmuteBatchSizeMin = 50`, `transmuteBatchSizeMax = 10000`, lỗi `ErrMasterInvalidTransmuteBatchSize`; validate `v == 0 || (v >= 50 && v <= 10000)`. Gọi narrow optional interface `masterSpecWithBatchSizeUpdater` / `transmuteBatchSizeWriter` (bảo toàn 100% chữ ký `ports.MasterRepo` theo `INV-1`/`INV-2`). |
| **`cdc-cms-service`** | `internal/infra/persistence/master/master_repo_gorm.go` | Bổ sung `UpdateSpecAndBatchSize(ctx, id, transformType, spec, transmuteBatchSize)` (1 câu SQL `UPDATE` nguyên tử) và `UpdateTransmuteBatchSize(ctx, id, transmuteBatchSize)`. |
| **`cdc-cms-service`** | `internal/api/master/master_registry_handler_update_spec.go`, `master_registry_handler_create.go` | Truyền `req.TransmuteBatchSize` vào command và ánh xạ `ErrMasterInvalidTransmuteBatchSize` → HTTP `400` với thông báo rõ ràng giống Shadow. |
| **`cdc-cms-web`** | `src/pages/MasterRegistry.tsx`, `src/components/master/CreateMasterModal.tsx` | Thêm `transmute_batch_size?: number | null` vào `MasterRow` và form Create/Edit; thêm `<InputNumber min={50} max={10000} step={500} placeholder="Để trống = mặc định 2000" />` vào cả **Edit Spec Modal** (sửa trực tiếp kể cả khi master đã `approved`) và **Create Master Modal**; xử lý xóa trắng → gửi `0` y hệt `TableRegistry.tsx:986-992`; hiển thị tag `batch: <n>` trên dòng master khi có override. |
| **`centralized-data-service`** | `internal/model/master/master_binding.go`, `internal/repository/master/master_binding_repo.go` | Thêm `TransmuteBatchSize *int` (`gorm:"column:transmute_batch_size"`) vào `MasterBinding` và `MasterTargetIdentity`; bổ sung `mb.transmute_batch_size` vào `ListMasterTargetsByShadowTable` & `ListMasterTargetsByShadowIdentity`. |
| **`centralized-data-service`** | `internal/service/master/transmuter.go`, `transmuter_lifecycle.go`, `transmuter_events_batch.go`, `transmuter_multi_shadow_catchup.go` | Thêm `TransmuteBatchSize *int` vào `masterBindingRuntime` và `mb.transmute_batch_size` vào `loadMaster`; thêm `resolveBatchSize(row)` & `resolveEventBatchSize(row)` (clamp `[50, 10000]`) ở `transmuter_lifecycle.go`; dùng thống nhất tại `Run`, `fetchShadowBatch`, `UpdateProgress`, `syncUpdatedShadowRowsBeforeCursor`, `syncLaggingSecondaryShadowRows`, `runEventBatches`; thêm guard `60000 / keysCount` trong `upsertWithRetry`. |
| **`centralized-data-service`** | `internal/handler/master/debounce.go`, `transmute_handler.go` | Thêm `maxEventsPerBatch int` + `SetMaxEventsPerBatch(n int)` (cập nhật động dưới `td.mu.Lock()`, tự cân chỉnh `td.maxSize`) trên `TableDebouncer`; trong `handleTransmuteShadowWithOutcome`, cập nhật `td.SetMaxEventsPerBatch(resolveDebouncerMaxEvents(target.TransmuteBatchSize))` cho từng master. |

---

## 3. Code Demo (Minh họa Chi tiết 3 Repos trước khi Thực thi S4)

### 3.1. DB Migration (`cdc-cms-service/migrations/schema/cdc_system_model/084_add_transmute_batch_size.sql`)
```sql
BEGIN;

-- 084: Add transmute_batch_size to master_binding
-- Per-master override cho kích thước batch của Transmute (tương tự 059 snapshot_batch_size ở Shadow).
-- NULL → dùng mặc định worker (2000 cho Full/Incremental/Manual/Cron; 500/1000 cho Realtime CDC).
-- Clamped [50, 10000] tại CMS validation và Worker runtime.

ALTER TABLE cdc_system.master_binding
    ADD COLUMN IF NOT EXISTS transmute_batch_size INTEGER DEFAULT NULL;

COMMENT ON COLUMN cdc_system.master_binding.transmute_batch_size IS
    'Per-master override cho transmute batch size. NULL = default (2000). Clamped [50, 10000] tại runtime.';

COMMIT;
```

### 3.2. CMS API & Persistence (`cdc-cms-service`)
```go
// internal/api/dto/master_dto.go
type CreateRequest struct {
	// ... giữ nguyên các trường hiện hữu ...
	TransmuteBatchSize *int `json:"transmute_batch_size,omitempty"`
}

type UpdateMasterSpecRequest struct {
	TransformType      string          `json:"transform_type"`
	Spec               json.RawMessage `json:"spec"`
	TransmuteBatchSize *int            `json:"transmute_batch_size,omitempty"`
	Reason             string          `json:"reason"`
}
```

```go
// internal/app/commands/master/update_master_spec.go
const (
	transmuteBatchSizeMin = 50
	transmuteBatchSizeMax = 10000
)

var ErrMasterInvalidTransmuteBatchSize = errors.New("invalid_transmute_batch_size")

func validateTransmuteBatchSize(v *int) error {
	if v == nil {
		return nil
	}
	if *v != 0 && (*v < transmuteBatchSizeMin || *v > transmuteBatchSizeMax) {
		return ErrMasterInvalidTransmuteBatchSize
	}
	return nil
}

type masterSpecWithBatchSizeUpdater interface {
	UpdateSpecAndBatchSize(ctx context.Context, id uint64, transformType string, spec []byte, transmuteBatchSize *int) (int64, error)
}

type transmuteBatchSizeWriter interface {
	UpdateTransmuteBatchSize(ctx context.Context, id uint64, transmuteBatchSize *int) error
}

// Trong UpdateMasterSpecHandler.Handle:
	var rowsAffected int64
	if cmd.TransmuteBatchSize != nil {
		if u, ok := h.masterRepo.(masterSpecWithBatchSizeUpdater); ok {
			rowsAffected, err = u.UpdateSpecAndBatchSize(ctx, cmd.MasterBindingID, cmd.TransformType, specBytes, cmd.TransmuteBatchSize)
		} else {
			rowsAffected, err = h.masterRepo.UpdateSpec(ctx, cmd.MasterBindingID, cmd.TransformType, specBytes)
		}
	} else {
		rowsAffected, err = h.masterRepo.UpdateSpec(ctx, cmd.MasterBindingID, cmd.TransformType, specBytes)
	}
```

```go
// internal/infra/persistence/master/master_repo_gorm.go
func (r *masterRepoGorm) UpdateSpecAndBatchSize(ctx context.Context, id uint64, transformType string, spec []byte, transmuteBatchSize *int) (int64, error) {
	if transmuteBatchSize == nil {
		return r.UpdateSpec(ctx, id, transformType, spec)
	}
	tableName := dbMasterBinding{}.TableName()
	var batchVal interface{}
	if *transmuteBatchSize > 0 {
		batchVal = *transmuteBatchSize
	}
	res := r.db.WithContext(ctx).Exec(
		`UPDATE `+tableName+`
		 SET transform_type = ?, transform_spec = ?, transmute_batch_size = ?, updated_at = NOW()
		 WHERE id = ?`,
		transformType, spec, batchVal, id,
	)
	return res.RowsAffected, res.Error
}

func (r *masterRepoGorm) UpdateTransmuteBatchSize(ctx context.Context, id uint64, transmuteBatchSize *int) error {
	if transmuteBatchSize == nil {
		return nil
	}
	tableName := dbMasterBinding{}.TableName()
	var batchVal interface{}
	if *transmuteBatchSize > 0 {
		batchVal = *transmuteBatchSize
	}
	return r.db.WithContext(ctx).Exec(
		`UPDATE `+tableName+`
		 SET transmute_batch_size = ?, updated_at = NOW()
		 WHERE id = ?`,
		batchVal, id,
	).Error
}
```

### 3.3. CMS Web (`cdc-cms-web/src/pages/MasterRegistry.tsx` & `CreateMasterModal.tsx`)
```tsx
// MasterRegistry.tsx — MasterRow (optional để giữ INV-4)
  transmute_batch_size?: number | null;

// Khi mở Edit Modal:
  setEditForm({
    transform_type: r.transform_type,
    spec: JSON.stringify(r.spec ?? {}, null, 2),
    transmute_batch_size: r.transmute_batch_size ?? null,
  });

// Khi gửi PATCH /api/v1/masters/:name/spec (quy ước clear-to-0 giống TableRegistry.tsx:986-992):
  const payload: Record<string, unknown> = {
    transform_type: args.transform_type,
    spec: JSON.parse(args.spec),
    binding_id: args.row.id,
  };
  if (args.transmute_batch_size == null) {
    if (args.row.transmute_batch_size != null) {
      payload.transmute_batch_size = 0; // clear về NULL -> mặc định 2000
    }
  } else {
    payload.transmute_batch_size = args.transmute_batch_size;
  }

// Ô nhập trong Edit Modal (và CreateMasterModal.tsx):
  <div>
    <Text strong style={{ display: 'block', marginBottom: 4 }}>
      Transmute Batch Size{' '}
      <Tooltip title="Số record mỗi batch khi chạy Transmute cho bảng master này. Bỏ trống = mặc định (2000 cho Full/Incremental/Cron; 500/1000 cho Realtime). Hợp lệ [50, 10000]. Có hiệu lực ngay không cần restart worker.">
        <InfoCircleOutlined />
      </Tooltip>
    </Text>
    <InputNumber
      min={50}
      max={10000}
      step={500}
      style={{ width: '100%' }}
      placeholder="Để trống = mặc định 2000"
      value={editForm.transmute_batch_size ?? undefined}
      onChange={(v) => setEditForm({ ...editForm, transmute_batch_size: typeof v === 'number' ? v : null })}
    />
  </div>
```

### 3.4. Worker Runtime (`centralized-data-service`)
```go
// internal/service/master/transmuter_lifecycle.go
const (
	transmuteMinBatchSize          = 50
	transmuteMaxBatchSize          = 10000
	defaultTransmuteBatchSize      = 2000
	defaultTransmuteEventBatchSize = 500
)

func clampTransmuteBatchSize(n int) int {
	if n < transmuteMinBatchSize {
		return transmuteMinBatchSize
	}
	if n > transmuteMaxBatchSize {
		return transmuteMaxBatchSize
	}
	return n
}

func (t *TransmuterModule) resolveBatchSize(row *masterBindingRuntime) int {
	if row != nil && row.TransmuteBatchSize != nil && *row.TransmuteBatchSize > 0 {
		return clampTransmuteBatchSize(*row.TransmuteBatchSize)
	}
	if t != nil && t.batchSize > 0 {
		return t.batchSize
	}
	return defaultTransmuteBatchSize
}

func (t *TransmuterModule) resolveEventBatchSize(row *masterBindingRuntime) int {
	if row != nil && row.TransmuteBatchSize != nil && *row.TransmuteBatchSize > 0 {
		return clampTransmuteBatchSize(*row.TransmuteBatchSize)
	}
	return defaultTransmuteEventBatchSize
}
```

```go
// internal/service/master/transmuter.go — loadMaster thêm mb.transmute_batch_size
	type masterBindingRuntime struct {
		// ... các trường cũ giữ nguyên ...
		TransmuteBatchSize *int `gorm:"column:transmute_batch_size"`
	}
	// Trong Run():
	effectiveBatchSize := t.resolveBatchSize(masterRow)
	// Dùng effectiveBatchSize cho: chia chunk onlySourceIDs, UpdateProgress, fetchShadowBatch (t.resolveBatchSize(row)),
	// syncUpdatedShadowRowsBeforeCursor (t.resolveBatchSize(masterRow)), syncLaggingSecondaryShadowRows (t.resolveBatchSize(masterRow)).
```

```go
// internal/service/master/transmuter_events_batch.go — tôn trọng per-master batch size + guard 60,000 SQL bind params
	eventBatchSize := t.resolveEventBatchSize(masterRow)

	upsertWithRetry := func(recs []map[string]any, sourceID string) (int64, int64, error) {
		if len(recs) == 0 {
			return 0, 0, nil
		}
		keysCount := len(unionSortedKeys(recs))
		if keysCount == 0 {
			keysCount = 1
		}
		chunkLimit := 60000 / keysCount
		if chunkLimit <= 0 {
			chunkLimit = 1
		}
		var totalIns, totalUpd int64
		for i := 0; i < len(recs); i += chunkLimit {
			end := i + chunkLimit
			if end > len(recs) {
				end = len(recs)
			}
			// ... retry loop gọi t.bulkUpsertMaster(ctx, masterRow, recs[i:end], colTypes, false) ...
			totalIns += ins
			totalUpd += upd
		}
		return totalIns, totalUpd, nil
	}
...
		if len(pendingItems) >= eventBatchSize {
			flushPendingUpserts()
		}
```

```go
// internal/handler/master/debounce.go & transmute_handler.go — TableDebouncer per-master dynamic update
// (TableDebouncer lưu thêm baseMaxSize = maxSize khi NewTableDebouncer khởi tạo)
func (td *TableDebouncer) SetMaxEventsPerBatch(n int) {
	if n <= 0 {
		n = maxDebouncedEventsPerBatch
	}
	td.mu.Lock()
	td.maxEventsPerBatch = n
	if n > maxDebouncedEventsPerBatch && td.baseMaxSize < n {
		td.maxSize = n
	} else {
		td.maxSize = td.baseMaxSize
	}
	td.mu.Unlock()
}

// Trong handleTransmuteShadowWithOutcome (transmute_handler.go:227):
	td := h.getOrCreateDebouncer(debouncerKey)
	if td == nil {
		onDone(context.Canceled)
		continue
	}
	td.SetMaxEventsPerBatch(resolveDebouncerMaxEvents(target.TransmuteBatchSize))
```

---

## 4. Kế hoạch Kiểm thử (Verification Plan cho S4)
1. **`cdc-cms-service` (SQLite thật + Command Tests — `L001`):**
   - Test `CreateMasterCommand.Validate()` & `UpdateMasterSpecCommand.Validate()`: chấp nhận `nil`, `0`, `50`, `2000`, `10000`; từ chối `49`, `-1`, `10001`.
   - Test SQLite trực tiếp qua `masterRepoGorm.UpdateSpecAndBatchSize` và `UpdateTransmuteBatchSize`: set `3000` → DB lưu `3000`; gửi `0` → DB clear về `NULL`; gửi `nil` → DB giữ nguyên `3000`.
   - `go build ./...`, `go vet ./...`, `go test ./... -count=1`.
2. **`cdc-cms-web`:**
   - `npm run build` / TypeScript typecheck pass 100%, không vỡ type trên `MasterRegistry.tsx` & `CreateMasterModal.tsx`.
3. **`centralized-data-service`:**
   - Test `resolveBatchSize` & `resolveEventBatchSize`: `nil` → `2000`/`500`; `30` → clamp `50`; `50000` → clamp `10000`; `4000` → `4000` (ưu tiên vượt `t.batchSize`).
   - Test `TableDebouncer.SetMaxEventsPerBatch` cập nhật động ngưỡng flush (từ `1000` xuống `200`, lên `2000`, và reset về `1000`).
   - Test chia sub-chunk `60000 / keysCount` cho `runEventBatches` khi `eventBatchSize` lớn với bảng nhiều cột.
   - `go build ./...`, `go vet ./...`, `go test ./... -count=1`.

---

## 5. Bổ sung Giải pháp Khắc phục QC Audit (`QC-F1`..`QC-F7` — Approved 2026-11-26)

1. **`QC-F1` (`centralized-data-service/internal/handler/master/debounce_lifecycle.go:22`):**
   - Trong `takeFlushBatchLocked()`, giới hạn initial capacity slice `td.tasks` theo `td.baseMaxSize` thay vì cấp phát `td.maxSize` (tránh cấp phát ~2 MB mỗi idle flush 100ms khi `transmute_batch_size = 10000`):
   ```go
   initCap := td.maxSize
   if td.baseMaxSize > 0 && initCap > td.baseMaxSize {
       initCap = td.baseMaxSize
   }
   td.tasks = make([]NatsMsgTask, 0, initCap)
   ```
2. **`QC-F2` (`centralized-data-service/internal/handler/master/transmute_handler.go:243,271,339`):**
   - Thêm `TransmuteBatchSize *int` (`json:"transmute_batch_size,omitempty"`) vào `TransmuteRequest` và gửi kèm trong payload core-NATS fallback (dòng 243).
   - Tại nhánh direct incremental trong `HandleTransmute` (dòng 339), gọi helper `h.syncDebouncerBatchSize(td, req)`: dùng `req.TransmuteBatchSize` nếu có, nếu `nil` và `req.MasterBindingID > 0` + `h.masterBindingRepo != nil` thì gọi `GetByID` với timeout 3s để đồng bộ `td.SetMaxEventsPerBatch(resolveDebouncerMaxEvents(binding.TransmuteBatchSize))` (tránh stale threshold khi chạy heal).
3. **`QC-F3` (`centralized-data-service/internal/service/master/transmuter_batch_size_test.go`):**
   - Bổ sung Real Postgres E2E test `TestTransmuter_RunEvents_MultiChunkAndPoisonPill_RealPostgres` trên bảng rộng 120 cột (`keysCount = 124` → `sqlSafeBatchChunkLimit(124) = 483`), gửi 600 sự kiện (`600 * 124 = 74,400 > 65,535` bind params) với `transmute_batch_size = 1000` để chứng minh chia 2 chunk (483 + 117) thành công, sau đó chạy tiếp 500 sự kiện có 1 poison-pill ở sự kiện #495 (chunk 2) xác minh fallback tuần tự cô lập đúng 1 bản ghi lỗi và ghi chính xác 499 dòng không đếm đúp `res.Written`.
4. **`QC-F4` & `QC-F7` (`cdc-cms-service/internal/app/commands/master/update_master_spec.go` & `create_master.go`):**
   - Định nghĩa `ErrMasterBatchSizePersistenceUnsupported = errors.New("master_batch_size_persistence_unsupported")`; trả lỗi tường minh (không silent drop) nếu `cmd.TransmuteBatchSize != nil` mà `h.masterRepo` không cài `masterSpecWithBatchSizeUpdater` / `transmuteBatchSizeWriter` (kèm compensation `DeleteMasterBinding` trong `CreateMasterHandler`).
   - Cập nhật comment cũ tại `update_master_spec.go:16-17` khớp với hành vi cho phép sửa master `approved`; thêm test xác nhận cả error khi thiếu interface lẫn kiểm tra `NewMasterRepo(db)` thỏa mãn cả 2 interface.
5. **`QC-F5` (`cdc-cms-web`):**
   - `MasterRegistry.tsx:808`: đổi `<Space direction="vertical" size={4}>` thành `<Space orientation="vertical" size={4}>` chuẩn AntD v6.
   - `MasterSpecFieldsControl.tsx:178-187`: bổ sung `precision={0}` trên `<InputNumber>` để khóa nhập số nguyên.
6. **`QC-F6` (`centralized-data-service/internal/service/master/transmuter.go:639`, `transmuter_mysql.go:124`, `transmuter_clickhouse.go:126`):**
   - Chunk `orphansToDelete` theo lô `const deleteChunkSize = 5000` khi chạy `DELETE ... WHERE _gpay_id IN (?)` trên cả PostgreSQL, MySQL và ClickHouse.
