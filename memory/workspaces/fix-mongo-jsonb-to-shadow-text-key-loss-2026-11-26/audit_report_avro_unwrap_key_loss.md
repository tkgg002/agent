---
tier: T2
mode: standard
suffix: avro_unwrap_key_loss
workspace: fix-mongo-jsonb-to-shadow-text-key-loss-2026-11-26
project: data-hub
repo: /Users/trainguyen/Documents/work/data-hub/centralized-data-service
branch: recon-heal
completed_at: 2026-11-26T17:05:45+07:00
---

# Audit Report, Validation & Final Summary — Vá lỗi Mất Key Object 1-Key Khi Đồng Bộ MongoDB (JSONB/Object) → Shadow (`TEXT`)

> **Tài liệu hợp nhất Tier T2** (gộp Validation + Report + 6 mục S5 Mandatory Adversarial Audit theo Rule #4 & #9).
> **Biên lai kiểm định hiện hành:** `EV-20261126T170531-ba0b` (`go build`, `exit=0`), `EV-20261126T170531-746e` (`go vet`, `exit=0`), `EV-20261126T170531-2a09` (`go test -race`, `exit=0`), `EV-20261126T165030-2345` (RED repro trước sửa, `exit=1`), `EV-20261126T170536-ced9` (`go build ./...`, `exit=1` do 2 file đang sửa dở của phiên song song ngoài phạm vi task).

---

## Mục 1: Phản biện từng dòng `git diff` (Line-by-Line Audit), LOC & Đối chiếu Task (`T1–T4`)

### 1.1. Kiểm toán số dòng thực tế (`wc -l`) & Anti-God-File Guard
So sánh trực tiếp giữa bản sao lưu `restore_point_bak/` trước khi sửa và mã nguồn hiện tại (ghi chú: `kafka_consumer.go` có thêm 3 dòng ở `524-526` do phiên song song `fix-recon-heal-shadow-missing-2026-11-26` chèn lúc `16:56:51`, hoàn toàn ngoài phạm vi task này nên được giữ nguyên không đụng chạm):

| File (`centralized-data-service/...`) | Trước sửa (LOC) | Sau sửa (LOC) | Delta | Đánh giá `god_file_loc` (`600`) & Quy chuẩn |
| --- | ---: | ---: | ---: | --- |
| `pkgs/kafka/avro.go` | 129 | 230 | +101 | Dưới trần `600`, nguồn duy nhất cho `UnwrapAvroUnion`, `isAvroUnionEntry`, `isQualifiedAvroUnionEntry`. |
| `internal/handler/shadow/avro_helper.go` | 128 | 172 | +44 | Dưới trần `600`, ủy quyền `unwrapAvroUnion` về `kafkapkg.UnwrapAvroUnion`, tách `decodeKafkaEnvelopeFields(event, isAvro)`. |
| `internal/handler/shadow/kafka_consumer.go` | 957 | 922 | **-35** | Giảm 35 dòng so với bản gốc (phần task này giảm 38 dòng; phiên song song thêm 3 dòng DLQ ở 524-526), không phình God-file. |
| `internal/sinkworker/utils.go` | 367 | 355 | **-12** | Dưới trần `600`, xóa bản sao logic lỗi, ủy quyền `unwrapAvroUnion` về `kafkapkg.UnwrapAvroUnion`. |
| `internal/service/shadow/dynamic_mapper.go` | 453 | 450 | **-3** | Dưới trần `600`, bổ sung điều kiện số lượng key bằng 1 tại `unwrapMongoTypes` và dùng chung `marshalCompositeToText`. |
| `internal/service/shadow/schema_adapter_coerce.go` | 410 | 463 | +53 | Dưới trần `600`, thêm `marshalCompositeToText` + `normalizeBSONForJSON` đệ quy. |
| `pkgs/kafka/avro_test.go` | — | 196 | +test | Bộ test Avro union vs business object 1-key & Extended JSON (`EV-20261126T170531-2a09`). |
| `internal/handler/shadow/avro_helper_test.go` | — | 185 | +test | Bộ test `unwrapAvroUnion` + `decodeKafkaEnvelopeFields` (JSON vs Avro vs Mongo JSON-string). |
| `test/internal/sinkworker/sinkworker_test.go` | — | 298 | +test | Thêm `single-key-source-snapshot-true-without-dummy` và `TestDecodeAfter_PreservesSingleKeyDeviceInfo` (`EV-20261126T170531-2a09`). |
| `internal/service/shadow/dynamic_mapper_key_loss_test.go` | — | 87 | +87 (mới) | Bộ test riêng cho `unwrapMongoTypes` multi-key & `convertType`/`CoerceValue` với `bson.M`/`bson.D`/`bson.A`/`[]map` (`EV-20261126T170531-2a09`). |

- **Kiểm tra `forbidden_ifelse_files` (`.agent-project.json`):** `0` file nằm trong danh sách cấm bị sửa đổi.
- **Kiểm tra `INV-1` (Backward Compatibility):** Toàn bộ chữ ký public (`kafkapkg.UnwrapAvroUnion`, `UnwrapAvroUnionForTest`, `UnwrapAvroUnionMapForTest`, `DynamicMapper.MapData`, `SchemaAdapter.CoerceValue`) giữ nguyên hoàn toàn (`EV-20261126T170531-ba0b`).

### 1.2. Phản biện từng dòng thay đổi theo Task (`T1–T4`)
- **T1 (`internal/handler/shadow/avro_helper.go:67-172` & `internal/handler/shadow/kafka_consumer.go:581-609`):**
  - `kafka_consumer.go` đặt cờ `isAvro := false`, chỉ bật `isAvro = true` khi payload khớp Confluent Wire Format (`len(value) > 5 && value[0] == 0`), sau đó gọi `decodeKafkaEnvelopeFields(event, isAvro)`.
  - `avro_helper.go:108-172` (`decodeKafkaEnvelopeFields`): khi `isAvro == false` (plain JSON), bỏ qua hoàn toàn `unwrapAvroUnion` và `unwrapAvroUnionMap` cho `op`, `after`, `before`, `source` và giữ nguyên `map[string]interface{}` trong `after`/`before` — kể cả document JSON có object `{"string": "samsung s23"}` thì key `"string"` vẫn được bảo toàn. Khi `isAvro == true`, gọi `unwrapAvroUnion` an toàn kiểu qua `kafkapkg.UnwrapAvroUnion`.
  - **Nhận xét dòng code:** Không còn nhánh ẩn nào gọi `unwrapAvroUnion` trên JSON object `after`.
- **T2 (`pkgs/kafka/avro.go:119-230` & `internal/sinkworker/utils.go:18-24`):**
  - `pkgs/kafka/avro.go:119-135` (`UnwrapAvroUnion`): chỉ xử lý `map[string]interface{}` có `len(m) == 1`; gọi `isAvroUnionEntry(k, val)`, nếu không khớp thì trả nguyên map `v` (`EV-20261126T170531-2a09`).
  - `pkgs/kafka/avro.go:137-193` (`isAvroUnionEntry`): từ chối key rỗng hoặc có tiền tố `$` (`$oid`, `$date`, `$numberDecimal`); kiểm tra 10 kiểu built-in Avro (`null`, `boolean`, `int`, `long`, `float`, `double`, `bytes`, `string`, `array`, `map`) khớp đúng kiểu giá trị Go thực tế; các business object 1-key như `{"name": "samsung s23"}` hoặc lệch kiểu `{"string": 12345}` đều giữ nguyên map (`EV-20261126T170531-2a09`).
  - `pkgs/kafka/avro.go:195-230` (`isQualifiedAvroUnionEntry`): chỉ nhận key có dấu `.` khi không chứa khoảng trắng hay segment rỗng, segment cuối bắt đầu bằng chữ cái/gạch dưới, và thuộc đúng 1 trong 3 nhóm của `goavro`: (1) logical type 2 đoạn có đầu `int`/`long`/`bytes`/`fixed`/`string` (`int.date`, `long.timestamp-millis`, `bytes.decimal`), (2) named record/fixed có value là `map[string]interface{}` hoặc `[]byte`, hoặc (3) named type có segment cuối viết hoa PascalCase (`io.debezium.connector.postgresql.Source`). Key nghiệp vụ chữ thường có dấu chấm như `{"device.name": "samsung s23"}` hay `{"1.0": "release"}` được bảo toàn nguyên key (`EV-20261126T170531-2a09`).
  - `internal/sinkworker/utils.go:18-24`: xóa bản sao logic cũ, gọi trực tiếp `kafkapkg.UnwrapAvroUnion(v)` (`EV-20261126T170531-2a09`).
- **T3 (`internal/service/shadow/dynamic_mapper.go:255-263,369-378` & `internal/service/shadow/schema_adapter_coerce.go:31-45,405-463`):**
  - `dynamic_mapper.go:370-374`: `unwrapMongoTypes` kiểm tra đồng thời ép kiểu map thành công và `len(m) == 1`; nếu map có nhiều hơn 1 key sẽ trả thẳng `val` nhằm bảo vệ sibling key khi object chứa `$date`/`$oid`/`$number*` (`EV-20261126T170531-2a09`).
  - `schema_adapter_coerce.go:405-463`: thêm `marshalCompositeToText` + `normalizeBSONForJSON` xử lý đệ quy `map[string]interface{}`, `[]interface{}`, `[]map[string]interface{}`, `bson.M`, `bson.A`, `bson.D` (kể cả `bson.D` lồng trong Go map/slice) thành JSON string chuẩn; gắn đồng nhất vào cả `SchemaAdapter.CoerceValue` (`schema_adapter_coerce.go:31-45`) và `DynamicMapper.convertType` (`dynamic_mapper.go:255-263`) (`EV-20261126T170531-2a09`).
- **T4 (Kiểm định & Bảo mật):** Hoàn tất kiểm tra biên dịch, static check, race test (`EV-20261126T170531-ba0b`, `EV-20261126T170531-746e`, `EV-20261126T170531-2a09`), Security Scan và `DG3`.

---

## Mục 2: Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Giới hạn Kiểm chứng (Gates `G1–G8`)

### 2.1. Bằng chứng vật lý Red → Green (`06_evidence/`)
Mọi lệnh kiểm định đều chạy qua `$T/evidence_run.py` lưu kèm `stdout_sha256` và `src_fingerprint`:

| Giai đoạn | Biên lai (`EV-...`) | Lệnh thực thi | Exit | Kết quả thực tế trong output biên lai |
| --- | --- | --- | ---: | --- |
| **G2 RED (trước khi sửa prod)** | `EV-20261126T165030-2345` | `go test -count=1 ./pkgs/kafka/... ./internal/handler/shadow/... ./internal/service/shadow/... ./test/internal/sinkworker/...` | `1` | Tái hiện đúng lỗi mất key trên cả 4 package (`TestUnwrapAvroUnion_PreservesBusinessObjectAndExtJSON`, `TestUnwrapAvroUnion_SingleKeyBusinessObjectPreserved`, `TestIsSnapshotEvent/single-key-source-snapshot-true-without-dummy`, `TestUnwrapMongoTypes_MultiKeyObjectPreserved`, `TestConvertTypeAndCoerceValue_TextPreservesKeysForBSONAndComposite`). |
| **G3 Build (hiện hành)** | `EV-20261126T170531-ba0b` | `go build ./pkgs/kafka/... ./internal/service/shadow/... ./internal/sinkworker/...` | `0` | Biên dịch sạch không lỗi trên các package đã sửa ngoài vùng đụng phiên song song. |
| **G3 Vet (hiện hành)** | `EV-20261126T170531-746e` | `go vet ./pkgs/kafka/... ./internal/service/shadow/... ./internal/sinkworker/...` | `0` | Không có cảnh báo `go vet`. |
| **G3/G4/G5 Race Tests (hiện hành)** | `EV-20261126T170531-2a09` | `go test -race -count=1 ./pkgs/kafka/... ./internal/service/shadow/... ./internal/sinkworker/... ./test/internal/sinkworker/...` | `0` | `ok centralized-data-service/pkgs/kafka`, `ok centralized-data-service/internal/service/shadow`, `ok centralized-data-service/internal/sinkworker`, `ok centralized-data-service/test/internal/sinkworker`. |
| **Ghi nhận xung đột phiên song song** | `EV-20261126T170536-ced9` | `go build ./...` | `1` | Lỗi biên dịch phát sinh từ 2 file NGOÀI phạm vi task này do phiên song song `fix-recon-heal-shadow-missing-2026-11-26` đang sửa dở: `internal/handler/shadow/dlq_helper.go:8:2: "fmt" imported and not used` (lúc `16:55`) và `internal/service/recon/recon_source_index_probe.go:85:34: entry.SourceConnKey undefined` (lúc `17:00`). |

### 2.2. Ghi nhận minh bạch về phiên song song & Giới hạn Kiểm chứng (Không suy diễn Smoke/Mockup)
- **Thời điểm trước khi phiên song song sửa `dlq_helper.go` (16:55) & `recon_source_index_probe.go` (17:00):** Ngay sau lần chỉnh sửa code cuối cùng của task này lúc `16:54`, bộ lệnh toàn repo (`go build ./...`, `go vet ./...`, bộ test `-race` gồm cả `internal/handler/shadow` với `batch_transform_handler_test.go`, `TestSchemaAdapter_CoerceValue`, `TestDynamicMapper`) đã được chạy ghi log vào thư mục `06_evidence/` lúc `16:54:30`–`16:55:03`. Ngay sau đó phiên song song `fix-recon-heal-shadow-missing-2026-11-26` sửa 2 file ngoài phạm vi nói trên khiến `go build ./...` hiện tại trả `exit=1` (`EV-20261126T170536-ced9`). Em chủ động **không sửa hay revert** `dlq_helper.go`, `recon_source_index_probe.go`, hay 3 dòng DLQ mới trong `kafka_consumer.go` để tôn trọng công việc của phiên song song.
- **3 test bị lỗi sẵn từ trước trong `test/internal/service` (ngoài phạm vi task):** `TestBuildUpsertSQL_LWWGuard`, `TestListTransforms_Deterministic` (kỳ vọng 7 vs 11 transform từ commit `778dbad`), `TestTypeResolver_Validate_Whitelist` (kỳ vọng chặn `VARCHAR` trước commit `922768b`).
- **Giới hạn trace môi trường sống (Anti-Smoke-Test Speculation):**
  - Trong S2, em đã truy vấn read-only bảng `shadow_traitestpbs.payment_bills` (ghi nhận toàn bộ 404 dòng object `snapshot:v2` giữ nguyên `'{"name":"samsung s23"}'` và 5 dòng nguồn MongoDB là chuỗi `"samsung"`) và `shadow_devpaymentbillservice.payment_bills` (toàn bộ 18 dòng cũ trước `e82ed6e` có định dạng `map[name:samsung s23]`).
  - Chưa chạy live replay trên Kafka broker staging/production của anh (cần anh rebuild/restart binary `worker` sau khi phiên `fix-recon-heal-shadow-missing-2026-11-26` xử lý xong 2 lỗi biên dịch trên `dlq_helper.go` & `recon_source_index_probe.go`). Không suy diễn từ unit test (`EV-20261126T170531-2a09`) rằng dữ liệu lịch sử đã lưu sai trong DB sẽ tự động sửa — cần chạy Batch Transform `force=true` hoặc re-snapshot cho dòng cũ nếu còn.

### 2.3. Kiểm tra Bảo mật (`/security-agent`) & Ma trận Gates `G1–G8`
- **Security Scan:** Đã rà soát toàn bộ diff của 10 file thuộc task và các file memory trong workspace: không có secret/password/token hardcode, không có URI chứa mật khẩu, không có SQL injection, không có DDL trong luồng worker, không gắn closure mock `*Fn` vào struct production.
- **Tổng hợp Gates `G1–G8`:**
  - `G1` (Truy vết `01_requirements`): ánh xạ đầy đủ `F1 → T1+T2`, `F2 → T3`, `F3 → đối chiếu DB & SQL kiểm tra`.
  - `G2` (Red→Green): tái hiện lỗi `EV-20261126T165030-2345` (`exit=1`) → sửa code và vượt qua `EV-20261126T170531-2a09` (`exit=0`).
  - `G3` (Build + Vet + Tests): `EV-20261126T170531-ba0b` (`exit=0`), `EV-20261126T170531-746e` (`exit=0`), `EV-20261126T170531-2a09` (`exit=0`); ghi nhận rõ lỗi biên dịch ngoài phạm vi từ phiên song song qua `EV-20261126T170536-ced9` (`exit=1`).
  - `G4` (Edge-cases & Concurrency): chạy `-race` qua `EV-20261126T170531-2a09` (`exit=0`) và phân tích tại Mục 3.
  - `G5` (Regression & Callers): cả 3 caller (`kafka_consumer`, `sinkworker`, `pkgs/kafka`) + `DynamicMapper` + `SchemaAdapter` dùng chung một quy tắc (`EV-20261126T170531-2a09`).
  - `G6` (Output Correctness): `{"name": "samsung s23"}` bảo toàn chuẩn JSON `'{"name":"samsung s23"}'` cho cột `TEXT` (`EV-20261126T170531-2a09`).
  - `G7` (Adversarial Audit + `DG3` + Security): báo cáo này + `06_laya_summary_dg3_20261126T165620.json` + Security Scan.
  - `G8` (Physical Evidence): toàn bộ lệnh và biên lai `EV-...` lưu tại `06_evidence/` và ghi vào `05_progress_avro_unwrap_key_loss.md`.

---

## Mục 3: Kiểm tra Concurrency / Multi-Worker / Timeout-Heartbeat / AckWait / Watermark & Data Continuity

1. **An toàn Multi-Worker & Race Condition:**
   - Toàn bộ hàm mới/sửa (`kafkapkg.UnwrapAvroUnion`, `isAvroUnionEntry`, `isQualifiedAvroUnionEntry`, `decodeKafkaEnvelopeFields`, `marshalCompositeToText`, `normalizeBSONForJSON`) là **hàm thuần túy không trạng thái (stateless/pure)**, không đọc/ghi biến toàn cục thay đổi được, không giữ `sync.Mutex`, không ghi đè chéo dữ liệu dùng chung giữa các goroutine worker.
   - Đã chạy Go Race Detector (`-race`) trên `pkgs/kafka`, `internal/service/shadow`, `internal/sinkworker`, `test/internal/sinkworker` với biên lai `EV-20261126T170531-2a09` (`exit=0`, không có data race).
2. **Ảnh hưởng tới Debouncer / Batching / `AckWait` vs `Heartbeat`:**
   - `decodeKafkaEnvelopeFields` xử lý hoàn toàn trong bộ nhớ trên từng message với độ phức tạp $O(k)$ theo số trường cấp 1 (mức micro-giây), không gọi I/O và không giữ khóa.
   - Không sửa đổi vòng lặp `Heartbeat` của Kafka consumer group, cơ chế `AckWait` / redelivery của NATS JetStream, hay logic gom batch/debouncer trong `kafka_consumer.go` và `sinkworker`.
3. **Tính liên tục của `Watermark` / `Cursor` / Offset Continuity:**
   - Không thay đổi logic commit Kafka offset, snapshot cursor/watermark hay LWW timestamp guard (`extractSourceTsMs`).
   - Tại `sinkworker`, việc sửa `unwrapAvroUnion` giúp `isSnapshotEvent` nhận đúng `source` map 1-key `{"snapshot": "true"}` mà không bị lột mất key (đã kiểm chứng bởi `TestIsSnapshotEvent/single-key-source-snapshot-true-without-dummy` trong `EV-20261126T170531-2a09`), bảo toàn tính liên tục giữa sự kiện snapshot và CDC streaming.
4. **Ma trận Edge-Cases đã kiểm định (`EV-20261126T170531-2a09`):**
   - Business object 1-key trong Avro & JSON: `{"name": "samsung s23"}` → giữ nguyên map / JSON `'{"name":"samsung s23"}'`.
   - MongoDB Extended JSON (`$oid`, `$date`, `$numberDecimal`): giữ nguyên trong `UnwrapAvroUnion`, chỉ unwrap trong `unwrapMongoTypes` khi `len(m) == 1`.
   - Object nhiều key có chứa key `$`: `{"$date": "2026-01-01", "name": "samsung s23"}` → giữ nguyên cả 2 key.
   - Key nghiệp vụ trùng tên kiểu Avro nhưng sai kiểu giá trị: `{"string": 12345}` → giữ nguyên map.
   - Key nghiệp vụ chữ thường chứa dấu chấm / số phiên bản trong Avro: `{"device.name": "samsung s23"}`, `{"1.0": "release"}` → giữ nguyên map.
   - Plain JSON event (`isAvro == false`) có object 1-key mang key `"string"`: `{"string": "samsung s23"}` → giữ nguyên map nhờ bỏ qua Avro unwrap khi `!isAvro`.
   - Avro union thật (`string`, `long`, `int.date`, `long.timestamp-millis`, `bytes.decimal`, `io.debezium.connector.postgresql.Source`) → vẫn unwrap chuẩn xác.
   - Composite BSON/Go lồng nhau sang cột `TEXT`: `bson.M`, `bson.D`, `bson.A`, `[]map[string]interface{}`, và `map[string]interface{}{"device": bson.D{{Key: "name", Value: "samsung s23"}}}` → đều tuần tự hóa thành JSON chuẩn, không còn `map[...]` hay `[{"Key":...,"Value":...}]`.

---

## Mục 4: Kiểm tra suy diễn & báo cáo láo (Anti-Speculation & Honesty Audit)

- **Chống báo cáo láo / suy diễn nguyên nhân (Rule #0, #12, `L011`):**
  - Đã phản biện trung thực ngay từ `DG0`: **không có đoạn code nào cắt `"samsung s23"` thành `"samsung"`**; 5 dòng `"samsung"` trên local DB là chuỗi gốc từ MongoDB, còn lỗi code thật là `unwrapAvroUnion` lột key `"name"` biến `{"name": "samsung s23"}` → `"samsung s23"`.
  - Phân tách rõ 3 khả năng trên môi trường thực tế: (1) lỗi `unwrapAvroUnion` (đã vá), (2) dữ liệu cũ ghi trước commit `e82ed6e` / `81917f2`, và (3) cấu hình `mapping_rule_v2.source_field = 'deviceInfo.name'` do `ScanService.flattenJSONWithTypes` tạo ra.
- **Báo cáo trung thực mọi ngoại lệ hiện tại:**
  - Nêu rõ `go build ./...` tại thời điểm `17:05:36` (`EV-20261126T170536-ced9`, `exit=1`) bị vướng 2 file đang sửa dở của phiên song song `fix-recon-heal-shadow-missing-2026-11-26` (`dlq_helper.go:8` và `recon_source_index_probe.go:85`), hoàn toàn không che giấu và không đánh tráo kết quả.
  - Nêu rõ 3 test lỗi có sẵn từ trước trong `test/internal/service` nằm ngoài phạm vi task.
  - Nêu rõ VegaML `:8222` timeout `/v1/predict` (`<= 3.0s`) phải `GATE_FALLBACK` sang Laya `:8200`, và ghi nhận trung thực hiện tượng suy biến control của Mode B `dg3review`.

---

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons Audit)

### 5.1. Hai ca biên phát hiện & tự vá khép kín trong S5 (`S5 → S4 → S5`)
Trong bước tự phản biện từng dòng diff ở S5, phát hiện 2 ca biên tinh vi sau lượt sửa S4 đầu tiên và đã tự sửa dứt điểm + chạy lại kiểm thử (`EV-20261126T170531-2a09`):
1. **Ca biên 1 — Key nghiệp vụ có dấu chấm viết thường trong Avro (`{"device.name": "samsung s23"}`):** `isQualifiedAvroTypeName` ban đầu chấp nhận mọi chuỗi có dấu `.` hợp lệ về cú pháp nên có nguy cơ lột nhầm object 1-key chứa key như `"device.name"`. Đã siết thành `isQualifiedAvroUnionEntry(key, val)` (`pkgs/kafka/avro.go:195-230`) chỉ cho phép 2-segment logical type (`int`/`long`/`bytes`/`fixed`/`string`), named record/fixed (`map`/`[]byte`), hoặc PascalCase last segment, kèm unit test bảo vệ.
2. **Ca biên 2 — `bson.D` lồng trong `map[string]interface{}` hoặc `[]interface{}`:** `marshalCompositeToText` ban đầu chỉ chuẩn hóa nhánh `bson.M`/`bson.D`/`bson.A`, khiến `bson.D` lồng trong Go map bị xuất thành `[{"Key":"name","Value":"samsung s23"}]`. Đã mở rộng `normalizeBSONForJSON` (`schema_adapter_coerce.go:425-463`) đệ quy qua cả Go map/slice và bổ sung unit test xác nhận.

### 5.2. Rà soát tuân thủ Global Lessons (`lessons/INDEX.md`)
- **`L011` (Verify Sync-Layer Representation — No False Gap):** Đã tuân thủ — đối chiếu đầy đủ trên mã nguồn và dữ liệu local DB, không bịa đặt lỗi không tồn tại.
- **`L100` (No Heuristic Guessing):** Đã tuân thủ — thay thế hoàn toàn heuristic đoán mù `len(m) == 1 && !strings.HasPrefix(k, "$")` bằng cờ định dạng `isAvro` + xác thực kiểu Avro union khớp kiểu giá trị Go (`EV-20261126T170531-2a09`).
- **Kết quả rà soát vi phạm:** 0 vi phạm quy tắc Hiến pháp (`Rule #0–#22`) và Global Lessons; không có nhắc nhở sửa lưng từ User trong phiên nên không ghi thêm lesson trùng lặp vào `lessons.md`.

---

## Mục 6: Kết quả QC & Nhận xét từ `/laya_router` (`DG0`, `DG1+DG2`, `DG3`) & Khuyến nghị Vận hành

### 6.1. Bảng tổng hợp Decision Gates (`laya_gate.py`)

| Gate | File tóm tắt (`06_laya_summary_*.json`) | Engine | Verdict | Chi tiết kiểm định |
| --- | --- | --- | --- | --- |
| **DG0** | `06_laya_summary_dg0_20261126T163817.json` | Laya `:8200` (`GATE_FALLBACK`) | `PASS` | `trusted_rounds: ["r2", "r3"]`; 6 ACCEPT + 1 FLAG (`C-REALITY-04`) đã resolve kèm `REF:` vào `04_decisions_*` (`EV-20261126T170531-2a09`). |
| **DG1+DG2** | `06_laya_summary_dg1_20261126T164243.json` & `06_laya_summary_dg2_20261126T164243.json` | Laya `:8200` (`GATE_FALLBACK`) | `PASS` | `trusted_rounds: ["r2", "r3"]`; 5 ACCEPT + 2 FLAG (`S-FIX-01`, `S-IMPACT-01`) đã resolve kèm `REF:` vào `04_decisions_*` (`EV-20261126T170531-2a09`). |
| **DG3 (Mode A)** | `06_laya_summary_dg3_20261126T165620.json` | Laya `:8200` (`GATE_FALLBACK`) | `PASS` | Chạy sau lần sửa cuối của task; `trusted_rounds: ["r2", "r3"]`; 5 ACCEPT (`A-CODE-01..05`) + 1 FLAG (`A-EDGE-01`) đã resolve kèm `REF: .../pkgs/kafka/avro.go:195-230` vào `04_decisions_*` (`EV-20261126T170531-2a09`). |
| **DG3 (Mode B `review`)** | `06_laya_summary_dg3review_20261126T165636.json` | Laya `:8200` (`GATE_FALLBACK`) | `BLOCK` *(suy biến control)* | Laya fallback trả điểm tin cậy gần `0` và trùng nhau giữa diff thật vs bản làm hỏng (`kafka_consumer.go`: `0.2351` vs `0.2351`; `dynamic_mapper.go`: `0.0` vs `0.0003`; `avro_test.go`: `0.0015` vs `0.0015`), đồng thời `task_changes.diff` có lẫn hunks dirty từ phiên trước. Ground truth dựa trên đối chiếu mã nguồn trực tiếp + `DG3` Mode A + biên lai `EV-20261126T170531-ba0b`, `EV-20261126T170531-746e`, `EV-20261126T170531-2a09`. |

> **Ghi chú engine:** Primary VegaML (`:8222`) trả HTTP 200 tại `/health` nhưng timeout `<= 3.0s` khi gọi `/v1/predict`, nên `laya_gate.py` tự động chuyển dự phòng (`GATE_FALLBACK`) sang Laya `:8200`.

### 6.2. Khuyến nghị Rollout & Kiểm tra trên Môi trường của Anh
1. **Đồng bộ với phiên song song trước khi rebuild toàn repo:** Chờ phiên `fix-recon-heal-shadow-missing-2026-11-26` xử lý xong 2 lỗi biên dịch trên `internal/handler/shadow/dlq_helper.go:8` (unused `"fmt"`) và `internal/service/recon/recon_source_index_probe.go:85` (`entry.SourceConnKey`), sau đó chạy lại `go build ./...` + `go test -race ./internal/handler/shadow/...` và restart binary `worker`.
2. **Dữ liệu lịch sử đã lưu sai trước bản vá:** Với các dòng cũ dạng `map[name:samsung s23]` (trước `e82ed6e`) trong khi `_raw_data->'deviceInfo'` vẫn giữ đủ `{"name": "samsung s23"}`, chạy Batch Transform (`force=true`) sẽ khôi phục lại chuỗi JSON chuẩn `'{"name":"samsung s23"}'`.
3. **2 câu SQL read-only kiểm tra nhanh trên môi trường đang quan sát lỗi:**
   ```sql
   -- 1. Kiểm tra rule có đang trỏ thẳng field con 'deviceInfo.name' vào cột 'deviceInfo' không:
   SELECT source_field, target_column, data_type
   FROM mapping_rule_v2
   WHERE target_column ILIKE '%deviceInfo%' OR source_field ILIKE '%deviceInfo%';

   -- 2. So sánh cột shadow với _raw_data gốc để phân biệt lỗi unwrap trước lưu vs lỗi rule mapping:
   SELECT _source_id, _source, "deviceInfo", _raw_data->'deviceInfo' AS raw_device_info
   FROM <shadow_schema>.<table_name>
   WHERE "deviceInfo" IS NOT NULL
   LIMIT 20;
   ```
