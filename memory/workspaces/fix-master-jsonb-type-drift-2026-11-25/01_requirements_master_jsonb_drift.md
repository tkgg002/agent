---
tier: T2
mode: standard
suffix: master_jsonb_drift
workspace: fix-master-jsonb-type-drift-2026-11-25
created_at: 2026-11-25T15:02:00+07:00
---
# Requirements — Điều tra & Xử lý lỗi `embed_data` (Master `JSONB` / Mặc định Canonical ExtJSON) bị biến về string

## 1. Bối cảnh & Yêu cầu từ User
- User báo cáo cấu hình tại màn hình Master Mapping (`MasterMappingFieldsPage`):
  - **Shadow Field:** `embedData` (`JSONB`)
  - **Master Column:** `embed_data` (`JSONB`)
  - **Transform:** `Mặc định (Canonical ExtJSON)` (`transform_fn = NULL` / `""`)
- Triệu chứng: dữ liệu / cột `embed_data` ở Master bị biến về dạng **string** dù UI hiển thị `JSONB` + `Mặc định (Canonical ExtJSON)`.
- Binding khớp chính xác trong `cdc_dw`: `master_binding.id = 96` (`public.cdc_payment_bill_payload` trên connection `devpaymentv2`, `engine_type = postgresql`, `transform_type = copy_1_to_1`), `mapping_rule_master.id = 2329` (`mapping_v2_id = 1277`, `m.data_type = NULL` kế thừa `v2.data_type = JSONB`, `m.transform_fn = NULL`, `status = approved`, `in_master = true`, `pending_type_change = false`).

## 2. Phân tách VERIFIED vs OPEN/UNVERIFIED (Zero Speculation)
### Đã xác minh vật lý (`VERIFIED`)
1. **Không phải lỗi double-encode từ `Transmuter` / `pgx/v5`:** Đã kiểm chứng trên PostgreSQL 15 thật (`goopay_dest`, `pgx/v5` ở cả 3 mode `default`, `cache_describe`, `simple_protocol`): khi cột vật lý là `jsonb`, payload object `embedData` qua `extractColumns` + `coerceForColumn` + `$N::jsonb` lưu xuống thành `jsonb_typeof = 'object'`, không bị thành `'string'`.
2. **Không phải dữ liệu `_raw_data` trên Shadow bị biến thành string:** Kiểm tra trực tiếp trên `cdc_shadow`:
   - `shadow_devpaymentbillservice.payment_bills`: `object = 930`, `null = 546`, missing = `208`, `string = 0`.
   - `shadow_traitestpbs.payment_bills`: `object = 37,351`, `null = 28,298`, missing = `1,193`, `string = 0`.
3. **Bẫy lệch kiểu 5 tầng (Silent Type-Drift Trap) đã xác minh trong code + DB thật:**
   - **Tầng 1 (Dead Code):** `cdc-cms-service/internal/infra/persistence/master/mapping_rule_repo_gorm.go:291-298` kiểm tra `rule.MasterBindingID != nil` và lọc `AND master_binding_id = ?` khi đổi `mapping_rule_v2.data_type`. Thực tế trong `cdc_dw`: `0/216` bản ghi `mapping_rule_v2` có `master_binding_id` (100% là `NULL`) → đoạn lan truyền `pending_type_change = TRUE` **không bao giờ chạy** (chưa kể câu SQL cũ còn hạ `status = 'pending'`, sẽ làm `Transmuter` ngừng sync cột đang chạy).
   - **Tầng 2 (UI che lệch kiểu):** `cdc-cms-service/internal/infra/persistence/master/master_mapping_rule_repo_gorm.go:101` dùng `COALESCE(NULLIF(TRIM(m.data_type), ''), NULLIF(TRIM(v2.data_type), ''), '') AS data_type`. Ngay khi Shadow đổi `TEXT -> JSONB`, UI Master hiển thị ngay `JSONB` + `in master` + không có nút `Approve` (`pending_type_change = false`) dù cột vật lý vẫn là kiểu cũ (bằng chứng sống trên `goopay_dest`: `master_payment_bill_service.payment_bills."lastUpdatedAt"` đang là `timestamp without time zone` dù `v2.data_type = TIMESTAMPTZ`, `in_master = true`, `pending_type_change = false`).
   - **Tầng 3 (Chọn lại kiểu bằng tay bị nuốt):** `cdc-cms-service/internal/app/commands/master/update_column_metadata.go:59-66` so `!strings.EqualFold(oldDT, newDT)` với `existing.DataType` đã `COALESCE` từ `v2` (`"JSONB" == "JSONB"` → `false`) → không bật `pending_type_change = true`.
   - **Tầng 4 (Apply Master DDL bỏ qua cột đã có):** `centralized-data-service/internal/service/master/master_ddl_generator.go:219-224,387-391` chỉ chạy `ADD COLUMN IF NOT EXISTS` (no-op với cột đã tồn tại), và `Apply` (`440-453`) chỉ đồng bộ `in_master` mà không đối chiếu `data_type`/`udt_name` vật lý.
   - **Tầng 5 (PostgreSQL âm thầm ép `jsonb -> text`):** Đã kiểm chứng trực tiếp trên PG15: `INSERT INTO t(c_text) VALUES ('{"a":1}'::jsonb)` thành công `INSERT 0 1` không báo lỗi và lưu chuỗi `text`.
4. **Lỗi bổ trợ trên luồng Master DDL Reconcile & Cache:**
   - `centralized-data-service/internal/service/master/master_ddl_generator.go:112`: dùng `COALESCE(m.data_type, v2.data_type)` thiếu `NULLIF(TRIM(m.data_type), '')`.
   - `centralized-data-service/internal/service/master/master_ddl_generator.go:599`: `ReconcileColumn` dùng `USING col::text::JSONB` sẽ chết `SQLSTATE 22P02` khi gặp chuỗi rỗng `""` (chưa đồng bộ `NULLIF(btrim(col::text), '')::JSONB` như Shadow `schema_adapter.go:848`).
   - `cdc-cms-service/internal/app/commands/master/approve_ddl_executor.go:39,64` + `master_ddl_publisher.go:32-38` + `master_ddl_handler.go:30-37,99`: chỉ truyền `master_table` không truyền `master_binding_id` → dễ lỗi `ambiguous_master_name` khi trùng tên bảng.
   - `cdc-cms-service/internal/app/commands/master/update_column_metadata.go:85-89` + `centralized-data-service/internal/server/server_config_reload.go:45-53`: đổi `transform_fn`/`data_type` trên Master không broadcast xóa `TransmuterModule` rule cache (tối đa 60s stale giữa các replica).

### Chưa thể xác minh trực tiếp (`OPEN / UNVERIFIED`)
- Kết nối remote `devpaymentv2` (`10.200.187.110:5432`) không truy cập được từ máy local (mạng nội bộ/VPN) → chưa query trực tiếp được `information_schema.columns` và `jsonb_typeof(embed_data)` trên bảng `public.cdc_payment_bill_payload`. Cần cung cấp 1 câu SQL read-only để anh kiểm tra trong 5 giây và phân biệt 3 tình huống: (A) cột vật lý là `text`, (B) cột vật lý là `jsonb` nhưng người đọc thấy wrapper Canonical ExtJSON `{"$numberInt":"1732"}`, hoặc (C) dữ liệu nguồn là string / đích là ClickHouse.

## 3. Ràng buộc kỹ thuật từ Bài học Global (S0 Constraints)
- **Propose-Only (Rule #1, #13):** TUYỆT ĐỐI không sửa mã nguồn trước khi có `APPROVE` từ anh.
- **Pure Forward Core (L097):** Chỉ sửa cơ chế DDL / metadata / cache đúng tầng; không can thiệp sửa dữ liệu cũ thủ công trong DB, không gắn mock/closure giả vào struct production.
- **Không hạ `status = 'pending'` khi đánh dấu `pending_type_change = TRUE` trên rule `in_master = true`:** Tránh cắt đứt luồng `Transmuter` đang chạy (`transmuter.go:1044` lọc `m.status = 'approved'`).
- **Không tự chạy `ALTER COLUMN TYPE` im lặng trong `Apply`:** Chỉ phát hiện lệch kiểu và bật `pending_type_change = TRUE` để operator chủ động `Approve` (đúng nguyên tắc an toàn `AccessExclusiveLock` / `lock_timeout = '5s'`).
- **Agnostic Core & Security (Rule #3, #15, #20):** Không hardcode tên bảng/cột nghiệp vụ (`embed_data`, `cdc_payment_bill_payload`), không ghi password/DSN thô, không `git push`.
- **Single Responsibility:** Không phình God-file (`master_ddl_generator.go` hiện 779 dòng → tách helper chuẩn hóa & so sánh kiểu PG sang file đơn trách nhiệm riêng `master_ddl_type_drift.go`).

## 4. Tiêu chí nghiệm thu (Acceptance Criteria)
1. Đổi `mapping_rule_v2.data_type` trên Shadow tự động bật `pending_type_change = TRUE` cho MỌI `mapping_rule_master` kế thừa (`in_master = true`, `NULLIF(TRIM(data_type), '') IS NULL`) trên mọi Master binding mà vẫn giữ nguyên `status = 'approved'`.
2. Trên Master UI, chọn/xác nhận `data_type` cho rule đang kế thừa (`m.data_type IS NULL`, `in_master = true`) phải kích hoạt được `pending_type_change = true` để hiện nút `Approve` DDL.
3. `MasterDDLGenerator.Apply` phát hiện được cột vật lý bị lệch kiểu trên Master PostgreSQL và tự đánh dấu `pending_type_change = true`; `ReconcileColumn` nhận `master_binding_id`, bỏ qua no-op khi kiểu vật lý đã khớp, và dùng `NULLIF(btrim(col::text), '')::JSONB` an toàn cho `JSON`/`JSONB`.
4. Thay đổi `transform_fn` / `data_type` trên Master và `Approve DDL` kích hoạt đồng bộ xóa rule cache trên `TransmuterModule` (hỗ trợ multi-replica qua `schema.config.reload`).
5. Có unit test + integration test trên PostgreSQL 15 thật (Red→Green), `go build` / `go vet` / `go test` đạt `PASS` kèm biên lai `EV-...`.
