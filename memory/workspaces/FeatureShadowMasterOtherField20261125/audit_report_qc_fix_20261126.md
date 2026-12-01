---
tier: T2
project: data-hub
suffix: qc_fix_20261126
parent_suffix: other_field
status: COMPLETED
completed_at: 2026-11-26T09:35:30+07:00
---

# Audit & Validation Report (Tier T2) — Khắc phục QC (`QC-F1` – `QC-F9`) cho `Other Field`

> Báo cáo hợp nhất cho đợt khắc phục QC sau khi User `APPROVE` (2026-11-26): toàn bộ 9 phát hiện mã nguồn (`QC-F1`..`QC-F9`) từ `audit_report_qc_other_field_20261126.md` đã được tái hiện RED trước khi sửa, vá theo giải pháp tại `09_tasks_solution_qc_fix_20261126.md`, và kiểm chứng với 20 biên lai `EV-20261126...` mới cùng cả 2 cổng `DG3` Mode A và Mode B.

---

## (a) Phản biện từng dòng `git diff` & Kiểm soát Kích thước File (`wc -l`)

### 1. `centralized-data-service`
| File | Trạng thái | LOC (`wc -l`) | Khắc phục QC & Kiểm soát Kiến trúc (`< 600` LOC) |
| :--- | :---: | :---: | :--- |
| `internal/service/master/transmuter_subset_array_utils.go` | MOD | 346 | **`QC-F2` + `QC-F5` + `QC-F9` + `QC-F1`:** Thêm cờ tách biệt `colTypeFlagOtherTypePresence = "@other_type_presence"` và `isOtherFieldsTypePresenceColType`; `IsTypePresenceRule` / `ParseTypePresenceFields` chuẩn hóa `strings.ToLower`; truyền variadic `colTypes` vào `hasNestedBSONObject` (`INV-1`); xóa 3 hàm wrapper dead code (`isTypePresenceRule`, `parseTypePresenceFields`, `buildTypePresenceSubset`). |
| `internal/service/master/directive_other_fields.go` | MOD | 270 | **`QC-F5`:** `IsOtherFieldsTypePresenceRule` cắt prefix theo độ dài `len(typePresencePrefix)` sau kiểm tra case-insensitive. |
| `internal/service/master/mongo_bson_dynamic_normalizer.go` | MOD | 288 | **`QC-F1`:** `collectNestedObjectMetadata(doc, ctMap)` lọc bỏ cả `isOtherFieldsColType(ctMap[k])` lẫn `isOtherFieldsTypePresenceColType(ctMap[k])`; `normalizeTopLevelSnakeToCamelDynamic` truyền `ctMap` vào `hasNestedBSONObject(doc, ctMap)`. |
| `internal/service/master/mongo_bson_restorer.go` | MOD | 578 | **`QC-F2`:** `extractTypePresenceMetadata` bỏ qua `isOtherFieldsTypePresenceColType`; thêm `extractOtherFieldsTypePresenceMetadata` tách riêng `otherTypeMap` khỏi root `typeMap`; thêm `applyOtherFieldsBSONTypes` / `applyExistingBSONTypeAtPath` chỉ áp kiểu trên khóa đang tồn tại bên trong sub-doc `@other_fields`, tuyệt đối không bơm phantom `null` lên root. |
| `internal/service/master/mongo_extjson_unwrapper.go` | MOD | 384 | **`QC-F2`:** `extractValueSubsetMetadata` bỏ qua thêm `isOtherFieldsTypePresenceColType(colTypes[k])`. |
| `internal/service/master/mongo_stale_field_pruner.go` | MOD | 36 | **`QC-F2`:** `StaleMongoKeysToPrune` bỏ qua thêm `isOtherFieldsTypePresenceColType(ctMap[k])` để không sinh `$unset` thừa cho cột metadata đã strip. |
| `internal/service/master/transmute/flatten.go` | MOD | 392 | **`QC-F8`:** Tập `directiveCols` (mọi rule `source_field` bắt đầu bằng `@`) không kế thừa `colsParent[k]` và không chạy gjson fallback trên `rawStr`; giữ nguyên giá trị từ `colsElem[k]` (kể cả `nil` khi gắn `null_if_empty`). |
| `internal/service/recon/recon_rule_eval.go` | MOD | 144 | **`QC-F4`:** Mở rộng `formatReconDiffVal(v, isDirective, isMongoMaster ...bool)` (`INV-1`); khi `isMongoMaster == true`, mở vỏ Mongo ExtJSON qua `master.NormalizeMongoExtJSONDeep(..., master.ExtJSONModeUnwrapPlain)` khớp hoàn toàn layout `"2006-01-02T15:04:05.000Z"` và hex `ObjectID` của MongoDB. |
| `internal/service/recon/recon_tier_b.go` | MOD | 856 (+2/-2) | **`QC-F4`:** Truyền `isMongoMaster` vào 2 lời gọi `formatReconDiffVal` tại dòng 700 và 703 (không thêm `if/else` vào `forbidden_ifelse_files`). |
| `internal/service/master/directive_other_fields_test.go` | MOD | 398 | Bổ sung 3 bài test Red→Green cho `QC-F1`, `QC-F2`, `QC-F5`. |
| `internal/service/master/transmute/strategy_test.go` | MOD | 391 | Bổ sung bài test Red→Green `TestFlatten_OtherFieldsNullIfEmptyDoesNotLeakParent` (`QC-F8`). |
| `internal/service/recon/recon_rule_eval_test.go` | MOD | 99 | Bổ sung bài test Red→Green `TestReconRuleEval_MongoExtJSONUnwrapNoFalseDrift` (`QC-F4` + `QC-F5`, kiểm chứng cả MongoDB lẫn PostgreSQL). |

### 2. `cdc-cms-service`
| File | Trạng thái | LOC (`wc -l`) | Khắc phục QC & Kiểm soát Kiến trúc (`< 600` LOC) |
| :--- | :---: | :---: | :--- |
| `internal/infra/persistence/master/master_mapping_rule_repo_gorm.go` | MOD | 414 | **`QC-F3`:** Trong `Save` nhánh `rule.ID != 0`, dùng `CASE WHEN NULLIF(?, 0) IS NOT NULL THEN COALESCE(NULLIF(source_field, ''), ?) ELSE COALESCE(NULLIF(?, ''), source_field) END` bảo toàn `m.source_field` gốc của rule liên kết `mapping_v2_id > 0`; chuẩn hóa `CURRENT_TIMESTAMP` (ANSI SQL cho cả PostgreSQL và SQLite). |
| `internal/infra/persistence/master/master_mapping_rule_repo_gorm_test.go` | NEW | 212 | **`QC-F3` + `L001`:** Bài test SQLite in-memory (`ATTACH DATABASE ':memory:' AS cdc_system`) thực thi trực tiếp toàn bộ 3 nhánh SQL của `masterRuleRepoGorm.Save` (v2-linked nested toggle, self-contained `@other_fields` insert/toggle, và branch `(a)` shadow-mirror upsert). |
| `internal/app/commands/master/update_column_metadata.go` | MOD | 130 | **`QC-F6`:** Thêm `ErrIncompatibleDirectiveDataType`, `IsJSONDirectiveSourceField`, `IsDirectiveJSONCompatibleType`; chặn đổi kiểu cột `@other_fields` / `@type_presence:` sang kiểu không tương thích JSON/Text. |
| `internal/api/master/master_mapping_rule_handler.go` | MOD | 348 | **`QC-F6` + `QC-F7`:** `Save` kiểm tra `dbutil.IsValidColumnName(req.TargetColumn)` và chặn kiểu không thuộc JSON/Text cho directive (`HTTP 400`); `UpdateDataType` ánh xạ `ErrIncompatibleDirectiveDataType` sang `HTTP 400`. |
| `internal/api/master/master_mapping_rule_handler_test.go` | MOD | 224 | Bổ sung 4 test case Red→Green cho `QC-F6` và `QC-F7`. |
| `internal/app/commands/master/update_column_metadata_test.go` | MOD | 207 | Bổ sung bài test Red→Green cho `QC-F6`. |

### 3. `cdc-cms-web`
| File | Trạng thái | LOC (`wc -l`) | Khắc phục QC & Ghi chú Kiến trúc |
| :--- | :---: | :---: | :--- |
| `src/pages/MasterMappingFieldsPage.tsx` | MOD | 1463 | **`QC-F3` + `QC-F6` + `QC-F7`:** `handleToggleActive` chỉ gửi `source_field`/`data_type`/`transform_fn` khi `!rule.mapping_v2_id`; đảo `if (jsonSubsetMode)` lên trước `if (nested)` trong `handleCreateMapping` và reset `nestedPath` khi bật `jsonSubsetMode`; mở dropdown `transform_fn` thêm cho ClickHouse `String`. **Ngoại lệ `god_file_loc = 600`:** giữ Modal inline đúng chỉ thị trực tiếp của User. |

---

## (b) Phản biện Concurrency, Edge-Case & Security (Anti-Smoke-Test Speculation)

1. **Red→Green thực chất (Gate G2):** Trước khi sửa mã sản xuất, toàn bộ 8 kịch bản (`QC-F1`, `QC-F2`, `QC-F3`, `QC-F4`, `QC-F5`, `QC-F6` Save & UpdateMetadata, `QC-F7`, `QC-F8`) đều được chạy tái hiện lỗi thất bại đỏ rõ ràng (bao gồm xóa mất `extra_code`/`status` ở `QC-F1`, bơm `extraNull:<nil>`/`unmappedNull:<nil>` ở `QC-F2`, rò rỉ `parent_huge` ở `QC-F8`, lệch chuỗi ExtJSON vs native BSON ở `QC-F4`).
2. **Thực thi SQL thật thay vì stub (`L001`):** `master_mapping_rule_repo_gorm_test.go` thực thi câu SQL `Save`/`List`/`GetByID`/`GetByTargetColumn` trực tiếp trên SQLite in-memory với schema `cdc_system` (biên lai `EV-20261126T093304-3e11`), chấm dứt tình trạng che giấu SQL chưa chạy sau `stubMasterRuleRepo`.
3. **Multi-worker Concurrency (`-race`):** Toàn bộ hàm mới thêm (`extractOtherFieldsTypePresenceMetadata`, `applyOtherFieldsBSONTypes`, `applyExistingBSONTypeAtPath`, `canonicalizeReconJSONVal`, `directiveCols` trong `flatten.go`) đều cấp phát cục bộ trên stack/goroutine, không chia sẻ trạng thái mutable; đã kiểm chứng với `-race` qua các biên lai `EV-20261126T093258-133f`..`EV-20261126T093341-b84f` và `EV-20261126T093304-3e11`..`EV-20261126T093317-c42e`.
4. **Security & PII Scan (`/security-agent`, `B-SEC-02`):** Đã quét toàn bộ 1.709 dòng diff trên 3 repo: không chứa credential/secret/URI cứng, không nối chuỗi SQL chưa parameterized, không log `_raw_data` hay payload nghiệp vụ.
5. **Giới hạn phạm vi kiểm chứng (Minh bạch, không suy diễn):**
   - Tất cả 20 biên lai ở mục (c) là kiểm chứng tầng `build`, `vet`, `tsc`, `vite build`, unit test, SQLite repo test và `-race` test.
   - Chưa thao tác trực tiếp trên trình duyệt live hay cụm worker/PostgreSQL/MongoDB triển khai; cần khởi động lại 3 service để nghiệm thu trên môi trường thực.

---

## (c) Bảng Biên lai Bằng chứng Vật lý Mới Nhất (`EV-20261126...`)

| Repo | Lệnh kiểm chứng | Kết quả | Biên lai (`06_evidence/`) |
| :--- | :--- | :---: | :--- |
| `centralized-data-service` | `go build ./...` | PASS (`exit=0`) | `EV-20261126T093249-c44b` |
| `centralized-data-service` | `go vet ./...` | PASS (`exit=0`) | `EV-20261126T093257-ca18` |
| `centralized-data-service` | `go test -race ./internal/service/master -run TestMongoBSONRestorer_OtherFields -count=1` (`QC-F1`, `QC-F2`) | PASS (`exit=0`) | `EV-20261126T093258-133f` |
| `centralized-data-service` | `go test -race ./internal/service/master -run TestMongoBSONRestorer_ProtectsOtherFields -count=1` | PASS (`exit=0`) | `EV-20261126T093306-7172` |
| `centralized-data-service` | `go test -race ./internal/service/master -run TestDirectiveCaseInsensitive -count=1` (`QC-F5`) | PASS (`exit=0`) | `EV-20261126T093310-0862` |
| `centralized-data-service` | `go test -race ./internal/service/master -run TestBuildOtherFields -count=1` | PASS (`exit=0`) | `EV-20261126T093314-1cd1` |
| `centralized-data-service` | `go test -race ./internal/service/master -run TestExtractColumns_OtherFields -count=1` | PASS (`exit=0`) | `EV-20261126T093317-ef04` |
| `centralized-data-service` | `go test -race ./internal/service/master -run TestPaymentV2_RuleFlagDriven -count=1` | PASS (`exit=0`) | `EV-20261126T093320-de76` |
| `centralized-data-service` | `go test ./internal/service/master -run TestApplySourceFieldTypes -count=1` | PASS (`exit=0`) | `EV-20261126T093324-b57a` |
| `centralized-data-service` | `go test ./internal/service/master -run TestMongoBSON -count=1` | PASS (`exit=0`) | `EV-20261126T093327-f219` |
| `centralized-data-service` | `go test -race ./internal/service/master/transmute/... -count=1` (`QC-F8`) | PASS (`exit=0`) | `EV-20261126T093329-119f` |
| `centralized-data-service` | `go test -race ./internal/service/recon -run TestReconRuleEval -count=1` (`QC-F4`, `QC-F5`) | PASS (`exit=0`) | `EV-20261126T093331-256a` |
| `centralized-data-service` | `go test -race ./internal/service/recon -run TestShouldSkipMongoRowDiff -count=1` | PASS (`exit=0`) | `EV-20261126T093341-b84f` |
| `cdc-cms-service` | `go build ./...` | PASS (`exit=0`) | `EV-20261126T093300-51b8` |
| `cdc-cms-service` | `go vet ./...` | PASS (`exit=0`) | `EV-20261126T093303-6d26` |
| `cdc-cms-service` | `go test -race ./internal/infra/persistence/master/... -count=1` (`QC-F3` real SQLite) | PASS (`exit=0`) | `EV-20261126T093304-3e11` |
| `cdc-cms-service` | `go test -race ./internal/api/master/... -count=1` (`QC-F6`, `QC-F7`) | PASS (`exit=0`) | `EV-20261126T093307-ba4e` |
| `cdc-cms-service` | `go test -race ./internal/app/commands/master -run TestUpdateColumnMetadataHandler -count=1` (`QC-F6`) | PASS (`exit=0`) | `EV-20261126T093317-c42e` |
| `cdc-cms-web` | `npx tsc -b --noEmit` | PASS (`exit=0`) | `EV-20261126T093320-d9a3` |
| `cdc-cms-web` | `npm run build` | PASS (`exit=0`) | `EV-20261126T093324-bd6c` |

---

## (d) Self-Healing Summary
- Đã hoàn thành đầy đủ vòng Self-Healing `S5 → S3 → S4 → S5`: tách hồ sơ giải pháp mới (`01_requirements_qc_fix_20261126.md`, `08_tasks_qc_fix_20261126.md`, `09_tasks_solution_qc_fix_20261126.md`, tuân thủ `L004 <= 800` dòng), qua `DG1`/`DG2`, chủ động phát hiện và vá thêm `mongo_stale_field_pruner.go:27` & `hasNestedBSONObject` (`transmuter_subset_array_utils.go:334`) nhờ áp dụng ngay bài học `L088`, và tránh lỗi trùng substring giữa `@other_fields` và `@other_type_presence`.

---

## (e) Kết quả Decision Gates Đợt Khắc phục (`DG1` – `DG3` Mode A + Mode B)
- **DG1 & DG2 (S3 Self-Healing):** Đạt cổng kiểm định (`06_laya_summary_dg1_20261126T092457.json` & `06_laya_summary_dg2_20261126T092457.json`, `trusted_rounds: ["r1", "r2", "r3"]`, 3 `ACCEPT` + 1 `FLAG` đã `resolve` kèm `REF:`).
- **DG3 Mode A (sau lần sửa code cuối):** Đạt cổng kiểm định (`06_laya_summary_dg3_20261126T093428.json`, engine VegaML `:8222`, `trusted_rounds: ["r1", "r2"]`, 3 `ACCEPT` + 1 `FLAG` `A-FIX-1` đã `resolve` kèm `REF:` và biên lai `EV-20261126T093258-133f`).
- **DG3 Mode B (`laya_gate.py review` sau lần sửa code cuối):** Đạt cổng kiểm định (`06_laya_summary_dg3review_20261126T093440.json`, toàn bộ 15 tệp trong diff nhận `ACCEPT`, confidence `0.5312`–`0.6865`).

---

## (f) Definition of Done Checklist (`G1–G8`)
- [x] **G1 (Requirements Traceability):** Khắc phục đầy đủ toàn bộ 9 mục `QC-F1`..`QC-F9`, giữ Modal inline trong `MasterMappingFieldsPage.tsx` và giữ đủ cả 2 cơ chế `@other_fields` & `@type_presence:@other_fields`.
- [x] **G2 (Red→Green):** Toàn bộ ca lỗi `QC-F1`..`QC-F8` đều đã tái hiện thất bại đỏ trước khi sửa rồi chuyển xanh sau khi vá (`EV-20261126T093258-133f`..`EV-20261126T093341-b84f`, `EV-20261126T093304-3e11`..`EV-20261126T093317-c42e`).
- [x] **G3 (Checks & Tests):** Toàn bộ build, vet, tsc, Vite build, unit test, SQLite repo test và `-race` test đều PASS (`EV-20261126T093249-c44b`..`EV-20261126T093341-b84f`).
- [x] **G4 (Edge-case & Concurrency):** Bảo vệ chống xóa cột top-level, chống phantom root `null`, bảo toàn `m.source_field` v2-linked, đồng bộ unwrap ExtJSON MongoDB Recon, chặn `flatten` parent bleed, kiểm tra `-race` (`EV-20261126T093258-133f`, `EV-20261126T093329-119f`, `EV-20261126T093331-256a`, `EV-20261126T093304-3e11`).
- [x] **G5 (Regression):** Các bộ test hồi quy `master`, `transmute`, `recon`, `cdc-cms-service` đều PASS (`EV-20261126T093306-7172`, `EV-20261126T093320-de76`, `EV-20261126T093324-b57a`, `EV-20261126T093327-f219`, `EV-20261126T093341-b84f`, `EV-20261126T093304-3e11`).
- [x] **G6 (Output Correctness):** Kiểm chứng chính xác đầu ra MongoDB BSON, PostgreSQL JSONB, ClickHouse `String`, `flatten`, và SQLite `mapping_rule_master` (`EV-20261126T093258-133f`, `EV-20261126T093329-119f`, `EV-20261126T093331-256a`, `EV-20261126T093304-3e11`).
- [x] **G7 (Adversarial Audit + DG3 Mode A & B + Security):** Đã hoàn tất audit từng dòng + cả `DG3` Mode A (`06_laya_summary_dg3_20261126T093428.json`) & Mode B (`06_laya_summary_dg3review_20261126T093440.json`) + security scan sạch.
- [x] **G8 (Physical Evidence):** Lưu trọn 20 biên lai `EV-20261126...` mới trong `06_evidence/`, báo cáo tại `audit_report_qc_fix_20261126.md` và nhật ký tại `05_progress_other_field.md`.

---

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)
- **Áp dụng thực tế các bài học vừa rút ra trong chính đợt vá này:**
  - **`L001`:** Viết `master_mapping_rule_repo_gorm_test.go` chạy thực tế trên SQLite in-memory cho cả 3 nhánh SQL của `Save`, tách tải trọng `handleToggleActive` cho rule có `mapping_v2_id > 0`, và chạy đủ cả `DG3` Mode A & Mode B sau lần sửa cuối.
  - **`L088`:** Quét toàn bộ hàm đọc tài liệu trong bộ khôi phục MongoDB và phát hiện thêm 2 điểm bảo vệ (`mongo_stale_field_pruner.go:27` và `hasNestedBSONObject` tại `transmuter_subset_array_utils.go:334`), đồng thời đặt tên cờ `@other_type_presence` tách rời hoàn toàn substring khỏi `@other_fields` và `@type_presence`.
  - **`L004`:** Tách hồ sơ giải pháp sang suffix mới `qc_fix_20261126` thay vì làm phình `09_tasks_solution_other_field.md` quá trần 800 dòng.
  - **`L010` & `INV-1`:** 0% hardcode tên cột đích, giữ nguyên tương thích chữ ký hàm cũ bằng tham số variadic.
- Không phát sinh bài học sai lầm mới ngoài 2 bài học `L001` và `L088` đã được chèn vào `lessons.md` và đồng bộ `INDEX.md` trong cùng ngày `2026-11-26`.
