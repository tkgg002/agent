# 09. Technical Solution (Single-Best-Solution) — `datahub_3repos`

> **Mode:** `propose-only-audit` — Tuyệt đối chưa sửa source code trên `centralized-data-service`, `cdc-cms-service`, `cdc-cms-web` cho tới khi có lệnh `APPROVE` của anh.
> **Ràng buộc thực thi áp dụng:** `L087`, `L088`, `L091`, `L104`, `G5`, `INV-1..INV-5`.

---

## Tổng quan Ánh xạ 1–1 (`F-01` → `F-05`)

| Mã | Repo | Severity | Vấn đề gốc (`root_cause`) | Giải pháp duy nhất tối ưu |
| :--- | :--- | :---: | :--- | :--- |
| **`F-01`** | `api` (`cdc-cms-service`) | `S0 BLOCK` | `TestConnection` và `UpdateMasterConnectionHandler.ExecuteUpdate` nạp mật khẩu cũ (`oldPass` / `optPass`) khi `password == ""` mà không kiểm tra khớp `(engine_type, host, port, username)` với kết nối gốc và không chặn chuỗi mặt nạ (`***`/`••••`); thông báo lỗi driver có thể dính raw URI | Áp dụng **Host/Port/Username-Bound Secret Reuse + Fail-Closed Guard (`400 Bad Request`)** theo đúng khuôn Source Connector (`bc371c9`, `L104`) dùng chung cho cả `ExecuteUpdate` và `TestConnection`; bọc mọi lỗi kết nối qua `sanitizeConnectionHost(...)` |
| **`F-02`** | `cdc` (`centralized-data-service`) | `S1 MUST-FIX` | `IsPostIngestExplicitlyDisabled` chỉ kiểm tra `ts.is_enabled = false`, bỏ sót khi tắt `mb.is_active = false` (`master.toggle-active`) hoặc xoá dòng lịch `post_ingest` (`DELETE /schedules/:id`) cho các lô in-flight trong `TableDebouncer` | Mở rộng `IsPostIngestExplicitlyDisabled` kiểm tra `mb.is_active = false OR mb.schema_status <> 'approved' OR EXISTS (... ts.is_enabled = false)` (vẫn giữ tương thích ngược 100% cho các test fixture không seed `transmute_schedule`) |
| **`F-03`** | `cms` (`cdc-cms-web`) | `S1 MUST-FIX` | `ReconPipelineGrid.tsx:1609-1613` gộp điều kiện khớp FQN và khớp tên bảng trần (`split('.').pop()`) chung 1 lượt `find()`, khiến dòng thứ 2 trùng `master_name` khác `master_schema` bốc nhầm `mstObj.id` của dòng đầu tiên | Tách tra cứu 2 pha chuẩn (khớp chính xác `(master_schema, master_name)` trước, chỉ fallback theo `master_name` trần khi `p.masterName` không chứa schema), dùng chung cho cả `isMasterPipelineSyncOff` và cột render `Master` |
| **`F-04`** | `cdc` + `api` | `S2 SHOULD` | `registerConfigReloadSubscribers` (`server_config_reload.go`) bỏ qua `(sub, err)` và không `Unsubscribe` khi `WorkerServer.Shutdown()`; `nats_monitor_governance.go` chưa đăng ký 2 subject mới `transmute.schedule.changed` & `connection.config.changed` | Lưu `[]*nats.Subscription`, ghi `logger.Warn` nếu `Subscribe` lỗi, trả hàm cleanup đăng ký vào `ws.RegisterOnStop(...)` (`G5`); bổ sung 2 kênh broadcast vào `canonicalCommandChannels` |
| **`F-05`** | `cdc` (`centralized-data-service`) | `S2 SHOULD` | `resolvePostIngestSchedule` ở `BatchBuffer` và `SinkWorker` thiếu `AND sb.is_active = true` và lấy `MAX(sb.binding_code)` kể cả khi có `>1` `shadow_binding` cùng bảng Shadow, làm bỏ sót Master binding thứ 2 | Thêm `AND sb.is_active = true` và chỉ điền `binding_code` / `shadow_connection_key` đơn nhất khi `COUNT(DISTINCT sb.id) = 1` (khi `>1` để rỗng `""` nhằm fan-out đủ mọi `shadow_binding` active của bảng đó) |

---

## Chi tiết Thiết kế & Code Demo cho từng Hạng mục

### 1. Giải pháp cho `F-01` (`S0 BLOCK` — `cdc-cms-service`): Khóa khớp `(engine, host, port, username)` trước khi tái sử dụng mật khẩu Master Connection & lọc URI nhạy cảm trong lỗi

- **Files dự kiến cập nhật:**
  - `cdc-cms-service/internal/domain/master/connection_dsn.go` (bổ sung helper thuần `CanReuseMasterStoredSecret` + `SanitizeMasterErrorString` + `IsMaskedSecretValue`)
  - `cdc-cms-service/internal/app/commands/master/update_master_connection.go`
  - `cdc-cms-service/internal/api/master/master_registry_handler_connections.go`
  - `cdc-cms-service/internal/api/master/master_registry_handler_connections_probe.go`

```go
// Code Demo F-01 (cdc-cms-service/internal/domain/master/connection_dsn.go + update_master_connection.go)
var ErrMasterPasswordRequiredOnEndpointChange = errors.New(
	"password is required when changing engine_type, host, port, or username",
)

func IsMaskedMasterSecret(v string) bool {
	s := strings.TrimSpace(v)
	if s == "" {
		return false
	}
	if s == "__KEEP__" {
		return true
	}
	for _, r := range s {
		if r != '*' && r != '•' {
			return false
		}
	}
	return true
}

func CanReuseStoredMasterSecret(
	existing *MasterConnectionItem,
	storedUser string,
	targetEngine, targetHost string,
	targetPort int,
	targetUser string,
) bool {
	if existing == nil {
		return false
	}
	oldEngine := NormalizeMasterEngineType(existing.EngineType)
	newEngine := NormalizeMasterEngineType(targetEngine)
	if oldEngine != newEngine {
		return false
	}
	oldHost := ""
	if existing.Host != nil {
		oldHost = strings.ToLower(strings.TrimSpace(*existing.Host))
	}
	if oldHost == "" || oldHost != strings.ToLower(strings.TrimSpace(targetHost)) {
		return false
	}
	oldPort := DefaultMasterPortForEngine(oldEngine)
	if existing.Port != nil && *existing.Port > 0 {
		oldPort = *existing.Port
	}
	newPort := targetPort
	if newPort <= 0 {
		newPort = DefaultMasterPortForEngine(newEngine)
	}
	if oldPort != newPort {
		return false
	}
	effOldUser := strings.TrimSpace(existing.Username)
	if effOldUser == "" {
		effOldUser = strings.TrimSpace(storedUser)
	}
	if targetUser != "" && effOldUser != "" && targetUser != effOldUser {
		return false
	}
	return true
}
```

Khi `password == ""` hoặc `IsMaskedMasterSecret(password)`:
- Nếu `CanReuseStoredMasterSecret(...) == true` → nạp lại `oldPass` an toàn.
- Nếu `CanReuseStoredMasterSecret(...) == false` (đổi `host`, `port`, `engine_type`, hoặc `username`) → trả `ErrMasterPasswordRequiredOnEndpointChange` → HTTP `400 Bad Request` (Fail-Closed tuyệt đối, không mở kết nối đi đâu và không ghi đè DB).

---

### 2. Giải pháp cho `F-02` (`S1 MUST-FIX` — `centralized-data-service`): Đồng bộ điều kiện Cổng chặn Realtime tầng 2 (`IsPostIngestExplicitlyDisabled`)

- **File dự kiến cập nhật:** `centralized-data-service/internal/repository/master/master_binding_repo.go:203-218`

```go
// Code Demo F-02 (centralized-data-service/internal/repository/master/master_binding_repo.go)
func (r *MasterBindingRepo) IsPostIngestExplicitlyDisabled(ctx context.Context, bindingID int64) (bool, error) {
	if bindingID == 0 || r == nil || r.db == nil {
		return false, nil
	}
	var disabled bool
	err := r.db.WithContext(ctx).Raw(`
		SELECT EXISTS (
			SELECT 1
			  FROM cdc_system.master_binding mb
			 WHERE mb.id = ?
			   AND (mb.is_active = false OR mb.schema_status <> 'approved')
		)
		OR EXISTS (
			SELECT 1
			  FROM cdc_system.transmute_schedule ts
			 WHERE ts.master_binding_id = ?
			   AND ts.mode = 'post_ingest'
			   AND ts.is_enabled = false
		)
	`, bindingID, bindingID).Scan(&disabled).Error
	return disabled, err
}
```
> **Lưu ý thêm ở `DeleteTransmuteScheduleHandler` (`cdc-cms-service`):** Với thao tác tắt Realtime trên UI `MasterRegistry`, UI luôn gọi `POST /api/v1/schedules` (`is_enabled: false`); còn nếu user bấm `DELETE` dòng `post_ingest` trên trang `TransmuteSchedules`, chuyển `Delete` của `mode = 'post_ingest'` thành soft-disable (`is_enabled = false`) hoặc chặn bằng kiểm tra trên giúp khép kín 100% cả 2 trường hợp mà không phá các unit test cũ không seed bảng `transmute_schedule`.

---

### 3. Giải pháp cho `F-03` (`S1 MUST-FIX` — `cdc-cms-web`): Tra cứu 2 pha theo `(master_schema, master_name)` trong `ReconPipelineGrid.tsx`

- **Files dự kiến cập nhật:**
  - `cdc-cms-web/src/components/master/masterScheduleUtils.ts`
  - `cdc-cms-web/src/components/ReconPipelineGrid.tsx`

```ts
// Code Demo F-03 (cdc-cms-web/src/components/master/masterScheduleUtils.ts)
export function findMasterBindingByPipelineName<
  T extends { id?: number; master_name: string; master_schema?: string | null },
>(masters: T[] | undefined | null, pipelineMasterName: string | null | undefined): T | undefined {
  if (!pipelineMasterName || !masters || masters.length === 0) return undefined;
  const parts = pipelineMasterName.split('.');
  const table = parts.pop() || '';
  const schema = parts.length > 0 ? parts.join('.').trim() : '';

  if (schema) {
    const exact = masters.find(
      (m) => ((m.master_schema || '').trim() || 'public') === schema && m.master_name === table,
    );
    if (exact) return exact;
  }
  return masters.find((m) => m.master_name === pipelineMasterName || m.master_name === table);
}
```

---

### 4. Giải pháp cho `F-04` (`S2 SHOULD` — `centralized-data-service` & `cdc-cms-service`): Clean Teardown cho NATS Config Reload Subscribers & Đăng ký `NatsMonitor`

- **Files dự kiến cập nhật:**
  - `centralized-data-service/internal/server/server_config_reload.go` + `server_setup.go`
  - `cdc-cms-service/internal/api/system/nats_monitor_governance.go`

```go
// Code Demo F-04 (centralized-data-service/internal/server/server_config_reload.go)
func registerConfigReloadSubscribers(...) func() {
	if natsConn == nil {
		return func() {}
	}
	var subs []*nats.Subscription
	sub := func(subject string, cb nats.MsgHandler) {
		s, err := natsConn.Subscribe(subject, cb)
		if err != nil {
			if logger != nil {
				logger.Warn("worker: failed to subscribe config reload subject",
					zap.String("subject", subject), zap.Error(err))
			}
			return
		}
		subs = append(subs, s)
	}
	sub("schema.config.reload", func(_ *nats.Msg) { ... })
	sub("transmute.schedule.changed", func(_ *nats.Msg) { ... })
	sub("connection.config.changed", func(msg *nats.Msg) { ... })
	return func() {
		for _, s := range subs {
			if s != nil {
				_ = s.Unsubscribe()
			}
		}
	}
}
```

---

### 5. Giải pháp cho `F-05` (`S2 SHOULD` — `centralized-data-service`): Lọc `sb.is_active = true` và chống ghép chéo `MAX(binding_code)` khi bảng Shadow có nhiều `shadow_binding`

- **Files dự kiến cập nhật:**
  - `centralized-data-service/internal/handler/shadow/batch_buffer_fanout.go:212-235`
  - `centralized-data-service/internal/sinkworker/worker.go:433-458`

```sql
-- Code Demo F-05 (SQL trong BatchBuffer.resolvePostIngestSchedule & SinkWorker.resolvePostIngestSchedule)
SELECT COUNT(*) AS cnt,
       CASE WHEN COUNT(DISTINCT sb.id) = 1 THEN COALESCE(MAX(sb.binding_code), '') ELSE '' END AS binding_code,
       COALESCE(MAX(sb.shadow_schema), '') AS shadow_schema,
       CASE WHEN COUNT(DISTINCT sb.shadow_connection_id) = 1 THEN COALESCE(MAX(cr.connection_code), '') ELSE '' END AS shadow_connection_key
  FROM cdc_system.transmute_schedule ts
  JOIN cdc_system.master_binding mb ON mb.id = ts.master_binding_id
  JOIN cdc_system.shadow_binding sb ON ( ... )
  LEFT JOIN cdc_system.connection_registry cr ON cr.id = sb.shadow_connection_id
 WHERE ts.mode = 'post_ingest' AND ts.is_enabled = true
   AND mb.is_active = true AND mb.schema_status = 'approved'
   AND sb.is_active = true
   AND sb.shadow_table = ?
   AND COALESCE(sb.shadow_schema, '') = COALESCE(NULLIF(?, ''), COALESCE(sb.shadow_schema, ''))
```

---

## 6. Ghi chú Triển khai S4 (Sau `APPROVE`) — Bảo toàn 100% Tương thích Ngược & Caller/Test
- **Tách file SRP cho `F-01`:** Đặt `CanReuseStoredMasterSecret`, `IsMaskedMasterSecret`, `SanitizeMasterConnectionString` vào file mới đơn trách nhiệm `cdc-cms-service/internal/domain/master/connection_secret_guard.go` (không phình `connection_dsn.go`), chuẩn hoá cả URI đa host (`h1:27017,h2:27017`) và legacy masked URI (`mongodb://***:***@host/db`) để không báo lỗi giả khi sửa `default_database`/`sslmode` trên cùng host.
- **Bảo toàn Caller `NatsMonitor` cho `F-04`:** Khi bổ sung `transmute.schedule.changed` và `connection.config.changed` vào `canonicalCommandChannels` (`19 -> 21` kênh), đồng bộ luôn kỳ vọng tổng số kênh tại `cdc-cms-service/internal/api/system/nats_monitor_handler_test.go:155` sang `float64(len(canonicalCommandChannels))`.

---

## 7. Giải pháp Bổ sung Sau Vòng Post-Done Adversarial Audit (`AF-01`, `AF-02`, `AF-04` — Propose-Only, Chờ `APPROVE`)

### 7.1. Khắc phục `AF-01` (`P1 High` — `cdc-cms-service`): Bọc `SanitizeMasterConnectionString` cho `probeMySQLMasterConnection` và `probeClickHouseMasterConnection`
- **File:** `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/api/master/master_registry_handler_connections_probe_sql.go:96-116, 140-160`
```go
	if err != nil {
		return c.Status(400).JSON(fiber.Map{
			"success": false,
			"error":   fmt.Sprintf("Failed to initialize MySQL driver: %s", domainmaster.SanitizeMasterConnectionString(err.Error())),
		})
	}
	// và tại nhánh sqlDB / PingContext của MySQL + ClickHouse:
	if err := sqlDB.PingContext(ctxTimeout); err != nil {
		return c.Status(400).JSON(fiber.Map{
			"success": false,
			"error":   fmt.Sprintf("MySQL ping failed: %s", domainmaster.SanitizeMasterConnectionString(err.Error())),
		})
	}
```

### 7.2. Khắc phục `AF-02` (`P1 High` — `cdc-cms-service`): Đồng bộ định danh 1 dòng duy nhất (`connID > 0`) giữa `existingItem` và `existingDSN` trong `TestConnection`
- **File:** `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/api/master/master_registry_handler_connections_probe.go:67-82`
```go
		connID := req.ID
		if connID <= 0 && strings.TrimSpace(req.ConnectionCode) != "" {
			reqCode := strings.TrimSpace(req.ConnectionCode)
			if resolvedID, resolvedCode, _, _, errRes := h.masterRepo.ResolveMasterConnection(c.Context(), reqCode); errRes == nil && resolvedID > 0 {
				if resolvedCode == reqCode || reqCode == "default" || reqCode == "default_master" {
					connID = resolvedID
				}
			}
		}
		var existingItem *domainmaster.MasterConnectionItem
		var existingDSN string
		if connID > 0 {
			existingItem, _ = h.masterRepo.GetMasterConnectionByID(c.Context(), connID)
			existingDSN, _ = h.masterRepo.GetMasterConnectionDSN(c.Context(), connID, "")
		}
```

### 7.3. Khắc phục `AF-04` (`P2 Medium` — `cdc-cms-web`): Không fallback sang bảng có `master_schema` khác khi `pipelineMasterName` đã chỉ định rõ `schema`
- **File:** `/Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/components/master/masterScheduleUtils.ts:32-47`
```ts
export function findMasterBindingByPipelineName<
  T extends { id?: number; master_name: string; master_schema?: string | null },
>(masters: T[] | undefined | null, pipelineMasterName: string | null | undefined): T | undefined {
  if (!pipelineMasterName || !masters || masters.length === 0) return undefined;
  const parts = pipelineMasterName.split('.');
  const table = parts.pop() || '';
  const schema = parts.length > 0 ? parts.join('.').trim() : '';

  if (schema) {
    return masters.find(
      (m) => ((m.master_schema || '').trim() || 'public') === schema && m.master_name === table,
    );
  }
  return masters.find((m) => m.master_name === pipelineMasterName || m.master_name === table);
}
```
