# Audit Report (Tier T2 Consolidated Validation + Report + S5 Audit) — `realtime_gate_review_recheck`

- **Workspace:** `fix-master-realtime-off-db-closed-2026-11-17`
- **Suffix:** `realtime_gate_review_recheck`
- **Tier:** `T2` | **Mode:** `standard`
- **Ngày hoàn tất:** `2026-11-18`

---

## 0. Bảng Tổng Hợp Bằng Chứng Thực Thi (`06_evidence/`)

Toàn bộ 6 biên lai dưới đây đều được thực thi sau lần sửa code cuối cùng và khớp tuyệt đối `src_fingerprint` hiện tại của `centralized-data-service` (`973a1cfd5f8385b1a38ba788beeaa00e865f6723a2b9f0b8afb333a06b06aa1b`):

| Biên lai (`EV-...`) | Phân loại (`kind`) | Repo | Lệnh thực thi | Kết quả |
| :--- | :--- | :--- | :--- | :--- |
| `EV-20261118T120253-40fc` | `integration` | `centralized-data-service` | `go test -race -v -count=1 -run TestTransmuteShadowTask_RealPostgres_RespectsPostIngestPerMasterAndPreservesBridgeHeal ./internal/handler/master` | `PASS` chạy thật trên PostgreSQL 15 + NATS JetStream thật với cờ `-race`, kiểm chứng đủ cả 5 luồng sửa chữa/chủ động (`"bridge-oplog"`, `"heal-seg-a"`, `"recon-heal-legacy"`, `"prune-seg-a"`, và payload rỗng không `events` của `orphan_prune`) đều ghi và xóa cứng orphan trên cả 2 bảng Master ngay cả khi `post_ingest` có `is_enabled = false`, đồng thời kiểm chứng `evalDebouncedRealtimeGate` trả lỗi retry khi DB Control-Plane lỗi và memoize qua nhiều ngày (`EV-20261118T120253-40fc`) |
| `EV-20261118T120259-819a` | `unit` | `centralized-data-service` | `go test -race -v -count=1 -run TestResolveShadowHookTrigger_PreservesAllNonRealtimeLabels ./internal/handler/master` | `PASS` kiểm chứng bảng ánh xạ 100% nhãn nguồn phát `resolveShadowHookTrigger` (`EV-20261118T120259-819a`) |
| `EV-20261118T120303-b405` | `integration` | `centralized-data-service` | `go test -count=1 ./internal/handler/master` | `PASS` chạy toàn bộ bộ test gói `internal/handler/master` không phát sinh hồi quy (`EV-20261118T120303-b405`) |
| `EV-20261118T120246-2e53` | `integration` | `centralized-data-service` | `go test -race -count=1 ./internal/handler/shadow ./internal/sinkworker` | `PASS` chạy toàn bộ hai gói `internal/handler/shadow` và `internal/sinkworker` với cờ `-race`, bao gồm `InvalidateConnectionAdapter("shadow:"+connKey)`, `TestResolvePostIngestSchedule_ReusesStaleEntryOnError` trần `5s`, và `TestSinkWorker_CacheInvalidationSubscriptionAndClose` hủy đăng ký NATS + ghi log `Warn` khi `nats.Conn` đóng (`EV-20261118T120246-2e53`) |
| `EV-20261118T120312-a7eb` | `runtime` | `centralized-data-service` | `go build ./...` | `PASS` (`EV-20261118T120312-a7eb`) |
| `EV-20261118T120320-fe6b` | `runtime` | `centralized-data-service` | `go vet ./...` | `PASS` (`EV-20261118T120320-fe6b`) |

---

## 1. Phản biện từng dòng git diff & từng task (Line-by-Line Critique — Hoàn tất `S1`, `S2 #1`, `S2 #2`, `S3 #1`, `S3 #2`)

Đã chạy `git diff` và `wc -l` thực tế sau lần sửa cuối cùng — `transmute_handler.go` giảm sâu từ `793` (`HEAD`) xuống `769` dòng (`-24` dòng, tuân thủ nghiêm ngặt `NOW <= HEAD` trên file `>600` LOC), toàn bộ các file còn lại đều `<600` dòng và không chạm bất kỳ file nào trong `forbidden_ifelse_files` (`recon_tier_a.go` giữ nguyên 100%):

1. **`internal/handler/master/transmute_realtime_gate.go` (`158` dòng) & `transmute_handler.go` (`793 -> 769` dòng) — Xử lý `S1` & `S3 #2`:**
   - Thay thế khối `switch` đoán nhãn bằng `resolveShadowHookTrigger(req.TriggeredBy, len(req.Events) > 0)`: chỉ ánh xạ `"batch-buffer"`, `"sinkworker"`, `"kafka-consumer-hook"` sang `"kafka-consumer-hook"`, `"snapshot"`/`"snapshot-hook"` sang `"snapshot-hook"`, chuỗi rỗng `""` không `events` (`recon_tier_a.go:565-573`) sang `"orphan-prune"`, và giữ nguyên vẹn 100% mọi nhãn khác rỗng (`"heal-seg-a"`, `"prune-seg-a"`, `"recon-heal-legacy"`, `"bridge-oplog"`, `"batch-transform"`, ...) trong nhánh `default` (`EV-20261118T120253-40fc`, `EV-20261118T120259-819a`).
   - Đổi từ `shouldSkipDisabledRealtimeBatch` (fail-open) sang `checkRealtimeBatchDisabled` + `evalDebouncedRealtimeGate`: khi truy vấn Control-Plane DB lỗi, trả `"transient_db_error: ..."` và gọi `t.complete(errGate)` để JetStream `NakWithDelay` phát lại nhất quán 100% với `filterRealtimeMasterTargets` ở tầng vào; đồng thời khử trùng truy vấn bằng `disabledMemo map[int64]bool` trong cùng một lần flush `runDebouncedTransmute` (`EV-20261118T120253-40fc`, `EV-20261118T120303-b405`).
2. **`internal/handler/shadow/batch_buffer_lifecycle.go` (`151` dòng), `batch_buffer_fanout_cache.go` (`34` dòng), `batch_buffer_oom_guard_test.go` (`133` dòng) & `batch_buffer_post_ingest_invalidate_test.go` (`49` dòng) — Xử lý `S2 #1` & `S3 #1`:**
   - Thu gọn `InvalidateConnectionAdapter(connKey)` chỉ xóa `"shadow:" + connKey` khớp chính xác vai trò thật `ConnectionRole = "shadow"` của `BatchBuffer` (`EV-20261118T120246-2e53`).
   - Đồng bộ doc-comment dòng `14–16` của `batch_buffer_fanout_cache.go` và cập nhật phép kiểm tra `remaining := postIngestCacheTTL - time.Since(...)` trong `batch_buffer_oom_guard_test.go:44-48` khớp trần `postIngestFailOpenTTL` (`5s`) — được phát hiện và tự chữa khép kín ở vòng S5 Self-Healing khi chạy full suite gói `shadow` (`EV-20261118T120246-2e53`).
3. **`internal/sinkworker/worker.go` (`503` dòng), `worker_cache_reload.go` (`52` dòng, mới), `worker_lifecycle_test.go` (`100` dòng, mới) & `cmd/sinkworker/main.go` (`295` dòng) — Xử lý `S2 #2`:**
   - Tách SRP sang `worker_cache_reload.go`: hàm `subscribeCacheReloads()` khóa đối xứng `w.subsMu`, ghi `w.logger.Warn("sinkworker: failed to subscribe cache reload subject", ...)` khi `Subscribe` lỗi, lưu `[]*nats.Subscription` vào `w.subs`, và `Close()` nhả khóa `subsMu` trước khi gọi `sub.Unsubscribe()` chống khóa chéo với `FlushPostIngestCache()` (`EV-20261118T120246-2e53`).
   - Gắn `defer nc.Close()` và `defer sw.Close()` theo đúng thứ tự LIFO (`reader.Close()` -> `sw.Close()` -> `nc.Close()`) tại `cmd/sinkworker/main.go:116,146` (`EV-20261118T120312-a7eb`, `EV-20261118T120320-fe6b`).

---

## 2. Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật

- **Zero Mock Pollution:** Không gắn bất kỳ closure giả `*Fn`, `sqlmock` hay SQLite in-memory nào vào code production.
- **Kiểm chứng End-to-End vật lý trên PostgreSQL 15 + NATS JetStream thật (`EV-20261118T120253-40fc`):**
  - Khi cả 2 bảng Master đều đang tắt Realtime (`mode = 'post_ingest'`, `is_enabled = false`), bài test phát thật qua JetStream `CDC_TRANSMUTE` đủ cả 5 định dạng bản tin thực tế:
    1. `"bridge-oplog"` (`events` payload) -> ghi đầy đủ vào cả 2 bảng Master (`EV-20261118T120253-40fc`).
    2. `"heal-seg-a"` (`_source_ids` payload từ bảng Shadow) -> đồng bộ bù đầy đủ vào cả 2 bảng Master (`EV-20261118T120253-40fc`).
    3. `"recon-heal-legacy"` (`_source_ids` payload từ bảng Shadow) -> đồng bộ bù đầy đủ vào cả 2 bảng Master (`EV-20261118T120253-40fc`).
    4. `"prune-seg-a"` (`_source_ids` của bản ghi `_deleted = true` trên Shadow) -> thực thi `DELETE FROM` xóa cứng bản ghi orphan trên cả 2 bảng Master (`remainOrphans = 0`) (`EV-20261118T120253-40fc`).
    5. Payload rỗng `triggered_by` chỉ chứa `"_source_ids"` (đúng hệt `recon_tier_a.go:566-572`) -> ánh xạ thành `"orphan-prune"` và xóa cứng bản ghi orphan trên cả 2 bảng Master (`remainOrphans = 0`) (`EV-20261118T120253-40fc`).
  - Đối với `SinkWorker`: khởi chạy NATS Server thật trong tiến trình test, kiểm chứng phát `"transmute.schedule.changed"` xóa sạch `postIngestCache`, gọi `sw.Close()` hủy đăng ký triệt để, và kết nối đóng ghi đúng `2` dòng `Warn` qua `zaptest/observer` (`EV-20261118T120246-2e53`).

---

## 3. Kiểm tra Concurrency, Multi-Worker, Timeout-Heartbeat & Watermark Continuity

1. **TableDebouncer Concurrency & `disabledMemo` Safety:**
   - `TableDebouncer` chạy cố định `concurrency = 1` trên mỗi bảng Master, nên `disabledMemo := make(map[int64]bool)` cấp phát cục bộ trong mỗi lần gọi `runDebouncedTransmute` chỉ được đọc/ghi tuần tự trong duy nhất 1 goroutine và tự hủy ngay sau mẻ flush (không giữ trạng thái cũ qua các mẻ sau) (`EV-20261118T120253-40fc`).
2. **Lock-Order & Race-Safety trên `SinkWorker` (`-race`):**
   - Trong `SinkWorker.Close()`, `w.subsMu` được mở khóa hoàn toàn trước khi gọi `sub.Unsubscribe()`, đảm bảo không bao giờ khóa chéo với callback NATS đang giữ/chờ `w.piCacheMu` (`EV-20261118T120246-2e53`).
3. **JetStream `AckWait` vs `NakWithDelay` & Watermark Continuity:**
   - Khi Control-Plane DB gặp sự cố tạm thời (`checkCtx` 2s lỗi/hủy), `evalDebouncedRealtimeGate` truyền `errGate` vào `t.complete(errGate)` để `shadowMsgTracker` gọi `NakWithDelay`, ngăn chặn rơi mất sự kiện hoặc ghi lén vào Master đang tắt; khi `disabled == true` và không lỗi, trả `t.complete(nil)` để `Ack` dứt điểm trên JetStream và giữ nguyên con trỏ `sync_runtime_state` (`EV-20261118T120253-40fc`).
4. **Kiểm định Bảo mật (`/security-agent`):**
   - Quét toàn bộ `git diff` và hồ sơ workspace: `0` secret/password/token cứng, `0` câu lệnh SQL nối chuỗi không tham số từ input người dùng, tuân thủ tuyệt đối Rule #15 (`0` lệnh `git push`).

---

## 4. Kiểm tra suy diễn & báo cáo láo (Anti-Speculation & Honesty)

- Toàn bộ khẳng định kiểm thử và biên dịch đều gắn trực tiếp với 6 biên lai vật lý khớp mã băm `src_fingerprint = 973a1cfd5f83...` (`EV-20261118T120246-2e53`, `EV-20261118T120253-40fc`, `EV-20261118T120259-819a`, `EV-20261118T120303-b405`, `EV-20261118T120312-a7eb`, `EV-20261118T120320-fe6b`).
- Trong vòng S5 Self-Healing, đã trung thực phát hiện và sửa ngay: (1) hành vi xóa cứng `DELETE FROM` của `transmuter` đối với bản ghi `_deleted = true` trong assertion tích hợp, (2) phép đo TTL còn lại trong `batch_buffer_oom_guard_test.go:44-48`, và (3) tách SRP `worker_cache_reload.go` (`EV-20261118T120246-2e53`, `EV-20261118T120253-40fc`).

---

## 5. Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons)

- Đã ghi nhận bài học toàn cục mới **`L084`** (*Exhaustive Producer Label Inventory On Shared Subjects & Consistent Gate Error Semantics*) vào `memory/global/lessons.md` và đồng bộ chỉ mục `102` bài học trong `lessons/INDEX.md`.
- Đã tuân thủ nghiêm ngặt **`G2`** (Propose-Only tới khi User `APPROVE`), **`G5`** (thứ tự đóng tài nguyên LIFO sạch sẽ trên `SinkWorker`), **`L049`** (`transmute_handler.go` `793 -> 769` dòng, tách SRP `worker_cache_reload.go`, `0` đụng chạm `forbidden_ifelse_files`), **`L088`** (ngữ nghĩa `Ack` vs `NakWithDelay`), và **`L101`** (xử lý dứt điểm cả hai chế độ của `laya_gate.py`) (`EV-20261118T120246-2e53`, `EV-20261118T120253-40fc`).

---

## 6. Kết quả QC & nhận xét từ /laya_router (laya_gate DG3 Mode A & Mode B)

- **File kết quả Mode A:** `06_laya_summary_dg3_20261118T121008.json`
- **File kết quả Mode B:** `06_laya_summary_dg3review_20261118T121012.json`

```text
Mode A (dg3) — 06_laya_summary_dg3_20261118T121008.json (post-diff H7 re-audit):
stage: dg3 | gate: PASS | trusted_rounds: ["r2", "r3"]
A-S1-TRIGGER      (transmute_realtime_gate.go:23-45) -> FLAG resolved via REF: transmute_realtime_gate.go:23-41 + EV-20261118T120253-40fc (r1=CORRECT 0.4186, r2=CORRECT 0.4169, r3=YES 0.0662)
A-S3-GATE-ERR     (transmute_realtime_gate.go:110-158) -> ACCEPT (r2=CORRECT 0.2595, r3=YES 0.7889; verified completeTask -> finalizeJetStreamMessage NakWithDelay at transmute_handler_lifecycle.go:307-324)
A-S2-SHADOW-CACHE (batch_buffer_lifecycle.go:53-65)    -> ACCEPT (r2=CORRECT 0.8480, r3=YES 0.8893)
A-S2-SINKWORKER   (worker_cache_reload.go:8-52)        -> ACCEPT (r2=CORRECT 0.5226, r3=YES 0.8575)

Mode B (dg3review) — centralized-data-service (06_laya_summary_dg3review_20261118T121012.json):
gate: PASS (all 8 regular touched Go files ACCEPT in Round 1 including worker.go, cmd/sinkworker/main.go, batch_buffer_lifecycle.go, batch_buffer_fanout_cache.go, batch_buffer_oom_guard_test.go; transmute_handler.go UNVALIDATED due to control rubber-stamp detection and verified directly via full post-edit git diff + RealPostgres E2E EV-20261118T120253-40fc & EV-20261118T120303-b405)
```
