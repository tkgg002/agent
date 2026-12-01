---
tier: T2
project: data-hub
suffix: skip_type_cast
status: PLANNED
---

# 08. Tasks — Shadow→Master Skip Type Cast & Custom Default (Per-Rule)

## Task 1 — DB Migration & CMS Service (`cdc-cms-service`)
- **Mô tả + Context (`file:line`):**
  - Thêm migration `migrations/schema/cdc_system_model/106_mapping_rule_master_skip_type_cast.sql` (`ADD COLUMN IF NOT EXISTS skip_type_cast BOOLEAN NOT NULL DEFAULT FALSE`, `ADD COLUMN IF NOT EXISTS default_value TEXT`), sắp thứ tự sau `105_alter_failed_sync_logs_dlq_v2.sql` (`internal/migrate/runner.go:145-147`).
  - Cập nhật domain `internal/domain/governance/master_rule.go:12-43` thêm `SkipTypeCast bool`.
  - Cập nhật repository `internal/infra/persistence/master/master_mapping_rule_repo_gorm.go:27-220,364-375`: SELECT `COALESCE(m.skip_type_cast, false)` và `COALESCE(m.default_value, v2.default_value)` (KHÔNG dùng `NULLIF` để bảo toàn `""`); hỗ trợ lưu `skip_type_cast` và `default_value` trong `Save` (cả nhánh `masterRuleUpsert` lẫn nhánh `UPDATE`/`INSERT` self-contained/nested).
  - Thêm helper validate `default_value` theo `data_type` trong `internal/api/master/master_rule_default_validator.go` (SRP) và nối vào `MasterMappingRuleHandler.Save` (`master_mapping_rule_handler.go:70-135`) + `MasterMappingRuleHandler.UpdateDataType` (`199-244`, dùng sentinel/nested field để phân biệt `không truyền` vs `set null` vs `set ""`).
  - Cập nhật `internal/app/commands/master/save_master_rule.go` và `internal/app/commands/master/update_column_metadata.go` (thêm `SkipTypeCast *bool`, `DefaultValueSet bool`, `DefaultValue *string`, không bật `pending_type_change`, và nối optional `WithPublisher` để bắn `schema.config.reload`).
- **Logs/Test:**
  - Viết unit test trong `update_column_metadata_test.go` và `master_mapping_rule_handler_test.go` (HTTP Fiber) phủ: lưu `skip_type_cast=true` + `default_value=""`, reset `default_value=null`, reject `default_value="abc"` trên `BIGINT`, và xác nhận `ddl_pending=false`.
  - Chạy `go build ./...`, `go vet ./...`, `go test ./... -count=1`.
- **Definition of Done:**
  - Build/vet/test PASS kèm biên lai `EV-...`; backward-compatible 100% với payload cũ không gửi `skip_type_cast`/`default_value`.

## Task 2 — Transmuter Type Guard, Mongo Restorer Protection, Flatten & Recon Parity (`centralized-data-service`)
- **Mô tả + Context (`file:line`):**
  - Cập nhật `internal/service/master/transmute/strategy.go:20-29` (`MappingRule`) và `internal/service/master/transmuter.go:64-76,1034-1045,1695-1704` nạp `COALESCE(m.skip_type_cast, false)` và `COALESCE(m.default_value, v2.default_value)`.
  - Tạo file đơn trách nhiệm `internal/service/master/type_guard.go`: `EvaluateStrictTypeGuard`, `ResolveTypedDefaultValue`, `matchesDataTypeStrict` hỗ trợ đủ Text, Integer, Numeric/Float, Boolean, Timestamp/Date, JSON/JSONB, UUID, ObjectID, Array, ENUM.
  - Gắn 1 lời gọi gọn trong `TransmuterModule.extractColumns` (`transmuter.go:1756-1827`) khi `r.SkipTypeCast == true` (tôn trọng `transform_fn` nếu có, không chạy `coerceForColumn` biến sai kiểu thành chuỗi như `false -> "false"`).
  - Vá `internal/service/master/transmute/flatten.go:93-135` không ghi đè giá trị đã bị `SkipTypeCast` xử lý (kể cả `nil`/`""`) bằng fallback `gjson.Get`.
  - Thêm cờ `colTypeFlagSkipTypeCast = "@skip_type_cast"` trong `transmuter_subset_array_utils.go:15-20,215-247`; bảo vệ cột mang cờ này trong `mongo_type_converter.go:83-102`, `mongo_bson_restorer.go:32-72,147-168`, `mongo_bson_dynamic_normalizer.go:179-277` (không ép lại kiểu theo `source_field_types`, không xóa default `""`/`nil`).
  - Đồng bộ `internal/service/recon/recon_tier_b.go:624-636` và `internal/service/recon/recon_rule_eval.go:15-61` sử dụng `master.EvaluateStrictTypeGuard`.
  - Thêm `InvalidateAllRuleCaches()` trên `TransmuterModule` (`transmuter.go:1089`) và nối vào `registerConfigReloadSubscribers` (`server_config_reload.go:16-54`, `server_setup.go:512-515`) qua variadic `onSchemaReload ...func()` (bảo toàn chữ ký cũ).
- **Logs/Test:**
  - Viết unit test đầy đủ trong `internal/service/master/type_guard_test.go` và bổ sung test trong `internal/service/recon/recon_rule_eval_test.go`: kiểm thử đủ ma trận kiểu dữ liệu (đặc biệt `TEXT` nhận `false` → `""`, `BIGINT` nhận `"abc"`/`false` → `0`/`nil`, `TIMESTAMPTZ` nhận `false` → `nil`, `JSONB` nhận `false` → `{}`/`nil`, `transform_fn`, `flatten`, MongoDB `CoerceRecordToBSONDoc` + `source_field_types`, Recon RowDiff B).
  - Chạy `go build ./...`, `go vet ./...`, `go test -race ./internal/service/master/... ./internal/service/recon/... ./internal/server/... -count=1`.
- **Definition of Done:**
  - Build/vet/race test PASS kèm biên lai `EV-...`; không vi phạm `forbidden_ifelse_files` hay `INV-1`/`L010`.

## Task 3 — Master Mapping UI (`cdc-cms-web`)
- **Mô tả + Context (`file:line`):**
  - Cập nhật trực tiếp `src/pages/MasterMappingFieldsPage.tsx` (trường optional `skip_type_cast?: boolean` trên `MasterRule`):
    - Trong bảng mapping rules (cột `Master Data Type` hoặc cột gọn bên cạnh): thêm Checkbox **Không ép kiểu** (`skip_type_cast`) + ô **Default** (`default_value`) hỗ trợ chọn nhanh `NULL`, `"" (rỗng)` hoặc nhập giá trị tùy chỉnh (gọi `PUT /api/v1/master-mapping-rules/:id/data-type`, cập nhật `handleToggleActive` giữ nguyên `skip_type_cast`/`default_value`).
    - Trong Modal `Tạo Master Mapping Rule thủ công` (`MasterMappingFieldsPage.tsx:1129-1280`): thêm tùy chọn Checkbox **Không ép kiểu** + ô **Default** khi tạo rule thủ công.
- **Logs/Test:**
  - Chạy `npx tsc -b --noEmit`, `npm run lint`, `npm run build` trong `cdc-cms-web`.
- **Definition of Done:**
  - Typecheck, lint, Vite production build PASS kèm biên lai `EV-...`.

## Task 4 — S5 Adversarial Audit, Security Gate & S6 Close
- **Mô tả:** Thực hiện đủ 6 bước S5 Audit (`git diff`, `wc -l`, concurrency/edge-case/multi-engine/security, biên lai `EV-...`, chạy `laya_gate.py run --stage dg3` + `review`), lưu vào `audit_report_skip_type_cast.md`, append `DONE` vào `05_progress_skip_type_cast.md`, chạy `verify_governance.py`.
- **Definition of Done:** `DG3` PASS + `verify_governance.py` PASSED 🟢.
