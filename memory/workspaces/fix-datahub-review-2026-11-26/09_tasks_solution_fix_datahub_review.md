---
tier: T2
suffix: fix_datahub_review
status: PROPOSED_AWAITING_APPROVE
dg0_summary: 06_laya_summary_dg0_20261126T163225.json (PASS)
---
# Technical Solution — Khắc phục toàn bộ Finding Diff-Review (trừ God-File `B-DES-06`)

> **Phương án duy nhất tối ưu (Single-Best-Solution):** Giữ nguyên kiến trúc hiện có của 3 repo (`centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`), sửa triệt để theo nguyên nhân gốc cho từng finding `F1..F29`, bảo toàn tương thích ngược các test `QC-F3`/HTTP contract hiện hành và bỏ qua nhóm god-file `B-DES-06` theo yêu cầu User.

---

## 0. Kết quả Phản biện Tiền kế hoạch S2.5 (`DG0 = PASS`)
1. **`F19` — Migration Runner chạy trong 1 transaction (`runner.go:187-205`):** Không được thêm `CREATE INDEX CONCURRENTLY` vào `105_*.sql`/`107_*.sql` vì PostgreSQL từ chối `CONCURRENTLY` trong transaction block (sẽ làm crash CMS startup). Thay bằng `SET LOCAL lock_timeout = '10s'` trong migration + thêm **startup schema check fail-fast** ở CDS (`information_schema.columns`) báo rõ thiếu migration `084`/`105`/`106`.
2. **`F23` — Bảo toàn regression test `QC-F3` (`master_mapping_rule_repo_gorm_test.go:102-179`):** Hành vi `COALESCE`-preserve trên `source_field`/`data_type`/`transform_fn` khi toggle là chủ đích để không bị `v2.target_column` alias ghi đè `m.source_field`. Chỉ sửa nhánh `source_path` để phân biệt `nil` (giữ nguyên) vs `&""` (xoá về `NULL` bằng `CASE WHEN ?::text IS NULL THEN source_path ELSE NULLIF(?, '') END`), không phá `QC-F3`.
3. **`F2` — Thứ tự tắt LIFO (`server.go:81-84`):** `s.onStop` chạy ngược từ cuối về đầu → `server_setup.go:428` (`transmuteHandler.SetStopping(true)`) chạy **trước** `server_setup.go:310` (`dlqWorker.Stop()`). Phải đăng ký `dlqWorker.Stop()` **sau** block `SetStopping(true)` (để LIFO dừng `dlqWorker` trước) và kiểm tra `Paused`/`Cancelled`/`UserPaused`/`Scanned==0` trong `executeMasterReplay`.
4. **`F7` — Cập nhật test `TouchHeartbeat` (`transmute_job_repo_test.go:94-105`):** Test cũ cố tình assert `TouchHeartbeat` không chạm `updated_at` khi `pause_requested=true` (nguyên nhân trực tiếp gây sweep sớm sau 45s). Sửa `TouchHeartbeat` giữ nhịp cho worker còn sống + thêm `run_epoch` fencing (trong `106_*.sql` vốn đang untracked) và cập nhật test kiểm chứng đúng bất biến mới.
5. **`F24` — Giữ tương thích `MasterTransmuteJobHandler` (`master_transmute_job_handler.go:25-39`):** Tách logic điều phối Pause/Resume (state machine + NATS publish + rollback) sang `internal/app/commands/master/transmute_job_control.go` rồi gọi từ handler, giữ nguyên chữ ký `NewMasterTransmuteJobHandler` và không làm lệch với `CancelTransmute`.

---

## 1. Bảng Ánh Xạ 1-1 (`F1..F29`)

### A. `centralized-data-service` (`F1..F18` + phần CDS của `F7`/`F19`)

| ID | Sev / Rule | File sửa | Giải pháp gốc rễ |
| :--- | :---: | :--- | :--- |
| **`F1`** | `S0 B-SEC-02` | `internal/service/governance/masking_service.go`, `internal/handler/shadow/dlq_helper.go`, `internal/service/recon/dlq_executor.go` | (1) Trong `MaskJSONPayload` (hoặc helper `maskDebeziumEnvelope`), khi thấy trường `"after"`/`"before"` kiểu `string` là JSON hợp lệ (Debezium MongoDB), parse JSON → chạy `maskAnyRecursive` → marshal lại chuỗi JSON trước khi lưu vào `failed_sync_logs.raw_json`. (2) Trong `dlq_executor.go:333`, **không** suy diễn `preMasked := !refetchedFromSource`: luôn gọi `MapData` (`preMasked = false`) vì `MaskTableData` là idempotent (hoặc khi `preMasked=false`, các trường đã mask không bị hỏng còn các trường PII chưa mask như Mongo `"after"` cũ trong DLQ sẽ được mask triệt để trước khi ghi Shadow/Master). |
| **`F2`** | `S1 B-LOG-18` | `internal/service/recon/dlq_master_replay.go`, `internal/server/server_setup.go`, `internal/service/recon/dlq_worker.go` | (1) Trong `executeMasterReplay`: nếu `res.Paused || res.Cancelled || res.UserPaused` → trả lỗi tạm thời `errDLQReplayInterrupted` (không resolve, và ở `dlq_worker.go` khi gặp lỗi interrupted/shutdown thì giữ lease hết hạn nhanh mà không tiêu tốn `retry_count` vào `dead_letter`); nếu `res.Scanned == 0 && res.Inserted == 0 && res.Updated == 0 && res.Deleted == 0 && res.OccSkipped == 0` → trả lỗi `"master replay scanned 0 shadow rows"` (không resolve oan). (2) Trong `server_setup.go`: dời `ws.RegisterOnStop(func() { dlqWorker.Stop() })` xuống **sau** `ws.RegisterOnStop` gọi `SetStopping(true)` (vì LIFO → `dlqWorker.Stop()` chạy trước). |
| **`F3`** | `S1 B-LOG-05` | `internal/handler/shadow/dlq_helper.go`, `internal/service/recon/dlq_executor.go` | (1) Trong `extractDLQMetadata`: dùng `json.NewDecoder` + `dec.UseNumber()` và chuẩn hóa `recordID` bằng `coerceID(...)` (cùng logic CP-2 `event_handler.go:621-648`, xử lý `json.Number`, `{"$oid":"..."}`, `float64` `%.0f`). (2) Trong `executeShadowReplay`: trích PK từ `payload[pkField]` (fallback `_id`/`id`) qua `coerceDLQID(...)` trước; chỉ fallback `coerceDLQID(r.RecordID)` khi payload không có PK (và vẫn coerce `$oid`/số nguyên). |
| **`F4`** | `S1 B-LOG-13` | `internal/service/recon/dlq_timestamp_parser.go`, `internal/service/recon/dlq_executor.go` | Thêm hàm `isNonDocumentDLQWrapper(m map[string]any) bool` nhận diện `raw_base64`+`encoding` và `len(m)==1 && m["raw"]=="***"`. Khi gặp wrapper ở `executeShadowReplay`: nếu có `r.RecordID` hợp lệ và có kết nối nguồn Mongo → bắt buộc refetch từ nguồn; nếu không refetch được → trả lỗi terminal `errDLQNonReplayablePayload` (không bao giờ upsert wrapper vào Shadow). |
| **`F5`** | `S1 B-LOG-10` | `internal/repository/shadow/failed_sync_log_repo.go`, `internal/service/recon/dlq_executor.go`, `internal/handler/recon/recon_sysops_handler.go` | (1) `ExtendManualLease` trả `(bool, error)` bằng SQL CAS có điều kiện `WHERE id = ? [AND created_at = ?] AND status = 'retrying' AND (last_retry_at IS NULL OR next_retry_at IS NULL OR next_retry_at <= ? OR status = 'retrying')` — cụ thể: tại CMS `ClaimForManualRetry` đã set `status='retrying'`, `ExtendManualLease` kiểm `status IN ('pending','failed','retrying') AND status <> 'resolved'` và trả `(rowsAffected > 0, err)`; tại `HandleRetryFailed` kiểm lỗi & `claimed` (nếu `err != nil || !extended` thì trả 409/500, không chạy song song). (2) Thêm guard `AND status <> 'resolved'` (và `AND status = 'retrying'` cho worker) vào `MarkResolved` & `MarkRetryFailure` để nhánh lỗi chậm không bao giờ ghi đè bản ghi đã `resolved`. |
| **`F6`** | `S1 B-LOG-01` | `internal/service/recon/recon_source_index_probe.go` | Thay `redactURL(entry.SourceURL)` trong `sourceIndexCacheKey` & `sourceOidPKCacheKey` bằng helper `cacheSourceIdentity(entry)` ưu tiên `entry.SourceConnKey` (nếu có) hoặc `safeHostIdentity(entry.SourceURL)` (`url.Parse` lấy `scheme://host` ẩn `user:pass`, fallback SHA-256 16 hex của URL nếu không parse được). |
| **`F7`** | `S1 B-LOG-01/10` | **CDS:** `internal/repository/transmute_job_repo.go`, `internal/service/master/transmuter_lifecycle.go`, `internal/handler/master/transmute_handler.go`, `internal/repository/transmute_job_repo_test.go`<br>**CMS:** `migrations/schema/recon_dlq/106_add_user_pause_to_transmute_jobs.sql`, `internal/infra/persistence/transmute_job_repo.go`, `internal/api/master/master_transmute_job_handler.go` | (1) Thêm cột `run_epoch BIGINT NOT NULL DEFAULT 0` vào migration `106` (còn untracked). (2) `TouchHeartbeat` (CDS): bỏ `AND pause_requested = false` để worker còn sống vẫn giữ heartbeat trong lúc hoàn tất chunk chậm → `ClaimRecoverableJobs` chỉ sweep worker thật sự chết (>45s không heartbeat). (3) CMS `RequestResume`: `SET status='PENDING', pause_requested=false, run_epoch = run_epoch + 1 ... RETURNING ..., run_epoch` và gửi `run_epoch` trong payload NATS `cdc.cmd.transmute`. (4) CDS `TransmuteRequest` nhận `RunEpoch int64`, gắn vào context (`WithRunEpoch`) hoặc đọc từ `GetByID` khi start; `UpdateStatus` thêm điều kiện: (a) với `USER_PAUSED` bắt buộc `AND pause_requested = true`; (b) khi `runEpoch > 0` bắt buộc `AND run_epoch = ?` cho mọi status không phải terminal từ cancel → runner cũ không bao giờ ghi đè job đã resume. |
| **`F8`** | `S1 B-LOG-12` | `internal/handler/shadow/watermark_tracker.go`, `internal/handler/shadow/batch_buffer.go`, `internal/handler/shadow/event_handler.go`, `internal/handler/shadow/kafka_consumer.go` | Thêm `RecordFailedOffset(topic string, partition int, offset int64)` trên `StatefulWatermarkTracker` (ghi trực tiếp `t.uncommittedFailures[tp][offset] = struct{}{}` có lock `t.mu.Lock()`) → expose qua `BatchBuffer.RecordFailedOffset` → `EventHandler.RecordFailedOffset` → gọi từ `kafka_consumer.go:522` khi `kc.writeDLQ` trả lỗi. Watermark barrier chặn tuyệt đối mọi commit vượt qua offset lỗi (tuân thủ `L097`). |
| **`F9`** | `S2 B-LOG-07` | `internal/repository/shadow/failed_sync_log_repo.go` | Trong `InsertOrDedupPoisonPill`: (1) chỉ dedup khi `status IN ('pending', 'failed')` (không nuốt lỗi mới vào dòng đã `dead_letter` hoặc đang `retrying`), HOẶC khi dòng cũ là `dead_letter` có `source_ts_ms` cũ hơn thì reset `status='failed', retry_count=0, next_retry_at=NULL`; (2) kiểm tra và trả `err` từ câu `UPDATE source_ts_ms` (không bỏ `_ =`). |
| **`F10`** | `S2 B-LOG-02` | `internal/service/recon/recon_source_index_probe.go`, `internal/service/recon/recon_smoke_guard.go` | Tách TTL cache: lỗi tạm thời (timeout/canceled/connection error, không phải lỗi permission `Unauthorized`) chỉ cache ngắn `60s` (thay vì `30m`), còn kết quả probe chắc chắn (`hasIndex=true/false` hoặc `Unauthorized`) cache `30m`. |
| **`F11`** | `S2 B-LOG-04` | `internal/service/recon/recon_smoke.go`, `internal/service/recon/recon_smoke_skip.go` | Đổi `withScopedTableLock` trả `(acquired bool, unlock func(), err error)`: phân biệt `err != nil` (trả report `status="error"` + lỗi DB thật, cập nhật metric lỗi) vs `!acquired && err == nil` (advisory lock contention thật → `status="skipped"`). |
| **`F12`** | `S2 B-CON-01` | `internal/service/recon/recon_engine_run.go` | Đồng bộ `CheckAllSegmentA` (`recon_engine_run.go:287-291`) với `recon_smoke.go:1074-1084`: dùng `r.QualifiedTarget()` (hoặc `schema.table`) cho label `table` và bỏ mã `3=skipped` khỏi `PipelineTableStatus` (giữ nguyên giá trị health gần nhất khi `skipped`). |
| **`F13`** | `S2 B-DES-01` | `internal/service/recon/recon_master_agent_cache.go`, `internal/service/recon/recon_engine.go`, `internal/service/recon/recon_stream_bucket_engine.go` | Tách helper dùng chung `getOrDialMasterAgent(ctx, connMgr, logger, mu, cache, genMap, sf, connectionKey)` đặt tại `recon_master_agent_cache.go` (luôn dùng `ResolveMasterEngineType` + `NewReconDestSQLAgentWithEngine`) và gọi từ cả `ReconCore.GetMasterAgent` lẫn `ChunkStreamBucketEngine.GetMasterAgent`. |
| **`F14`** | `S2 B-DES-01` | `internal/repository/master/master_binding_repo.go` (hoặc `internal/repository/shadow/failed_sync_log_repo.go`), `internal/service/recon/dlq_master_replay.go` | Tách 3 truy vấn raw SQL lookup target master (`master_binding` + `connection_registry` + `shadow_binding`) từ `dlq_master_replay.go` sang method trên `FailedSyncLogRepo` (`ResolveMasterReplayTargetByBindingID`, `ResolveMasterReplayTargetByTable`, `ResolveMasterReplayTargetsByShadow`). |
| **`F15`** | `S2 B-LOG-02` | `internal/handler/master/transmute_handler.go` | Thêm cache TTL 60s (map `bindingBatchSizeCache` có mutex lưu `{val *int, expiresAt time.Time}`) cho `syncDebouncerBatchSize` khi `req.TransmuteBatchSize == nil` — cache cả trường hợp `NULL` để không gọi DB `GetByID` trên mỗi message NATS. |
| **`F16`** | `S2 B-LOG-03` | `internal/service/master/transmuter.go` | Tại `transmuter.go:470-479`: chỉ gọi `countShadowRows` và `countUpdatedShadowRowsBeforeCursor` khi `jobID != ""` (khi `jobID == ""` không có UI job theo dõi tiến độ). |
| **`F17`** | `S3 B-SEC-01` | `internal/service/governance/masking_service.go` | Thêm `isValidAESCiphertext(s string) bool` kiểm prefix `aesv1:` + base64 decode hợp lệ + độ dài `>= nonceSize(12) + gcmTagSize(16) = 28` bytes trước khi bỏ qua mã hóa tại `EncryptValue`. |
| **`F18`** | `S3 B-DES-02` | `pkgs/database/multi_dialector.go` | Xoá 2 hàm dead code `OpenGormWithEngine` và `OpenGormWithEngineOwned` (đã grep xác nhận 0 caller toàn repo). |

### B. `cdc-cms-service` (`F19..F26` + phần CMS của `F7`)

| ID | Sev / Rule | File sửa | Giải pháp gốc rễ |
| :--- | :---: | :--- | :--- |
| **`F19`** | `S1 B-CON-10` + `S2 B-LOG-15` | `migrations/schema/recon_dlq/105_*.sql`, `106_*.sql`, `107_*.sql`, và **CDS** `internal/server/server_setup.go` | (1) Thêm `SET LOCAL lock_timeout = '10s';` vào đầu migration `105` & `107` (an toàn trong tx `runner.go`, tránh treo queue vô hạn trên bảng nóng). (2) Thêm `verifyControlPlaneSchema(ctx, db, logger)` lúc CDS startup kiểm tra sự tồn tại các cột bắt buộc của `084`/`105`/`106` trên `information_schema.columns` → báo lỗi rõ ràng thứ tự deploy (`CMS migrate trước CDS`). |
| **`F20`** | `S2 B-LOG-07` | `internal/app/ports/command_bus.go` (hoặc `nats_command_bus.go`), `internal/api/recon/reconciliation_handler_retry.go` | Thêm cờ `Deduplicated bool` vào `ports.AsyncResult` (set `true` ở `nats_command_bus.go:225` khi idempotency short-circuit). Tại `RetryFailedLog`: khi `res.Deduplicated == true`, revert claim (nếu vừa claim mới) hoặc chỉ claim SAU khi check/trả rõ `deduplicated: true` và không để row bị kẹt `retrying` mà không có message NATS. |
| **`F21`** | `S2 B-LOG-09` | `internal/app/commands/scheduler/run_now.go`, `internal/infra/persistence/transmute_job_repo.go` | Gộp `FindBlockingJobForRunNow` + `CreateWithBindingID` thành 1 method nguyên tử `CreateIfNotBlocked(ctx, ...)` trong `TransmuteJobRepo` dùng `pg_advisory_xact_lock(hashtext('transmute_run_now:' || binding_key))` bên trong 1 DB transaction (vừa giữ nguyên điều kiện `updated_at >= NOW() - 45s` vừa chống race double-click/multi-instance CMS; không cần DDL unique index phức tạp trên biểu thức động `NOW()`). |
| **`F22`** | `S2 B-LOG-04` + `B-SEC-04` + `S3 B-CON-04` | `internal/infra/observability/system_health_queries.go`, `internal/infra/observability/system_health_queries_test.go` | (1) Bỏ điều kiện `created_at >= thirtyDaysAgo` ở subquery `u` (đếm `unresolved` — đã có partial index `idx_fsl_unresolved_health` chỉ chứa dòng chưa resolve nên cực nhỏ, không bị rơi `dead_letter` quá 30 ngày; vẫn giữ cửa sổ 30 ngày ở `resolved_24h_count`). (2) Không trả `dlqQueryErr.Error()` thô ra JSON: đổi `dlq_query_error_message` thành chuỗi an toàn `"failed to query DLQ metrics"` (log chi tiết lỗi DB ở server). (3) Khi `dlqQueryErr != nil`, set tường minh `res["unresolved_count"] = nil` (JSON `null`) để frontend nhận biết rõ ràng. |
| **`F23`** | `S2 B-LOG-03` | `internal/infra/persistence/master/master_mapping_rule_repo_gorm.go`, `master_mapping_rule_repo_gorm_test.go` | Giữ nguyên bảo toàn `QC-F3` (`source_field`/`data_type`/`transform_fn`), chỉ sửa `source_path` trong nhánh UPDATE thành `CASE WHEN ?::text IS NULL THEN source_path ELSE NULLIF(?, '') END` (SQLite-compatible: `CASE WHEN ? IS NULL THEN source_path ELSE NULLIF(?, '') END`) để `nil` giữ nguyên còn `&""` xoá trắng về `NULL`. |
| **`F24`** | `S2 B-DES-01` | `internal/app/commands/master/transmute_job_control.go` (mới), `internal/api/master/master_transmute_job_handler.go` | Tách logic nghiệp vụ `Pause` và `Resume` (validate trạng thái, gọi repo, publish NATS, rollback khi publish lỗi) sang `internal/app/commands/master/transmute_job_control.go` (dùng port interface); `MasterTransmuteJobHandler` chỉ làm HTTP adapter gọi use-case này (giữ nguyên constructor `NewMasterTransmuteJobHandler` và HTTP contract). |
| **`F25`** | `S2 B-LOG-21` | `internal/infra/persistence/system/activity_log_read_repo_gorm_test.go`, `internal/infra/persistence/recon/failed_sync_log_repo_gorm_test.go` (mới) | (1) Trong `activity_log_read_repo_gorm_test.go:110-122`: khi dữ liệu lịch sử `2026-10-30` không còn đủ mẫu `MasterWritten == 250240` trên DB local (tương tự nhánh `2026-10-20` ngay phía trên ở dòng 93-95), `t.Logf` & skip nhánh kiểm dữ liệu lịch sử cũ, giữ nguyên toàn bộ phần test trong transaction rollback (section 2). (2) Bổ sung unit test SQLite/PG-tx kiểm chứng CAS `ClaimForManualRetry` & `RevertManualRetryClaim`. |
| **`F26`** | `S3 B-LOG-18` | `internal/infra/persistence/recon/recon_read_repo_gorm.go` | Dùng chung 1 biểu thức lọc `shadow_schema` nhất quán giữa `COUNT` và `SELECT` (cùng LEFT JOIN LATERAL hoặc cùng điều kiện `EXISTS` đồng bộ). |

### C. `cdc-cms-web` (`F27..F29`, bỏ qua `B-DES-06` god-file)

| ID | Sev / Rule | File sửa | Giải pháp gốc rễ |
| :--- | :---: | :--- | :--- |
| **`F27`** | `S2 F-01` | `src/components/master/TransmuteJobStatus.tsx`, `src/pages/TransmuteSchedules.tsx` | Thêm prop tùy chọn `readOnlyMirror?: boolean` (mặc định `false`) vào `TransmuteJobStatus`: khi nhiều schedule chia sẻ cùng `jobKey` (`b:<binding_id>`), chỉ dòng đầu tiên (primary row của binding đó) chạy poll 3s + hiện toast + gọi `onJobFinished`; các dòng cùng binding còn lại nhận `readOnlyMirror={true}` (không mở `setInterval` trùng, không bắn toast trùng, vẫn hiển thị trạng thái mới nhất qua query chung 15s / invalidate). |
| **`F28`** | `S2 F-02` | `src/components/health/DLQRecoveryPanel.tsx`, `src/pages/SystemHealth.tsx`, `src/pages/SystemHealthPanels.tsx` | (1) `DLQRecoveryPanel.tsx`: kiểm tra `active.isError` / `history.isError` → hiển thị `<Alert type="error" message="Không thể tải danh sách cảnh báo..." />` thay vì `<Empty description="Không có cảnh báo đang hoạt động" />`. (2) `SystemHealth.tsx:112-114`: bỏ nhánh ép `key === 'alerts'` thiếu thành `status: 'ok'`, giữ nguyên `status: 'unknown'`. (3) `SystemHealthPanels.tsx:200`: khi `failed.dlq_query_error || failed.unresolved_count == null`, hiển thị `"—"` (kèm cảnh báo không đọc được chỉ số DLQ) thay vì fallback sang `failed.count_1h`. |
| **`F29`** | `S3 F-03` | `src/pages/TransmuteSchedules.tsx` | Khi build `masterByTable` (`TransmuteSchedules.tsx:185-197`), đếm số master theo tên ngắn `m.master_name`; nếu `count > 1` (ambiguous) thì không đưa tên ngắn vào map fallback (chỉ cho khớp theo `master_binding_id` hoặc `fqn`). |

---

## 2. Code Demo Trọng Yếu

### Demo 1 — `F1` (`S0 B-SEC-02`): Mask chuỗi JSON `"after"`/`"before"` của Debezium MongoDB & không bỏ mask khi replay
```go
// internal/service/governance/masking_service.go
// Bên trong maskMapRecursive: với key == "after" || key == "before" có giá trị kiểu string JSON (Debezium MongoDB),
// parse thành map/any, chạy maskAnyRecursive rồi marshal lại thành string.
if (key == "after" || key == "before") {
    if rawStr, ok := value.(string); ok {
        trimmed := strings.TrimSpace(rawStr)
        if strings.HasPrefix(trimmed, "{") && json.Valid([]byte(trimmed)) {
            var nested any
            if err := json.Unmarshal([]byte(trimmed), &nested); err == nil {
                maskedNested := ms.maskAnyRecursive(bindingID, nested, mask, "")
                if b, mErr := json.Marshal(maskedNested); mErr == nil {
                    out[key] = string(b)
                    continue
                }
            }
        }
    }
}

// internal/service/recon/dlq_executor.go:333
// Luôn mask qua MapData (idempotent) thay vì tin preMasked := !refetchedFromSource
mappedCols, rawJSONStr, pgPKField, mapErr := e.mapShadowPayload(ctx, bindingID, tableName, pkField, payload, isDelete, false)
```

### Demo 2 — `F2` (`S1 B-LOG-18`): Verify-Before-Resolve & LIFO Stop Order
```go
// internal/service/recon/dlq_master_replay.go
if res.Paused || res.Cancelled || res.UserPaused {
    errs = append(errs, fmt.Sprintf("%s#%d interrupted (paused=%v cancelled=%v user_paused=%v)",
        tgt.MasterFQN, tgt.MasterBindingID, res.Paused, res.Cancelled, res.UserPaused))
    allSuperseded = false
    interrupted = true
    continue
}
if res.Scanned == 0 && res.Inserted == 0 && res.Updated == 0 && res.Deleted == 0 && res.OccSkipped == 0 {
    errs = append(errs, fmt.Sprintf("%s#%d scanned 0 shadow rows for record_id=%s", tgt.MasterFQN, tgt.MasterBindingID, recordID))
    allSuperseded = false
    continue
}

// internal/server/server_setup.go (LIFO: đăng ký sau -> chạy Stop trước)
// Đặt ws.RegisterOnStop(func() { dlqWorker.Stop() }) SAU block ws.RegisterOnStop gọi SetStopping(true).
```

### Demo 3 — `F3` + `F4` (`S1 B-LOG-05` / `B-LOG-13`): Chuẩn hóa PK & chặn wrapper phi-document
```go
// internal/handler/shadow/dlq_helper.go
dec := json.NewDecoder(bytes.NewReader(msg.Key))
dec.UseNumber()
if err := dec.Decode(&keyMap); err == nil {
    if v, ok := keyMap["id"]; ok {
        recordID = coerceID(v) // hỗ trợ json.Number, {"$oid":...}, float64 %.0f
    }
}

// internal/service/recon/dlq_timestamp_parser.go
func isNonDocumentDLQWrapper(m map[string]interface{}) bool {
    if len(m) == 0 {
        return true
    }
    if _, hasB64 := m["raw_base64"]; hasB64 {
        return true
    }
    if len(m) == 1 {
        if raw, ok := m["raw"].(string); ok && strings.TrimSpace(raw) == "***" {
            return true
        }
    }
    return false
}
```

### Demo 4 — `F5` (`S1 B-LOG-10`): Lease CAS & Fencing trạng thái kết thúc DLQ
```go
// internal/repository/shadow/failed_sync_log_repo.go
func (r *FailedSyncLogRepo) ExtendManualLease(ctx context.Context, row shadowmodel.FailedSyncLog, now time.Time, lease time.Duration) (bool, error) {
    tx := r.db.WithContext(ctx).Exec(
        `UPDATE cdc_system.failed_sync_logs
            SET status = 'retrying', last_retry_at = ?, next_retry_at = ?
          WHERE id = ?`+whereTime+` AND status IN ('pending', 'failed', 'retrying') AND status <> 'resolved'`,
        args...,
    )
    return tx.RowsAffected > 0, tx.Error
}
// MarkResolved & MarkRetryFailure: bổ sung AND status <> 'resolved' vào WHERE.
```

### Demo 5 — `F6` (`S1 B-LOG-01`): Cache key giữ host:port, ẩn userinfo
```go
// internal/service/recon/recon_source_index_probe.go
func cacheSourceIdentity(entry source.TableRegistry) string {
    if k := strings.TrimSpace(entry.SourceConnKey); k != "" {
        return k
    }
    if u, err := url.Parse(strings.TrimSpace(entry.SourceURL)); err == nil && u.Host != "" {
        return strings.ToLower(u.Scheme) + "://" + strings.ToLower(u.Host)
    }
    sum := sha256.Sum256([]byte(strings.TrimSpace(entry.SourceURL)))
    return fmt.Sprintf("hash:%x", sum[:8])
}
```

### Demo 6 — `F7` (`S1 B-LOG-01/10`): Liveness Heartbeat + `run_epoch` Fencing (CDS + CMS)
```sql
-- cdc-cms-service/migrations/schema/recon_dlq/106_add_user_pause_to_transmute_jobs.sql
ALTER TABLE cdc_system.transmute_jobs
    ADD COLUMN IF NOT EXISTS pause_requested BOOLEAN      NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS paused_at       TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS paused_by       VARCHAR(128),
    ADD COLUMN IF NOT EXISTS run_epoch       BIGINT       NOT NULL DEFAULT 0;
```
```go
// CDS internal/repository/transmute_job_repo.go
// 1. TouchHeartbeat giữ nhịp khi pause_requested=true (worker vẫn sống đang chạy chunk)
`UPDATE cdc_system.transmute_jobs SET updated_at = NOW() WHERE job_id = ? AND cancel_requested = false AND status IN ('PENDING', 'RUNNING')`

// 2. UpdateStatus với USER_PAUSED yêu cầu pause_requested = true (và run_epoch = ? nếu có fencing)
if status == "USER_PAUSED" {
    q = q.Where("job_id = ? AND cancel_requested = false AND pause_requested = true AND status NOT IN ('CANCELLED', 'COMPLETED', 'FAILED')", jobID)
}
if expectedEpoch > 0 {
    q = q.Where("run_epoch = ?", expectedEpoch)
}

// CMS RequestResume: tăng run_epoch = run_epoch + 1 và trả về payload NATS
`UPDATE cdc_system.transmute_jobs SET status = 'PENDING', pause_requested = false, paused_at = NULL, paused_by = NULL, run_epoch = run_epoch + 1, updated_at = NOW() WHERE job_id = ? AND status = 'USER_PAUSED' AND cancel_requested = false RETURNING ..., run_epoch`
```

### Demo 7 — `F8` (`S1 B-LOG-12`): Watermark Barrier khi `writeDLQ` thất bại
```go
// internal/handler/shadow/watermark_tracker.go
func (t *StatefulWatermarkTracker) RecordFailedOffset(topic string, partition int, offset int64) {
    tp := TopicPartition{Topic: topic, Partition: partition}
    t.mu.Lock()
    defer t.mu.Unlock()
    if t.uncommittedFailures[tp] == nil {
        t.uncommittedFailures[tp] = make(map[int64]struct{})
    }
    t.uncommittedFailures[tp][offset] = struct{}{}
}
// kafka_consumer.go:522 (khi writeDLQ fail):
if kc.handler != nil {
    kc.handler.RecordFailedOffset(msg.Topic, msg.Partition, msg.Offset)
}
```

### Demo 8 — `F22` + `F27` + `F28` (CMS SystemHealth + Web Poller & False-Green)
```go
// CMS internal/infra/observability/system_health_queries.go
if dlqQueryErr != nil {
    res["dlq_query_error"] = true
    res["dlq_query_error_message"] = "failed to query DLQ metrics"
    res["unresolved_count"] = nil
}
```
```tsx
// Web src/components/health/DLQRecoveryPanel.tsx
const activeContent = active.isError ? (
  <Alert type="error" showIcon message="Không thể tải danh sách cảnh báo đang hoạt động" />
) : ...
// Web src/pages/SystemHealthPanels.tsx
const dlqQueryFailed = Boolean(failed.dlq_query_error) || failed.unresolved_count == null;
const dlqUnresolved = dlqQueryFailed ? null : failed.unresolved_count;
```

---

## 3. Kế hoạch Kiểm chứng (S4/S5)
1. **Restore-point local** trước khi sửa (commit local hoặc backup patch, cấm `git push`).
2. **Unit test Red→Green** bổ sung cho từng fix S0/S1:
   - CDS: test `MaskJSONPayload` trên Debezium Mongo `"after"` string + `DLQExecutor` không bỏ mask; test `executeMasterReplay` với `Paused`/`Scanned==0`; test `coerceID` cho `$oid`/`12345678`; test wrapper `raw_base64`/`{raw:"***"}`; test `ExtendManualLease` & `MarkRetryFailure` guard `status <> 'resolved'`; test `sourceIndexCacheKey` 2 host khác nhau không đụng độ; test `TouchHeartbeat` + `run_epoch` fencing; test `RecordFailedOffset` chặn commit offset vượt barrier.
   - CMS: test `RequestResume` tăng `run_epoch`; test `CreateIfNotBlocked` (RunNow); test `system_health_queries` không lộ lỗi DB thô & trả `unresolved_count: null`; test `ClaimForManualRetry`; test `ListFailedLogs` COUNT == len; test `master_mapping_rule_repo_gorm` (`QC-F3` vẫn PASS + clear `source_path` bằng `&""`).
   - Web: `npx tsc -b --noEmit` + `npm run build` (nếu có).
3. Toàn bộ lệnh build/vet/test chạy qua `$T/evidence_run.py` lấy biên lai `EV-*`, sau đó chạy S5 Adversarial Audit + `DG3`.
