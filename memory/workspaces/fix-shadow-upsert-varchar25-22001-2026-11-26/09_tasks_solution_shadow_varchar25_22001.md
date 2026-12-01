---
tier: T2
mode: standard
suffix: shadow_varchar25_22001
workspace: fix-shadow-upsert-varchar25-22001-2026-11-26
created_at: 2026-11-26T13:26:00+07:00
---
# Solution — Xử lý triệt để lỗi `batch upsert chunk failed: ERROR: value too long for type character varying(25) (SQLSTATE 22001) (fallback persisted 0 rows)`

## 1. Chẩn đoán nhanh trên môi trường đang gặp lỗi (Read-Only SQL)
Vì chuỗi `VARCHAR(25)` không hardcode ở bất kỳ đâu trong 3 repo `data-hub` (các cột hệ thống là `_source VARCHAR(20)`, `_hash VARCHAR(64)`, `_source_id TEXT`), cột gây lỗi là **cột nghiệp vụ vật lý `character varying(25)` trên bảng Shadow** ở môi trường anh đang chạy. Anh có thể chạy 2 câu `SELECT` read-only sau trong 5 giây để xác định chính xác bảng và cột:

```sql
-- (1) Chạy trên Shadow DB (cdc_shadow) — tìm chính xác bảng & cột đang bị khóa ở VARCHAR(25)
SELECT table_schema, table_name, column_name, data_type, character_maximum_length
FROM information_schema.columns
WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
  AND character_maximum_length = 25
ORDER BY table_schema, table_name, column_name;

-- (2) Chạy trên Control DB (cdc_dw) — kiểm tra mapping rule & masking trên cột vừa tìm được
SELECT r.id, sb.shadow_schema, sb.shadow_table, r.source_field, r.target_column,
       r.data_type, r.source_data_type, r.is_sensitive_field, r.mask_strategy, r.status, r.is_active
FROM cdc_system.mapping_rule_v2 r
LEFT JOIN cdc_system.shadow_binding sb ON sb.id = r.shadow_binding_id
WHERE r.target_column = '<ten_cot_tu_cau_1>'
   OR r.data_type ILIKE '%25%';
```

## 2. Phương án Tối ưu Duy nhất (Ánh xạ 1-1 theo `F1`–`F5`)

### Ràng buộc kỹ thuật S0 tuân thủ
- **Zero Runtime DDL (L083):** Không tự chạy `ALTER TABLE` trong `BatchBuffer` runtime. Việc nới cột đi đúng luồng quản trị DDL (`Sync Fields` / `SchemaDDLHandler`).
- **Schema Verification & ANSI Normalization (L085):** Đọc đầy đủ `character_maximum_length` từ `information_schema.columns` và chuẩn hóa thống nhất ở cả Worker, CMS BE và CMS FE.
- **Transaction Aborted Isolation (L086):** Giữ nguyên chạy fallback trên `db` ngoài transaction lỗi; bảo toàn trạng thái từng chunk.
- **Zero PII Leak (Rule #20):** Chẩn đoán `SQLSTATE 22001` chỉ ghi tên bảng, tên cột, độ dài thực (`actual`) và giới hạn (`max`), tuyệt đối không ghi giá trị thô của cột nghiệp vụ.
- **Anti-God-File (`.agent-project.json`, `god_file_loc: 600`):** Đặt toàn bộ helper chẩn đoán `SQLSTATE 22001` vào file mới `centralized-data-service/internal/handler/shadow/batch_buffer_diag.go`, giữ thay đổi trên `batch_buffer.go` tối thiểu.

### Ánh xạ 1-1 Phát hiện → Thiết kế Giải pháp
| ID | Phát hiện (`file:line`) | Giải pháp thống nhất |
| :--- | :--- | :--- |
| **F1** | `schema_adapter.go:1121-1145` + `schema_ddl_handler_utils.go:42-73` + `shadow_schema_reader_gorm.go:89-108` + `MappingFieldsPage.tsx:21-22` đều làm mất `character_maximum_length`, khiến `VARCHAR(25)` == `VARCHAR(255)` == `VARCHAR` → UI xanh giả & Sync Fields bỏ qua `ALTER COLUMN TYPE`. | Đọc `COALESCE(character_maximum_length, 0)` ở `SchemaAdapter` (`loadSchemaInSchema` + `ListColumnsWithType`) và `shadowSchemaReaderGorm.GetColumnsWithTypes`; giữ nguyên `(N)` cho `VARCHAR(N)`/`CHAR(N)` trong `normalizePGType` và `normalizeTypeForDriftComparison` để UI cảnh báo cam `VARCHAR(25) ⚠️` và Sync Fields tự chạy `ALTER COLUMN TYPE`. |
| **F2** | `rule.go:130-136` (`IsHardDataType`) cho qua mọi kiểu chứa `"char"`, cho phép bật HMAC (64 ký tự) / AES-GCM (≥ 46–106 ký tự) lên `VARCHAR(25)` (`update_mapping_rule.go:149-151`, `mapping_rule_dto.go:115-121`). | Thêm `ValidateMaskingDataType(dataType, maskStrategy string) string` trong `domain/governance/rule.go` chặn kiểu cứng VÀ chặn `VARCHAR(N)`/`CHAR(N)` có `N < 64` (với `hmac`) hoặc `N < 128` (với `aes_gcm`), dùng chung ở cả `UpdateMappingRuleHandler` và `mapping_rule_dto.go`. |
| **F3** | `batch_buffer.go:706-724` kiểm tra `if chunkWritten == 0` (tổng `RowsAffected`), gây báo động giả `(fallback persisted 0 rows)` khi các dòng hợp lệ bị OCC no-op (`RowsAffected == 0`, `res.Error == nil`) đi cùng 1 dòng poison pill đã vào DLQ. | Đổi điều kiện escalate sang `if len(successfulRecords) == 0 && failedCount > 0`: chỉ abort chunk/snapshot khi **0 dòng thành công** (toàn bộ chunk đều lỗi dữ liệu/schema), còn nếu đã có dòng hợp lệ (`len(successfulRecords) > 0`, kể cả OCC no-op) và poison pill đã vào DLQ thì tiếp tục bình thường. |
| **F4** | `batch_buffer_dlq.go:26-60` vứt bỏ `written` & `results` khi gặp lỗi permanent (`!isRetryableDBError`), rồi `batch_buffer_event_date.go:55-59` gọi `evacuateFailedChunkToDLQ(recs, gerr)` cho toàn bộ `recs` → nhân đôi DLQ cho chunk lỗi và DLQ nhầm cho các chunk trước đã commit; `classifyError` thiếu `SQLSTATE 22001`. | Khi `!isRetryableDBError(err)`: (1) `batchUpsert` gắn `StatusFailed` cho các chunk chưa chạy (`records[end:]`) rồi trả đầy đủ `written, results, err`; (2) `batchUpsertWithRetry` bảo toàn `written, results` và trả thẳng `lastErr` không retry; (3) `flushTableGroupByEventDate` chỉ gọi `evacuateFailedChunkToDLQ` cho bản ghi `StatusFailed` (giữ nguyên `StatusPersisted` & `StatusDLQ`, bắn trigger transmute cho bản ghi đã persist). Thêm `SQLSTATE 22001 -> "value_too_long"` vào `classifyError`. |
| **F5** | PostgreSQL `SQLSTATE 22001` không in tên cột, `ColumnInfo` thiếu `MaxLength` → không biết cột nào vượt 25 ký tự. | Lưu `MaxLength int` trong `ColumnInfo` (`loadSchemaInSchema`), bổ sung `batch_buffer_diag.go` (`diagnoseValueTooLong`) chỉ chạy trên nhánh lỗi `22001`: so `utf8.RuneCountInString` với `MaxLength` (bao gồm cả `_source`, `_hash`, `effectivePK` và `MappedData`) để gắn `table="schema"."table" offending_cols=[col(actual=64, max=25)]` (không in giá trị thô) vào lỗi & DLQ. |

---

## 3. Code Demo

### 3.1. `centralized-data-service/internal/service/shadow/schema_adapter.go` (F1a + F5a)
```go
// ColumnInfo (L32-37): bổ sung MaxLength từ information_schema.columns.character_maximum_length
type ColumnInfo struct {
	Name       string
	DataType   string
	IsNullable bool
	MaxLength  int // > 0 với character varying(N) / character(N); 0 = không giới hạn
}

// loadSchemaInSchema (L106-135)
func (sa *SchemaAdapter) loadSchemaInSchema(schemaName, tableName string) *TableSchema {
	var rows []struct {
		ColumnName string
		DataType   string
		IsNullable string
		MaxLength  int `gorm:"column:character_maximum_length"`
	}
	sa.db.Raw(`SELECT column_name, data_type, is_nullable,
               COALESCE(character_maximum_length, 0) AS character_maximum_length
        FROM information_schema.columns
        WHERE table_name = ? AND table_schema = ?
        ORDER BY ordinal_position`, tableName, schemaName).Scan(&rows)

	if len(rows) == 0 {
		return nil
	}

	schema := &TableSchema{
		Columns: make(map[string]ColumnInfo, len(rows)),
	}
	for _, r := range rows {
		schema.Columns[r.ColumnName] = ColumnInfo{
			Name:       r.ColumnName,
			DataType:   r.DataType,
			IsNullable: r.IsNullable == "YES",
			MaxLength:  r.MaxLength,
		}
	}
	return schema
}

// ListColumnsWithType (L1121-1152): bảo toàn (N) cho character varying(N) và character(N)
func (sa *SchemaAdapter) ListColumnsWithType(ctx context.Context, schemaName, tableName string) map[string]string {
	if strings.TrimSpace(schemaName) == "" {
		schemaName = "public"
	}
	out := make(map[string]string)
	type row struct {
		ColumnName string `gorm:"column:column_name"`
		DataType   string `gorm:"column:data_type"`
		UdtName    string `gorm:"column:udt_name"`
		CharMaxLen int    `gorm:"column:character_maximum_length"`
	}
	var rows []row
	sa.db.WithContext(ctx).Raw(
		`SELECT column_name, data_type, udt_name, COALESCE(character_maximum_length, 0) AS character_maximum_length
		   FROM information_schema.columns
		  WHERE table_schema = ? AND table_name = ?`,
		schemaName,
		tableName,
	).Scan(&rows)
	for _, r := range rows {
		dt := strings.ToLower(strings.TrimSpace(r.DataType))
		switch {
		case dt == "array" || dt == "user-defined":
			dt = strings.ToLower(strings.TrimSpace(r.UdtName))
		case (dt == "character varying" || dt == "character") && r.CharMaxLen > 0:
			dt = fmt.Sprintf("%s(%d)", dt, r.CharMaxLen)
		}
		out[strings.ToLower(strings.TrimSpace(r.ColumnName))] = dt
	}
	return out
}
```

### 3.2. `centralized-data-service/internal/handler/shadow/schema_ddl_handler_utils.go` (F1b)
```go
func normalizePGType(t string) string {
	t = strings.ToLower(strings.TrimSpace(t))
	// Giữ nguyên độ dài (N) cho VARCHAR(N) / CHARACTER VARYING(N) / CHAR(N) / CHARACTER(N)
	// để Sync Shadow DDL phát hiện đúng drift khi nới rộng (vd VARCHAR(25) -> VARCHAR(255) hoặc VARCHAR).
	for _, prefix := range []struct{ raw, canon string }{
		{"varchar(", "character varying("},
		{"character varying(", "character varying("},
		{"char(", "character("},
		{"character(", "character("},
	} {
		if strings.HasPrefix(t, prefix.raw) {
			if idx := strings.Index(t, ")"); idx > len(prefix.raw) {
				return prefix.canon + strings.TrimSpace(t[len(prefix.raw):idx]) + ")"
			}
		}
	}
	if i := strings.IndexAny(t, "( "); i > 0 {
		head := t[:i]
		switch head {
		case "timestamp", "time", "character", "double":
		default:
			t = head
		}
	}
	switch t {
	case "int8", "bigserial":
		return "bigint"
	case "int4", "serial":
		return "integer"
	case "int2":
		return "smallint"
	case "bool":
		return "boolean"
	case "float4":
		return "real"
	case "float8":
		return "double precision"
	case "timestamptz":
		return "timestamp with time zone"
	case "timestamp":
		return "timestamp without time zone"
	case "varchar":
		return "character varying"
	case "char":
		return "character"
	}
	return t
}
```

### 3.3. `cdc-cms-service/internal/infra/persistence/shadow/shadow_schema_reader_gorm.go` & `cdc-cms-web/src/pages/MappingFieldsPage.tsx` (F1c)
```go
// shadow_schema_reader_gorm.go
func normalizePostgresTypeWithLen(dataType, udtName string, charMaxLen int) string {
	base := normalizePostgresType(dataType, udtName)
	if charMaxLen > 0 && (base == "VARCHAR" || base == "CHAR") {
		return fmt.Sprintf("%s(%d)", base, charMaxLen)
	}
	return base
}

func (r *shadowSchemaReaderGorm) GetColumnsWithTypes(ctx context.Context, schema, table string) (map[string]string, error) {
	var rows []struct {
		ColumnName string `gorm:"column:column_name"`
		DataType   string `gorm:"column:data_type"`
		UdtName    string `gorm:"column:udt_name"`
		CharMaxLen int    `gorm:"column:character_maximum_length"`
	}
	err := r.db.WithContext(ctx).Raw(`
		SELECT column_name, data_type, udt_name, COALESCE(character_maximum_length, 0) AS character_maximum_length
		FROM information_schema.columns
		WHERE table_schema = ? AND table_name = ?
		ORDER BY ordinal_position`, schema, table).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	m := make(map[string]string, len(rows))
	for _, row := range rows {
		m[strings.ToLower(row.ColumnName)] = normalizePostgresTypeWithLen(row.DataType, row.UdtName, row.CharMaxLen)
	}
	return m, nil
}
```

```ts
// cdc-cms-web/src/pages/MappingFieldsPage.tsx
function normalizeTypeForDriftComparison(t: string): string {
  const upper = (t || '').toUpperCase().trim();
  // Giữ nguyên (N) cho VARCHAR(N) / CHAR(N) để phát hiện drift độ dài (vd VARCHAR(25) vs VARCHAR(255) hoặc VARCHAR)
  const boundedChar = upper.match(/^(VARCHAR|CHAR)\(\s*(\d+)\s*\)$/);
  if (boundedChar) {
    return `${boundedChar[1]}(${boundedChar[2]})`;
  }
  const s = upper.replace(/\(\d+(?:,\s*\d+)?\)/, '').trim();
  // ... giữ nguyên switch array types bên dưới
}
```

### 3.4. `cdc-cms-service/internal/domain/governance/rule.go`, `update_mapping_rule.go`, `mapping_rule_dto.go` (F2)
```go
// cdc-cms-service/internal/domain/governance/rule.go
var reBoundedCharLen = regexp.MustCompile(`(?i)^(?:var)?char\(\s*(\d+)\s*\)$`)

// ValidateMaskingDataType trả về thông điệp lỗi nếu kiểu dữ liệu không đủ chứa giá trị sau mã hóa.
// Trả chuỗi rỗng nếu hợp lệ.
func ValidateMaskingDataType(dataType string, strategy MaskStrategy) string {
	if IsHardDataType(dataType) {
		return "trường mã hoá bắt buộc phải chọn kiểu dữ liệu đích là TEXT hoặc VARCHAR"
	}
	m := reBoundedCharLen.FindStringSubmatch(strings.TrimSpace(dataType))
	if m == nil {
		return ""
	}
	maxLen, err := strconv.Atoi(m[1])
	if err != nil {
		return ""
	}
	minRequired := 64 // hmac: SHA-256 hex = 64 ký tự
	switch strategy {
	case MaskStrategyAESGCM:
		minRequired = 128 // aesv1:<base64(12B nonce + plaintext + 16B tag)>
	case MaskStrategyJSONMask:
		return ""
	}
	if maxLen < minRequired {
		return fmt.Sprintf("kiểu %s quá ngắn cho thuật toán mã hóa %s (cần tối thiểu %d ký tự, khuyến nghị dùng TEXT hoặc VARCHAR không giới hạn)",
			strings.TrimSpace(dataType), string(strategy), minRequired)
	}
	return ""
}
```
- Áp dụng tại `update_mapping_rule.go:149-151`: `if rule.IsSensitiveField { if msg := governance.ValidateMaskingDataType(rule.DataType, rule.MaskStrategy); msg != "" { return nil, errors.New(msg) } }`.
- Áp dụng tại `mapping_rule_dto.go:115-121`: gán `row.MasterTypeDriftWarning = msg` khi `ValidateMaskingDataType` trả về cảnh báo.

### 3.5. `centralized-data-service/internal/handler/shadow/batch_buffer_diag.go` (File mới — F5b)
```go
package shadow

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"unicode/utf8"

	"centralized-data-service/internal/model/shadow"
	serviceshadow "centralized-data-service/internal/service/shadow"

	"github.com/jackc/pgx/v5/pgconn"
)

func isValueTooLongError(err error) bool {
	if err == nil {
		return false
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "22001" {
		return true
	}
	return strings.Contains(err.Error(), "SQLSTATE 22001")
}

// diagnoseValueTooLong đối chiếu độ dài rune của bản ghi với ColumnInfo.MaxLength
// để chỉ ra chính xác bảng và cột vượt giới hạn VARCHAR(N)/CHAR(N) mà không in giá trị thô (PII-safe).
func diagnoseValueTooLong(
	schemaAdapter *serviceshadow.SchemaAdapter,
	schema *serviceshadow.TableSchema,
	schemaName, tableName, effectivePK string,
	records []*shadow.UpsertRecord,
) string {
	if schema == nil || len(records) == 0 {
		return ""
	}
	type overflow struct {
		col    string
		actual int
		maxLen int
	}
	best := make(map[string]overflow)
	recordOverflow := func(col string, actual, maxLen int) {
		if maxLen <= 0 || actual <= maxLen {
			return
		}
		if cur, ok := best[col]; !ok || actual > cur.actual {
			best[col] = overflow{col: col, actual: actual, maxLen: maxLen}
		}
	}
	checkVal := func(col string, val interface{}) {
		info, ok := schema.Columns[col]
		if !ok || info.MaxLength <= 0 || val == nil {
			return
		}
		coerced := val
		if schemaAdapter != nil {
			coerced = schemaAdapter.CoerceValue(schema, col, val)
		}
		if coerced == nil {
			return
		}
		s, ok := coerced.(string)
		if !ok {
			s = fmt.Sprintf("%v", coerced)
		}
		recordOverflow(col, utf8.RuneCountInString(s), info.MaxLength)
	}

	for _, r := range records {
		if r == nil {
			continue
		}
		checkVal(effectivePK, r.PrimaryKeyValue)
		checkVal("_source", r.Source)
		checkVal("_hash", r.Hash)
		for col, val := range r.MappedData {
			if !serviceshadow.ShouldIncludeDataColumn(schema, col, effectivePK) {
				continue
			}
			checkVal(col, val)
		}
	}
	if len(best) == 0 {
		return fmt.Sprintf("table=%s.%s", schemaName, tableName)
	}
	cols := make([]string, 0, len(best))
	for k := range best {
		cols = append(cols, k)
	}
	sort.Strings(cols)
	parts := make([]string, 0, len(cols))
	for _, c := range cols {
		ov := best[c]
		parts = append(parts, fmt.Sprintf("%s(actual=%d,max=%d)", ov.col, ov.actual, ov.maxLen))
	}
	return fmt.Sprintf("table=%s.%s offending_cols=[%s]", schemaName, tableName, strings.Join(parts, ", "))
}
```

### 3.6. `batch_buffer.go`, `batch_buffer_dlq.go`, `batch_buffer_event_date.go`, `batch_buffer_utils.go` (F3 + F4 + F5b)
```go
// batch_buffer.go (L632-725 — rút gọn phần thay đổi chính)
if txErr != nil {
	chunkWritten = 0
	var successfulRecords []*shadow.UpsertRecord
	var failedCount int
	var sampleFailed []*shadow.UpsertRecord

	for idx, r := range chunk {
		// ... (nhánh IsDelete giữ nguyên, thêm failedCount++ khi non-retryable error)
		// Nhánh upsert:
		if res.Error != nil {
			errForLog := res.Error
			if isValueTooLongError(res.Error) {
				if diag := diagnoseValueTooLong(schemaAdapter, schema, schemaName, tableName, effectivePK, []*shadow.UpsertRecord{r}); diag != "" {
					errForLog = fmt.Errorf("%s: %w", diag, res.Error)
				}
			}
			bb.logger.Error("upsert failed",
				zap.String("schema", bb.recordSchema(r)),
				zap.String("table", tableName),
				zap.String("pk", r.PrimaryKeyValue),
				zap.Error(errForLog),
			)
			if isRetryableDBError(res.Error) {
				// ... giữ nguyên logic retryable abort
			}
			failedCount++
			sampleFailed = append(sampleFailed, r)
			dlqErr := bb.writeFailedSyncLog(tableName, r, errForLog)
			metrics.SyncFailed.WithLabelValues(tableName, "upsert", r.Source).Inc()
			if dlqErr != nil {
				results = append(results, RecordExecutionResult{Record: r, Status: StatusFailed, Err: dlqErr})
			} else {
				results = append(results, RecordExecutionResult{Record: r, Status: StatusDLQ, Err: errForLog})
			}
		} else {
			chunkWritten += res.RowsAffected
			metrics.SyncSuccess.WithLabelValues(tableName, "upsert", r.Source).Inc()
			successfulRecords = append(successfulRecords, r)
			results = append(results, RecordExecutionResult{Record: r, Status: StatusPersisted})
		}
	}

	if len(successfulRecords) > 0 && (bb.natsConn != nil || bb.js != nil) {
		bb.publishTransmuteTrigger(ctx, schemaName, tableName, successfulRecords)
	}
	// F3: Chỉ escalate khi 0 bản ghi thành công (toàn bộ chunk lỗi).
	// Không escalate giả khi các bản ghi hợp lệ bị OCC no-op (RowsAffected == 0) + poison pill đã vào DLQ.
	if len(successfulRecords) == 0 && failedCount > 0 {
		escalateErr := fmt.Errorf("batch upsert chunk failed: %w (fallback persisted 0 rows)", txErr)
		if isValueTooLongError(txErr) {
			if diag := diagnoseValueTooLong(schemaAdapter, schema, schemaName, tableName, effectivePK, sampleFailed); diag != "" {
				escalateErr = fmt.Errorf("batch upsert chunk failed (%s): %w (fallback persisted 0 rows)", diag, txErr)
			}
		}
		// F4: Đánh dấu StatusFailed cho các chunk phía sau chưa chạy để caller chỉ evacuate phần chưa vào DLQ.
		for remIdx := end; remIdx < len(records); remIdx++ {
			results = append(results, RecordExecutionResult{Record: records[remIdx], Status: StatusFailed, Err: escalateErr})
		}
		written += int(chunkWritten)
		return written, results, escalateErr
	}
}
```

```go
// batch_buffer_dlq.go (L22-60) — bảo toàn written & results với lỗi permanent (không retry)
func (bb *BatchBuffer) batchUpsertWithRetry(ctx context.Context, records []*shadow.UpsertRecord) (int, []RecordExecutionResult, error) {
	const maxAttempts = 3
	var lastErr error

	for attempt := 1; attempt <= maxAttempts; attempt++ {
		written, results, err := bb.batchUpsert(ctx, records)
		if err == nil {
			return written, results, nil
		}
		lastErr = err

		if !isRetryableDBError(err) {
			// Lỗi permanent (vd SQLSTATE 22001/22P02): bảo toàn written + results chi tiết từng bản ghi
			// để không ghi trùng DLQ cho các bản ghi đã vào failed_sync_logs và không DLQ nhầm chunk đã commit.
			if len(results) > 0 {
				return written, results, err
			}
			break
		}
		// ... giữ nguyên retry backoff cho lỗi transient (53200/40P01/08xxx)
	}

	failedResults := make([]RecordExecutionResult, len(records))
	for i, r := range records {
		failedResults[i] = RecordExecutionResult{
			Record: r,
			Status: StatusFailed,
			Err:    lastErr,
		}
	}
	return 0, failedResults, fmt.Errorf("in-place retry exhausted: %w", lastErr)
}
```

```go
// batch_buffer_event_date.go (L54-71) — chỉ evacuate bản ghi StatusFailed (chưa Persist và chưa vào DLQ)
groupWritten, groupResults, gerr := bb.batchUpsertWithRetry(ctx, recs)
if gerr != nil {
	observability.Ctx(ctx, bb.logger).Error("batch upsert failed, evacuating remaining failed records to DLQ",
		zap.String("group", gk), zap.Error(gerr))
	if len(groupResults) == 0 {
		allResults = append(allResults, bb.evacuateFailedChunkToDLQ(recs, gerr)...)
	} else {
		var toEvacuate []*shadow.UpsertRecord
		var persisted []*shadow.UpsertRecord
		for _, res := range groupResults {
			if res.Status == StatusFailed {
				toEvacuate = append(toEvacuate, res.Record)
			} else {
				allResults = append(allResults, res)
				if res.Status == StatusPersisted && res.Record != nil {
					persisted = append(persisted, res.Record)
				}
			}
		}
		if len(toEvacuate) > 0 {
			allResults = append(allResults, bb.evacuateFailedChunkToDLQ(toEvacuate, gerr)...)
		}
		if len(persisted) > 0 && (bb.natsConn != nil || bb.js != nil) && (!bb.isSnapshotBuffer || groupWritten > 0) {
			bb.publishTransmuteTrigger(ctx, persisted[0].SchemaName, persisted[0].TableName, persisted)
		}
		written += groupWritten
	}
	if firstErr == nil {
		firstErr = gerr
	}
	continue
}
```

```go
// batch_buffer_utils.go (L94-110) — bổ sung phân loại SQLSTATE 22001
case strings.Contains(msg, "SQLSTATE 22001"): // string data right truncation
	return "value_too_long"
```

## 4. Kế hoạch Kiểm chứng sau `APPROVE` (S4/S5)
1. **Unit tests:**
   - `centralized-data-service/internal/handler/shadow/schema_ddl_handler_type_guard_test.go`: kiểm tra `normalizePGType` phân biệt `VARCHAR(25)` vs `VARCHAR(255)` vs `VARCHAR` vs `character varying(25)`.
   - `centralized-data-service/internal/handler/shadow/batch_buffer_22001_test.go`: test thật trên PostgreSQL (`gpay-postgres-shadow` với bảng tạm có cột `VARCHAR(25)`) kiểm chứng Red→Green:
     - (a) 2 dòng OCC no-op (`RowsAffected == 0`) + 1 poison pill `22001` → không trả lỗi `(fallback persisted 0 rows)`, 1 bản ghi vào DLQ với `error_type = "value_too_long"` và thông điệp chứa tên bảng + cột `actual>25,max=25` (không chứa giá trị thô).
     - (b) Toàn bộ chunk lỗi `22001` → trả lỗi có tên bảng + cột `offending_cols=[col(actual=...,max=25)]`, và số dòng DLQ tạo ra đúng bằng `1x` (không double-DLQ).
     - (c) Batch 2 chunk (chunk 1 commit, chunk 2 lỗi 100% `22001`) → chunk 1 giữ `StatusPersisted` (không bị DLQ nhầm), chunk 2 chỉ ghi DLQ 1 lần.
   - `cdc-cms-service`: unit test `ValidateMaskingDataType` (`VARCHAR(25)` + `hmac`/`aes_gcm` bị chặn; `TEXT`, `VARCHAR`, `VARCHAR(64)` + `hmac`, `VARCHAR(255)` + `aes_gcm` pass) và `normalizePostgresTypeWithLen`.
2. **Checks & Build (`evidence_run.py`):**
   - `centralized-data-service`: `go build ./...`, `go vet ./...`, `go test ./... -count=1`
   - `cdc-cms-service`: `go build ./...`, `go vet ./...`, `go test ./... -count=1`
   - `cdc-cms-web`: `npx tsc -b`, `npx vite build`
