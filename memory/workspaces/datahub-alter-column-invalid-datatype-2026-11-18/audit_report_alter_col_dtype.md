---
tier: T2
suffix: alter_col_dtype
status: DONE (code) — chờ User deploy + retry approve trên env lỗi
---
# Audit Report — cmd-alter-column "invalid data_type"

## Tóm tắt
Handler `HandleAlterColumn` dùng whitelist cũ `base.IsSafeType`, lệch với whitelist chuẩn `shadowservice.IsTypeWhitelisted` của adapter. Đã thay guard alter-column bằng helper `isAllowedColumnType` → dùng chung whitelist chuẩn; error kèm giá trị data_type.

## Validation (biên lai)
| Hạng mục | Lệnh | Biên lai |
|---|---|---|
| Red: guard cũ chặn cả 20 type UI được thử (`OLD_GUARD_REJECTED`) | `go test ./internal/handler/base/ -run TestTmpRedUITypes -v` (file test tạm, đã xóa ngay sau khi chạy) | EV-20261118T143729-c4a2 |
| Green unit | `go test ./internal/handler/shadow/ -run TestIsAllowedColumnType -v` | EV-20261118T142434-d2d5 exit=0 |
| Build | `go build ./...` | EV-20261118T142445-fc34 exit=0 |
| Vet | `go vet` 3 package liên quan | EV-20261118T142457-2dbf exit=0 |
| Regression | `go test ./internal/handler/shadow/... ./internal/service/shadow/... ./internal/handler/base/...` | EV-20261118T142505-5ff6 exit=0 |

Ghi chú: không có biên lai DB — User yêu cầu không đụng data nên không thử DDL trên PG local.

## 1. Phản biện từng dòng git diff (line-by-line)
- `schema_ddl_handler.go:695` `base.IsSafeType` → `isAllowedColumnType`: đúng điểm gây lỗi; luồng `drop`/`drop_table` không đổi.
- `schema_ddl_handler.go:696` error `fmt.Sprintf("invalid data_type %q", ...)`: đi qua `SanitizeAdminError` (`base_handler.go:86,97` — mask secret, cắt 512).
- `schema_ddl_handler_utils.go:10-16` helper mới, delegate 1 dòng; import `shadowservice` đúng chiều handler→service.
- `schema_ddl_handler.go:209` (pkType) **giữ nguyên** `base.IsSafeType` — xem Mục 5.
- Test mới `schema_ddl_handler_type_guard_test.go` (44 dòng). `wc -l`: handler 739 (không tăng), utils 73.

## 2. Chống suy diễn smoke test / mockup / trace
- Unit test chỉ chứng minh guard handler khớp whitelist adapter (test contract `TestIsAllowedColumnTypeMatchesAdapterWhitelist`), không chứng minh PG trên env lỗi chấp nhận DDL.
- Luồng end-to-end NATS → worker → PG chưa được trace; data_type thực của rule schedule_histories trên env lỗi vẫn là HYPOTHESIS. Cần User deploy, retry approve và xem activity log (nay in data_type).

## 3. Concurrency / worker / timeout
- Thay đổi là hàm thuần (regex, không state, không I/O) → an toàn multi-worker (queue group `cdc-worker`), không ảnh hưởng AckWait/heartbeat/watermark. Adapter vẫn `SET LOCAL lock_timeout = '10s'`.

## 4. Kiểm tra suy diễn & trung thực
- Chữ thường (vd `text`): trước đây qua handler (ToUpper) rồi bị adapter chặn `disallowed data_type`; nay bị chặn ở handler → kết quả cuối vẫn là error, không regression thực.
- `OBJECTID`/kiểu ClickHouse (`STRING`, `Int8`…) nay qua handler nhưng PG sẽ lỗi `type does not exist` — ghi nhận ngoài scope.
- Engine Decision Gate trả UNVALIDATED cho các claim thật → kết luận dựa trên code + biên lai test.

## 5. Self-Improvement loop / lessons
- Self-heal trong S4: ban đầu đổi cả guard pkType `:209`; phản biện thấy `IsTypeWhitelisted` thiếu `INT4`/`INT2` (mà `base.IsSafeType` có) → regression `create-default-columns` cho PK int4/int2. Đã revert `:209`.
- Lessons áp dụng: L092, G2, G3, G4. Không có lesson mới do User sửa lưng.

## 6. laya_gate DG3
- Đã chạy `laya_gate.py run --stage dg3` sau lần sửa cuối; summary: `06_laya_summary_dg3_20261118T143642.json` (claims A1–A3 UNVALIDATED).

## Security
- Không nới injection: `IsTypeWhitelisted` là regex anchored `^...$`; test có case `TEXT; DROP TABLE x`, `INT)--`, `TEXT DEFAULT 1`, newline. Không secret/PII trong diff. Không `git push`.

## Follow-up đề xuất (task riêng)
1. CMS: validate data_type khi create/patch mapping_rule_v2 bằng cùng whitelist (hoặc CHECK constraint).
2. Shadow: map `OBJECTID→VARCHAR(24)` và chặn kiểu ClickHouse trước khi sinh DDL PG.
3. Hợp nhất guard pkType (bổ sung INT4/INT2 vào whitelist chuẩn trước).
