# 09. Solution Design — Vá lỗi Mất Key Object 1-Key Khi Đồng Bộ MongoDB (JSONB/Object) → Shadow (TEXT)

> **Chế độ:** `PROPOSE-ONLY` (Brain / Architect — chưa sửa bất kỳ file source code nào, chờ User `APPROVE`).
> **Workspace:** `fix-mongo-jsonb-to-shadow-text-key-loss-2026-11-26` | **Suffix:** `avro_unwrap_key_loss` | **Tier:** `T2`

---

## 1. Tóm tắt Nguyên nhân Gốc rễ & Phản biện Sự thật (S2 + DG0)

### 1.1. Nguyên nhân thật trong code làm mất key của object 1-key (`F1` + `F2`)
1. **`F1` — `unwrapAvroUnion` / `unwrapAvroUnionMap` lột nhầm mọi map 1-key không bắt đầu bằng `$`:**
   - `centralized-data-service/internal/handler/shadow/avro_helper.go:67-91`
   - `centralized-data-service/internal/handler/shadow/kafka_consumer.go:578-644`
   - `centralized-data-service/internal/sinkworker/utils.go:18-33` (cùng unit test `test/internal/sinkworker/sinkworker_test.go:209-229` từng phải nhét `"dummy": "val"` để né bug này)
   - `centralized-data-service/pkgs/kafka/avro.go:119-129`
   - **Cơ chế:** Khi gặp `deviceInfo: {"name": "samsung s23"}`, `unwrapAvroUnion` thấy `len(m) == 1` và key `"name"` không bắt đầu bằng `"$"` nên nhận nhầm đây là Avro union wrapper (`{"string": "..."}`) và trả thẳng `"samsung s23"` — **xóa sạch key `"name"` ở cả `_raw_data` lẫn cột Shadow**.
   - **Điểm kích hoạt tại `kafka_consumer.go:578-644`:**
     - `processMessage` không giữ cờ `isAvro`, nên gọi `unwrapAvroUnion` vô điều kiện ngay cả với message **JSON thuần** (`value[0] != 0`), và gọi `unwrapAvroUnionMap(v)` mỗi khi `afterRaw` / `beforeRaw` là `map[string]interface{}` (nhánh object/struct thay vì JSON string).
     - Ngoài ra, trước commit `81917f2` (2026-09-30), `kafka_consumer.go` còn gọi `unwrapAvroUnionMap(afterData)` trên **cả nhánh `case string:`** (mọi bản ghi Debezium MongoDB chuẩn).
2. **`F2` — Lỗ hổng phòng thủ tại tầng Shadow Mapping & Coercion (`DynamicMapper` + `SchemaAdapter`):**
   - `centralized-data-service/internal/service/shadow/dynamic_mapper.go:369-390`: `unwrapMongoTypes(val)` kiểm tra `$oid`, `$numberInt`, `$numberLong`, `$numberDouble`, `$numberDecimal`, `$date` **không kiểm tra `len(m) == 1`** ⇒ object nghiệp vụ nhiều key vô tình có key `$...` sẽ bị xóa sạch các key còn lại.
   - `centralized-data-service/internal/service/shadow/dynamic_mapper.go:255-263` và `internal/service/shadow/schema_adapter_coerce.go:31-43`: nhánh `TEXT`/`VARCHAR` chỉ `json.Marshal` cho `map[string]interface{}` và `[]interface{}`; các kiểu composite khác (`[]map[string]interface{}`, `bson.M`, `bson.D`, `bson.A`) vẫn rơi xuống `fmt.Sprintf("%v", val)` tạo chuỗi `map[...]`.

### 1.2. Đối chiếu Sự thật trên Code hiện tại & Local DB (Chống suy diễn — L011 / DG0)
- **Không có đoạn code nào cắt `"samsung s23"` → `"samsung"`:** Toàn bộ 3 repo không có logic cắt chuỗi theo khoảng trắng trên cột `TEXT`.
- **Luồng `convertType` / `CoerceValue` hiện tại (từ commit `e82ed6e`, 2026-11-17) KHÔNG làm mất key:**
  - `dynamic_mapper.go:255-263` và `schema_adapter_coerce.go:31-43` đã `json.Marshal` `map[string]interface{}` sang `{"name":"samsung s23"}`.
  - Xác minh trực tiếp trên local DB `shadow_traitestpbs.payment_bills` (cột `"deviceInfo"` kiểu `text`, nguồn MongoDB `payment-bill-service.payment-bills`):
    - **404/404 dòng object** từ `snapshot:v2` (VD `_source_id = 2107`) đều giữ nguyên `"deviceInfo" = '{"name":"samsung s23"}'` khớp `_raw_data->'deviceInfo' = '{"name": "samsung s23"}'`.
    - Nguồn MongoDB `payment-bills` vốn có dữ liệu `deviceInfo` **đa hình**: có sẵn 8.347 dòng chuỗi `"samsung s23"`, 5 dòng chuỗi `"samsung"` (`_source_id = 5187..5192`), 1.018 dòng `"autotest"` bên cạnh 404 dòng object.
    - Bảng cũ `shadow_devpaymentbillservice.payment_bills` (snapshot ngày 2026-11-12, trước commit `e82ed6e`) còn 18 dòng `"deviceInfo" = 'map[name:samsung s23]'` (sai format Go map nhưng cũng không mất key `"name"`).
- **Khả năng khác về cấu hình rule (`F3` — không phải bug `CoerceValue`):** `scan_service.go:615-631` (`flattenJSONWithTypes`) trải phẳng nested object thành path dấu chấm `deviceInfo.name`. Nếu `mapping_rule_v2.source_field = 'deviceInfo.name'` được map vào `target_column = 'deviceInfo'`, thì `dynamic_mapper.go:108-114,428-444` (`getNestedField`) sẽ cố ý lấy riêng value `"samsung s23"`.

---

## 2. Giải pháp Tối ưu Duy nhất (Ánh xạ 1-1 theo `F1`–`F3`)

### Kiến trúc thống nhất (Single Source of Truth, Minimal Impact, Zero God-File Growth)
1. **Tập trung hóa chuẩn hóa Avro Union vào 1 nguồn duy nhất tại `pkgs/kafka/avro.go` (`UnwrapAvroUnion` + `isAvroUnionEntry`):**
   - Chỉ unwrap `map[string]interface{}{k: val}` khi `len(m) == 1` **VÀ** `isAvroUnionEntry(k, val) == true`:
     - `k` là 1 trong 10 tên kiểu Avro chuẩn (`"null"`, `"boolean"`, `"int"`, `"long"`, `"float"`, `"double"`, `"bytes"`, `"string"`, `"array"`, `"map"`) **khớp kiểu runtime Go của `val`**, **HOẶC**
     - `k` là tên kiểu Avro có namespace / logical type hợp lệ (chứa dấu `.`, không bắt đầu bằng `$`, mỗi đoạn khớp `[A-Za-z_][A-Za-z0-9_-]*` — VD: `io.debezium.connector.postgresql.Source`, `cdc_goopay.orders.Value`, `long.timestamp-millis`, `bytes.decimal`).
   - Mọi business object 1-key như `{"name": "samsung s23"}`, `{"snapshot": "true"}`, `{"$oid": "..."}` đều trả về `false` ⇒ **GIỮ NGUYÊN 100% KEY**.
2. **Gắn cờ `isAvro` tại `internal/handler/shadow/kafka_consumer.go:578-644` và `internal/sinkworker/worker.go`:**
   - Trong `kafka_consumer.go`: chỉ gọi `unwrapAvroUnion` / `unwrapAvroUnionMap` khi `isAvro == true` (`len(value) > 5 && value[0] == 0`). Với message JSON thuần (`!isAvro`), tuyệt đối không chạy bất kỳ hàm unwrap Avro nào lên `event`, `after`, `before`, `source`!
   - Cả `internal/handler/shadow/avro_helper.go:67-91` và `internal/sinkworker/utils.go:18-33` ủy quyền trực tiếp về `kafkapkg.UnwrapAvroUnion(v)` → xóa bỏ hoàn toàn 3 bản sao lệch nhau.
3. **Siết guard `len(m) == 1` tại `DynamicMapper.unwrapMongoTypes` (`dynamic_mapper.go:369-374`) và đồng bộ `marshalCompositeToText` cho `TEXT`/`VARCHAR` (`dynamic_mapper.go:255-263` + `schema_adapter_coerce.go:31-43`):**
   - `unwrapMongoTypes` yêu cầu `len(m) == 1`, đảm bảo object nhiều key không bao giờ bị xóa key.
   - `marshalCompositeToText` serialize đầy đủ `map[string]interface{}`, `[]interface{}`, `[]map[string]interface{}`, `bson.M`, `bson.A`, `bson.D` thành JSON string chuẩn khi ghi vào cột Shadow `TEXT`/`VARCHAR`.
4. **Ràng buộc Kỹ thuật (S0 Technical Constraints):**
   - Tuân thủ `INV-1`: giữ nguyên chữ ký public của `UnwrapAvroUnion`, `UnwrapAvroUnionForTest`, `UnwrapAvroUnionMapForTest`, `DynamicMapper.MapData`, `SchemaAdapter.CoerceValue`.
   - Tuân thủ `god_file_loc: 600`: chỉ sửa ~15 dòng trong `kafka_consumer.go` (957 dòng), đặt logic nhận diện Avro union vào `pkgs/kafka/avro.go` (129 dòng).
   - Không động vào các file trong `forbidden_ifelse_files` (`.agent-project.json`).

---

## 3. Code Demo (Chi tiết Từng File)

### 3.1. `centralized-data-service/pkgs/kafka/avro.go` (Single Source of Truth cho Avro Union Unwrap)
```go
// UnwrapAvroUnion extracts the inner value from a goavro union map.
// goavro represents Avro union ["null", T] as nil or map[string]interface{}{"<avroType>": val}.
// Plain business objects with 1 key (e.g. {"name": "samsung s23"}) and MongoDB Extended JSON
// wrappers (e.g. {"$oid": "..."}) are NEVER unwrapped.
func UnwrapAvroUnion(v interface{}) interface{} {
	if v == nil {
		return nil
	}
	m, ok := v.(map[string]interface{})
	if !ok || len(m) != 1 {
		return v
	}
	for k, val := range m {
		if isAvroUnionEntry(k, val) {
			return val
		}
		return v
	}
	return v
}

func isAvroUnionEntry(key string, val interface{}) bool {
	if key == "" || strings.HasPrefix(key, "$") {
		return false
	}
	switch key {
	case "null":
		return val == nil
	case "boolean":
		_, ok := val.(bool)
		return ok
	case "int":
		switch val.(type) {
		case int32, int, int64, float64, json.Number:
			return true
		}
		return false
	case "long":
		switch val.(type) {
		case int64, int, int32, float64, json.Number:
			return true
		}
		return false
	case "float":
		switch val.(type) {
		case float32, float64, json.Number:
			return true
		}
		return false
	case "double":
		switch val.(type) {
		case float64, float32, json.Number:
			return true
		}
		return false
	case "bytes":
		switch val.(type) {
		case []byte, string:
			return true
		}
		return false
	case "string":
		_, ok := val.(string)
		return ok
	case "array":
		_, ok := val.([]interface{})
		return ok
	case "map":
		_, ok := val.(map[string]interface{})
		return ok
	}
	return isQualifiedAvroTypeName(key)
}

// isQualifiedAvroTypeName matches namespaced Avro named types and goavro logical
// union keys (e.g. "io.debezium.connector.postgresql.Source", "long.timestamp-millis").
func isQualifiedAvroTypeName(key string) bool {
	if !strings.Contains(key, ".") || strings.HasPrefix(key, ".") || strings.HasSuffix(key, ".") {
		return false
	}
	for _, seg := range strings.Split(key, ".") {
		if len(seg) == 0 {
			return false
		}
		for i := 0; i < len(seg); i++ {
			c := seg[i]
			isAlpha := (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_'
			isDigit := c >= '0' && c <= '9'
			if i == 0 && !isAlpha {
				return false
			}
			if i > 0 && !isAlpha && !isDigit && c != '-' {
				return false
			}
		}
	}
	return true
}
```

### 3.2. `centralized-data-service/internal/handler/shadow/avro_helper.go` & `kafka_consumer.go`
```go
// internal/handler/shadow/avro_helper.go
import kafkapkg "centralized-data-service/pkgs/kafka"

// unwrapAvroUnion delegates to the single type-safe Avro union unwrapper in pkgs/kafka.
func unwrapAvroUnion(v interface{}) interface{} {
	return kafkapkg.UnwrapAvroUnion(v)
}

// unwrapAvroUnionMap applies unwrapAvroUnion to every top-level value in an Avro record map.
func unwrapAvroUnionMap(m map[string]interface{}) map[string]interface{} {
	out := make(map[string]interface{}, len(m))
	for k, v := range m {
		out[k] = unwrapAvroUnion(v)
	}
	return out
}
```

```go
// internal/handler/shadow/kafka_consumer.go (lines 578-644)
	isAvro := false
	var event map[string]interface{}
	if len(value) > 5 && value[0] == 0 {
		isAvro = true
		// ... decode Confluent Avro binary ...
	} else {
		if err := json.Unmarshal(value, &event); err != nil {
			return 0, fmt.Errorf("parse kafka message as JSON: %w", err)
		}
	}

	op := event["op"]
	afterRaw := event["after"]
	beforeRaw := event["before"]
	sourceRaw := event["source"]
	if isAvro {
		op = unwrapAvroUnion(op)
		afterRaw = unwrapAvroUnion(afterRaw)
		beforeRaw = unwrapAvroUnion(beforeRaw)
		sourceRaw = unwrapAvroUnion(sourceRaw)
	}

	var afterData, beforeData map[string]interface{}
	var opStr string
	var sourceTsMs int64

	if afterRaw == nil && op == nil {
		// Flat record (e.g. SFTP JSON/Avro phẳng)
		afterData = event
		opStr = "c"
		sourceTsMs = 0
	} else {
		// Debezium envelope
		switch v := afterRaw.(type) {
		case map[string]interface{}:
			if isAvro {
				afterData = unwrapAvroUnionMap(v)
			} else {
				afterData = v
			}
		case string:
			if canonicalBytes, err := toCanonicalMongoExtJSON(v); err == nil {
				json.Unmarshal(canonicalBytes, &afterData)
			} else {
				json.Unmarshal([]byte(v), &afterData)
			}
		}

		switch v := beforeRaw.(type) {
		case map[string]interface{}:
			if isAvro {
				beforeData = unwrapAvroUnionMap(v)
			} else {
				beforeData = v
			}
		case string:
			if canonicalBytes, err := toCanonicalMongoExtJSON(v); err == nil {
				json.Unmarshal(canonicalBytes, &beforeData)
			} else {
				json.Unmarshal([]byte(v), &beforeData)
			}
		}

		sourceTsMs = extractSourceTsMs(sourceRaw)
		opStr = fmt.Sprintf("%v", op)
	}
```

### 3.3. `centralized-data-service/internal/sinkworker/utils.go`
```go
import kafkapkg "centralized-data-service/pkgs/kafka"

func unwrapAvroUnion(v any) any {
	return kafkapkg.UnwrapAvroUnion(v)
}
```

### 3.4. `centralized-data-service/internal/service/shadow/dynamic_mapper.go` & `schema_adapter_coerce.go`
```go
// internal/service/shadow/schema_adapter_coerce.go
func marshalCompositeToText(val interface{}) (string, bool) {
	switch v := val.(type) {
	case map[string]interface{}, []interface{}, []map[string]interface{}:
		if b, err := json.Marshal(v); err == nil {
			return string(b), true
		}
	case bson.M, bson.A, bson.D:
		if b, err := json.Marshal(normalizeBSONForJSON(v)); err == nil {
			return string(b), true
		}
	}
	return "", false
}

func normalizeBSONForJSON(v interface{}) interface{} {
	switch x := v.(type) {
	case bson.D:
		out := make(map[string]interface{}, len(x))
		for _, elem := range x {
			out[elem.Key] = normalizeBSONForJSON(elem.Value)
		}
		return out
	case bson.M:
		out := make(map[string]interface{}, len(x))
		for k, item := range x {
			out[k] = normalizeBSONForJSON(item)
		}
		return out
	case bson.A:
		out := make([]interface{}, len(x))
		for i, item := range x {
			out[i] = normalizeBSONForJSON(item)
		}
		return out
	default:
		return v
	}
}
```
```go
// internal/service/shadow/schema_adapter_coerce.go (CoerceValue lines 31-43)
	if colType == "character varying" || colType == "text" || colType == "varchar" {
		if _, isStr := val.(string); isStr {
			// pass through
		} else if jsonText, ok := marshalCompositeToText(val); ok {
			return jsonText
		} else {
			return fmt.Sprintf("%v", val)
		}
	}
```
```go
// internal/service/shadow/dynamic_mapper.go (convertType lines 255-264)
	default: // TEXT, VARCHAR, etc.
		if jsonText, ok := marshalCompositeToText(val); ok {
			return jsonText, nil
		}
		return fmt.Sprintf("%v", val), nil
```
```go
// internal/service/shadow/dynamic_mapper.go (unwrapMongoTypes lines 369-374)
func unwrapMongoTypes(val interface{}) interface{} {
	m, ok := val.(map[string]interface{})
	if !ok || len(m) != 1 {
		return val
	}
```

---

## 4. Câu lệnh SQL Chẩn đoán Read-Only (Để Anh Kiểm tra Nhanh Trên Môi trường Thực tế)
Nếu trên môi trường staging/dev/prod anh vẫn đang thấy dòng bị mất key ở cột Shadow, chạy 2 câu SQL read-only sau để định vị ngay trong 5 giây là do `F1` (worker/unwrap), `F3` (`mapping_rule_v2.source_field`), hay dữ liệu gốc:

```sql
-- 1) So sánh cột Shadow "deviceInfo" với _raw_data->'deviceInfo' và _source
SELECT _source_id, _source, _synced_at,
       "deviceInfo" AS shadow_col,
       jsonb_typeof(_raw_data->'deviceInfo') AS raw_type,
       _raw_data->'deviceInfo' AS raw_val
FROM <shadow_schema>.<shadow_table>
WHERE "deviceInfo" ILIKE '%samsung%'
   OR (_raw_data->'deviceInfo')::text ILIKE '%samsung%'
ORDER BY _synced_at DESC
LIMIT 20;

-- 2) Kiểm tra rule mapping trên cdc_dw (xem source_field là 'deviceInfo' hay 'deviceInfo.name')
SELECT sb.shadow_schema, sb.shadow_table, mr.source_field, mr.target_column, mr.data_type
FROM cdc_system.mapping_rule_v2 mr
JOIN cdc_system.shadow_binding sb ON sb.id = mr.shadow_binding_id
WHERE mr.target_column ILIKE '%device%' OR mr.source_field ILIKE '%device%';
```

- Nếu `raw_type = 'string'` trong khi nguồn Mongo là `{"name": "samsung s23"}` → bị `F1` (`unwrapAvroUnionMap` hoặc binary build cũ trước `81917f2`).
- Nếu `raw_type = 'object'` (`{"name": "samsung s23"}`) mà `shadow_col = 'samsung s23'` → kiểm tra câu SQL #2 xem `source_field` có đang bị đặt là `deviceInfo.name` (`F3`) không.
- Nếu `raw_type = 'object'` mà `shadow_col = 'map[name:samsung s23]'` → dòng đó được sync trước commit `e82ed6e` (2026-11-17), chỉ cần chạy Batch Transform `force=true` trên cột `deviceInfo` để trích lại JSON chuẩn từ `_raw_data`.
