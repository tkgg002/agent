# 09 Tasks Solution — Đối Chiếu Xác Thực & Phương Án Khắc Phục 5 Điểm Review (`S1`, `S2 #1`, `S2 #2`, `S3 #1`, `S3 #2`)

- **Workspace:** `fix-master-realtime-off-db-closed-2026-11-17`
- **Suffix:** `realtime_gate_review_recheck`
- **Tier:** `T2` | **Mode:** `standard` (Brain Propose-Only — Chờ `APPROVE`)

---

## 1. Kết Quả Kiểm Chứng Từng Điểm Review (`S2` + `DG0` — 100% Đối Chiếu `file:line`)

Em đã kiểm tra chéo từng dòng mã nguồn trên đĩa cho cả 5 điểm anh nêu — **cả 5 điểm đều ĐÚNG (`VERIFIED`)**, trong đó **`S1` là lỗi nghiệp vụ nghiêm trọng (`S1 Blocker`)** do em đoán tên nhãn thay vì quét hết toàn bộ nơi phát vào `cdc.cmd.transmute-shadow`:

### 1.1. `S1` (`B-LOG-03`, `CP-4`) — **ĐÚNG 100% (`VERIFIED` — Lỗi thật làm rơi lệnh Heal/Prune khi tắt `post_ingest`)**
- **REF:**
  - `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/recon/recon_execute_heal_handler.go:280,311` (`"heal-seg-a"`, `"prune-seg-a"`)
  - `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/recon/recon_check_heal_handler.go:309` (`"recon-heal-legacy"`)
  - `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/recon_tier_a.go:565-573` (không gửi `"triggered_by"`, chỉ gửi `"_source_ids": orphans`, không có `"events"`)
  - `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_handler.go:184-196,625` & `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_realtime_gate.go:84-96`
- **Cơ chế gây lỗi thực tế:**
  1. Ở bước đầu `handleTransmuteShadowWithOutcome` (`transmute_handler.go:176`), `isRealtimePostIngestTrigger` trả `false` cho `"heal-seg-a"`, `"prune-seg-a"`, `"recon-heal-legacy"` và `""` $\rightarrow$ chúng đi qua được cổng 1.
  2. Nhưng ngay dòng `184-196`, `switch req.TriggeredBy` do em tự đoán `"heal"`, `"recon-heal"`, `"execute-heal"` nên cả 4 luồng thật trên đều rơi vào mặc định `hookTrigger = "kafka-consumer-hook"`.
  3. Khi xuống `runDebouncedGroup` (`transmute_handler.go:625`), `shouldSkipDisabledRealtimeBatch` thấy `triggeredBy == "kafka-consumer-hook"` và bảng `cdc_system.transmute_schedule` có dòng `(mode='post_ingest', is_enabled=false)` $\rightarrow$ trả `true`, gọi `t.complete(nil)` (`Ack`) và bỏ qua toàn bộ mẻ mà không ghi/xóa trên Master!

### 1.2. `S2 #1` (`B-LOG-02`) — **ĐÚNG VỀ CALLER THỰC TẾ (`VERIFIED` — Cần làm rõ biên giới trách nhiệm)**
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_utils.go:45-76`, `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/event_handler.go:429`, `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/source/bridge_handler.go:519`, `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/source/connection_manager_lifecycle.go:30-43`.
- **Thực tế trong code:** Dù `batch_buffer_utils.go:52-56` có nhánh dự phòng `if role == "master"`, toàn bộ production hiện tại chỉ gán `ConnectionRole: "shadow"` (`event_handler.go:429`, `bridge_handler.go:519`); không có caller nào đẩy bản ghi `"master"` qua `BatchBuffer`.
- **Vậy lỗi `"sql: database is closed"` trên Master thực sự nằm ở đâu?**
  - Lỗ hổng gốc rễ giữ con trỏ `*gorm.DB` đã đóng trên Master nằm ở **2 tầng cache `ConnectionManager.masterDBPool` + `database.Registry.gormDBs["master:"+key]`**, vốn **đã được vá ở commit `e82ed6e` (`15:03:08`)** (`connection_manager_lifecycle.go:30-43` gọi `m.reg.EvictRole("master:" + key)`).
  - Sở dĩ lúc `15:40:28–15:40:35` vẫn nổ `sql: database is closed` kèm `transmute_poison_pill` là vì: (1) tắt Realtime chưa chặn được Consumer (`F1`–`F3`), và (2) pod Worker trên môi trường Testing tại thời điểm đó **chưa được rollout bản `e82ed6e`**. Việc em đưa prefix `"master:"` vào `InvalidateConnectionAdapter` của `BatchBuffer` là thừa so với luồng chạy thật và dễ gây hiểu nhầm rằng `BatchBuffer` chữa lỗi đóng DB Master.

### 1.3. `S2 #2` (`B-DES-10`, `B-LOG-11`) — **ĐÚNG 100% (`VERIFIED`)**
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/sinkworker/worker.go:104-112` & `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/cmd/sinkworker/main.go:114-148`.
- `sinkworker.New` gọi `_, _ = w.natsConn.Subscribe(...)` bỏ qua `err` không ghi log cảnh báo, không giữ `[]*nats.Subscription` và `SinkWorker` chưa có hàm `Close()` để `Unsubscribe()` khi dừng (trong `cmd/sinkworker/main.go:115` kết nối `nc` cũng chưa có `defer nc.Close()`).

### 1.4. `S3 #1` (Comment lệch code) — **ĐÚNG 100% (`VERIFIED`)**
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_fanout_cache.go:14-15,21`.
- Dòng `15` vẫn giữ comment cũ `"gia hạn thêm 1 TTL"` (`30s`) trong khi dòng `21` đã rút xuống `postIngestFailOpenTTL` (`5s`).

### 1.5. `S3 #2` (Query thêm ở mỗi debounced group & bất nhất Fail-Open vs Retry) — **ĐÚNG 100% (`VERIFIED`)**
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_realtime_gate.go:84-96` vs `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/master/transmute_handler.go:176-180,600-631`.
- Khi DB Control-Plane lỗi, `filterRealtimeMasterTargets` (`transmute_handler.go:176`) trả `error` để JetStream `NakWithDelay` phát lại an toàn, còn `shouldSkipDisabledRealtimeBatch` (`transmute_realtime_gate.go:95`) lại dùng `err == nil && disabled` (fail-open cho chạy tiếp xuống Master đang tắt). Ngoài ra nếu 1 mẻ debounce tách thành nhiều nhóm theo `event_date` qua nửa đêm trong `runDebouncedTransmute`, mỗi sub-group đều tự bắn lại cùng 1 câu SQL kiểm tra `master_binding_id`.

---

## 2. Phương Án Tối Ưu Duy Nhất Khắc Phục Triệt Để (`S1..S3`)

Ánh xạ **1-1** cho cả 5 điểm, giữ `NOW <= HEAD` trên `transmute_handler.go` và `0` thay đổi trong `forbidden_ifelse_files` (`recon_tier_a.go`):

| Mục | Tệp sửa | Giải pháp kỹ thuật |
| :--- | :--- | :--- |
| **`S1`** | `internal/handler/master/transmute_realtime_gate.go`, `internal/handler/master/transmute_handler.go`, `internal/handler/master/transmute_realtime_gate_test.go` | - Viết hàm `resolveShadowHookTrigger(triggeredBy string, hasEvents bool) string` dựa trên kiểm kê 100% điểm phát thật:<br/>  1) `"batch-buffer"`, `"sinkworker"`, `"kafka-consumer-hook"` $\rightarrow$ `"kafka-consumer-hook"`.<br/>  2) `"snapshot"`, `"snapshot-hook"` $\rightarrow$ `"snapshot-hook"`.<br/>  3) `""` (rỗng): nếu `!hasEvents` (`recon_tier_a.go:566-572` `orphan_prune` chỉ gửi `_source_ids`) $\rightarrow$ `"orphan-prune"`; nếu `hasEvents` (payload test legacy) $\rightarrow$ `"kafka-consumer-hook"`.<br/>  4) **Mọi `triggeredBy` khác rỗng còn lại** (`"heal-seg-a"`, `"prune-seg-a"`, `"recon-heal-legacy"`, `"heal-segment-a"`, `"bridge-oplog"`, `"batch-transform"`, ...) $\rightarrow$ **giữ nguyên 100% nhãn gốc**, tuyệt đối không ghi đè về `"kafka-consumer-hook"`!<br/>- Mở rộng `transmute_realtime_gate_test.go` trên PostgreSQL 15 + JetStream thật để kiểm chứng đủ cả `"bridge-oplog"`, `"heal-seg-a"`, `"prune-seg-a"`, `"recon-heal-legacy"` và payload rỗng không `events` của `orphan_prune` đều chạy thành công vào Master ngay cả khi `post_ingest` đang `is_enabled = false`. |
| **`S2 #1`** | `internal/handler/shadow/batch_buffer_lifecycle.go`, `internal/handler/shadow/batch_buffer_post_ingest_invalidate_test.go` | - Thu gọn `InvalidateConnectionAdapter(connKey)` chỉ xóa `"shadow:" + connKey` đúng với vai trò thật của `BatchBuffer` accompanied bởi doc-comment chuẩn xác; cập nhật unit test tương ứng. |
| **`S2 #2`** | `internal/sinkworker/worker.go`, `internal/sinkworker/worker_cache_reload.go`, `cmd/sinkworker/main.go` | - Tách SRP sang `worker_cache_reload.go`: lưu `subs []*nats.Subscription` bảo vệ đối xứng bằng `subsMu`, ghi `w.logger.Warn(...)` nếu `Subscribe` trả lỗi, bổ sung `func (w *SinkWorker) Close()` gọi `Unsubscribe()` sạch sẽ và gắn `defer sw.Close()` + `defer nc.Close()` trong `cmd/sinkworker/main.go`. |
| **`S3 #1`** | `internal/handler/shadow/batch_buffer_fanout_cache.go`, `internal/handler/shadow/batch_buffer_oom_guard_test.go` | - Đồng bộ chính xác doc-comment dòng `14–16` và assertion trong `TestResolvePostIngestSchedule_ReusesStaleEntryOnError` (`remaining := postIngestCacheTTL - time.Since(...)`) khớp với giới hạn `postIngestFailOpenTTL` (`5s`). |
| **`S3 #2`** | `internal/handler/master/transmute_realtime_gate.go`, `internal/handler/master/transmute_handler.go` | - Đổi sang `checkRealtimeBatchDisabled(ctx, masterBindingID, triggeredBy) (bool, error)`: khi truy vấn Control-Plane DB trả `err != nil`, trả lỗi transient về `t.complete(err)` để JetStream `NakWithDelay` retry nhất quán 100% với tầng `handleTransmuteShadowWithOutcome` (bỏ hẳn fail-open bất nhất).<br/>- Trong `runDebouncedTransmute(ctx, batch)`, cache kết quả kiểm tra trong phạm vi 1 lần flush (`checkedDisabled map[int64]bool`) để nếu 1 mẻ tách nhiều `event_date` cũng chỉ tốn tối đa 1 query theo `masterBindingID`. |

---

## 3. Ràng Buộc Thực Thi (`Technical Constraints`)

- **`L084`:** Bảo toàn 100% nhãn nguồn phát thực tế trên kênh `cdc.cmd.transmute-shadow`, quản lý vòng đời `nats.Subscription` (`Close()`/`Unsubscribe()`) và đồng bộ ngữ nghĩa trả lỗi retry.
- **`L049`:** Giữ `transmute_handler.go <= 793` dòng (`HEAD`) và không chạm `recon_tier_a.go` (`forbidden_ifelse_files`).

---

## 4. Code Demo Chi Tiết

### 4.1. `internal/handler/master/transmute_realtime_gate.go` & `transmute_handler.go` (`S1` + `S3 #2`)

```go
// internal/handler/master/transmute_realtime_gate.go
func resolveShadowHookTrigger(triggeredBy string, hasEvents bool) string {
	trimmed := strings.TrimSpace(triggeredBy)
	switch trimmed {
	case "batch-buffer", "sinkworker", "kafka-consumer-hook":
		return "kafka-consumer-hook"
	case "snapshot", "snapshot-hook":
		return "snapshot-hook"
	case "":
		// recon_tier_a.go orphan_prune chỉ gửi _source_ids (không có events) và không gắn triggered_by.
		if !hasEvents {
			return "orphan-prune"
		}
		return "kafka-consumer-hook"
	default:
		// Bảo toàn nguyên vẹn mọi nhãn sửa chữa/chủ động: heal-seg-a, prune-seg-a,
		// recon-heal-legacy, heal-segment-a, bridge-oplog, batch-transform...
		return trimmed
	}
}

func isDebouncedRealtimeHook(triggeredBy string) bool {
	return triggeredBy == "kafka-consumer-hook" || triggeredBy == "snapshot-hook"
}

func (h *TransmuteHandler) checkRealtimeBatchDisabled(ctx context.Context, masterBindingID int64, triggeredBy string) (bool, error) {
	if masterBindingID == 0 || h.masterBindingRepo == nil || !isDebouncedRealtimeHook(triggeredBy) {
		return false, nil
	}
	checkCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	return h.masterBindingRepo.IsPostIngestExplicitlyDisabled(checkCtx, masterBindingID)
}
```

```go
// internal/handler/master/transmute_handler.go
	// Tại handleTransmuteShadowWithOutcome:
	hookTrigger := resolveShadowHookTrigger(req.TriggeredBy, len(req.Events) > 0)

	// Tại runDebouncedTransmute (khử trùng query theo masterBindingID trong cùng 1 lần flush):
func (h *TransmuteHandler) runDebouncedTransmute(ctx context.Context, batch []NatsMsgTask) {
	disabledMemo := make(map[int64]bool)
	for _, g := range groupDebouncedTasks(batch) {
		h.runDebouncedGroupWithMemo(ctx, g, disabledMemo)
	}
}

	// Đầu hàm runDebouncedGroupWithMemo:
	if isDebouncedRealtimeHook(triggeredBy) && masterBindingID != 0 {
		disabled, seen := disabledMemo[masterBindingID]
		if !seen {
			var errGate error
			disabled, errGate = h.checkRealtimeBatchDisabled(ctx, masterBindingID, triggeredBy)
			if errGate != nil {
				for _, t := range batch {
					h.replyErr(ctx, t.Msg, t.Req.CorrelationID, "transient_db_error: "+errGate.Error())
					t.complete(errGate)
				}
				return
			}
			disabledMemo[masterBindingID] = disabled
		}
		if disabled {
			for _, t := range batch {
				h.reply(t.Msg, TransmuteResponse{CorrelationID: t.Req.CorrelationID})
				t.complete(nil)
			}
			return
		}
	}
```

### 4.2. `internal/sinkworker/worker.go` & `cmd/sinkworker/main.go` (`S2 #2`)

```go
// internal/sinkworker/worker.go
	// Bổ sung trường subs []*nats.Subscription trong SinkWorker:
	if w.natsConn != nil {
		for _, subj := range []string{"transmute.schedule.changed", "schema.config.reload"} {
			sub, err := w.natsConn.Subscribe(subj, func(_ *nats.Msg) {
				w.FlushPostIngestCache()
			})
			if err != nil {
				if w.logger != nil {
					w.logger.Warn("sinkworker: failed to subscribe cache reload subject",
						zap.String("subject", subj), zap.Error(err))
				}
				continue
			}
			w.subs = append(w.subs, sub)
		}
	}

func (w *SinkWorker) Close() {
	for _, sub := range w.subs {
		if sub != nil {
			_ = sub.Unsubscribe()
		}
	}
	w.subs = nil
}
```

### 4.3. `batch_buffer_lifecycle.go` & `batch_buffer_fanout_cache.go` (`S2 #1` + `S3 #1`)

```go
// internal/handler/shadow/batch_buffer_lifecycle.go
// InvalidateConnectionAdapter removes the cached shadow SchemaAdapter bound to
// a reconfigured shadow connection key (BatchBuffer only materializes ConnectionRole="shadow").
func (bb *BatchBuffer) InvalidateConnectionAdapter(connKey string) {
	connKey = strings.TrimSpace(connKey)
	if connKey == "" {
		return
	}
	if v, ok := bb.adapters.LoadAndDelete("shadow:" + connKey); ok {
		if adapter, ok := v.(*serviceshadow.SchemaAdapter); ok && adapter != nil {
			adapter.FlushAll()
		}
	}
}

// internal/handler/shadow/batch_buffer_fanout_cache.go
// postIngestEntryOnLookupError quyết định entry gate post_ingest khi query làm mới lỗi.
//   - Đã có entry đọc thành công trước đó: tái sử dụng nguyên entry (giữ enabled,
//     bindingCode, shadowSchema, shadowConnKey) nhưng giới hạn thời gian giữ tối đa
//     postIngestFailOpenTTL (5s) để tránh dập DB mà không kẹt trạng thái cũ suốt 30s.
```
