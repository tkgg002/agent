---
tier: T2
mode: standard
suffix: avro_unwrap_key_loss
workspace: fix-mongo-jsonb-to-shadow-text-key-loss-2026-11-26
project: data-hub
created_at: 2026-11-26T16:34:00+07:00
---
# 01. Requirements — Điều tra & Vá lỗi Mất Key Object 1-Key Khi Đồng Bộ MongoDB (JSONB/Object) → Shadow (TEXT)

## 1. Triệu chứng & Yêu cầu từ User
- **Câu hỏi / Báo lỗi gốc:**
  > "vì sao khi mongo là jsonb, shadow là text thì mày làm mất key của tao ví dụ : deviceInfo: { name: 'samsung s23' } thì ở shadow chỉ là "samsung", mày khùng hả"
- **Mục tiêu:**
  1. Điều tra toàn bộ các luồng đồng bộ MongoDB → Shadow PostgreSQL (`TEXT`) bằng bằng chứng mã nguồn (`file:line`) và kiểm chứng thực tế trên local DB (read-only), phân tách rõ `VERIFIED` vs `OPEN/UNVERIFIED`.
  2. Phản biện trung thực từng phần triệu chứng (DG0): phần nào do bug code thật (mất key `"name"` của object 1-key `{"name": "samsung s23"}` → `"samsung s23"`), phần nào KHÔNG có code gây ra (cắt `"samsung s23"` → `"samsung"`), và phần nào đã hoạt động đúng trên nhánh `recon-heal` hiện tại.
  3. Đề xuất **đúng 1 phương án tối ưu nhất** kèm **Code Demo** (`09_tasks_solution_avro_unwrap_key_loss.md`), vượt qua Decision Gate `DG0` và `DG1+DG2` (`laya_gate.py`), giữ nghiêm **Propose-Only** chờ `APPROVE` từ User trước khi sửa source code.

## 2. Phân tách VERIFIED vs OPEN/UNVERIFIED (S2 Investigation)

### Đã xác minh vật lý (`VERIFIED`)
1. **F1 (Root Cause chính trong code — `unwrapAvroUnion` / `unwrapAvroUnionMap` lột mất key của mọi object 1-key không có tiền tố `$`):**
   - `centralized-data-service/internal/handler/shadow/avro_helper.go:67-91`:
     - `unwrapAvroUnion(v)` chỉ kiểm tra `m, ok := v.(map[string]interface{}); ok && len(m) == 1` và `!strings.HasPrefix(k, "$")`, sau đó **trả thẳng `val` và xóa bỏ key `k`**.
     - Với `deviceInfo = map[string]interface{}{"name": "samsung s23"}`: `len(m) == 1`, key `"name"` không bắt đầu bằng `"$"` ⇒ bị lột sạch key thành `"samsung s23"`.
     - `unwrapAvroUnionMap(m)` áp dụng `unwrapAvroUnion` cho mọi field cấp 1 trong `after` / `before` / Kafka key.
   - `centralized-data-service/internal/handler/shadow/kafka_consumer.go:579-644`:
     - Không theo dõi cờ `isAvro` (`len(value) > 5 && value[0] == 0`): dù message Kafka là **JSON thuần** (`else { json.Unmarshal(value, &event) }`), dòng `604-607` vẫn gọi `unwrapAvroUnion` vô điều kiện lên `op`, `after`, `before`, `source`, và dòng `621-622` / `632-633` gọi `unwrapAvroUnionMap(v)` mỗi khi `afterRaw` / `beforeRaw` là `map[string]interface{}` (không phải JSON string).
     - Ngay cả với message Avro thật, `unwrapAvroUnion` không kiểm tra key `k` có phải tên kiểu Avro union hợp lệ hay không, nên bất kỳ object nghiệp vụ 1-key nào đều bị nhận nhầm thành Avro union.
     - **Lịch sử commit (`81917f2`, 2026-09-30):** Trước `81917f2`, `kafka_consumer.go` chạy `unwrapAvroUnionMap(afterData)` trên **cả nhánh `case string:`** (tức 100% sự kiện Debezium MongoDB chuẩn!). Bản build worker cũ trước `81917f2` hoặc nhánh nhận `after` dạng JSON object/Avro struct đều kích hoạt mất key ngay trước khi ghi `_raw_data` lẫn cột Shadow.
   - **Hai bản sao cùng bug trong codebase:**
     - `centralized-data-service/internal/sinkworker/utils.go:18-33`: `unwrapAvroUnion` cùng logic `len(m) == 1 && !strings.HasPrefix(k, "$")`, gọi tại `decodeAfter` (`line 36`), `extractSourceTsMs` (`line 89`), `isSnapshotEvent` (`line 107`), `cleanEnvelopeForStorage` (`line 233`). Bằng chứng trực tiếp: chính unit test `test/internal/sinkworker/sinkworker_test.go:209-229` từng phải thêm `"dummy": "val"` vào `source` để né bug `len(m) == 1`!
     - `centralized-data-service/pkgs/kafka/avro.go:119-129`: `UnwrapAvroUnion` thậm chí không có guard `$`, lột mọi map 1-key.
2. **F2 (Defensive Gaps tại tầng Shadow Mapping & Coercion):**
   - `centralized-data-service/internal/service/shadow/dynamic_mapper.go:369-426`: `unwrapMongoTypes(val)` kiểm tra các key `$oid`, `$numberInt`, `$numberLong`, `$numberDouble`, `$numberDecimal`, `$date` nhưng **không kiểm tra `len(m) == 1`** ⇒ nếu một document/object nghiệp vụ nhiều key có chứa bất kỳ key `$...` nào trong danh sách trên, toàn bộ các key còn lại bị xóa bỏ.
   - `centralized-data-service/internal/service/shadow/dynamic_mapper.go:255-263` và `centralized-data-service/internal/service/shadow/schema_adapter_coerce.go:31-43`: nhánh `TEXT`/`VARCHAR` đã có `json.Marshal` cho `map[string]interface{}` và `[]interface{}` từ commit `e82ed6e` (2026-11-17), nhưng chưa xử lý các kiểu composite khác (`[]map[string]interface{}`, `bson.M`, `bson.D`, `bson.A`), khiến chúng rơi xuống `fmt.Sprintf("%v", val)` tạo chuỗi `map[...]`.
3. **F3 (Đối chiếu hành vi các luồng Shadow hiện tại & dữ liệu local DB — S2.5 Critique):**
   - **Không có code cắt chuỗi `"samsung s23"` → `"samsung"`:** Quét toàn bộ 3 repo (`centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`) xác nhận 0 chỗ cắt khoảng trắng trên cột `TEXT`.
   - **Kiểm chứng local DB `shadow_traitestpbs.payment_bills` (cột `"deviceInfo"` kiểu `text`, mapping_rule_v2 `source_field='deviceInfo'`, `target_column='deviceInfo'`, `data_type='TEXT'`):**
     - Nguồn MongoDB có dữ liệu `deviceInfo` **đa hình**: vừa có chuỗi thuần (`"samsung s23"` 8.347 dòng, `"samsung"` 5 dòng ở `_source_id = 5187..5192`, `"autotest"` 1.018 dòng), vừa có object (`{"name": "samsung s23"}` 381 dòng, `{"name": "POCO X4 PRO"}` 16 dòng, `{}` 7 dòng).
     - Với `snapshot:v2` trên code hiện tại (sau `e82ed6e`): **404/404 dòng object** giữ nguyên JSON string có đủ key `"name"` ở cột `TEXT` (VD `_source_id = 2107`: `"deviceInfo" = '{"name":"samsung s23"}'`, `_raw_data->'deviceInfo' = '{"name": "samsung s23"}'`).
     - Với `snapshot:v2` chạy trước `e82ed6e` (`shadow_devpaymentbillservice.payment_bills`, 2026-11-12): **18/18 dòng object** bị format thành `map[name:samsung s23]` (vẫn không mất key `"name"`, chỉ sai format Go map).
     - Với `BatchTransformHandler` (`batch_transform_handler.go:289` → `mapping_utils.go:127-135`): SQL `CASE WHEN jsonb_typeof(_raw_data->'deviceInfo')='object' AND jsonb_typeof(...->'$oid')='string' THEN ... ELSE (_raw_data->>'deviceInfo') END` trả nguyên `'{"name": "samsung s23"}'`, không mất key.
   - **Khả năng cấu hình rule mapping (`ScanService`):** `centralized-data-service/internal/service/source/scan_service.go:615-630` (`flattenJSONWithTypes`) trải phẳng nested object thành path dấu chấm `deviceInfo.name`. Nếu một bảng cấu hình `mapping_rule_v2.source_field = 'deviceInfo.name'` trỏ vào `target_column = 'deviceInfo'` (`TEXT`), `DynamicMapper.getNestedField` (`dynamic_mapper.go:108-114,429-444`) sẽ chỉ trích giá trị `"samsung s23"` (trong khi `_raw_data->'deviceInfo'` vẫn giữ `{"name": "samsung s23"}`).

### Chưa thể xác minh trực tiếp (`OPEN / UNVERIFIED`)
- Trên môi trường cụ thể mà anh đang quan sát hiện tượng mất key (nếu khác local Docker): chưa kiểm tra trực tiếp được giá trị `_raw_data->'deviceInfo'`, cột `_source`, cấu hình `mapping_rule_v2.source_field`, và version/commit của binary worker đang chạy trên môi trường đó. Cần đính kèm 2 câu SQL read-only để anh kiểm tra trong 5 giây.

## 3. Ràng buộc Kỹ thuật từ Bài học Global (S0 Technical Constraints)
- **Propose-Only (Rule #1, #13, G2):** Tuyệt đối KHÔNG sửa bất kỳ file source code nào trước khi hoàn tất `DG0` → `09_tasks_solution` + Code Demo → `DG1+DG2 PASS` → nhận `APPROVE` từ User.
- **L011 (Verify Sync-Layer Representation — No False Gap):** Đối chiếu chặt hành vi thực tế của các luồng `snapshot:v2`, `debezium`, `batch_transform`, `DynamicMapper`, `SchemaAdapter` trên code + local DB; không bịa đặt lỗi không tồn tại (chỉ rõ rằng `convertType`/`CoerceValue` đã dùng `json.Marshal` từ `e82ed6e` và không có code cắt `"samsung s23"` → `"samsung"`).
- **L100 (No Heuristic Guessing):** Không đoán bừa map 1-key là Avro union; chỉ unwrap Avro union khi **đúng** là message Avro (`isAvro == true`) VÀ key thuộc tập kiểu Avro union hợp lệ khớp kiểu giá trị runtime.
- **Anti-God-File (`.agent-project.json`, `god_file_loc: 600`):** `kafka_consumer.go` hiện 957 dòng — giữ sửa đổi tại `kafka_consumer.go` tối thiểu (truyền cờ `isAvro`), đặt toàn bộ logic kiểm tra Avro union type vào `avro_helper.go` (128 dòng).
- **Backward Compatibility (`INV-1`):** Giữ nguyên chữ ký public test/helper (`UnwrapAvroUnionForTest`, `UnwrapAvroUnionMapForTest`, `pkgs/kafka.UnwrapAvroUnion`, `DynamicMapper.MapData`, `SchemaAdapter.CoerceValue`) và đảm bảo toàn bộ unit test Avro/BSON/SinkWorker hiện hữu tiếp tục pass.
- **Zero PII/Secret Leak (Rule #20):** Không ghi chuỗi kết nối hay thông tin xác thực DB vào tài liệu workspace hoặc báo cáo.
- **Decision Gate (Rule #10, G3):** Chạy `laya_gate.py run --stage dg0` trước S3 và `laya_gate.py run --stage dg1` (gộp claims `S-*` + `D-*`) sau S3.
