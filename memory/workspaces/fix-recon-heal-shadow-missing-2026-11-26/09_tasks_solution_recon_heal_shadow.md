---
tier: T2
mode: propose-only
workspace: fix-recon-heal-shadow-missing-2026-11-26
suffix: recon_heal_shadow
status: PROPOSED_AWAITING_APPROVE
---

# 09. Tasks Solution — Fix Bug Recon Heal báo đã chạy nhưng không ghi vào Shadow DB & Debezium Connector FAILED khi tắt MongoDB

> **Chế độ:** Propose-Only — **chưa chỉnh sửa bất kỳ dòng source code nào**. Chỉ thực thi sau khi User gửi `APPROVE` tường minh.

---

## 1. Ràng buộc Kỹ thuật (Trích từ Global Lessons & Project Manifests)

- **Lessons áp dụng (`04_pipeline_cdc_and_kafka.summary.md` — `L096`, `L097`, `L116`, `L118`):**
  1. Mọi đường ghi Shadow phải đi đúng target Shadow DB qua `ConnectionManager.GetShadowDB`; **cấm tuyệt đối** fallback ngầm về Control-Plane DB (`cdc_dw`) hoặc trả `(0, nil)` khi drop record.
  2. Khóa chính & route giữa Recon → Heal → EventHandler → BatchBuffer phải đồng nhất kiểu (`ObjectID` vs 24-hex `string`, non-`_id` PK, `"mongo"` vs `"mongodb"`, `connection_code` vs `source_db`).
  3. Luồng async HTTP `202` không được ghi trạng thái `"success"` trước khi worker thực thi xong; lỗi worker phải được lưu lại (`cdc_reconciliation_report.error_message` + `cdc_jobs`) để UI hiển thị chính xác.
- **Ràng buộc kiến trúc (`.agent-project.json` của 3 repo):**
  - `centralized-data-service`: `god_file_loc = 600` (`event_handler.go` hiện 649 LOC, `batch_buffer.go` hiện 763 LOC → giữ diff tối thiểu, tách logic mới ra file sibling SRP).
  - `centralized-data-service`: `forbidden_ifelse_files` bao gồm `internal/handler/recon/recon_heal_fetch.go` → **tách toàn bộ MongoDB ID-filter/retry/0-doc guard sang file mới `internal/handler/recon/recon_heal_mongo.go`**, không thêm rẽ nhánh engine vào `recon_heal_fetch.go`.
  - `cdc-cms-web`: `god_file_loc = 600` (`ExecuteHealModal.tsx` hiện 751 LOC → tách helper/status polling hoặc giữ diff tối thiểu).
  - Cấm gắn mock closure (`*Fn`) vào struct production; cấm ghi raw secret/URI có mật khẩu.

---

## 2. Bản đồ Ánh xạ 1-1: Nguyên nhân Gốc (`F1..F6`) → 1 Giải pháp Tối ưu Duy nhất

| ID | Nguyên nhân gốc (`VERIFIED` với `file:line`) | Giải pháp duy nhất (1-to-1) | File tác động |
| :--- | :--- | :--- | :--- |
| **F1** | `TriggerExecuteHeal` (`reconciliation_handler_execute_heal.go:67-86`) đẩy NATS fire-and-forget, log `status:"success"` và trả HTTP `202` ngay. Popup xác nhận `> 50,000` IDs Force Heal (`ExecuteHealModal.tsx:221-236`) trở thành **dead code**; `checkSafetyThreshold` (`recon_execute_heal_handler.go:150-166`) chặn ngầm trong worker, `RespondError` là no-op (`msg.Reply == ""`), `finalizeReport` không ghi `error_message`, và `"execute-heal"` thiếu trong `DefaultJobTimeouts` (`stuck_job_reaper.go:33-52`). | **Pre-flight Validation đồng bộ tại CMS + Persist lỗi thật tại Worker + Poll trạng thái thật ở UI:** Trước khi `bus.Dispatch`, `TriggerExecuteHeal` đọc `cdc_reconciliation_report` bằng `h.db`, kiểm tra tính healable & ngưỡng `50,000` IDs → trả HTTP `409` kèm `"execute-heal blocked"` nếu vượt ngưỡng và `!ForceHeal` (kích hoạt đúng modal Force Heal đã có trên FE). Log `"dispatched"` thay `"success"`. Thêm `"execute-heal": 30*time.Minute` vào `stuck_job_reaper.go`. Truyền `segErr` vào `finalizeReport` để ghi `error_message` vào DB. | `cdc-cms-service/internal/api/recon/reconciliation_handler_execute_heal.go`, `cdc-cms-service/internal/infra/messaging/stuck_job_reaper.go`, `centralized-data-service/internal/handler/recon/recon_execute_heal_handler.go`, `cdc-cms-web/src/components/ExecuteHealModal.tsx` |
| **F2** | (a) `ClaimForHealing` (`reconciliation_report_repo.go:111-128`) không có stale-claim recovery; khi `!claimed` hoặc lỗi claim, `executeHeal` (`recon_execute_heal_handler.go:128-148`) gọi `continue` không gán `lastReportErr` → trả `(0, nil)` → log `"success", rows=0`. (b) `recon_heal_fetch.go:43-47,65,82`: với ID 24 ký tự hex, code chỉ append `ObjectID` rồi `continue` (bỏ rơi `_id` kiểu 24-hex string); hardcode filter `"_id"`; thiếu `SecondaryPreferred` & retry; khi Mongo trả 0 docs cho `len(ids) > 0`, `processHealDocs` trả `(0, nil, nil)` không lỗi! | **Chống nuốt lỗi 0-row & chuẩn hóa MongoDB Fetch trong file SRP mới `recon_heal_mongo.go`:** (a) `executeHeal` ghi nhận lỗi tường minh khi claim lỗi / tất cả report bị skip hoặc `requested > 0` nhưng `processed == 0`; `ClaimForHealing` hỗ trợ reclaim stale `'healing'` quá TTL (`30m`) và `defer` release claim khi panic. (b) Tách `buildMongoHealFilter` + `fetchMongoDocsByIDs` sang `recon_heal_mongo.go`: với 24-hex append **cả `oid` và raw `id`**, dùng PK động (`entry.PrimaryKeyField`, default `_id`), đọc `SecondaryPreferred` + transient retry, và trả **lỗi tường minh** nếu `len(ids) > 0 && len(docs) == 0`. | `centralized-data-service/internal/repository/recon/reconciliation_report_repo.go`, `centralized-data-service/internal/handler/recon/recon_execute_heal_handler.go`, `centralized-data-service/internal/handler/recon/recon_heal_mongo.go` *(mới)*, `centralized-data-service/internal/handler/recon/recon_heal_fetch.go` |
| **F3** | (a) `EventHandler.processEvent` (`event_handler.go:278-298`) trả `(0, nil)` khi `bindingScopeFromCtx` không khớp route nào; `recon_heal_fetch.go:107` bỏ qua giá trị trả về đầu (`_, err = HandleRaw(...)`), nên record bị drop ngầm mà `batchCount` vẫn tăng. (b) `extractPrimaryKey` (`event_handler.go:504`) chỉ unwrap `$oid`/`$numberInt`/`$numberLong` khi `sourceType == "mongodb"`, bỏ sót `"mongo"` (`metadata_registry_utils.go:270-283`). (c) `resolveReportEntryForSegA` (`recon_heal_route.go:79-97`) fallback giả định `connection_code == rpt.SourceDB`, sai với các nguồn Mongo thực tế (`walletservice` vs `wallet-service`). | **Fail-Fast trên silent drop + Normalize `"mongo"` → `"mongodb"` + Route Lookup theo `(shadow_schema, shadow_table)`:** (a) Khi `bindingScopeFromCtx(ctx) > 0` khớp 0 route, trả lỗi tường minh thay `(0, nil)`; trong `processHealDocs` (và `recon_heal_postgres.go`), kiểm tra `written, err := h.eventHandler.HandleRaw(...)` và coi `written == 0` là drop/lỗi. (b) Trong `normalizeEngineType`, map `"mongo"` → `"mongodb"`. (c) Trong `resolveReportEntryForSegA`, fallback tra cứu route active khớp `(rpt.ShadowSchema, rpt.ShadowTable)` và `(rpt.SourceDB, rpt.SourceTable)` thay vì đoán `connection_code == source_db`. | `centralized-data-service/internal/handler/shadow/event_handler.go`, `centralized-data-service/internal/handler/recon/recon_heal_fetch.go`, `centralized-data-service/internal/handler/recon/recon_heal_postgres.go`, `centralized-data-service/internal/service/source/metadata_registry_utils.go`, `centralized-data-service/internal/handler/recon/recon_heal_route.go` |
| **F4** | (a) `server_setup.go:160` truyền Control-Plane DB `db` (`cdc_dw`) vào `healBatchBuffer`; `resolveDB` (`batch_buffer_utils.go:41-58`) rơi về `return bb.db` khi `ConnectionKey == ""` hoặc `GetShadowDB` lỗi → **ghi dữ liệu heal vào nhầm Control-Plane DB `cdc_dw` thay vì Shadow DB** mà vẫn báo `written > 0`! (b) `healBatchBuffer` bật `timerLoop()` 5 giây (`batch_buffer.go:100`, `batch_buffer_lifecycle.go:86,109-110`) và `flushCh` trong `AddAll`; nếu background timer xả `bb.records` trước khi `FlushTableBatchBuffer` gọi `FlushTableWithContext`, đồng bộ trả `actualPersisted = 0`, `acceptedIDs = []`, đánh dấu report `heal_failed` và bỏ qua transmute! | **Cấm tuyệt đối Plane-Violation Fallback + Tắt Background Auto-Drain cho `healBatchBuffer`:** (a) Đổi chữ ký `resolveDB(record) (*gorm.DB, error)`: khi `role == "shadow"` hoặc `"master"`, nếu `ConnectionKey == ""` hoặc `GetShadowDB`/`GetMasterDB` lỗi → **trả lỗi cứng**, TUYỆT ĐỐI không fallback sang `bb.db` (`cdc_dw`). (b) Thêm chế độ `manualFlushOnly` cho `healBatchBuffer` (`SetManualFlushOnly(true)` hoặc constructor `NewManualBatchBuffer` không spawn `timerLoop` và không push `flushCh` trong `Add`/`AddAll`), đảm bảo `FlushTableBatchBuffer` nắm quyền kiểm soát 100% số dòng đã ghi & `acceptedIDs`. | `centralized-data-service/internal/handler/shadow/batch_buffer_utils.go`, `centralized-data-service/internal/handler/shadow/batch_buffer.go`, `centralized-data-service/internal/server/server_setup.go`, `centralized-data-service/internal/server/server_setup_buffers.go` |
| **F5** | (a) `recon_job_worker.go:408` lưu `segment="both"` khi request không chỉ định segment, nhưng `processSingleReport` (`recon_execute_heal_handler.go:185-188`) từ chối `unknown segment both`. (b) `recon_tier_a.go:1126-1146` (`check_type="bucket_hash"`) lưu `StaleIDs={"drifted_buckets":[...]}` (không có record ID), nhưng `ListUnhealedReports` (`recon_read_repo_gorm.go:608-616`) vẫn trả ra cho UI chọn heal → parse 0 IDs → 0 dòng ghi. (c) `proposeHealSegmentA` (`recon_check_heal_handler.go:119-189`) bỏ qua report cũ, quét lại toàn bộ không giới hạn time range và bị chặn ngầm ở `>1000 IDs` / `>5% drift`. | **Lọc report không có ID + Chuẩn hóa Segment + Thống nhất `proposeHealSegmentA`:** (a) Không bao giờ lưu `segment="both"` vào 1 row report đơn (chuẩn hóa về `"source_shadow"` / `"shadow_master"` theo kết quả từng segment). (b) `ListUnhealedReports` loại trừ `check_type = 'bucket_hash'` (chỉ chứa bucket metadata, chưa drill-down ra ID). (c) `proposeHealSegmentA` ưu tiên tái sử dụng report unhealed mới nhất của `source_shadow` khi không truyền `start_time`/`end_time` (đồng bộ hành vi với `proposeHealSegmentB`). | `centralized-data-service/internal/service/recon/recon_job_worker.go`, `cdc-cms-service/internal/infra/persistence/recon/recon_read_repo_gorm.go`, `centralized-data-service/internal/handler/recon/recon_check_heal_handler.go` |
| **F6** | (a) `system_connectors_credentials.go:95-125` & `SourceConnectors.tsx:238-259` thiếu cấu hình resilience cho Debezium (`errors.max.retries`, `retriable.restart.connector.wait.ms`, `errors.retry.delay.*`, `heartbeat.interval.ms`), nên khi MongoDB tắt vài phút Debezium kiệt retry rồi chết vĩnh viễn ở trạng thái `FAILED`. (b) `system_health_collector.go:205-208` + `probes/debezium.go:26-126` poll Kafka Connect mỗi 5s nhưng chỉ phát alert `DebeziumConnectorFailed`, không có cơ chế tự động restart có giới hạn. (c) Bug phụ ghi nhận trong SigNoz: `registry_handler_update.go:88` và `registry_handler_register.go:92` bắn `RestartDebeziumCommand{}` rỗng `ConnectorName`. | **Phòng thủ 2 lớp cho Debezium + Vá lỗi auto-sync restart rỗng:** (a) Lớp 1 — Tiêm mặc định resilience cho `io.debezium.*` trong `injectDebeziumResilienceDefaults` (`system_connectors_credentials.go`) & template FE (`SourceConnectors.tsx`): `errors.max.retries="-1"`, `retriable.restart.connector.wait.ms="10000"`, `errors.retry.delay.initial.ms="1000"`, `errors.retry.delay.max.ms="30000"`, `heartbeat.interval.ms="10000"`. (b) Lớp 2 — Tạo component SRP mới `internal/infra/observability/debezium_auto_recovery.go` gắn vào `Collector`: tự động gọi `KafkaConnectClient.Restart` / `RestartTask` cho connector/task `FAILED` với **exponential backoff có chặn trên** (`30s → 60s → 120s → 300s`), **chỉ restart lỗi transient** (kết nối/timeout/Mongo shutdown), **tuyệt đối bỏ qua** connector `PAUSED`/`STOPPED` và lỗi vĩnh viễn (`AuthenticationFailed`, `ChangeStreamHistoryLost`, `resume token` invalid — giữ alert để kỹ sư xử lý). (c) Fix `registry_handler_update.go:88` & `registry_handler_register.go:92`: resolve đúng `ConnectorName` trước khi dispatch (hoặc skip sạch khi không tìm thấy). | `cdc-cms-service/internal/api/source/system_connectors_credentials.go`, `cdc-cms-service/internal/infra/observability/debezium_auto_recovery.go` *(mới)*, `cdc-cms-service/internal/infra/observability/system_health_collector.go`, `cdc-cms-service/internal/api/source/registry_handler_update.go`, `cdc-cms-service/internal/api/source/registry_handler_register.go`, `cdc-cms-web/src/pages/SourceConnectors.tsx` |

---

## 3. Code Demo (Thiết kế chi tiết sẵn sàng cho S4 sau khi User `APPROVE`)

### 3.1. Fix `F1` — Pre-Flight Validation & Sync HTTP `409` cho `>50,000` IDs + Persist `error_message`

**File:** `cdc-cms-service/internal/api/recon/reconciliation_handler_execute_heal.go`
```go
const interactiveHealMaxIDs = 50000

type reportPreflightRow struct {
	ID           uint64 `gorm:"column:id"`
	Segment      string `gorm:"column:segment"`
	CheckType    string `gorm:"column:check_type"`
	Status       string `gorm:"column:status"`
	MissingCount int    `gorm:"column:missing_count"`
	StaleCount   int    `gorm:"column:stale_count"`
	OrphanCount  int    `gorm:"column:orphan_count"`
}

func (h *ReconciliationHandler) preflightExecuteHeal(ctx context.Context, reportIDs []uint64, forceHeal bool) (int, string, error) {
	if h.db == nil {
		return 0, "", nil
	}
	var rows []reportPreflightRow
	if err := h.db.WithContext(ctx).
		Table("cdc_system.cdc_reconciliation_report").
		Select("id, segment, check_type, status, missing_count, stale_count, orphan_count").
		Where("id IN ?", reportIDs).
		Find(&rows).Error; err != nil {
		return 500, "", err
	}
	if len(rows) == 0 {
		return 404, "no matching reconciliation reports found", nil
	}
	totalIDs := 0
	for _, r := range rows {
		if r.CheckType == "bucket_hash" {
			return 422, fmt.Sprintf("report %d is bucket_hash summary without record IDs; run hash_window check first", r.ID), nil
		}
		if r.Segment == "both" {
			return 422, fmt.Sprintf("report %d has unsupported segment 'both'; re-run recon per segment", r.ID), nil
		}
		totalIDs += r.MissingCount + r.StaleCount + r.OrphanCount
	}
	if !forceHeal && totalIDs > interactiveHealMaxIDs {
		return 409, fmt.Sprintf("execute-heal blocked: %d IDs exceeds safety threshold %d", totalIDs, interactiveHealMaxIDs), nil
	}
	return 0, "", nil
}

// Trong TriggerExecuteHeal (trước h.bus.Dispatch):
if code, msg, err := h.preflightExecuteHeal(c.UserContext(), req.ReportIDs, req.ForceHeal); err != nil {
	return c.Status(code).JSON(fiber.Map{"error": err.Error()})
} else if code != 0 {
	return c.Status(code).JSON(fiber.Map{"error": msg})
}
// Sau h.bus.Dispatch thành công: ghi "dispatched" thay vì "success" giả
h.activityLogger.LogAsync(ports.ActivityEntry{
	Operation: "recon-execute-heal-trigger", TargetTable: req.Table, Status: "dispatched",
})
```

**File:** `cdc-cms-service/internal/infra/messaging/stuck_job_reaper.go`
```go
// Bổ sung trong DefaultJobTimeouts():
"execute-heal": 30 * time.Minute,
```

**File:** `centralized-data-service/internal/handler/recon/recon_execute_heal_handler.go` (`finalizeReport` + `executeHeal`)
```go
func (h *ExecuteHealHandler) finalizeReport(ctx context.Context, rpt *modelrecon.ReconciliationReport, segErr error) {
	// ... giữ nguyên tính toán updates hiện có ...
	if isFullyHealed {
		updates["healed_at"] = now
		updates["status"] = "healed"
		updates["error_message"] = nil
	} else if totalHealed > 0 {
		updates["healed_at"] = nil
		updates["status"] = "partially_healed"
		if segErr != nil {
			updates["error_message"] = segErr.Error()
		}
	} else {
		updates["healed_at"] = nil
		updates["status"] = "heal_failed"
		if segErr != nil {
			updates["error_message"] = segErr.Error()
		} else {
			updates["error_message"] = "execute-heal completed with 0 rows written to target"
		}
	}
	_ = h.reportRepo.UpdateByID(ctx, rpt.ID, updates)
}
```

### 3.2. Fix `F2` — MongoDB ID-Filter Hỗ trợ Cả `ObjectID` & 24-Hex String + Dynamic PK + Retry + Cấm Nuốt Lỗi 0-Doc

**File mới (tuân thủ `forbidden_ifelse_files` của `recon_heal_fetch.go`):** `centralized-data-service/internal/handler/recon/recon_heal_mongo.go`
```go
package recon

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	source "centralized-data-service/internal/model/source"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
	"go.mongodb.org/mongo-driver/mongo/readpref"
)

func buildMongoHealCandidates(ids []string) []interface{} {
	candidates := make([]interface{}, 0, len(ids)*3)
	for _, raw := range ids {
		id := strings.TrimSpace(raw)
		if id == "" {
			continue
		}
		if len(id) == 24 {
			if oid, err := primitive.ObjectIDFromHex(id); err == nil {
				// Giữ CẢ ObjectID và raw 24-hex string để không bỏ sót collection lưu _id dạng string.
				candidates = append(candidates, oid, id)
				continue
			}
		}
		if val, err := strconv.ParseInt(id, 10, 64); err == nil {
			candidates = append(candidates, val, int32(val), id)
		} else {
			candidates = append(candidates, id)
		}
	}
	return candidates
}

func resolveMongoHealPKField(entry *source.TableRegistry) string {
	if entry != nil && strings.TrimSpace(entry.PrimaryKeyField) != "" {
		return strings.TrimSpace(entry.PrimaryKeyField)
	}
	return "_id"
}

func (h *ExecuteHealHandler) fetchMongoDocsByIDs(ctx context.Context, entry *source.TableRegistry, ids []string) ([]bson.M, error) {
	candidates := buildMongoHealCandidates(ids)
	if len(candidates) == 0 {
		return nil, nil
	}
	client, err := h.reconCore.GetMongoClientForURL(ctx, entry.SourceURL)
	if err != nil {
		return nil, fmt.Errorf("get mongo client: %w", err)
	}
	coll := client.Database(entry.SourceDB).Collection(
		entry.SourceTable,
		options.Collection().SetReadPreference(readpref.SecondaryPreferred()),
	)
	pkField := resolveMongoHealPKField(entry)
	filter := bson.M{pkField: bson.M{"$in": candidates}}

	var docs []bson.M
	var lastErr error
	for attempt := 1; attempt <= 3; attempt++ {
		docs, lastErr = findMongoDocsOnce(ctx, coll, filter)
		if lastErr == nil {
			break
		}
		if attempt < 3 {
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-time.After(time.Duration(attempt) * 500 * time.Millisecond):
			}
		}
	}
	if lastErr != nil {
		return nil, fmt.Errorf("mongo find by %s: %w", pkField, lastErr)
	}
	if len(docs) == 0 {
		return nil, fmt.Errorf("mongo heal fetch returned 0 docs for %d requested IDs on %s.%s (pk=%s)", len(ids), entry.SourceDB, entry.SourceTable, pkField)
	}
	return docs, nil
}

func findMongoDocsOnce(ctx context.Context, coll *mongo.Collection, filter bson.M) ([]bson.M, error) {
	findCtx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	cursor, err := coll.Find(findCtx, filter, options.Find().SetBatchSize(200))
	if err != nil {
		return nil, err
	}
	defer cursor.Close(findCtx)
	var docs []bson.M
	for cursor.Next(findCtx) {
		var doc bson.M
		if err := cursor.Decode(&doc); err != nil {
			return nil, fmt.Errorf("decode mongo doc: %w", err)
		}
		docs = append(docs, doc)
	}
	if err := cursor.Err(); err != nil {
		return nil, fmt.Errorf("mongo cursor err: %w", err)
	}
	return docs, nil
}
```

**File:** `centralized-data-service/internal/handler/recon/recon_execute_heal_handler.go` (chống skip claim trả `"success", rows=0`)
```go
// Trong executeHeal:
skippedClaims := 0
for _, id := range opts.ReportIDs {
	rpt, claimed, err := h.reportRepo.ClaimForHealing(ctx, id)
	if err != nil {
		lastReportErr = fmt.Errorf("claim report %d: %w", id, err)
		continue
	}
	if !claimed {
		skippedClaims++
		continue
	}
	processed, rptErr := h.processSingleReport(ctx, rpt, opts)
	totalProcessed += processed
	if rptErr != nil {
		lastReportErr = rptErr
	}
}
if totalProcessed == 0 {
	if lastReportErr != nil {
		return 0, lastReportErr
	}
	if skippedClaims == len(opts.ReportIDs) {
		return 0, fmt.Errorf("all %d selected report(s) already claimed or healed", skippedClaims)
	}
}
```

### 3.3. Fix `F3` — Fail-Fast trên Silent `HandleRaw` Drop + Normalize `"mongo"` + Fallback Route Lookup

**File:** `centralized-data-service/internal/handler/shadow/event_handler.go` (dòng 285-298)
```go
if len(filtered) == 0 {
	observability.Ctx(ctx, h.logger).Warn("event skipped: requested shadow_binding scope not in active routes", ...)
	return 0, fmt.Errorf("binding scope %d not matched in active routes for %s.%s", scope, sourceDB, sourceTable)
}
```

**File:** `centralized-data-service/internal/handler/recon/recon_heal_fetch.go` (dòng 107)
```go
written, err := h.eventHandler.HandleRaw(ctx, subject, envelope)
if err != nil || written == 0 {
	droppedCount++
	if err == nil {
		err = fmt.Errorf("HandleRaw dropped doc %s with 0 routes matched (source_conn=%q, table=%q)", docID, sourceConn, flushTarget)
	}
	lastHandleErr = err
	observability.Ctx(ctx, h.logger).Warn("[heal-fetch] HandleRaw failed or dropped", zap.Error(err), zap.String("doc_id", docID))
	continue
}
```

**File:** `centralized-data-service/internal/service/source/metadata_registry_utils.go` (dòng 270-283)
```go
case "mongo", "mongodb":
	return "mongodb"
```

**File:** `centralized-data-service/internal/handler/recon/recon_heal_route.go` (dòng 79-97 — không đoán `connection_code == source_db`)
```go
// Bổ sung fallback tra cứu toàn bộ active routes khớp (rpt.ShadowSchema, rpt.ShadowTable)
// khi ResolveSourceRoutes(rpt.SourceDB, rpt.SourceTable) rỗng do connection_code != source_db.
```

### 3.4. Fix `F4` — Cấm `resolveDB` Fallback về Control-Plane DB + Chế độ Sync Flush cho `healBatchBuffer`

**File:** `centralized-data-service/internal/handler/shadow/batch_buffer_utils.go` (dòng 41-58)
```go
func (bb *BatchBuffer) resolveDB(record *shadow.UpsertRecord) (*gorm.DB, error) {
	if record == nil {
		return bb.db, nil
	}
	role := strings.TrimSpace(record.ConnectionRole)
	key := strings.TrimSpace(record.ConnectionKey)
	if role == "shadow" {
		if bb.connMgr == nil || key == "" {
			return nil, fmt.Errorf("shadow target DB unresolved: missing connection_key for %s.%s", record.SchemaName, record.TableName)
		}
		db, err := bb.connMgr.GetShadowDB(context.Background(), key)
		if err != nil {
			return nil, fmt.Errorf("resolve shadow DB %q: %w", key, err)
		}
		return db, nil
	}
	if role == "master" {
		if bb.connMgr == nil || key == "" {
			return nil, fmt.Errorf("master target DB unresolved: missing connection_key for %s.%s", record.SchemaName, record.TableName)
		}
		db, err := bb.connMgr.GetMasterDB(context.Background(), key)
		if err != nil {
			return nil, fmt.Errorf("resolve master DB %q: %w", key, err)
		}
		return db, nil
	}
	if bb.db == nil {
		return nil, fmt.Errorf("default DB is nil for %s.%s", record.SchemaName, record.TableName)
	}
	return bb.db, nil
}
```

**File:** `centralized-data-service/internal/handler/shadow/batch_buffer.go` + `internal/server/server_setup.go`
```go
// NewManualBatchBuffer tạo BatchBuffer chỉ xả đồng bộ qua FlushTableWithContext / FlushWithContext
// (không chạy timerLoop nền, không push flushCh trong Add/AddAll) — dùng riêng cho healBatchBuffer.
func NewManualBatchBuffer(maxSize int, db *gorm.DB, schemaAdapter *serviceshadow.SchemaAdapter, logger *zap.Logger) *BatchBuffer {
	ctx, cancel := context.WithCancel(context.Background())
	return &BatchBuffer{
		records:          make([]*shadow.UpsertRecord, 0, maxSize),
		maxSize:          maxSize,
		db:               db,
		schemaAdapter:    schemaAdapter,
		logger:           logger,
		ctx:              ctx,
		cancel:           cancel,
		watermarkTracker: NewStatefulWatermarkTracker(),
		manualFlushOnly:  true,
	}
}
```
*(Tại `server_setup.go:160`, `healBatchBuffer` dùng `newManualConfiguredBatchBuffer(...)` để `FlushTableBatchBuffer` ở `recon_heal_fetch.go:118,136` luôn nhận đủ 100% số dòng đã ghi vào Shadow DB, không bị background timer 5s cướp buffer).*

### 3.5. Fix `F5` — Lọc `bucket_hash` ở `ListUnhealedReports` + Chuẩn hóa `segment` & `proposeHealSegmentA`

**File:** `cdc-cms-service/internal/infra/persistence/recon/recon_read_repo_gorm.go` (dòng 608-616)
```go
q := r.db.WithContext(ctx).
	Table("cdc_system.cdc_reconciliation_report").
	Where("(shadow_table = ? OR master_table = ?)", table, table).
	Where("healed_at IS NULL").
	Where("check_type <> ?", "bucket_hash").
	Where("segment <> ?", "both").
	Where("(missing_count > 0 OR stale_count > 0 OR orphan_count > 0)")
```

**File:** `centralized-data-service/internal/service/recon/recon_job_worker.go` (dòng 408)
- Không lưu chuỗi `"both"` vào cột `segment` của `cdc_reconciliation_report`; luôn ghi rõ `"source_shadow"` cho kết quả Segment A và `"shadow_master"` cho kết quả Segment B.

**File:** `centralized-data-service/internal/handler/recon/recon_check_heal_handler.go` (`proposeHealSegmentA`)
- Khi không truyền `startTimeStr`/`endTimeStr`, ưu tiên đọc report unhealed mới nhất của `source_shadow` (tương tự `proposeHealSegmentB`) trước khi fallback sang `RunHashWindowCheck`.

### 3.6. Fix `F6` — Debezium MongoDB Resilience Defaults + Bounded Auto-Recovery Watchdog + Vá Auto-Sync Restart

**File:** `cdc-cms-service/internal/api/source/system_connectors_credentials.go`
```go
func injectDebeziumResilienceDefaults(cfg map[string]string) {
	if !strings.HasPrefix(cfg["connector.class"], "io.debezium.") {
		return
	}
	defaults := map[string]string{
		"errors.max.retries":                  "-1",
		"retriable.restart.connector.wait.ms": "10000",
		"errors.retry.delay.initial.ms":       "1000",
		"errors.retry.delay.max.ms":           "30000",
		"heartbeat.interval.ms":               "10000",
	}
	for k, v := range defaults {
		if strings.TrimSpace(cfg[k]) == "" {
			cfg[k] = v
		}
	}
}
```

**File mới (SRP):** `cdc-cms-service/internal/infra/observability/debezium_auto_recovery.go`
```go
package observability

import (
	"context"
	"strings"
	"sync"
	"time"

	infrahttp "cdc-cms-service/internal/infra/http"

	"go.uber.org/zap"
)

var nonRetriableDebeziumErrors = []string{
	"AuthenticationFailed",
	"Unauthorized",
	"ChangeStreamHistoryLost",
	"resume token",
	"NoSuchCollection",
	"InvalidNamespace",
}

type recoveryState struct {
	attempts    int
	nextRetryAt time.Time
}

type DebeziumAutoRecoverer struct {
	kc          *infrahttp.KafkaConnectClient
	logger      *zap.Logger
	mu          sync.Mutex
	states      map[string]*recoveryState
	baseBackoff time.Duration
	maxBackoff  time.Duration
	maxAttempts int
}

func NewDebeziumAutoRecoverer(kc *infrahttp.KafkaConnectClient, logger *zap.Logger) *DebeziumAutoRecoverer {
	return &DebeziumAutoRecoverer{
		kc:          kc,
		logger:      logger,
		states:      make(map[string]*recoveryState),
		baseBackoff: 30 * time.Second,
		maxBackoff:  5 * time.Minute,
		maxAttempts: 20,
	}
}

func (r *DebeziumAutoRecoverer) Reconcile(ctx context.Context, debeziumProbe map[string]any) {
	if r == nil || r.kc == nil {
		return
	}
	connectors, _ := debeziumProbe["connectors"].([]map[string]any)
	now := time.Now()
	for _, c := range connectors {
		name, _ := c["connector"].(string)
		state, _ := c["status"].(string)
		if name == "" {
			continue
		}
		// Tuyệt đối không chạm vào connector đang RUNNING (0 failed tasks), PAUSED, hoặc STOPPED.
		if strings.EqualFold(state, "RUNNING") {
			r.resetState(name)
			continue
		}
		if strings.EqualFold(state, "PAUSED") || strings.EqualFold(state, "STOPPED") {
			continue
		}
		if !strings.EqualFold(state, "FAILED") && !strings.EqualFold(state, "DEGRADED") {
			continue
		}
		if hasPermanentFailureTrace(c) {
			r.logger.Warn("[debezium-auto-recovery] skipping permanent failure; operator intervention required",
				zap.String("connector", name), zap.String("state", state))
			continue
		}
		if !r.allowAttempt(name, now) {
			continue
		}
		if err := r.kc.Restart(ctx, name); err != nil {
			r.logger.Warn("[debezium-auto-recovery] restart failed",
				zap.String("connector", name), zap.Error(err))
			continue
		}
		r.logger.Info("[debezium-auto-recovery] restarted failed connector",
			zap.String("connector", name), zap.String("prev_state", state))
	}
}

func hasPermanentFailureTrace(c map[string]any) bool {
	tasks, _ := c["tasks"].([]map[string]any)
	for _, t := range tasks {
		trace, _ := t["trace"].(string)
		for _, marker := range nonRetriableDebeziumErrors {
			if strings.Contains(trace, marker) {
				return true
			}
		}
	}
	return false
}
```
*(Gắn `c.debeziumRecoverer.Reconcile(gCtx, dbzProbe)` ngay sau `probes.DebeziumAll` trong `system_health_collector.go:205-208` để mọi connector `FAILED` do MongoDB downtime tự hồi phục trong vòng ≤30s sau khi MongoDB sống lại mà không cần bấm tay, đồng thời không restart loop đối với lỗi auth/oplog history lost).*

---

## 4. Kế hoạch Kiểm chứng S4–S5 (Sau khi User `APPROVE`)

1. **Red → Green Unit & Integration Tests (G2, G3):**
   - `TestBuildMongoHealCandidates_24HexIncludesBothOIDAndString`: xác minh `_id` 24-hex vừa match `ObjectID` vừa match string `_id`.
   - `TestFetchMongoDocsByIDs_ZeroDocsReturnsError`: xác minh `len(ids) > 0 && len(docs) == 0` trả error thay vì `(0, nil, nil)`.
   - `TestResolveDB_ShadowMissingKeyNeverFallsBackToControlPlane`: xác minh `resolveDB` trả error thay vì `bb.db` (`cdc_dw`) khi `ConnectionKey == ""` hoặc `GetShadowDB` lỗi.
   - `TestManualBatchBuffer_NoBackgroundTimerSteal`: xác minh `healBatchBuffer` giữ trọn 100% rows cho `FlushTableWithContext` vượt qua cửa sổ 5s.
   - `TestTriggerExecuteHeal_Preflight409Over50K`: xác minh HTTP `409` trả đúng `"execute-heal blocked"` khi `>50,000` IDs & `force_heal=false`, và `202` khi `force_heal=true`.
   - `TestDebeziumAutoRecoverer_BackoffAndSkipPermanent`: xác minh tự restart khi `FAILED`/`DEGRADED`, bỏ qua `PAUSED`/`STOPPED` và `ChangeStreamHistoryLost`/`AuthenticationFailed`.
2. **Runtime Verification trên môi trường local (G3, G6):**
   - Chạy kịch bản thật: tắt `gpay-mongo` → chờ Debezium fail → bật lại `gpay-mongo` → xác nhận Debezium tự về `RUNNING` không cần restart tay; chạy Recon ra missing/mismatched → chạy Execute Heal → xác minh `SELECT count(*) FROM <shadow_schema>.<shadow_table>` trên `gpay-postgres-shadow` tăng đúng số dòng đã heal, `cdc_reconciliation_report.status = 'healed'`.
