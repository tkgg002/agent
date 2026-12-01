# 08. Tasks — Vá lỗi Mất Key Object 1-Key Khi Đồng Bộ MongoDB (JSONB/Object) → Shadow (TEXT)

> **Trạng thái:** `PROPOSE-ONLY` (Chờ `APPROVE` từ User sau `09_tasks_solution_avro_unwrap_key_loss.md` + `DG1/DG2 PASS`).
> **Repo đích:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service`

## Task T1 — Chặn `unwrapAvroUnion` lột nhầm Business Object 1-Key (KafkaConsumer + Avro Helper)
- **Context (`file:line`):**
  - `internal/handler/shadow/avro_helper.go:66-91` (`unwrapAvroUnion`, `unwrapAvroUnionMap`)
  - `internal/handler/shadow/kafka_consumer.go:578-644` (`processMessage`)
- **Mô tả:**
  1. Trong `avro_helper.go`, bổ sung helper `isAvroUnionEntry(key string, val interface{}) bool`: chỉ coi `map[string]interface{}{k: v}` là Avro union wrapper khi `k` là kiểu nguyên thủy/phức hợp Avro chuẩn khớp với runtime Go type của `val` (`boolean`, `int`, `long`, `float`, `double`, `bytes`, `string`, `array`, `map`) HOẶC là tên kiểu Avro có namespace/logical-type chứa dấu `.` hợp lệ (không bắt đầu bằng `$`, không chứa khoảng trắng, không bắt đầu/kết thúc bằng `.`). Tuyệt đối KHÔNG unwrap business object 1-key như `{"name": "samsung s23"}`.
  2. Trong `kafka_consumer.go:578-644`, theo dõi cờ `isAvro := len(value) > 5 && value[0] == 0`. Khi `!isAvro` (JSON thuần từ `JsonConverter`), **không gọi** `unwrapAvroUnion` lên `op`/`after`/`before`/`source` và **không gọi** `unwrapAvroUnionMap` lên `afterRaw`/`beforeRaw` (giữ nguyên map JSON gốc). Chỉ gọi khi `isAvro == true`. Tương tự với `sourceRaw` fields (`db`, `schema`, `table`, `collection`) và `extractSourceTsMs` — giữ tương thích khi `isAvro == true` và an toàn khi JSON thuần.
- **Test / Verification:**
  - `go test ./internal/handler/shadow/... -v -count=1`
  - Thêm test case: JSON event với `after` dạng map chứa `deviceInfo: {"name": "samsung s23"}` bảo toàn nguyên vẹn `{"name": "samsung s23"}`; Avro union `{"string": "val"}`, `{"long": int64(456)}`, `{"io.debezium.connector.postgresql.Source": {...}}` vẫn unwrap đúng; business object 1-key `{"name": "samsung s23"}` và `{"$oid": "..."}` giữ nguyên key; regression test cho `avro_helper_test.go`.
- **Definition of Done:**
  - `unwrapAvroUnion({"name": "samsung s23"})` trả về nguyên map `{"name": "samsung s23"}`.
  - Message JSON với `after` là object không bị chạy qua `unwrapAvroUnionMap`.
  - Toàn bộ unit test trong `internal/handler/shadow` pass.

## Task T2 — Đồng bộ Fix `unwrapAvroUnion` tại `sinkworker` & `pkgs/kafka`
- **Context (`file:line`):**
  - `internal/sinkworker/utils.go:18-33` (`unwrapAvroUnion`), `internal/sinkworker/worker.go:200-237`, `internal/sinkworker/avro_decode.go:30-52`
  - `pkgs/kafka/avro.go:117-129` (`UnwrapAvroUnion`)
- **Mô tả:**
  1. Áp dụng cùng quy tắc `isAvroUnionEntry(k, val)` trong `internal/sinkworker/utils.go:18-33` và `pkgs/kafka/avro.go:119-129` (đồng thời bổ sung guard `!strings.HasPrefix(k, "$")` cho `pkgs/kafka/avro.go`).
  2. Đảm bảo `sinkworker` không cần hack `"dummy": "val"` cho 1-key `source` map và không lột nhầm 1-key document `after` hoặc 1-key field trong `envelope`.
- **Test / Verification:**
  - `go test ./internal/sinkworker/... ./test/internal/sinkworker/... ./pkgs/kafka/... -v -count=1`
  - Thêm test case cho `{"name": "samsung s23"}`, `{"$oid": "..."}`, 1-key `source: {"snapshot": "true"}` (không có `"dummy"`), và Avro union `{"string": "true"}`.
- **Definition of Done:**
  - Cả 3 điểm `unwrapAvroUnion` / `UnwrapAvroUnion` trong repo đồng nhất 100% quy tắc type-safe, pass toàn bộ unit tests.

## Task T3 — Phòng thủ `unwrapMongoTypes` (`len(m) == 1`) & Composite Marshal sang `TEXT`
- **Context (`file:line`):**
  - `internal/service/shadow/dynamic_mapper.go:255-263` (`convertType` nhánh `TEXT`/`VARCHAR`)
  - `internal/service/shadow/dynamic_mapper.go:369-426` (`unwrapMongoTypes`)
  - `internal/service/shadow/schema_adapter_coerce.go:31-43` (`CoerceValue` nhánh `text`/`varchar`)
- **Mô tả:**
  1. Trong `dynamic_mapper.go:369-374`: thêm điều kiện `if !ok || len(m) != 1 { return val }` ngay đầu `unwrapMongoTypes` để không bao giờ xóa mất các key khác nếu 1 object nghiệp vụ nhiều key có chứa `$oid`/`$date`/`$number*`.
  2. Trong `dynamic_mapper.go:255-263` và `schema_adapter_coerce.go:31-43`: dùng helper dùng chung `marshalCompositeToText(val interface{}) (string, bool)` hỗ trợ đầy đủ `map[string]interface{}`, `[]interface{}`, `[]map[string]interface{}`, `bson.M`, `bson.A`, `bson.D` (chuyển sang `json.Marshal` chuẩn thay vì rơi xuống `fmt.Sprintf("%v", val)` thành `map[...]`).
- **Test / Verification:**
  - `go test ./internal/service/shadow/... ./test/internal/service/... -v -count=1`
  - Thêm test case: `deviceInfo: {"name": "samsung s23"}` với rule `TEXT` → `"{\"name\":\"samsung s23\"}"`; multi-key map `{"$date": "2026-01-01", "name": "samsung s23"}` → giữ nguyên cả 2 key không bị `unwrapMongoTypes` xóa `"name"`; `bson.M{"name": "samsung s23"}` → `"{\"name\":\"samsung s23\"}"`.
- **Definition of Done:**
  - Không còn trường hợp nào composite BSON/map/slice bị rơi vào `fmt.Sprintf("%v")` hay bị `unwrapMongoTypes` xóa key khi map sang `TEXT`.

## Task T4 — Build, Vet, Full Regression & Security/QA Gate (Chỉ chạy sau User `APPROVE`)
- **Commands (theo `.agent-project.json`):**
  - `go build ./...`
  - `go vet ./...`
  - `go test ./internal/handler/shadow/... ./internal/service/shadow/... ./internal/sinkworker/... ./test/internal/sinkworker/... ./test/internal/service/... ./pkgs/kafka/... -count=1`
  - Chạy qua `$T/evidence_run.py` lấy biên lai `EV-...`, thực hiện S5 Adversarial Audit + `DG3` (`laya_gate.py run --stage dg3` + `review`) + `audit_report_avro_unwrap_key_loss.md` + `verify_governance.py`.
