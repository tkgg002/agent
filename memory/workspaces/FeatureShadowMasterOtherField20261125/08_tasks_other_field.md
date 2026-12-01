# 08. Tasks — Chức năng `Other Field` (Shadow -> Master)

## Giai đoạn 1: Điều tra & Phản biện (S2 + S2.5 DG0) — Read-Only
- [x] **T1.1 (S2 Web):** Khảo sát chế độ tạo mapping thủ công và `json_subset` (cùng loại `value (json)` / `presence` / ...) trong `cdc-cms-web` (`src/pages/`, `src/components/`, `src/types/`, `src/services/`).
- [x] **T1.2 (S2 CMS Service):** Khảo sát schema DB, domain entity, command/query, API DTO, validation cho `mapping_rule_master` và `json_subset` trong `cdc-cms-service`.
- [x] **T1.3 (S2 Data Service - Transmute):** Khảo sát cách `centralized-data-service` thực thi `json_subset` (tất cả chiến lược transmute, `extractColumns`, directive/transform, multi-engine PG/Mongo/MySQL/CH, batch/event/full-run, sensitive masking, DDL generator).
- [x] **T1.4 (S2 Data Service - Recon/Heal):** Khảo sát cách Recon Segment B, Document Restorer, Auto-Heal xử lý `json_subset` (kiểm tra tuân thủ `L010`).
- [x] **T1.5 (S2.5 DG0):** Phản biện các giả định/edge-case, chạy `laya_gate.py run --stage dg0`.

## Giai đoạn 2: Thiết kế Giải pháp & Phê duyệt (S3 + DG1/DG2) — Propose-Only
- [x] **T2.1 (S3):** Viết phương án tối ưu duy nhất + Code Demo đầy đủ vào `09_tasks_solution_other_field.md` (ánh xạ 1-1 phát hiện F1..Fn, kiểm tra `forbidden_ifelse_files` & `god_file_loc`).
- [x] **T2.2 (DG1+DG2):** Chạy `laya_gate.py run --stage dg1` (gộp claims S-* & D-*), ghi log vào `05_progress_other_field.md`.
- [x] **T2.3 (User Gate):** Trình bày trực tiếp Code Demo + tóm tắt thiết kế cho User và DỪNG chờ `APPROVE`.

## Giai đoạn 3: Thực thi & Kiểm định (S4 -> S6) — CHỈ CHẠY SAU KHI CÓ `APPROVE`
- [x] **T3.1 (S4):** Tạo local restore-point, triển khai thay đổi ở 3 repo (`centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`), viết unit test bao phủ các edge-case.
- [x] **T3.2 (S4 Evidence):** Chạy `checks` & `test` (kèm `-race`) qua `evidence_run.py` trên từng repo để lấy biên lai `EV-...`.
- [x] **T3.3 (S5 Audit):** Thực hiện Mandatory Final Adversarial Audit (6 bước + `DG3` PASS + Security check), xuất `audit_report_other_field.md`.
- [x] **T3.4 (S6 Close):** Append `DONE` vào `05_progress_other_field.md`, chạy `verify_governance.py`.

## Giai đoạn 4: Khắc phục QC Audit (`QC-F1` – `QC-F9`, đã nhận User `APPROVE` ngày `2026-11-26`)
- [x] **T4.1 (S4 Red→Green — `centralized-data-service`):**
  - Context: `mongo_bson_dynamic_normalizer.go:109-244`, `mongo_bson_restorer.go:38-145,240-255`, `mongo_extjson_unwrapper.go:185-195`, `mongo_stale_field_pruner.go:22-33`, `transmuter_subset_array_utils.go:122-246,336-346`, `directive_other_fields.go:40-54`, `transmute/flatten.go:85-134`, `recon_rule_eval.go:63-136`, `recon_tier_b.go:697-705`.
  - Việc cần làm: Vá `QC-F1` (truyền `ctMap` lọc `@other_fields` trong `collectNestedObjectMetadata` & `hasNestedBSONObject`), `QC-F2` (tách cờ `colTypeFlagOtherTypePresence = "@other_type_presence"` độc lập khỏi `colTypeFlagTypePresence` & `colTypeFlagOtherFields`, áp kiểu bên trong sub-doc `@other_fields` và tuyệt đối cấm bơm phantom `null` lên root), `QC-F4` (unwrap Mongo ExtJSON trên `expected` khi `isMongoMaster`), `QC-F5` (case-insensitive `IsTypePresenceRule` / `ParseTypePresenceFields` / `IsOtherFieldsTypePresenceRule`), `QC-F8` (không rò rỉ `colsParent` vào dòng con cho `@other_fields`/`@type_presence:@other_fields` trong `flatten.go`), `QC-F9` (xóa 3 hàm wrapper dead code).
  - DoD: Test tái hiện RED trước khi sửa, sau khi sửa toàn bộ `go build`, `go vet`, `go test -race` PASS có biên lai `EV-...`.
- [x] **T4.2 (S4 Red→Green — `cdc-cms-service`):**
  - Context: `master_mapping_rule_repo_gorm.go:95-215`, `master_mapping_rule_handler.go:90-240`, `update_column_metadata.go:58-102`.
  - Việc cần làm: Vá `QC-F3` (khi `rule.MappingV2ID != 0`, câu `UPDATE` bảo toàn `m.source_field` hiện hữu thay vì ghi đè bằng alias `v2.target_column`; dùng `CURRENT_TIMESTAMP` chuẩn ANSI để chạy thực thi SQL thật trên cả PostgreSQL lẫn SQLite), `QC-F6` (khóa whitelist `data_type` nhóm JSON/Text cho directive `@other_fields` / `@type_presence:` ở cả `Save` và `UpdateColumnMetadataHandler`), `QC-F7` (thêm `dbutil.IsValidColumnName` ở `Save`).
  - DoD: Thêm `master_mapping_rule_repo_gorm_test.go` chạy SQL thật qua SQLite in-memory (`ATTACH DATABASE ':memory:' AS cdc_system`) xác nhận `Save` bảo toàn `m.source_field`, cùng test HTTP & command cho `QC-F6/F7`; toàn bộ `go build`, `go vet`, `go test` PASS có biên lai `EV-...`.
- [x] **T4.3 (S4 — `cdc-cms-web`):**
  - Context: `src/pages/MasterMappingFieldsPage.tsx:250-266,471-530,878-895,1148-1158`.
  - Việc cần làm: Vá `QC-F3` (`handleToggleActive` chỉ gửi `source_field`/`data_type`/`transform_fn` khi `!rule.mapping_v2_id`), `QC-F6` (hiển thị chọn `transform_fn` thêm cho ClickHouse `String` trên các rule JSON Subset / `@other_fields`), `QC-F7` (kiểm tra `if (jsonSubsetMode)` trước `if (nested)` và xóa `nestedPath` khi bật `jsonSubsetMode`). Giữ nguyên Modal inline theo lệnh User.
  - DoD: `npx tsc -b --noEmit` & `npm run build` PASS có biên lai `EV-...`.
- [x] **T4.4 (S5/S6 — Full Verification & Governance):**
  - Chạy đầy đủ `DG3` Mode A (`laya_gate.py run --stage dg3`) và Mode B (`laya_gate.py review`) sau lần sửa cuối, xuất `audit_report_qc_fix_20261126.md`, append `DONE` vào `05_progress_other_field.md`, chạy `verify_governance.py`.
