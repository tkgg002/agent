---
tier: T2
project: data-hub
suffix: other_field
status: COMPLETED
completed_at: 2026-11-25T16:54:20+07:00
---

# Audit & Validation Report (Tier T2) — Chức năng `Other Field` (Shadow → Master)

> Báo cáo hợp nhất duy nhất cho Tier T2 (bao gồm Validation kèm biên lai `EV-...`, báo cáo thực thi và 6 mục Mandatory Final Adversarial Audit S5).

---

## (a) Phản biện từng dòng `git diff` & Kiểm soát Kích thước File (`wc -l`)

### 1. `centralized-data-service`
| File | Trạng thái | LOC (`wc -l`) | Thay đổi & Đánh giá Kiến trúc |
| :--- | :---: | :---: | :--- |
| `internal/service/master/directive_registry.go` | NEW | 66 | `FieldDirectiveFunc` + `fieldDirectiveRegistry` + `EvaluateFieldDirective` đúng chuẩn `system_overview_and_design_pattern.md §4.4`; gom `@type_presence:` (hỗ trợ cả `{...}` và `@other_fields`). |
| `internal/service/master/directive_other_fields.go` | NEW | 269 | `IsOtherFieldsRule`, `IsOtherFieldsTypePresenceRule`, `BuildOtherFieldsSubset`, `BuildOtherFieldsTypePresenceSubset`, `detectOtherFieldBsonType` (xử lý chuẩn `json.Number` → `long`/`double`, `nil` → `null`, EJSON wrappers). |
| `internal/service/master/transmuter_subset_array_utils.go` | MOD | 346 | Thêm `ParseJSONValueSubsetFields` và gắn cờ `colTypeFlagOtherFields = "@other_fields"` trong `buildColTypesFromRules` (0% hardcode tên cột — `L010`). |
| `internal/service/master/transmuter.go` | MOD | +36/-6 | Thay nhánh hardcoded `if isTypePresenceRule` trong `extractColumns` bằng 1 lời gọi generic `EvaluateFieldDirective` + hỗ trợ `ApplyTransform` và `coerceForColumn`. Không thêm `if/else` phân nhánh theo directive vào `forbidden_ifelse_files`. |
| `internal/service/master/mongo_bson_restorer.go` | MOD | 495 | Bỏ qua cột mang cờ `isOtherFieldsColType(colTypes[k])` trong `extractTypePresenceMetadata`, truyền `colTypes` xuống normalizer. |
| `internal/service/master/mongo_extjson_unwrapper.go` | MOD | 383 | Bỏ qua cột mang cờ `isOtherFieldsColType(colTypes[k])` trong `extractValueSubsetMetadata` → không xóa/bung phẳng sub-document `other_fields`. |
| `internal/service/master/mongo_bson_dynamic_normalizer.go` | MOD | 287 | Bảo vệ cột `isOtherFieldsColType(ctMap[k])` (variadic `colTypes ...map[string]string`, backward-compatible `INV-1`) ở `pruneRedundantFlatColumnsDynamic`, `normalizeTopLevelSnakeToCamelDynamic`, `pruneAbsentOrBlankTopLevelFields`. |
| `internal/service/recon/recon_rule_eval.go` | NEW | 136 | Đánh giá directive `@other_fields` & `@type_presence:@other_fields` cho `RunRowDiffB` + canonical JSON compare hỗ trợ cả PostgreSQL JSONB string lẫn MongoDB `primitive.D`. |
| `internal/service/recon/recon_tier_b.go` | MOD | +6/-20 | Giảm 14 dòng trong `forbidden_ifelse_files`; thêm `COALESCE(NULLIF(m.transform_fn, ''), v2.transform_fn)` và ủy quyền sang `resolveReconRuleExpected` / `formatReconDiffVal`. |
| `internal/service/master/directive_other_fields_test.go` | NEW | 317 | Unit test cho flat, Debezium object/stringified, non-Debezium `"after"`, nested partial/full, stringified root, flatten element, `Type/Presence`, `TransformFn`, ClickHouse `String`, MongoDB BSON Restorer. |
| `internal/service/recon/recon_rule_eval_test.go` | NEW | 61 | Unit test Segment B RowDiff cho PG JSONB, MongoDB `primitive.D`, `@type_presence:@other_fields` skip vs `@other_fields` preserve. |

### 2. `cdc-cms-service`
| File | Trạng thái | LOC (`wc -l`) | Thay đổi & Đánh giá |
| :--- | :---: | :---: | :--- |
| `internal/api/master/master_mapping_rule_handler.go` | MOD | 337 | Mặc định `req.DataType = "JSONB"` nếu API tạo `@other_fields` hoặc `@type_presence:` bỏ trống `data_type`. |
| `internal/infra/persistence/master/master_mapping_rule_repo_gorm.go` | MOD | 411 | Bảo vệ nhánh `UPDATE` (`rule.ID != 0`) bằng `COALESCE(NULLIF(?, ''), source_field)` và `COALESCE(NULLIF(?, ''), data_type)`. |
| `internal/api/master/master_mapping_rule_handler_test.go` | NEW | 157 | HTTP Fiber test cho cả 2 chế độ `@other_fields`, `@type_presence:@other_fields`, default `JSONB`, ClickHouse `String`, và toggle active. |

### 3. `cdc-cms-web`
| File | Trạng thái | LOC (`wc -l`) | Thay đổi & Đánh giá |
| :--- | :---: | :---: | :--- |
| `src/pages/MasterMappingFieldsPage.tsx` | MOD | 1446 (+97/-35) | Giữ nguyên Modal trực tiếp trong trang theo yêu cầu User. Bổ sung Checkbox **Other Field** dùng chung cho cả `Value (JSON)` (`@other_fields`) và `Type/Presence` (`@type_presence:@other_fields`), ẩn `Fields (Shadow)` khi tick, kiểm tra trùng cột/trùng loại Other Field, hiển thị Tag `Other Field (Value)` / `Other Field (Type/Presence)` trong bảng, lọc `@...`/`{...}` khỏi `availableColumns`, và vá `handleToggleActive` gửi kèm `source_field`/`source_path`/`data_type`/`transform_fn`. |

---

## (b) Phản biện Concurrency, Edge-Case & Security (Anti-Smoke-Test Speculation)

1. **Multi-worker Concurrency (`processBatch` 10 goroutines):**
   - `fieldDirectiveRegistry` chỉ đăng ký tại `init()` trước `main()`; trong quá trình xử lý lô chỉ thực hiện đọc đồng thời và `BuildOtherFieldsSubset` cấp phát map mới trên mỗi dòng qua `decodeOtherFieldsPayload` nên không chia sẻ mutable state giữa các goroutine. Ở tầng unit test đã kiểm chứng Go race detector (`-race`) trên `service/master` và `service/recon` (`EV-20261125T165050-6a07`, `EV-20261125T165123-765c`, `EV-20261125T165128-7fed`).
2. **Batch / Event / Debouncer / Cache Invalidation:**
   - `TransmuterModule.loadRules` chỉ nạp rule `is_active = true AND status = 'approved'`. Khi operator duyệt thêm cột mới và Apply DDL, `InvalidateRuleCache` (`transmuter.go:1089`) xóa cache để các batch/event kế tiếp tự loại trừ field mới khỏi `@other_fields` và `@type_presence:@other_fields`.
   - Không sửa `BatchBuffer`, `TableDebouncer`, `AckWait/InProgress`, hay watermark cursor (`CP-1..CP-3` không bị tác động).
3. **Đa nguồn / Đa chiến lược / Đa đích:**
   - `copy_1_to_1` & `multi_shadow`: hỗ trợ flat JSON (merged) lẫn Debezium envelope (`after` object hoặc stringified JSON), không unwrap nhầm business field `"after"`.
   - `flatten`: leaf fallback khi root segment không có trong element JSON (`items.sku` → `sku`).
   - **4 Engine đích:** PostgreSQL (`JSONB`), MySQL (`JSON`), ClickHouse (`String`), MongoDB (giữ nguyên sub-document `bson.M` cho `@other_fields` bất kể tên cột đích nhờ cờ `colTypeFlagOtherFields`; `@type_presence:@other_fields` tự động nhận cờ `colTypeFlagTypePresence`).
4. **Security & PII Audit (`/security-agent`):**
   - Đã rà soát toàn bộ diff trên 3 repo: không chứa secret/credential/URI cứng, không nối chuỗi SQL chưa parameterized, không log `_raw_data` hay payload `other_fields` (`transmuter.go:1720-1743` chỉ log `target_column`, `source_field`, `transform_fn`, `err` — tuân thủ `B-SEC-02`).
5. **Giới hạn môi trường kiểm chứng (Minh bạch, không suy diễn):**
   - Toàn bộ lệnh build, vet, typecheck, Vite bundle build, unit test và `-race` test đều có biên lai `EV-...` ở mục (c).
   - `TestCreateMasterHandler_LivePostgres_EnforcesMongoDefaultDatabase` (`cdc-cms-service/internal/app/commands/master`) thất bại cục bộ với `shadow_binding_not_found` do phụ thuộc dữ liệu Postgres cục bộ (thuộc `INV-5` trong `review_profile.md`, không liên quan tới thay đổi này).
   - Chưa thực hiện kiểm thử UI trên trình duyệt và cụm DB/worker live trong phiên này; cần reload/restart 3 service để nghiệm thu trên môi trường triển khai.

---

## (c) Bảng Biên lai Bằng chứng Vật lý (`EV-...`)

| Repo | Lệnh kiểm chứng | Kết quả | Biên lai (`06_evidence/`) |
| :--- | :--- | :---: | :--- |
| `centralized-data-service` | `go build ./...` | PASS (`exit=0`) | `EV-20261125T164810-268b` |
| `centralized-data-service` | `go vet ./...` | PASS (`exit=0`) | `EV-20261125T164819-650e` |
| `centralized-data-service` | `go test ./internal/service/master/... -v -count=1 -run TestBuildOtherFields` | PASS (`exit=0`) | `EV-20261125T164853-6d1c` |
| `centralized-data-service` | `go test ./internal/service/master/... -v -count=1 -run TestExtractColumns_OtherFields` | PASS (`exit=0`) | `EV-20261125T164857-b402` |
| `centralized-data-service` | `go test ./internal/service/master/... -v -count=1 -run TestMongoBSONRestorer_ProtectsOtherFields` | PASS (`exit=0`) | `EV-20261125T164859-efcc` |
| `centralized-data-service` | `go test ./internal/service/master/... -v -count=1 -run TestPaymentV2_RuleFlagDriven` | PASS (`exit=0`) | `EV-20261125T164901-6a9e` |
| `centralized-data-service` | `go test ./internal/service/recon/... -v -count=1 -run TestReconRuleEval` | PASS (`exit=0`) | `EV-20261125T164902-97db` |
| `centralized-data-service` | `go test ./internal/service/recon/... -v -count=1 -run TestShouldSkipMongoRowDiff` | PASS (`exit=0`) | `EV-20261125T164904-c973` |
| `centralized-data-service` | `go test ./internal/service/master/transmute/... -count=1` | PASS (`exit=0`) | `EV-20261125T164924-b0f3` |
| `centralized-data-service` | `go test ./internal/service/master -run TestMongoBSON -count=1` | PASS (`exit=0`) | `EV-20261125T164925-eaf1` |
| `centralized-data-service` | `go test ./internal/service/master -run TestApplySourceFieldTypes -count=1` | PASS (`exit=0`) | `EV-20261125T164928-bac0` |
| `centralized-data-service` | `go test ./internal/service/master -run TestResolveRuleGJSONValue -count=1` | PASS (`exit=0`) | `EV-20261125T164930-2015` |
| `centralized-data-service` | `go test ./internal/service/master -run TestUnwrapMongoExtJSON -count=1` | PASS (`exit=0`) | `EV-20261125T164932-2bb6` |
| `centralized-data-service` | `go test ./internal/service/master -run TestCoerceForColumn -count=1` | PASS (`exit=0`) | `EV-20261125T164933-0df0` |
| `centralized-data-service` | `go test ./internal/service/master -run TestExtractColumns_JSONBWithExtJSONTransforms -count=1` | PASS (`exit=0`) | `EV-20261125T164935-16d8` |
| `centralized-data-service` | `go test -race ./internal/service/master -run TestBuildOtherFields -count=1` | PASS (`exit=0`) | `EV-20261125T165050-6a07` |
| `centralized-data-service` | `go test -race ./internal/service/master -run TestExtractColumns_OtherFields -count=1` | PASS (`exit=0`) | `EV-20261125T165123-765c` |
| `centralized-data-service` | `go test -race ./internal/service/recon -run TestReconRuleEval -count=1` | PASS (`exit=0`) | `EV-20261125T165128-7fed` |
| `cdc-cms-service` | `go build ./...` | PASS (`exit=0`) | `EV-20261125T164822-9e8e` |
| `cdc-cms-service` | `go vet ./...` | PASS (`exit=0`) | `EV-20261125T164825-5ad6` |
| `cdc-cms-service` | `go test ./internal/api/master/... -run TestMasterMappingRuleHandler_SaveOtherFieldsBothModes -v -count=1` | PASS (`exit=0`) | `EV-20261125T164826-fb79` |
| `cdc-cms-service` | `go test ./internal/api/master/... ./internal/infra/persistence/master/... -count=1` | PASS (`exit=0`) | `EV-20261125T165134-c807` |
| `cdc-cms-web` | `npx tsc -b --noEmit` | PASS (`exit=0`) | `EV-20261125T164829-2997` |
| `cdc-cms-web` | `npm run build` | PASS (`exit=0`) | `EV-20261125T164905-7c6c` |

---

## (d) Self-Healing Summary
- Không phát sinh regression trong S5.
- Đã chủ động phát hiện sớm và vá đồng bộ các điểm biên: (1) lỗi thiếu `source_field`/`data_type` trong `handleToggleActive` cho rule self-contained (`mapping_v2_id = 0`), (2) nhận diện `json.Number` trong `detectOtherFieldBsonType` tránh rơi vào `default: "object"`, và (3) chuẩn hóa `primitive.D` khi đối chiếu MongoDB trong `canonicalizeReconJSONVal`.

---

## (e) Kết quả Decision Gates (`DG0` – `DG3`)
- **DG0:** Đạt cổng kiểm định (`06_laya_summary_dg0_20261125T163408.json`, `trusted_rounds: ["r1", "r2", "r3"]`).
- **DG1:** Đạt cổng kiểm định (`06_laya_summary_dg1_20261125T163913.json`, `trusted_rounds: ["r1", "r2", "r3"]`).
- **DG2:** Đạt cổng kiểm định (`06_laya_summary_dg2_20261125T163913.json`, `trusted_rounds: ["r1", "r2", "r3"]`).
- **DG3 (sau lần sửa cuối):** Đạt cổng kiểm định (`06_laya_summary_dg3_20261125T165153.json`, `trusted_rounds: ["r1", "r3"]`, 1 `ACCEPT` + 3 `FLAG` đã `resolve` kèm `REF:` và biên lai `EV-20261125T165050-6a07`, `EV-20261125T165123-765c`, `EV-20261125T164826-fb79`).

---

## (f) Definition of Done Checklist (`G1–G8`)
- [x] **G1 (Requirements Traceability):** Đáp ứng đủ yêu cầu gốc + 2 bổ sung của User (giữ Modal inline trong `MasterMappingFieldsPage.tsx`, hỗ trợ `Other Field` cho cả `Value (JSON)` và `Type/Presence`).
- [x] **G2 (Repro/Verification):** Toàn bộ kịch bản biên đã có unit test tự động (`EV-20261125T164853-6d1c`, `EV-20261125T164857-b402`, `EV-20261125T164859-efcc`, `EV-20261125T164902-97db`, `EV-20261125T164826-fb79`).
- [x] **G3 (Checks & Tests):** Build, vet, typecheck, Vite build, unit test và `-race` test đều đạt (`EV-20261125T164810-268b`..`EV-20261125T165134-c807`).
- [x] **G4 (Edge-case & Concurrency):** Đã kiểm chứng `-race` (`EV-20261125T165050-6a07`, `EV-20261125T165123-765c`, `EV-20261125T165128-7fed`), bảo toàn 64-bit `json.Number` & Mongo ExtJSON, 0% hardcode tên cột (`L010`).
- [x] **G5 (Regression):** Các bộ test hồi quy `master`, `transmute`, `recon`, `cdc-cms-service` đều đạt (`EV-20261125T164901-6a9e`, `EV-20261125T164904-c973`, `EV-20261125T164924-b0f3`..`EV-20261125T164935-16d8`, `EV-20261125T165134-c807`).
- [x] **G6 (Output Correctness):** Kiểm chứng exact field complement cho cả `@other_fields` lẫn `@type_presence:@other_fields` (`EV-20261125T164853-6d1c`, `EV-20261125T164857-b402`).
- [x] **G7 (Adversarial Audit + DG3 + Security):** Hoàn tất audit 6 mục, DG3 đạt cổng (`06_laya_summary_dg3_20261125T165153.json`), security scan sạch.
- [x] **G8 (Physical Evidence):** Đã lưu toàn bộ 24 biên lai `EV-...` trong `06_evidence/`, báo cáo tại `audit_report_other_field.md` và nhật ký tại `05_progress_other_field.md`.

---

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)
- **Bài học đã áp dụng đầy đủ (0 vi phạm):**
  - `L010` (Rule-Flag Driven Metadata Column Detection): 0% gán cứng tên cột đích; nhận diện toàn bộ hành vi `@other_fields` và `@type_presence:@other_fields` qua prefix/token trên `source_field` và cờ `colTypeFlagOtherFields` / `colTypeFlagTypePresence`.
  - `L009` / `L095` (Spec-Driven & JSON Representation): xử lý chính xác `json.Number`, Mongo ExtJSON và `primitive.D` đồng nhất trên cả 4 engine đích.
  - `G1–G5` (No Overwrite, Propose-Only, Laya Gate DG0–DG3, Anti-Fake-Evidence `EV-...`, không `git push`).
- **Phản tỉnh & Cải thiện quy trình trong phiên:**
  - Khi chạy `laya_gate.py`, bộ control calibration ngắn gọn với trích dẫn `REF:` 2–6 dòng sát code cho `trusted_rounds: ["r1", "r2", "r3"]` sắc nét hơn hẳn trích dẫn dài.
  - Luôn tôn trọng yêu cầu bố cục UI của User (giữ Modal inline trong `MasterMappingFieldsPage.tsx` thay vì tách file mới) và chủ động phát hiện sớm lỗi `handleToggleActive` cho self-contained rules (`mapping_v2_id = 0`).
  - Không phát sinh bài học sai lầm mới cần ghi thêm vào `lessons.md` trong phiên này.
