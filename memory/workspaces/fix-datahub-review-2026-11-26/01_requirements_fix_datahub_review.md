---
tier: T2
suffix: fix_datahub_review
source_audit: /Users/trainguyen/Documents/work/agent/memory/workspaces/review-datahub-wt-2026-11-26/review_report_review_datahub_wt.md
repos:
  - /Users/trainguyen/Documents/work/data-hub/centralized-data-service
  - /Users/trainguyen/Documents/work/data-hub/cdc-cms-service
  - /Users/trainguyen/Documents/work/data-hub/cdc-cms-web
---
# Requirements — Xử lý toàn bộ Finding Diff-Review (trừ God-File `B-DES-06`)

## 1. Mục tiêu
Khắc phục triệt để toàn bộ các finding từ báo cáo review `review_report_review_datahub_wt.md` trên 3 service `data-hub` (`centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`), **loại trừ duy nhất nhóm vượt ngưỡng god-file (`B-DES-06`)** theo chỉ thị của User (`"vượt ngưỡng god-file bỏ qua vụ này. còn lại thì giải quyết cho anh"`).

## 2. Phạm vi Finding (Ánh xạ 1-1 từ Audit)
- **`centralized-data-service` (CDS):**
  - `F1` (`S0 B-SEC-02`): Mask PII đúng cho Debezium MongoDB `"after"`/`"before"` dạng chuỗi JSON khi ghi DLQ và không bỏ qua masking khi replay chỉ dựa vào `!refetchedFromSource`.
  - `F2` (`S1 B-LOG-18`): Verify-Before-Resolve trên Master DLQ replay (`Paused`/`Cancelled`/`UserPaused`/`Scanned==0`) + sửa thứ tự shutdown (`dlqWorker.Stop()` trước `transmuteHandler.SetStopping(true)`).
  - `F3` (`S1 B-LOG-05`): Chuẩn hóa PK thống nhất với CP-2 (`UseNumber()` + `coerceID`) tại `extractDLQMetadata` và `executeShadowReplay`.
  - `F4` (`S1 B-LOG-13`): Chặn replay payload wrapper phi-document (`raw_base64`, `{raw:"***"}`) như business document.
  - `F5` (`S1 B-LOG-10`): Lease CAS & fencing cho đường Manual Retry (`ExtendManualLease`) và `MarkResolved`/`MarkRetryFailure` (`status <> 'resolved'`).
  - `F6` (`S1 B-LOG-01`): Đổi khoá cache `sourceIndexCacheKey` & `sourceOidPKCacheKey` khỏi `redactURL` sang khoá giữ nguyên host:port/connKey (ẩn userinfo).
  - `F7` (`S1 B-LOG-01/10`, chung với CMS): Chống race dual-runner `USER_PAUSED` ↔ `Resume` bằng liveness heartbeat + fencing `run_epoch` (hoặc giữ heartbeat khi đang chờ dừng + chặn overwrite).
  - `F8` (`S1 B-LOG-12`): Chặn mất message khi `writeDLQ` lỗi ở `kafka_consumer.go` (tích hợp watermark barrier hoặc dừng/không advance offset).
  - `F9` (`S2 B-LOG-07`): Dedup poison-pill chỉ gộp trên `pending`/`failed` (hoặc reset khi `source_ts_ms` mới hơn) và không nuốt lỗi `UPDATE`.
  - `F10` (`S2 B-LOG-02` recon): Không negative-cache 30m cho lỗi tạm (timeout/network) ở `HasSourceFieldIndexCached` / `HasMongoObjectIDPKCached`; tránh false-positive drift PG.
  - `F11` (`S2 B-LOG-04` recon): `withScopedTableLock` phân biệt advisory lock contention vs lỗi DB/pool/ctx.
  - `F12` (`S2 B-CON-01` recon): Đồng bộ label `schema.table` & bộ mã trạng thái metric `cdc_pipeline_table_status` giữa `recon_smoke.go` và `recon_tier_a.go`.
  - `F13` (`S2 B-DES-01` recon): Khử nhân đôi `GetMasterAgent` giữa `ReconCore` và `ChunkStreamBucketEngine` (truyền đủ `engineType`).
  - `F14` (`S2 B-DES-01` dlq): Tách raw SQL bảng cấu hình từ `service/recon/dlq_master_replay.go` sang `internal/repository/`.
  - `F15` (`S2 B-LOG-02` master): Cache kết quả lookup `transmute_batch_size` (kể cả `NULL`) theo debouncer/TTL để không query DB mỗi message NATS.
  - `F16` (`S2 B-LOG-03` master): Chỉ chạy `COUNT(*)` mẫu số tiến độ Incremental khi `jobID != ""`.
  - `F17` (`S3 B-SEC-01`): `EncryptValue` xác thực cấu trúc `aesv1:<base64>` hợp lệ trước khi bỏ qua mã hóa.
  - `F18` (`S3 B-DES-02`): Xoá dead code `OpenGormWithEngine` / `OpenGormWithEngineOwned` (nếu grep xác nhận 0 caller).
- **`cdc-cms-service` (CMS):**
  - (`F7` chia sẻ với CDS: `RequestResume` fencing + migration `106` nếu cần).
  - `F19` (`S1 B-CON-10` + `S2 B-LOG-15`): Rà soát thứ tự deploy migrations `084`/`105`/`106`/`107` (cơ chế kiểm tra schema / runbook / tách lock migration nếu khả thi mà không phá runner).
  - `F20` (`S2 B-LOG-07`): Đồng bộ claim & idempotency dispatch ở `reconciliation_handler_retry.go` (không trả 202 nếu không publish).
  - `F21` (`S2 B-LOG-09`): Nguyên tử hóa guard `RunNow` (`run_now.go`) chống tạo 2 job khi double-click/multi-instance.
  - `F22` (`S2 B-LOG-04` + `B-SEC-04` + `S3 B-CON-04`): `system_health_queries.go` bỏ giới hạn 30 ngày trên đếm `unresolved` (hoặc giữ đúng ngữ nghĩa tồn đọng), không trả lỗi DB thô ra API, trả rõ trạng thái lỗi `unresolved_count: null` khi query fail.
  - `F23` (`S2 B-LOG-03`): Khôi phục ngữ nghĩa cập nhật/xoá trắng ở `master_mapping_rule_repo_gorm.go`.
  - `F24` (`S2 B-DES-01`): Rà soát tách/giữ cấu trúc Pause/Resume handler (`master_transmute_job_handler.go`) với command-bus.
  - `F25` (`S2 B-LOG-21`): Sửa `activity_log_read_repo_gorm_test.go` không phụ thuộc dữ liệu môi trường (tự tạo fixture/skip chuẩn) + thêm test cho `ClaimForManualRetry`.
  - `F26` (`S3 B-LOG-18`): Đồng bộ filter `shadow_schema` giữa `COUNT` và `SELECT` trong `ListFailedLogs` (`recon_read_repo_gorm.go`).
- **`cdc-cms-web` (WEB):**
  - `F27` (`S2 F-01`): Khử N poller 3s song song & N toast trùng trên `TransmuteSchedules.tsx` cho các schedule cùng `master_binding_id`.
  - `F28` (`S2 F-02`): Khắc phục SystemHealth "false-green" tại `DLQRecoveryPanel.tsx`, `SystemHealth.tsx`, `SystemHealthPanels.tsx`.
  - `F29` (`S3 F-03`): Bỏ fallback `master_name` ngắn khi bị trùng tên (`ambiguous`) tại `TransmuteSchedules.tsx`.
- **Loại trừ (theo yêu cầu User):** Toàn bộ nhóm god-file `B-DES-06` (CDS/CMS/Web).

## 3. Ràng buộc Kỹ thuật từ Lessons (S0 Boot)
- **`L081`/`L082`:** Cấm chạy DB CLI / SQL ghi vào DB production/local ngoài unit test thuần / rollback; mọi test chạy qua `evidence_run.py`.
- **`L083`:** Không chạy DDL trong luồng worker runtime; mọi thay đổi schema phải qua migration idempotent (`IF NOT EXISTS`).
- **`L089`:** Giữ nguyên chính xác cursor 64-bit (`json.Number`) & invariant pause/resume 2 pha.
- **`L090`:** Index probe & PK type check đa động cơ không được gây full scan hoặc nuốt lỗi không rõ nguyên nhân.
- **`L097`:** Kafka Watermark Verify-Before-Commit — không commit offset vượt qua message lỗi chưa được ghi bền vào DLQ.
- **`L119`:** Fail-closed cảnh báo khi query lỗi, không để alert bị auto-resolve sai hay hiển thị false-green.
- **Propose-Only (Rule #1A/#13):** Không sửa source code trước khi hoàn tất S2 → S2.5 (`DG0`) → S3 (`09_tasks_solution` + Code Demo) → `DG1+DG2` và nhận `APPROVE` từ User.
