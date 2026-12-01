---
tier: T2
mode: propose-only
suffix: dlq_3station_post_qc
---

# 09_tasks_solution_dlq_3station_post_qc.md — Phương án & Code Demo 1-1 Đầy đủ Cho Gói 3 (`QC-01` .. `QC-12`)

> **Kỷ luật `L027` (Strict 1-to-1 Parity):** 18 file sửa đổi (14 production + 4 test) và 2 file xóa bên dưới được trình bày 1-1 theo đúng từng khối thay đổi, không tạo thêm bất kỳ file production mới nào, không tách refactor ngoài yêu cầu. Sau khi anh `APPROVE`, em chỉ áp dụng **chính xác 1-1** đúng các khối code này.

---

## Phần I. Bản đồ Ánh xạ 1-1 (`QC-01` .. `QC-12` -> Đúng 20 Mục Thay đổi)

| # | Repo | File | Hành động | Ánh xạ QC |
| :-: | :--- | :--- | :---: | :--- |
| 1 | `centralized-data-service` | `internal/handler/dlq/dlq_handler.go`, `dlq_state_machine.go` | **DELETE** | `QC-09` (0 callers) |
| 2 | `centralized-data-service` | `internal/model/shadow/cdc_event.go` | `MOD` | `QC-04`, `QC-06c` |
| 3 | `centralized-data-service` | `internal/handler/shadow/event_handler.go` | `MOD` | `QC-04`, `QC-06c` |
| 4 | `centralized-data-service` | `internal/service/governance/masking_service.go` | `MOD` | `QC-04` |
| 5 | `centralized-data-service` | `internal/service/shadow/dynamic_mapper.go` | `MOD` | `QC-04` |
| 6 | `centralized-data-service` | `internal/repository/master/master_binding_repo.go` | `MOD` | `QC-06a` |
| 7 | `centralized-data-service` | `internal/repository/shadow/failed_sync_log_repo.go` | `MOD` | `QC-05`, `QC-06d`, `QC-09` |
| 8 | `centralized-data-service` | `internal/handler/master/transmute_poison_pill_dlq.go` | `MOD` | `QC-06a` |
| 9 | `centralized-data-service` | `internal/handler/shadow/dlq_helper.go` | `MOD` | `QC-06b`, `QC-08`, `QC-09` |
| 10 | `centralized-data-service` | `internal/handler/shadow/kafka_consumer.go` | `MOD` | `QC-02b`, `QC-08`, `QC-09` |
| 11 | `centralized-data-service` | `internal/handler/shadow/batch_buffer_dlq.go` | `MOD` | `QC-04`, `QC-06c`, `QC-09` |
| 12 | `centralized-data-service` | `internal/handler/shadow/batch_buffer_logs.go` | `MOD` | `QC-04`, `QC-06c` |
| 13 | `centralized-data-service` | `internal/service/recon/dlq_executor.go` | `MOD` | `QC-01`, `QC-03`, `QC-04`, `QC-05`, `QC-09` |
| 14 | `centralized-data-service` | `internal/service/recon/dlq_executor_helpers.go` | `MOD` | `QC-01`, `QC-03`, `QC-04`, `QC-09` |
| 15 | `centralized-data-service` | `internal/service/recon/dlq_worker.go` | `MOD` | `QC-05b`, `QC-09` |
| 16 | `centralized-data-service` | `internal/handler/recon/recon_sysops_handler.go` | `MOD` | `QC-05a`, `QC-09` |
| 17 | `centralized-data-service` | `internal/server/server_setup.go` | `MOD` | `QC-09` |
| 18 | `cdc-cms-service` | `internal/infra/persistence/system/activity_log_read_repo_gorm.go` | `MOD` | `QC-02` |
| 19 | `cdc-cms-service` | `internal/api/recon/reconciliation_handler_retry.go` | `MOD` | `QC-05c` |
| 20 | `cdc-cms-web` | `src/pages/DataIntegrity.tsx` | `MOD` | `QC-07` |
| *(Test)* | 2 Go repos | 4 file test hiện hữu (`dlq_v2_postgres_integration_test.go`, `dlq_write_paths_v2_test.go`, `activity_log_dlq_v2_test.go`, `reconciliation_handler_dlq_v2_test.go`) | `MOD` | `QC-11` |

*(Ghi nhận minh bạch `QC-10`: `Bulk Retry` & `Resolve/Ignore` trên UI CMS tách sang task UX riêng; `QC-12`: `audit_report_dlq_3station_post_qc.md` cập nhật thống nhất sau khi hoàn tất nghiệm thu.)*

---

## Phần II. Code Demo 1-1 Từng Khối Thay đổi (Production Code)

### 1. Xóa gói chết `internal/handler/dlq/` (`QC-09`)
Xóa 2 file `internal/handler/dlq/dlq_handler.go` và `internal/handler/dlq/dlq_state_machine.go` (0 Go callers).

### 2–4. `cdc_event.go` + `event_handler.go` + `masking_service.go` (`QC-04`, `QC-06c`)
- **`internal/model/shadow/cdc_event.go:L57`:** thêm 3 field trên `UpsertRecord`:
```go
	SourceDB         string `gorm:"-" json:"-"`
	SourceTable      string `gorm:"-" json:"-"`
	RawDataPreMasked bool   `gorm:"-" json:"-"`
```
- **`internal/handler/shadow/event_handler.go:L444`:** thêm 3 field khi khởi tạo `record`:
```go
			SourceDB:         sourceDB,
			SourceTable:      sourceTable,
			RawDataPreMasked: true,
```
- **`internal/service/governance/masking_service.go:L510` (`EncryptValue`):** thêm guard idempotent AES:
```go
	if strings.HasPrefix(plaintext, aesCipherPrefix) {
		return plaintext, nil
	}
```

### 5. `internal/service/shadow/dynamic_mapper.go` (`L70-L129` — `QC-04`)
```go
func (dm *DynamicMapper) MapData(ctx context.Context, bindingID int64, rawData map[string]interface{}) (*MappedData, error) {
	return dm.mapData(ctx, bindingID, rawData, false)
}

func (dm *DynamicMapper) MapDataPreMasked(ctx context.Context, bindingID int64, rawData map[string]interface{}) (*MappedData, error) {
	return dm.mapData(ctx, bindingID, rawData, true)
}

func (dm *DynamicMapper) mapData(ctx context.Context, bindingID int64, rawData map[string]interface{}, skipMask bool) (*MappedData, error) {
	rules := dm.registry.GetMappingRules(bindingID)
	marshalRaw := func() []byte {
		if skipMask {
			b, _ := json.Marshal(rawData)
			return b
		}
		b, _ := json.Marshal(dm.maskRawData(bindingID, rawData))
		return b
	}
	if len(rules) == 0 {
		return &MappedData{Columns: make(map[string]interface{}), EnrichedData: make(map[string]interface{}), RawJSON: marshalRaw()}, nil
	}
	columns := make(map[string]interface{})
	enriched := make(map[string]interface{})
	for _, rule := range rules {
		if !rule.IsActive || IsReservedShadowSystemColumn(rule.TargetColumn) {
			continue
		}
		val, exists := rawData[rule.SourceField]
		if !exists {
			val = getNestedField(rawData, rule.SourceField)
			if val == nil {
				continue
			}
		}
		val = unwrapMongoTypes(val)
		if rule.IsEnriched {
			enriched[rule.TargetColumn] = val
			continue
		}
		converted, err := convertType(val, rule.DataType)
		if err != nil {
			dm.logger.Debug("type conversion failed, using raw value", zap.String("field", rule.SourceField), zap.String("target_type", rule.DataType), zap.Error(err))
			converted = val
		}
		if skipMask {
			columns[rule.TargetColumn] = converted
		} else {
			columns[rule.TargetColumn] = dm.maybeMaskColumn(bindingID, rule, converted)
		}
	}
	return &MappedData{Columns: columns, EnrichedData: enriched, RawJSON: marshalRaw()}, nil
}
```

### 6. `internal/repository/master/master_binding_repo.go` (`QC-06a`)
```go
func (r *MasterBindingRepo) GetShadowScopeByMasterBindingID(ctx context.Context, masterBindingID int64) (string, string, error) {
	if r == nil || r.db == nil || masterBindingID <= 0 {
		return "", "", nil
	}
	var out struct {
		ShadowSchema string `gorm:"column:shadow_schema"`
		ShadowTable  string `gorm:"column:shadow_table"`
	}
	err := r.db.WithContext(ctx).Raw(`
		SELECT COALESCE(sb.shadow_schema, '') AS shadow_schema,
		       COALESCE(sb.shadow_table, '') AS shadow_table
		  FROM cdc_system.master_binding mb
		  JOIN cdc_system.shadow_binding sb ON sb.id = mb.shadow_binding_id
		 WHERE mb.id = ?
		 LIMIT 1`, masterBindingID).Scan(&out).Error
	return out.ShadowSchema, out.ShadowTable, err
}
```

### 7. `internal/repository/shadow/failed_sync_log_repo.go` (`QC-05`, `QC-06d`, `QC-09`)
*(Giữ nguyên `NewFailedSyncLogRepo`, `Create`, `GetByID`, `UpdateByID`, `ListPending` để bảo toàn `INV-1`; bổ sung các hàm gom toàn bộ SQL `failed_sync_logs` vào tầng `repository`:)*
```go
type DLQPreFlightBucket struct {
	Status      string `gorm:"column:status"`
	HasSourceTs bool   `gorm:"column:has_source_ts"`
	WithinAge   bool   `gorm:"column:within_age"`
	Cnt         int64  `gorm:"column:cnt"`
}

type DLQStatusCount struct {
	Status string `gorm:"column:status"`
	Cnt    int64  `gorm:"column:cnt"`
}

func (r *FailedSyncLogRepo) CreateBatch(ctx context.Context, logs []shadowmodel.FailedSyncLog, batchSize int) error {
	if len(logs) == 0 {
		return nil
	}
	if batchSize <= 0 {
		batchSize = 100
	}
	return r.db.WithContext(ctx).CreateInBatches(logs, batchSize).Error
}

func (r *FailedSyncLogRepo) CreateMasterPoisonPillDeduped(ctx context.Context, log *shadowmodel.FailedSyncLog) (bool, error) {
	if r == nil || r.db == nil || log == nil {
		return false, nil
	}
	var mbKey int64
	if log.MasterBindingID != nil {
		mbKey = *log.MasterBindingID
	}
	lockKey := fmt.Sprintf("dlq:mp:%s:%s:%d:%s:%s",
		strings.TrimSpace(log.ShadowSchema), strings.TrimSpace(log.TargetTable), mbKey,
		strings.TrimSpace(log.MasterTable), strings.TrimSpace(log.RecordID))
	cutoff := time.Now().UTC().Add(-72 * time.Hour)
	created := false
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec(`SELECT pg_advisory_xact_lock(hashtext(?))`, lockKey).Error; err != nil {
			return err
		}
		var existingID uint64
		q := tx.Table("cdc_system.failed_sync_logs").Select("id").
			Where("created_at >= ?", cutoff).
			Where("target_table = ?", log.TargetTable).
			Where("COALESCE(shadow_schema, '') = ?", strings.TrimSpace(log.ShadowSchema)).
			Where("record_id = ?", log.RecordID).
			Where("operation = ?", log.Operation).
			Where("status IN ('pending', 'failed', 'retrying', 'dead_letter')")
		if log.MasterBindingID != nil && *log.MasterBindingID > 0 {
			q = q.Where("COALESCE(master_binding_id, 0) = ?", *log.MasterBindingID)
		} else if strings.TrimSpace(log.MasterTable) != "" {
			q = q.Where("COALESCE(master_table, '') = ?", strings.TrimSpace(log.MasterTable))
		}
		if err := q.Order("created_at DESC").Limit(1).Scan(&existingID).Error; err != nil {
			return err
		}
		if existingID > 0 {
			return nil
		}
		if err := tx.Create(log).Error; err != nil {
			return err
		}
		created = true
		return nil
	})
	return created, err
}

func (r *FailedSyncLogRepo) ClaimRowWithLease(ctx context.Context, row shadowmodel.FailedSyncLog, now time.Time, lease time.Duration, defaultMaxRetries int) (int, bool, error) {
	if r == nil || r.db == nil {
		return 0, false, fmt.Errorf("failed sync log repo database not configured")
	}
	if lease <= 0 {
		lease = 5 * time.Minute
	}
	if defaultMaxRetries <= 0 {
		defaultMaxRetries = 5
	}
	leaseUntil := now.Add(lease)
	var claimed struct {
		RetryCount int `gorm:"column:retry_count"`
	}
	whereTime, args := "", []any{now, leaseUntil, row.ID}
	if !row.CreatedAt.IsZero() {
		whereTime = " AND created_at = ?"
		args = append(args, row.CreatedAt)
	}
	args = append(args, now, defaultMaxRetries)
	tx := r.db.WithContext(ctx).Raw(
		`UPDATE cdc_system.failed_sync_logs
		    SET status = 'retrying', last_retry_at = ?, next_retry_at = ?, retry_count = retry_count + 1
		  WHERE id = ?`+whereTime+`
		    AND status IN ('pending', 'failed', 'retrying')
		    AND (next_retry_at IS NULL OR next_retry_at <= ?)
		    AND retry_count < COALESCE(NULLIF(max_retries, 0), ?)
		  RETURNING retry_count`, args...).Scan(&claimed)
	if tx.Error != nil {
		return 0, false, tx.Error
	}
	if tx.RowsAffected == 0 {
		return 0, false, nil
	}
	return claimed.RetryCount, true, nil
}

func (r *FailedSyncLogRepo) ExtendManualLease(ctx context.Context, row shadowmodel.FailedSyncLog, now time.Time, lease time.Duration) error {
	if r == nil || r.db == nil {
		return fmt.Errorf("failed sync log repo database not configured")
	}
	if lease <= 0 {
		lease = 5 * time.Minute
	}
	whereTime, args := "", []any{now, now.Add(lease), row.ID}
	if !row.CreatedAt.IsZero() {
		whereTime = " AND created_at = ?"
		args = append(args, row.CreatedAt)
	}
	return r.db.WithContext(ctx).Exec(
		`UPDATE cdc_system.failed_sync_logs SET status = 'retrying', last_retry_at = ?, next_retry_at = ? WHERE id = ?`+whereTime+` AND status <> 'resolved'`,
		args...,
	).Error
}

func (r *FailedSyncLogRepo) MarkResolved(ctx context.Context, row shadowmodel.FailedSyncLog, now time.Time, resolvedBy string) error {
	if r == nil || r.db == nil {
		return fmt.Errorf("failed sync log repo database not configured")
	}
	whereTime, args := "", []any{now, resolvedBy, row.ID}
	if !row.CreatedAt.IsZero() {
		whereTime = " AND created_at = ?"
		args = append(args, row.CreatedAt)
	}
	return r.db.WithContext(ctx).Exec(
		`UPDATE cdc_system.failed_sync_logs SET status = 'resolved', resolved_at = ?, resolved_by = ?, next_retry_at = NULL, last_error = NULL WHERE id = ?`+whereTime,
		args...,
	).Error
}

func (r *FailedSyncLogRepo) MarkRetryFailure(ctx context.Context, row shadowmodel.FailedSyncLog, retryCount, maxRetries int, errMsg string, nextRetryAt time.Time) (bool, error) {
	if r == nil || r.db == nil {
		return false, fmt.Errorf("failed sync log repo database not configured")
	}
	if maxRetries <= 0 {
		maxRetries = 5
	}
	whereTime := ""
	if !row.CreatedAt.IsZero() {
		whereTime = " AND created_at = ?"
	}
	if retryCount >= maxRetries {
		args := []any{errMsg, errMsg, row.ID}
		if whereTime != "" {
			args = append(args, row.CreatedAt)
		}
		return true, r.db.WithContext(ctx).Exec(
			`UPDATE cdc_system.failed_sync_logs SET status = 'dead_letter', last_error = ?, error_message = CASE WHEN error_message = '' THEN ? ELSE error_message END, next_retry_at = NULL WHERE id = ?`+whereTime,
			args...,
		).Error
	}
	args := []any{nextRetryAt, errMsg, row.ID}
	if whereTime != "" {
		args = append(args, row.CreatedAt)
	}
	return false, r.db.WithContext(ctx).Exec(
		`UPDATE cdc_system.failed_sync_logs SET status = 'retrying', next_retry_at = ?, last_error = ? WHERE id = ?`+whereTime,
		args...,
	).Error
}

func (r *FailedSyncLogRepo) MarkManualRetryFailure(ctx context.Context, row shadowmodel.FailedSyncLog, now time.Time, defaultMaxRetries int, errMsg string) (int, bool, error) {
	if r == nil || r.db == nil {
		return 0, false, fmt.Errorf("failed sync log repo database not configured")
	}
	if defaultMaxRetries <= 0 {
		defaultMaxRetries = 5
	}
	var out struct {
		RetryCount int    `gorm:"column:retry_count"`
		Status     string `gorm:"column:status"`
	}
	whereTime, args := "", []any{now, defaultMaxRetries, defaultMaxRetries, now, errMsg, errMsg, row.ID}
	if !row.CreatedAt.IsZero() {
		whereTime = " AND created_at = ?"
		args = append(args, row.CreatedAt)
	}
	err := r.db.WithContext(ctx).Raw(`
		UPDATE cdc_system.failed_sync_logs
		   SET retry_count = retry_count + 1,
		       last_retry_at = ?,
		       status = CASE WHEN retry_count + 1 >= COALESCE(NULLIF(max_retries, 0), ?) THEN 'dead_letter' ELSE 'retrying' END,
		       next_retry_at = CASE
		           WHEN retry_count + 1 >= COALESCE(NULLIF(max_retries, 0), ?) THEN NULL
		           ELSE ? + (CASE retry_count + 1
		               WHEN 1 THEN INTERVAL '1 minute' WHEN 2 THEN INTERVAL '5 minutes'
		               WHEN 3 THEN INTERVAL '30 minutes' WHEN 4 THEN INTERVAL '2 hours'
		               ELSE INTERVAL '6 hours' END)
		       END,
		       last_error = ?,
		       error_message = CASE WHEN error_message = '' THEN ? ELSE error_message END
		 WHERE id = ?`+whereTime+` AND status <> 'resolved'
		 RETURNING retry_count, status`, args...).Scan(&out).Error
	return out.RetryCount, out.Status == "dead_letter", err
}

func (r *FailedSyncLogRepo) ListRetryable(ctx context.Context, defaultMaxRetries int, cutoff time.Time, limit int) ([]shadowmodel.FailedSyncLog, error) {
	if r == nil || r.db == nil {
		return nil, nil
	}
	if defaultMaxRetries <= 0 {
		defaultMaxRetries = 5
	}
	if limit <= 0 {
		limit = 100
	}
	var rows []shadowmodel.FailedSyncLog
	err := r.db.WithContext(ctx).Raw(`
		SELECT * FROM cdc_system.failed_sync_logs
		 WHERE status IN ('pending','failed','retrying')
		   AND (next_retry_at IS NULL OR next_retry_at <= NOW())
		   AND retry_count < COALESCE(NULLIF(max_retries, 0), ?)
		   AND created_at >= ?
		 ORDER BY next_retry_at NULLS FIRST, id
		 LIMIT ?`, defaultMaxRetries, cutoff, limit).Scan(&rows).Error
	return rows, err
}

func (r *FailedSyncLogRepo) ReapExpiredDeadLetterRetries(ctx context.Context, defaultMaxRetries int, now time.Time) (int64, error) {
	if r == nil || r.db == nil {
		return 0, nil
	}
	if defaultMaxRetries <= 0 {
		defaultMaxRetries = 5
	}
	res := r.db.WithContext(ctx).Exec(`
		UPDATE cdc_system.failed_sync_logs
		   SET status = 'dead_letter', next_retry_at = NULL
		 WHERE status = 'retrying' AND next_retry_at IS NOT NULL AND next_retry_at <= ?
		   AND retry_count >= COALESCE(NULLIF(max_retries, 0), ?)
		   AND created_at >= ?`, now, defaultMaxRetries, now.Add(-30*24*time.Hour))
	return res.RowsAffected, res.Error
}

func (r *FailedSyncLogRepo) CountPreFlightBuckets(ctx context.Context, cutoff time.Time) ([]DLQPreFlightBucket, error) {
	if r == nil || r.db == nil {
		return nil, nil
	}
	var rows []DLQPreFlightBucket
	err := r.db.WithContext(ctx).Raw(`
		SELECT status, (source_ts_ms IS NOT NULL AND source_ts_ms > 0) AS has_source_ts,
		       (created_at >= ?) AS within_age, COUNT(*) AS cnt
		  FROM cdc_system.failed_sync_logs
		 WHERE status IN ('pending', 'failed', 'retrying', 'dead_letter')
		 GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`, cutoff).Scan(&rows).Error
	return rows, err
}

func (r *FailedSyncLogRepo) CountActiveStatusBuckets(ctx context.Context, since time.Time) ([]DLQStatusCount, error) {
	if r == nil || r.db == nil {
		return nil, nil
	}
	var rows []DLQStatusCount
	err := r.db.WithContext(ctx).Raw(`
		SELECT status, COUNT(*) AS cnt FROM cdc_system.failed_sync_logs
		 WHERE status IN ('pending', 'failed', 'retrying', 'dead_letter') AND created_at >= ?
		 GROUP BY status`, since).Scan(&rows).Error
	return rows, err
}
```

### 8. `internal/handler/master/transmute_poison_pill_dlq.go` (`L38-L52` — `QC-06a`)
```go
	now := time.Now().UTC()
	shadowTable := strings.TrimSpace(task.Req.ShadowTable)
	shadowSchema := strings.TrimSpace(task.Req.ShadowSchema)
	if (shadowTable == "" || shadowSchema == "") && task.Req.MasterBindingID > 0 && h.masterBindingRepo != nil {
		if resolvedSchema, resolvedTable, err := h.masterBindingRepo.GetShadowScopeByMasterBindingID(ctx, task.Req.MasterBindingID); err == nil {
			if shadowSchema == "" && strings.TrimSpace(resolvedSchema) != "" {
				shadowSchema = strings.TrimSpace(resolvedSchema)
			}
			if shadowTable == "" && strings.TrimSpace(resolvedTable) != "" {
				shadowTable = strings.TrimSpace(resolvedTable)
			}
		}
	}
	if shadowTable == "" {
		parts := strings.Split(masterTable, ".")
		shadowTable = parts[len(parts)-1]
	}
```

### 9–10. `dlq_helper.go` + `kafka_consumer.go` (`QC-02b`, `QC-06b`, `QC-08`, `QC-09`)
- **`internal/handler/shadow/dlq_helper.go`:**
  - Thay `resolveDLQTopicScope` (dùng `routes[0]`) bằng `resolveDLQTopicScopes(topic string) []dlqTopicScope` duyệt toàn bộ `for _, rt := range routes` (khử trùng theo `shadowSchema.targetTable`, trả fallback khi `len(routes) == 0`).
  - Trong `writeDLQ`: dựng `rows := make([]shadow.FailedSyncLog, 0, len(scopes))` cho mọi scope, gọi `kc.failedSyncLogRepo.CreateBatch(ctx, rows, 100)` (fallback `kc.db.WithContext(ctx).CreateInBatches(rows, 100).Error`).
  - Trong `extractDLQSourceTsMs(msg)`: xóa 3 dòng fallback `if !msg.Time.IsZero() { return msg.Time.UnixMilli() }`, trả `0` khi payload không có `source.ts_ms`.
- **`internal/handler/shadow/kafka_consumer.go`:**
  - Thêm field `failedSyncLogRepo *reposhadow.FailedSyncLogRepo` + `SetFailedSyncLogRepo(r)`.
  - Tại `L448-L463`: gọi `scopes := kc.resolveDLQTopicScopes(msg.Topic)` và `recID, _, _ := extractDLQMetadata(msg)`; với mỗi `sc` ghi `act.FailWithDetails(logEntry, procErr.Error(), 0, map[string]any{"shadow_schema": sc.shadowSchema, "kafka_topic": msg.Topic, "event_date": evDate, "record_id": recID})`.

### 11–12. `batch_buffer_dlq.go` + `batch_buffer_logs.go` (`QC-04`, `QC-06c`, `QC-09`)
- Điền `SourceDB: strings.TrimSpace(r.SourceDB)`, `SourceTable: firstNonEmpty(r.SourceTable, r.TableName)`, `op = "d"` khi `r.Op == "" && r.IsDelete`, `now := time.Now().UTC()`, và `RawJSON: bb.sanitizeRecordRawData(r.TableName, r)` (trong đó `if record.RawDataPreMasked && json.Valid([]byte(record.RawData)) { return json.RawMessage(record.RawData) }` tránh double-masking HMAC/AES).
- Trong `evacuateFailedChunkToDLQ`: ưu tiên `bb.failedSyncLogRepo.CreateBatch(evacCtx, dlqRows, 100)` & `bb.failedSyncLogRepo.Create(evacCtx, &dlqRows[i])` khi `bb.failedSyncLogRepo != nil`.

### 13–14. `dlq_executor.go` + `dlq_executor_helpers.go` (`QC-01`, `QC-03`, `QC-04`, `QC-05`, `QC-09`)
- **`DLQExecutor`:** thêm `failedSyncLogRepo *reposhadow.FailedSyncLogRepo` + `.WithFailedSyncLogRepo(r)` + `func (e *DLQExecutor) repo() *reposhadow.FailedSyncLogRepo` (lazy init `reposhadow.NewFailedSyncLogRepo(e.db)` khi `e.failedSyncLogRepo == nil && e.db != nil`). Toàn bộ `ClaimRowWithLease`, `ExtendManualLease`, `MarkResolved`, `MarkRetryFailure`, `MarkManualRetryFailure`, `LogPreFlightStats` gọi trực tiếp `e.repo()`.
- **`resolveShadowTarget` (`dlq_executor_helpers.go:L65-L70`):** xóa block fallback bỏ lọc `shadow_schema`.
- **`resolveShadowDB` (`dlq_executor_helpers.go:L75-L85`):** trả `(*gorm.DB, error)`: khi `strings.TrimSpace(connKey) != ""` mà `e.connMgr == nil` hoặc `e.connMgr.GetShadowDB(ctx, key)` lỗi -> trả `(nil, fmt.Errorf(...))`, tuyệt đối không fallback sang `defaultShadowDB`/`e.db`.
- **`mapShadowPayload` (`dlq_executor_helpers.go:L129-L166`):** thêm tham số `isDelete, preMasked bool`; khi `preMasked == true` gọi `e.dynamicMapper.MapDataPreMasked(ctx, bindingID, payload)` (tránh double-masking) và gán `cols["_deleted"] = isDelete`.
- **`publishPostIngestTrigger` (`dlq_executor_helpers.go:L168-L189`):** thêm tham số `isDelete bool`, gán `IsDelete: isDelete`.
- **`TryApplyShadowWithOCCGuard` (`dlq_executor.go:L345-L478`):** nhận `targetDB, dbErr := e.resolveShadowDB(...)`; đánh dấu `refetchedFromSource := true` khi re-fetch MongoDB; phát hiện `isDelete := isDeleteDLQOp(r.Operation)`; khi `isDelete == true` gọi `e.applyShadowSoftDelete(...)` (dùng `adapter.BuildSoftDeleteUpdateSQL` + OCC `_source_ts <= ?` -> nếu `RowsAffected == 0` kiểm tra tồn tại dòng mới hơn/đã xóa để trả `ResolvedByOCCSuperseded`, ngược lại gọi `adapter.BuildSoftDeleteInsertSQL`; với legacy `srcTsMs <= 0` kiểm tra không tồn tại dòng có `_source_ts IS NOT NULL` hay `_deleted = TRUE` trước khi xóa để giữ nguyên `ResolvedByExistingPreserve`; chỉ bắn `publishPostIngestTrigger(..., isDelete=true)` khi `RowsAffected > 0`).

### 15–17. `dlq_worker.go` + `recon_sysops_handler.go` + `server_setup.go` (`QC-05a/b`, `QC-09`)
- **`dlq_worker.go`:**
  - Thêm `failedSyncLogRepo *reposhadow.FailedSyncLogRepo` + `.WithFailedSyncLogRepo(r)`.
  - `RunOnce`: gọi `_, _ = repo.ReapExpiredDeadLetterRetries(cycleCtx, w.cfg.MaxRetries, time.Now().UTC())` rồi `rows, err := repo.ListRetryable(cycleCtx, w.cfg.MaxRetries, cutoff, w.cfg.BatchSize)`.
  - `retryOne`: đặt `rowTimeout := w.cfg.ClaimLease - 30*time.Second` (clamp `[15s, 4m]`), chạy `execCtx, cancel := context.WithTimeout(ctx, rowTimeout); defer cancel()`, gọi `exec.ExecuteRow(execCtx, r)`, lấy `doneAt := time.Now().UTC()` sau khi chạy xong, truyền `rowMaxRetries` (`r.MaxRetries` hoặc fallback `w.cfg.MaxRetries`) cho `MarkRetryFailure`.
  - `refreshStuckGauge`: dùng `repo.CountActiveStatusBuckets(qCtx, time.Now().UTC().Add(-30*24*time.Hour))`. Giữ nguyên `buildRetryRawJSON` & `BuildRetryRawJSONForTest` (`INV-1`).
- **`recon_sysops_handler.go` (`L154-L180`):**
  - Nếu `row.Status == "resolved"` -> trả ngay `h.RespondJSON(msg, map[string]string{"status": "resolved", "resolved_by": resolvedBy})`.
  - Gọi `_ = exec.ExtendManualLease(ctx, *row, time.Now().UTC(), 5*time.Minute)` trước `ExecuteRow` (bọc `context.WithTimeout(ctx, 4*time.Minute)`).
  - Nếu `applyErr != nil` -> gọi `exec.MarkManualRetryFailure(ctx, *row, time.Now().UTC(), maxRetries, applyErr)` (cộng `retry_count = retry_count + 1` nguyên tử trong SQL).
- **`server_setup.go`:** nối `.WithFailedSyncLogRepo(failedSyncLogRepo)` vào `dlqExecutor` và `dlqWorker`; gọi `kafkaConsumer.SetFailedSyncLogRepo(failedSyncLogRepo)`.

### 18. `cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go` (`L341-L365`, `L463-L469` — `QC-02`)
```sql
			UNION ALL
			SELECT e.day_str,
			       COALESCE(NULLIF(e.details->'source_ids'->>0, ''), 'act:' || e.id::text) AS err_key
			  FROM day_tagged e
			 WHERE e.status = 'error'
			   AND e.operation = 'transmute_poison_pill'
			   AND (e.details->>'split_retry')::boolean IS NOT TRUE
			   AND NOT EXISTS (
			       SELECT 1
			         FROM fsl_scoped fs_res
			        WHERE fs_res.status = 'resolved'
			          AND fs_res.day_str = e.day_str
			          AND fs_res.record_id <> ''
			          AND fs_res.record_id = COALESCE(NULLIF(e.details->'source_ids'->>0, ''), '')
			   )
```
```go
		coalescedPhysicalMatch := rec.Shadow.Written > 0 &&
			rec.Master.Written >= rec.Shadow.Written &&
			rec.Master.Total >= rec.Shadow.Written &&
			rec.Master.Deleted >= rec.Shadow.D
```

### 19. `cdc-cms-service/internal/api/recon/reconciliation_handler_retry.go` (`L42-L106` — `QC-05c`)
```go
	markCtx := messaging.WithMetadata(c.UserContext(), user, corrID, "")
	markRaw, merr := h.bus.Execute(markCtx, recon.MarkFailedLogRetryingCommand{
		FailedLogID: log.ID, CreatedAt: log.CreatedAt, LeaseSeconds: 120, UpdatedBy: user,
	})
```
Và khi `derr != nil`:
```go
		revCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		revCtx = messaging.WithMetadata(revCtx, user, corrID, "")
		_, revErr := h.bus.Execute(revCtx, recon.RevertFailedLogClaimCommand{
			FailedLogID: log.ID, CreatedAt: log.CreatedAt, PrevStatus: prevStatus,
			DispatchError: derr.Error(), UpdatedBy: user,
		})
		respBody := fiber.Map{"error": derr.Error()}
		if revErr != nil {
			respBody["revert_error"] = revErr.Error()
		} else {
			respBody["reverted_status"] = prevStatus
		}
		return c.Status(500).JSON(respBody)
```

### 20. `cdc-cms-web/src/pages/DataIntegrity.tsx` (`QC-07`)
- Thay 3 kiểu `any` tại `L121, L130, L165` bằng `SourceObjectGridRow` / `MasterGridRow` và bọc `reportList` / `failedLogs` / `unresolvedLogs` trong `useMemo` (xóa sạch 3 lỗi + 2 cảnh báo eslint).
- Tách `const unresolvedFailed = useFailedLogs(200, UNRESOLVED_DLQ_STATUS);` cho KPI đầu trang & Tab badge `activeUnresolvedTotal`, giữ `const failed = useFailedLogs(200, failedStatusFilter);` cho `<Table>`, và gọi cả `unresolvedFailed.refetch()` khi bấm `Làm mới`.
- Cột `Lỗi` (`L388-L396`) hiển thị `record.last_error || record.error_message`.

---

## Phần III. 4 File Integration Test Mở rộng (`QC-11`)
1. `centralized-data-service/test/internal/service/dlq_v2_postgres_integration_test.go`: thêm test `op='d'` (soft-delete + OCC + `is_delete=true`), `DynamicMapper` + `MaskingService` (AES/HMAC zero double-masking), lỗi `resolveShadowDB` với custom `connKey` (không fallback sai DB), `HandleRetryFailed` atomic SQL `retry_count` & idempotent `resolved`, `ReapExpiredDeadLetterRetries`.
2. `centralized-data-service/internal/handler/shadow/dlq_write_paths_v2_test.go`: thêm test `CP-1` 1→N fan-out trong `writeDLQ`, `extractDLQSourceTsMs` trả `0` khi JSON hỏng (không dùng `msg.Time`), `SourceDB`/`SourceTable` & `RawDataPreMasked` trong `batch_buffer_*`.
3. `cdc-cms-service/internal/infra/persistence/system/activity_log_dlq_v2_test.go`: thêm test `5407 > 5405` (`BALANCED`), lỗi `kafka-consumer` không có `record_id` không đếm đúp & tự về `DLQ=0`/`BALANCED` khi `resolved`, và cùng `record_id` lỗi ở Ngày 2 không bị `resolved` Ngày 1 che mất.
4. `cdc-cms-service/internal/api/recon/reconciliation_handler_dlq_v2_test.go`: bổ sung idempotency cache trong `testCommandBus` và kiểm chứng gửi lại **cùng `Idempotency-Key`** sau lỗi `Dispatch` vẫn chạy `ClaimForManualRetry` lần 2 trên PostgreSQL thật.

---

## Phần IV. Trạng thái Decision Gate (`Propose-Only`)
- **DG0 (`PASS`):** `06_laya_summary_dg0_20261126T094622.json` (`C-REQ` ACCEPT; `C-REALITY`, `C-CONTRA` resolved với `REF:` trực tiếp).
- **DG1 + DG2 (`PASS`):** `06_laya_summary_dg1_20261126T094710.json` & `06_laya_summary_dg2_20261126T094710.json` (`S-RC`, `S-IMPACT`, `S-PATTERN` ACCEPT; `S-FIX`, `D-BEHAV`, `D-EDGE`, `D-API` resolved với `REF:` trực tiếp).
- **Chế độ hiện tại:** `Propose-Only` — 0 dòng source code bị sửa; dừng chờ lệnh **`APPROVE`** của Anh trước khi sang `S4 EXECUTE`.
