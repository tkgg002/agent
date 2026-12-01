---
tier: T2
project: data-hub
suffix: skip_type_cast
created_at: 2026-11-25T17:23:00+07:00
status: INTAKE
---

# 01. Requirements — Chức năng Bỏ Ép Kiểu Theo Field Type & Trả Về Default Tự Setup (Shadow → Master)

## 1. Yêu cầu gốc & Làm rõ từ User
- **Yêu cầu gốc:**
  > "hiên tại shadow -> master. đang ép kiểu theo field type => thêm chức năng khi a check vào thì ko ép kiểu nữa, mà trả về default => anh tự setup"
- **Làm rõ từ User (Q&A 2026-11-25 17:17):**
  - **Hành vi dữ liệu (A1):** `"đúng thì qua, còn false thì rỗng (ví dụ vậy)"` — tức là khi bật checkbox trên một mapping rule, hệ thống kiểm tra giá trị nguồn có khớp đúng kiểu khai báo của cột Master (`data_type`) hay không:
    - **Đúng kiểu** → cho giá trị đi qua bình thường.
    - **Sai kiểu** (ví dụ cột `TEXT`/`VARCHAR` nhưng dữ liệu nguồn từ Shadow `_raw_data` là boolean `false`, số `123`, object/array; hoặc cột `BIGINT`/`NUMERIC`/`TIMESTAMPTZ`/`BOOLEAN`/`UUID`/`JSONB`/`ARRAY` nhận sai kiểu) → **KHÔNG ép kiểu** (không gọi `fmt.Sprintf("%v", val)` thành `"false"`, không ép chuỗi sang số, không ép `false` vào `JSONB` thành `"false"`, không skip cả bản ghi hay làm chết batch SQLSTATE `22P02`/`22007`), mà **trả về giá trị `default_value` do anh tự setup trên rule Master đó** (ví dụ `""` rỗng, `0`, `false`, `{}`, hoặc `NULL` nếu để trống).
  - **Vị trí & Phạm vi UI (A2):** Cấp **từng Mapping Rule** — checkbox trên từng dòng trong bảng `MasterMappingFieldsPage.tsx` và trong Modal `Tạo Master Mapping Rule thủ công`, đi kèm ô cấu hình giá trị `default_value` trực tiếp trên từng rule Master.
  - **Bảo toàn hành vi mặc định & `transform_fn` (A3):**
    - Khi checkbox **chưa tick** (`skip_type_cast = false`, mặc định): giữ nguyên 100% hành vi hiện hữu (`INV-1`).
    - Khi checkbox **đã tick** (`skip_type_cast = true`): giữ nguyên kết quả mặc định theo mapping rule anh tự setup — không chạy logic ép kiểu theo `data_type` hay ghi đè/ép lại từ `source_field_types` (`mongo_bson_restorer.go`) ở MongoDB Master; vẫn tôn trọng `Master Data Type` và `transform_fn` nếu anh chủ động cấu hình.

## 2. Phạm vi Kiểm tra & Tác động Liên tầng (S2 Verified)
1. **Database Schema (`cdc-cms-service` — write-owner `cdc_system.mapping_rule_master`):**
   - Hiện bảng `cdc_system.mapping_rule_master` (`migrations/schema/cdc_system_model/075..083`) chưa có cột `skip_type_cast` và chưa có cột `default_value` riêng (chỉ `LEFT JOIN` đọc `v2.default_value` từ Shadow `mapping_rule_v2` tại `master_mapping_rule_repo_gorm.go:105`, `transmuter.go:1041`, `master_ddl_generator.go:115`).
   - Cần migration mới (`106_mapping_rule_master_skip_type_cast.sql`, xếp sau `105_alter_failed_sync_logs_dlq_v2.sql` theo `internal/migrate/runner.go:145-147`) bổ sung:
     - `skip_type_cast BOOLEAN NOT NULL DEFAULT FALSE`
     - `default_value TEXT` (nullable; `NULL` = kế thừa `v2.default_value` / trả về `NULL`, `""` = chuỗi rỗng, giá trị khác = default anh tự setup).
2. **CMS Service (`cdc-cms-service`):**
   - Domain `governance.MasterRule`, Repository `master_mapping_rule_repo_gorm.go` (`SELECT` dùng `COALESCE(m.default_value, v2.default_value)` — tuyệt đối không dùng `NULLIF(m.default_value, '')` để bảo toàn chuỗi rỗng `""`!), `SaveMasterRuleHandler`, `UpdateColumnMetadataHandler`, `MasterMappingRuleHandler` (`Save` + `UpdateDataType` / endpoint cập nhật metadata không kích hoạt `pending_type_change` DDL!).
   - Validate `default_value` theo `data_type` ngay tại CMS (VD: không cho nhập `"abc"` hay `""` làm default của `BIGINT`/`INTEGER`/`NUMERIC`/`TIMESTAMPTZ`/`UUID`/`BOOLEAN`; cho phép `""` với `TEXT`/`VARCHAR`/`CHAR`/`String`/`FixedString` và `NULL` với mọi kiểu).
   - Broadcast NATS `schema.config.reload` khi cập nhật `skip_type_cast` / `default_value` / `transform_fn` để Worker xóa rule cache ngay lập tức.
3. **Worker Transmuter & Recon (`centralized-data-service`):**
   - `transmute.MappingRule`, `mappingRuleRow`, `loadRules` (`transmuter.go:64-76,1034-1045,1695-1704`).
   - File đơn trách nhiệm mới `internal/service/master/type_guard.go`: kiểm tra kiểu nghiêm ngặt `EvaluateStrictTypeGuard` + chuyển đổi default có kiểu `ResolveTypedDefaultValue` cho đủ nhóm kiểu dữ liệu (Text, Integer, Numeric/Float, Boolean, Timestamp/Date, JSON/JSONB, UUID, ObjectID, PostgreSQL Array, ENUM) trên cả 4 đích (PostgreSQL, MySQL, ClickHouse, MongoDB).
   - Tích hợp 1 lời gọi gọn trong `extractColumns` (`transmuter.go:1756-1827`) — không nhồi `if/else` lớn vào `forbidden_ifelse_files`.
   - Bảo vệ chiến lược `flatten` (`transmute/flatten.go:94-134`) không ghi đè giá trị đã qua `SkipTypeCast` (kể cả `nil` / `""`) bằng nhánh fallback `gjson.Get`.
   - Gắn cờ `colTypeFlagSkipTypeCast = "@skip_type_cast"` trong `buildColTypesFromRules` (`transmuter_subset_array_utils.go:215-230`) để `CoerceRecordToBSONDoc` (`mongo_type_converter.go:83-102`), `ApplySourceFieldTypesToBSONDocWithColTypes` (`mongo_bson_restorer.go:32-72`), và `pruneAbsentOrBlankTopLevelFields` (`mongo_bson_dynamic_normalizer.go:246-277`) KHÔNG ép lại kiểu theo `source_field_types` và KHÔNG xóa mất giá trị default rỗng `""` / `nil` ở MongoDB Master.
   - Đồng bộ Segment B RowDiff (`recon_tier_b.go:625-635` & `recon_rule_eval.go:15-61`) gọi cùng hàm `master.EvaluateStrictTypeGuard` để không báo drift giả.
   - Nối `TransmuterModule.InvalidateAllRuleCaches()` vào `schema.config.reload` trong `server_config_reload.go` + `server_setup.go` (qua variadic callback để giữ nguyên chữ ký hàm `INV-1`).
4. **CMS Web (`cdc-cms-web`):**
   - Cập nhật trực tiếp trong `src/pages/MasterMappingFieldsPage.tsx` (bảng mapping rules + Modal `Tạo Master Mapping Rule thủ công`):
     - Checkbox **Không ép kiểu** (`skip_type_cast`) + ô chỉnh sửa **Default** (`default_value`, phân biệt tường minh `NULL` vs `""` rỗng vs giá trị tùy chỉnh) ngay trên từng dòng và trong Modal tạo rule thủ công.

## 3. Ràng buộc Kỹ thuật (Technical Constraints từ Lessons & Review Profile)
- **Từ `L010` (Rule-Flag Driven Metadata Detection):** Tuyệt đối cấm hardcode tên cột đích; nhận diện cờ `skip_type_cast` tại tầng MongoDB BSON Restorer / Normalizer hoàn toàn qua rule flag `@skip_type_cast` trong `colTypes`.
- **Từ `L095` & `review_profile.md` (`INV-1`..`INV-4`):**
  - `INV-1 (S0)`: Mặc định `skip_type_cast = false`, `default_value = NULL` giữ nguyên 100% hành vi cũ; không phá vỡ chữ ký hàm công khai (`registerConfigReloadSubscribers`, `ApplySourceFieldTypesToBSONDoc`, `CoerceRecordToBSONDoc`).
  - `INV-2 (S0)`: Open-Closed; tách toàn bộ logic kiểm tra kiểu & parse default sang file đơn trách nhiệm `type_guard.go` thay vì nhồi `if/else` vào `forbidden_ifelse_files` (`transmuter.go`, `recon_tier_b.go`).
  - `INV-4 (S1)`: Mọi trường mới trong interface TypeScript phải là optional `?`.
  - `Write-owner`: `cdc-cms-service` sở hữu write bảng `cdc_system.mapping_rule_master`; `centralized-data-service` chỉ read.
  - `B-SEC-02`: Cấm log thô `_raw_data` hay payload dữ liệu nhạy cảm.
- **Propose-Only (Rule #1, #13):** Không sửa bất kỳ file source code nào trước khi hoàn tất DG0 -> `09_tasks_solution_skip_type_cast.md` + Code Demo -> DG1/DG2 PASS -> nhận `APPROVE` từ User.
