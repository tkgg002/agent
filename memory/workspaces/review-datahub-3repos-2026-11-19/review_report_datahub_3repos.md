# Review Report — `datahub_3repos` (`cdc`, `api`, `cms`)

- **Repos:**
  1. `cdc`: `/Users/trainguyen/Documents/work/data-hub/centralized-data-service` | **HEAD:** `e82ed6e` (`== origin/develop` `0aa70c0`) + Working Tree (`11M + 6??`)
  2. `api`: `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service` | **HEAD:** `dba21d8` (`== origin/develop` `4dc8cc7`) + Working Tree (`11M + 4??`)
  3. `cms`: `/Users/trainguyen/Documents/work/data-hub/cdc-cms-web` | **HEAD:** `933396b` (`== origin/develop` `e8e2e94`) + Working Tree (`6M + 3??`)
- **Ngày:** `2026-11-19` | **Agent:** `Gemini 4 Carbon (Medium)` | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4) | L2 packs: `fintech` | L3 profile: `/Users/trainguyen/Documents/work/agent/memory/global/project/data-hub/review_profile.md`
- **Scope file:** `scope_datahub_3repos.json` (R0, 0 token)
- **Trạng thái head:** `git fetch origin --prune` lúc `2026-11-19T10:29:24+07:00` | nhánh `origin/recon-heal` đã merge vào `origin/develop` và xoá trên remote ở cả 3 repo (`git diff origin/develop HEAD` = rỗng); trên working tree hiện có 28 file sửa đổi (`M`) + 13 file source/test mới (`??`) chưa commit (ngoài 3 file `.agent-project.json`).

---

## 0. Design Verdict (R3.0, đứng đầu, bắt buộc)
**`ON-PATTERN`** (có 1 điểm lệch bảo mật `S0` so với khuôn Source Connector `bc371c9`) — khuôn đối chiếu:
- Khuôn bảo mật kết nối trong `cdc-cms-service`: commit `bc371c9` (`git -C /Users/trainguyen/Documents/work/data-hub/cdc-cms-service show --stat bc371c9`)
- Khuôn NATS reload & tách file lifecycle trong `centralized-data-service`: commit `fa20799` / `e82ed6e`

| Lớp | Khuôn dùng | Diff / Code mới dùng | Lệch? | REF khuôn / REF diff |
| :--- | :--- | :--- | :---: | :--- |
| Bảo toàn mật khẩu khi Update/Test kết nối (`api`) | Khóa khớp `(host, port, user)` + `IsKeepOrMaskedSecret` + Fail-Closed `400` | Nạp `oldPass` khi `password == ""` không kiểm tra đổi `host`/`port`/`user` | **✘ (`F-01` S0)** | `internal/app/commands/source/debezium_connector_secrets.go:22-60` / `internal/api/master/master_registry_handler_connections_probe.go:59-72`, `internal/app/commands/master/update_master_connection.go:156-177` |
| Cổng lọc Realtime & phân loại `TriggeredBy` (`cdc`) | Bảo toàn 100% nhãn heal/prune/bridge trên `cdc.cmd.transmute-shadow` (`CP-4`) | Tách `transmute_realtime_gate.go` (`158` LOC), giảm `transmute_handler.go` `-33` LOC, bảo toàn đủ nhãn heal/prune | ✔ (chỉ thiếu `mb.is_active` ở cổng 2 — `F-02`) | `internal/handler/master/transmute_event_date_split.go:22-24` / `internal/handler/master/transmute_realtime_gate.go:14-45` |
| Quan sát hạ tầng System Health (`api` + `cms`) | Probe `probes/*.go` → `Collector` → `computeAlerts` → React Card tách riêng | Tách `postgres_buffer_flush.go` (`64` LOC), `system_health_pg_delta.go` (`137` LOC), `SystemHealthBufferCards.tsx` (`214` LOC, giảm `SystemHealthPanels.tsx` `-125` LOC) | ✔ | `internal/infra/observability/probes/postgres.go:55-70` / `internal/infra/observability/probes/postgres_buffer_flush.go:19-64`, `src/pages/SystemHealthBufferCards.tsx:76-146` |
| Quản lý Drawer/Utils Master trên FE (`cms`) | Tách component `<domain>/*.tsx` + helper `.ts` khỏi God-page `MasterRegistry.tsx` | Tách `TargetConnectionsDrawer.tsx` (`197` LOC, giảm `MasterRegistry.tsx` `-121` LOC) + `masterScheduleUtils.ts` (`30` LOC) | ✔ (chỉ sót lookup `mstObj` ở `ReconPipelineGrid.tsx` — `F-03`) | `src/components/master/CreateMasterModal.tsx:1-30` / `src/components/master/TargetConnectionsDrawer.tsx:34-197` |
| DDL Column Type Whitelist (`cdc`) | Single Source of Truth `shadowservice.IsTypeWhitelisted` | `SchemaDDLHandler.HandleAlterColumn` dùng `isAllowedColumnType` uỷ quyền thẳng sang `shadowservice.IsTypeWhitelisted` | ✔ | `internal/service/shadow/schema_adapter.go:90-115` / `internal/handler/shadow/schema_ddl_handler_utils.go:10-16` |

---

## 1. Tổng hợp Đã Làm Gì Trên 3 Repo (`cdc`, `api`, `cms`)

### Hạng mục A — Bật/tắt Realtime Sync (`post_ingest`) theo từng Master Binding & Xoá cache tức thời (`cdc` + `api` + `cms`)
1. **`cdc` (`centralized-data-service`):**
   - Tách cổng lọc `transmute_realtime_gate.go` + bổ sung `FilterPostIngestEnabledIDs` / `IsPostIngestExplicitlyDisabled` tại `master_binding_repo.go:178-218`: lọc riêng từng đích Master trên mô hình `1 Shadow -> N Master`, đồng thời giữ nguyên toàn bộ luồng chủ động (`bridge-oplog`, `heal-seg-a`, `prune-seg-a`, `recon-heal-legacy`, `orphan-prune`, `batch-transform`).
   - Rút ngắn thời gian giữ stale cache khi DB lỗi ở `BatchBuffer.postIngestEntryOnLookupError` xuống `5s` (`batch_buffer_fanout_cache.go:19-34`).
   - Bổ sung `FlushPostIngestCache()` cho cả 3 `BatchBuffer` (`cdc`/`snapshot`/`heal`) và `SinkWorker`, lắng nghe sự kiện NATS `transmute.schedule.changed` (`server_config_reload.go:38-40`, `worker_cache_reload.go:8-52`); mở rộng SQL `SinkWorker.resolvePostIngestSchedule` hỗ trợ `multi_shadow` (`transform_spec->'shadow_sources'`, `worker.go:440-450`) và gọi `defer sw.Close()` + `defer nc.Close()` ở `cmd/sinkworker/main.go:116,146`.
2. **`api` (`cdc-cms-service`):**
   - Cho phép `POST /api/v1/schedules` nhận `master_schema` chứa dấu gạch ngang (như tên DB MySQL/Mongo `payment-service-v2`) khi đã truyền `master_binding_id > 0` (`transmute_schedule_handler.go:94-99`).
   - Gắn `.WithPublisher(natsPublisher)` phát NATS `transmute.schedule.changed` cho 4 command: `CreateTransmuteScheduleHandler`, `ToggleTransmuteScheduleHandler`, `DeleteTransmuteScheduleHandler`, `ToggleMasterActiveHandler` (`server.go:251-253, 312`).
3. **`cms` (`cdc-cms-web`):**
   - Tạo `matchScheduleForMasterBinding` (`masterScheduleUtils.ts:11-30`) ưu tiên khớp theo `master_binding_id` thay vì chỉ lọc `master_table`, áp dụng vào `MasterRegistry.tsx:736,885` và `ReconPipelineGrid.tsx:1623`.

### Hạng mục B — Hot-Reload & Quản trị Kết nối Đích Đa Engine (`PostgreSQL` / `MongoDB` / `MySQL` / `ClickHouse`) (`cdc` + `api` + `cms`)
1. **Commit `HEAD` (`fix update db master`: `e82ed6e` / `dba21d8` / `933396b`):** Xây dựng luồng `UpdateMasterConnectionHandler` (`PUT/DELETE /api/v1/master-connections/:id`), đồng bộ `master_database`/`master_schema` trong transaction, phát NATS `connection.config.changed`, và rút cạn connection pool êm ái (`ConnectionManager.InvalidatePool`, `ReconCore.InvalidateMasterAgent`).
2. **Working tree bổ sung thêm:**
   - `cdc`: Thêm `BatchBuffer.InvalidateConnectionAdapter(connKey)` xoá `SchemaAdapter` cache theo kết nối Shadow khi nhận `connection.config.changed` (`batch_buffer_lifecycle.go:53-65`, `server_config_reload.go:54`).
   - `cms`: Tách `TargetConnectionsDrawer.tsx` khỏi `MasterRegistry.tsx` và thêm `formatMasterConnectionHostPort` (`masterConnectionForm.ts:75-90`) hỗ trợ hiển thị chuỗi multi-host replica set.

### Hạng mục C — Giám sát Áp lực Flush Dirty Buffer PostgreSQL & Chống Chặn Proxy/Adblock trên Endpoint Health (`api` + `cms`)
1. **`api` (`cdc-cms-service`):**
   - Bổ sung `queryPGBufferFlushStats` (`postgres_buffer_flush.go`, tương thích cả PG $\le 16$ `pg_stat_bgwriter` và PG $17+$ `pg_stat_checkpointer` + `pg_stat_io`), bộ tính tốc độ/giây `enrichPostgresFlushRates` chống âm khi `pg_stat_reset` (`system_health_pg_delta.go`), và cảnh báo `warning` khi nghẽn flush (`system_health_compute.go:84-100`).
   - Mở thêm các route alias không kết thúc bằng `/health` (`/api/v1/system/health/snapshot`, `/api/v1/sync/health/summary` tại `router.go:125-126, 288`) để tránh rule chặn URL `/health` của proxy/extension gây `ERR_NETWORK`.
2. **`cms` (`cdc-cms-web`):**
   - Chuyển `useSystemHealth.ts:44` và `Dashboard.tsx:36` sang gọi 2 URL alias mới; tách `SystemHealthBufferCards.tsx` hiển thị thẻ `PG Dirty Cache Flush` và cờ `Overflow` của `BatchBuffer`.

### Hạng mục D — Đồng bộ Whitelist Kiểu Dữ liệu Mảng (`ARRAY`) cho `HandleAlterColumn` (`cdc`)
- Sửa `SchemaDDLHandler.HandleAlterColumn` (`schema_ddl_handler.go:695`, `schema_ddl_handler_utils.go:14-16`) chuyển từ `base.IsSafeType` (cũ, thiếu `VARCHAR` / `VARCHAR[]` / `_INT8`) sang `shadowservice.IsTypeWhitelisted`, đi kèm unit test `schema_ddl_handler_type_guard_test.go`.

---

## 2. Verdict Tổng Thể
**`BLOCK`** — S0: `1` | S1: `2` | S2: `2` | S3: `0`
> Kiến trúc tách file, giảm kích thước God-files và độ phủ test của đợt thay đổi trên cả 3 repo rất tốt (`cdc` và `cms` build/test mới đều xanh). Tuy nhiên, cần chặn merge/release (`BLOCK`) để xử lý dứt điểm **1 lỗ hổng bảo mật `S0` (`F-01`)** ở luồng Test/Update Master Connection (tái sử dụng mật khẩu lưu trữ khi đổi `host`/`port`/`username`) và **2 lỗi nghiệp vụ `S1` (`F-02`, `F-03`)** làm rò rỉ lô realtime in-flight khi tắt `master_binding.is_active` hoặc hiển thị sai trạng thái Realtime trên `ReconPipelineGrid` ở mô hình đa Master.

---

## 3. Scope Tổng Hợp
| Repo | Committed `HEAD` (`fix update db master`) | Working Tree chưa commit (`M` + `??` code/test) | Chokepoints chạm | Build / Test hiện tại |
| :--- | :--- | :--- | :--- | :--- |
| `centralized-data-service` (`cdc`) | `27` files (`+1078 / -176`) | `17` files (`11M + 6??`, `+712 / -50` LOC) | `CP-3` (`BatchBuffer`), `CP-4` (`TransmuteHandler`) | `PASS` (`EV-20261119T103914-cbeb`) |
| `cdc-cms-service` (`api`) | `20` files (`+1845 / -521`) | `15` files (`11M + 4??`, `+546 / -8` LOC) | Contracts `transmute.schedule.changed`, `/api/v1/system/health/snapshot` | Build + 4 gói mới `PASS`; 1 test cũ thiếu seed DB (`EV-20261119T103926-c2e0`) |
| `cdc-cms-web` (`cms`) | `4` files (`+100 / -67`) | `9` files (`6M + 3??`, `+493 / -271` LOC) | UI `MasterRegistry`, `ReconPipelineGrid`, `SystemHealth` | `tsc` + `vite build` + ESLint file mới `PASS` (`EV-20261119T104006-d355`) |

---

## 4. Findings Chi Tiết (xếp theo Severity, mỗi `root_cause` = 1 Finding)

### [S0] `F-01` (`B-SEC-01` / `B-SEC-02` / `L104`) — Tái sử dụng mật khẩu Master lưu trữ khi đổi `host`/`port`/`username` ở API Test & Update Connection và nguy cơ rò URI qua thông báo lỗi
- **`root_cause`:** Thiếu chốt chặn **Host/Port/Username-Bound Secret Reuse + Masked-Sentinel Guard** tại tầng hợp nhất thông tin xác thực của Master Connection (`TestConnection` và `UpdateMasterConnectionHandler.ExecuteUpdate`), đồng thời trả thô `err.Error()` của driver DB về HTTP response.
- **REF 1:** `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/api/master/master_registry_handler_connections_probe.go:59-85`
- **Quote 1:**
  ```go
	testUser := strings.TrimSpace(req.Username)
	testPass := req.Password
	if strings.TrimSpace(req.Host) != "" && (req.ID > 0 || strings.TrimSpace(req.ConnectionCode) != "") && (testUser == "" || testPass == "") {
		if existingDSN, errDSN := h.masterRepo.GetMasterConnectionDSN(c.Context(), req.ID, req.ConnectionCode); errDSN == nil && existingDSN != "" {
			oldUser, oldPass := extractStoredMasterCredentials(existingDSN)
			if testUser == "" {
				testUser = oldUser
			}
			if testPass == "" {
				testPass = oldPass
			}
		}
	}
  ```
- **REF 2:** `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/app/commands/master/update_master_connection.go:156-177`
- **Quote 2:**
  ```go
	username := strings.TrimSpace(cmd.Username)
	password := cmd.Password
	if username == "" || password == "" {
		optUser, optPass := domainmaster.ExtractMasterOptionsCredentials(existing.OptionsJSON)
		if username == "" {
			username = optUser
		}
		if password == "" {
			password = optPass
		}
	}
  ```
- **Vì sao:** Nếu request gửi `id` (hoặc `connection_code`) của kết nối sẵn có kèm `host` trỏ sang máy chủ bất kỳ và để trống `password: ""`, `TestConnection` lập tức giải mã mật khẩu thật `oldPass` rồi chủ động mở kết nối xác thực sang `req.Host` (lộ thông tin xác thực qua mạng / SSRF); tương tự `ExecuteUpdate` sẽ lưu DSN ghép mật khẩu cũ với `host` mới và phát `connection.config.changed` sang Worker (`L104`). Ngoài ra, nếu chuỗi ` password` gửi lên là `***`/`••••` hoặc `gorm.Open`/`mongo.Connect` trả lỗi parse URI chứa `dsn` (`master_registry_handler_connections_probe.go:129,172`), chuỗi mật khẩu sẽ bị ghi sai hoặc lộ ra JSON lỗi.
- **Blast-radius:** `POST /api/v1/master-connections/test`, `PUT /api/v1/master-connections/:id`, `ConnectionManager.GetMasterDB` bên `centralized-data-service`.
- **Gợi ý sửa:** Áp dụng hàm kiểm tra `CanReuseStoredMasterSecret(existing, storedUser, engineType, host, port, username)` + `IsMaskedMasterSecret(password)` trả lỗi `400 Bad Request` khi đổi đích mà không nhập mật khẩu mới, và lọc lỗi qua `sanitizeConnectionHost`.
- **Gate:** `EV-20261119T105326-b578` (`VERIFIED`).

---

### [S1] `F-02` (`B-LOG-04` / `L087`) — Cổng chặn Realtime tầng 2 (`IsPostIngestExplicitlyDisabled`) bỏ sót khi tắt `master_binding.is_active` hoặc xoá lịch `post_ingest`
- **`root_cause`:** Bất đối xứng điều kiện SQL giữa Cổng 1 (`FilterPostIngestEnabledIDs` kiểm tra cả `mb.is_active = true AND mb.schema_status = 'approved'`) và Cổng 2 (`IsPostIngestExplicitlyDisabled` chỉ kiểm tra `ts.is_enabled = false` trên `cdc_system.transmute_schedule`).
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/repository/master/master_binding_repo.go:203-218`
- **Quote:**
  ```go
func (r *MasterBindingRepo) IsPostIngestExplicitlyDisabled(ctx context.Context, bindingID int64) (bool, error) {
	if bindingID == 0 || r == nil || r.db == nil {
		return false, nil
	}
	var disabled bool
	err := r.db.WithContext(ctx).Raw(`
		SELECT EXISTS (
			SELECT 1
			  FROM cdc_system.transmute_schedule ts
			 WHERE ts.master_binding_id = ?
			   AND ts.mode = 'post_ingest'
			   AND ts.is_enabled = false
		)
	`, bindingID).Scan(&disabled).Error
	return disabled, err
}
  ```
- **Vì sao:** Khi người vận hành tắt Master Binding (`master.toggle-active` → `mb.is_active = false`, `ts.is_enabled` vẫn giữ `true`) hoặc xoá dòng lịch `DELETE /api/v1/schedules/:id`, các lô sự kiện realtime (`kafka-consumer-hook` / `snapshot-hook`) đã xếp hàng sẵn bên trong `TableDebouncer` đi qua `evalDebouncedRealtimeGate` (`transmute_realtime_gate.go:138`) sẽ nhận `disabled = false` và vẫn thực thi ghi tiếp xuống bảng Master vừa bị tắt.
- **Blast-radius:** `TransmuteHandler.evalDebouncedRealtimeGate` (`transmute_realtime_gate.go:119-158`), `ToggleMasterActiveHandler` (`cdc-cms-service/internal/app/commands/master/toggle_master_active.go:70-72`).
- **Gợi ý sửa:** Bổ sung nhánh `NOT EXISTS (SELECT 1 FROM cdc_system.master_binding mb WHERE mb.id = ? AND mb.is_active = true AND mb.schema_status = 'approved')` vào `IsPostIngestExplicitlyDisabled` (vẫn bảo toàn tương thích ngược với các test không seed `transmute_schedule`).
- **Gate:** Đã chứng minh trực tiếp trên PostgreSQL thật qua `EV-20261119T105326-b578` (`f02_stage1_enabled_when_mb_inactive: 0` nhưng `f02_stage2_disabled_when_mb_inactive: false`).

---

### [S1] `F-03` (`B-LOG-06` / `L088`) — `ReconPipelineGrid.tsx` khớp tên bảng trần trước khi xét `master_schema`, lấy nhầm `mstObj.id` khi nhiều Master trùng tên bảng
- **`root_cause`:** Biểu thức `masters?.find(...)` gộp điều kiện khớp FQN và khớp tên bảng trần (`p.masterName?.split('.').pop()`) chung 1 vòng duyệt tuyến tính.
- **REF:** `/Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/components/ReconPipelineGrid.tsx:1609-1624`
- **Quote:**
  ```tsx
              const mstObj = masters?.find(m => {
                const mFqn = `${m.master_schema || ''}.${m.master_name}`;
                const pFqn = p.masterName;
                return mFqn === pFqn || m.master_name === pFqn || m.master_name === p.masterName?.split('.').pop();
              });
  ...
                  const mstScheds = matchScheduleForMasterBinding(schedules, mstObj.id, mstObj.master_name, mstObj.master_schema).filter(s => s.is_enabled);
  ```
- **Vì sao:** Khi có 2 Master Binding trùng `master_name` ở 2 schema/DB khác nhau (ví dụ `public.cdc_payment_bill` có `id=1` đang bật Realtime và `payment-service-v2.cdc_payment_bill` có `id=2` đã tắt Realtime), khi render dòng `payment-service-v2.cdc_payment_bill`, phần tử `masters[0]` (`public.cdc_payment_bill`) thoả mãn ngay vế `m.master_name === p.masterName?.split('.').pop()`, khiến `mstObj` nhận sai `id = 1` và hiển thị nhãn giả `Sync: Realtime`.
- **Blast-radius:** Cột `Master` và bộ lọc `isMasterPipelineSyncOff` trên màn hình Data Integrity / Reconciliation (`ReconPipelineGrid.tsx:1339-1347, 1609-1638`).
- **Gợi ý sửa:** Tách hàm `findMasterBindingByPipelineName` ưu tiên duyệt hết mảng tìm khớp chính xác `(master_schema, master_name)` trước, chỉ fallback theo `master_name` trần khi không có schema.
- **Gate:** Đã tái hiện bằng Node/TypeScript runtime tại `EV-20261119T105326-b578` (`targetPipeline: "payment-service-v2.cdc_payment_bill"` → `resolvedMasterId: 1`, `wronglyShowsRealtime: true`).

---

### [S2] `F-04` (`B-DES-09` / `G5` / `L087`) — Thiếu quản lý vòng đời `Unsubscribe` & log lỗi trong `server_config_reload.go` và thiếu 2 kênh reload mới trong `NatsMonitor`
- **`root_cause`:** `registerConfigReloadSubscribers` gọi trần `natsConn.Subscribe(...)` bỏ qua `(sub, err)` và không đăng ký hàm huỷ vào `WorkerServer.RegisterOnStop`; đồng thời `nats_monitor_governance.go` chưa cập nhật danh mục kênh Core NATS mới.
- **REF 1:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/server/server_config_reload.go:32-43`
- **Quote 1:**
  ```go
	natsConn.Subscribe("schema.config.reload", func(_ *nats.Msg) {
		registrySvc.ReloadAll(context.Background())
		redisCache.DeletePattern(context.Background(), "schema:*")
		flushBatchBufferSchemaCaches(cdcBatchBuffer, snapshotBatchBuffer, healBatchBuffer)
	})

	natsConn.Subscribe("transmute.schedule.changed", func(_ *nats.Msg) {
		flushBatchBufferPostIngestCaches(cdcBatchBuffer, snapshotBatchBuffer, healBatchBuffer)
	})

	natsConn.Subscribe("connection.config.changed", func(msg *nats.Msg) {
  ```
- **REF 2:** `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/api/system/nats_monitor_governance.go:90-92`
- **Vì sao:** Trái với `SinkWorker.subscribeCacheReloads` (`worker_cache_reload.go:14-26, 39-52`) đã tuân thủ `L087` & `G5`, trên `WorkerServer` nếu callback `schema.config.reload` / `connection.config.changed` chạy đúng lúc `Shutdown()` đang đóng `redis`/`db` có thể phát sinh lỗi truy cập kết nối đã đóng; ngoài ra NATS Monitor hiện mới theo dõi `schema.config.reload` mà chưa hiển thị độ phủ cho `transmute.schedule.changed` và `connection.config.changed`.
- **Gợi ý sửa:** Trả hàm cleanup từ `registerConfigReloadSubscribers` gắn vào `ws.RegisterOnStop(...)` và thêm 2 `CommandChannelSpec` vào `canonicalCommandChannels`.
- **Gate:** `VERIFIED` qua đối chiếu trực tiếp `server_config_reload.go:32-60` và `server.go:77-103`.

---

### [S2] `F-05` (`B-LOG-07` / `L088`) — `resolvePostIngestSchedule` ở `BatchBuffer` và `SinkWorker` thiếu `sb.is_active = true` và ghim cứng `MAX(sb.binding_code)` khi bảng Shadow có nhiều `shadow_binding`
- **`root_cause`:** Hàm gộp SQL dùng `COALESCE(MAX(sb.binding_code), '')` không lọc `sb.is_active = true` và không kiểm tra `COUNT(DISTINCT sb.id) = 1`.
- **REF 1:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/batch_buffer_fanout.go:212-235`
- **REF 2:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/sinkworker/worker.go:433-458`
- **Quote:**
  ```sql
		SELECT COUNT(*) AS cnt,
		       COALESCE(MAX(sb.binding_code), '') AS binding_code,
		       COALESCE(MAX(sb.shadow_schema), '') AS shadow_schema,
		       COALESCE(MAX(cr.connection_code), '') AS shadow_connection_key
		  FROM cdc_system.transmute_schedule ts
		  JOIN cdc_system.master_binding mb ON mb.id = ts.master_binding_id
		  JOIN cdc_system.shadow_binding sb ON ( ... )
  ```
- **Vì sao:** Khi cùng một `(shadow_schema, shadow_table)` có $\ge 2$ dòng `shadow_binding` (hoặc còn 1 dòng `shadow_binding` cũ `is_active = false`), `MAX(sb.binding_code)` chỉ lấy 1 mã lớn nhất theo thứ tự từ điển đưa vào payload `cdc.cmd.transmute-shadow`, khiến `ListMasterTargetsByShadowIdentity` (`master_binding_repo.go:125`: `@binding_code <> '' AND sb.binding_code = @binding_code`) bỏ sót các Master gắn với `shadow_binding` còn lại.
- **Gợi ý sửa:** Bổ sung `AND sb.is_active = true` và dùng `CASE WHEN COUNT(DISTINCT sb.id) = 1 THEN COALESCE(MAX(sb.binding_code), '') ELSE '' END`.
- **Gate:** Đã chứng minh trực tiếp trên PostgreSQL thật qua `EV-20261119T105326-b578` (`f05_max_binding_code_picked: "sb_probe_zeta"`, `f05_mb_alpha_included: false`).

---

## 5. Blast-Radius & Kiểm Tra Chokepoints (`CP-1..CP-5`)
| Chokepoint / Contract | Thay đổi trong diff | Callers/Consumers đã kiểm | Trạng thái |
| :--- | :--- | :--- | :--- |
| `CP-3` (`BatchBuffer`) | Thêm `FlushPostIngestCache`, `InvalidateConnectionAdapter`, giới hạn stale error TTL `5s` | `server_config_reload.go:35,39,54`, `batch_buffer_fanout.go:237` | `RISK` nhẹ ở multi-shadow-binding (`F-05`) |
| `CP-4` (`TransmuteHandler`) | Tách `transmute_realtime_gate.go`, giữ đủ nhãn `heal-seg-a`, `prune-seg-a`, `orphan-prune`, `bridge-oplog`, `batch-transform` | `transmute_realtime_gate_test.go:17-353` | `RISK` ở cổng 2 khi `mb.is_active=false` (`F-02`) |
| Contract NATS `transmute.schedule.changed` | Phát từ `cdc-cms-service` (`create/toggle/delete schedule`, `toggle master active`) → nhận tại `BatchBuffer` & `SinkWorker` | `server_config_reload.go:38`, `worker_cache_reload.go:14` | `OK` (cần thêm `Unsubscribe` & `NatsMonitor` — `F-04`) |
| Contract HTTP `/api/v1/system/health/snapshot` & `/api/v1/sync/health/summary` | Khai báo dual route ở `cdc-cms-service/internal/router/router.go:125-126, 288` ↔ gọi từ `useSystemHealth.ts:44` & `Dashboard.tsx:36` | `router_system_health_alias_test.go:17-55` | `OK` (khớp 100% CORS + Auth middleware) |
| Master Connection Security (`PUT/POST /master-connections/*`) | Thêm ở `dba21d8` (`fix update db master`) | `master_registry_handler_connections_probe.go:49`, `update_master_connection.go:92` | **`BLOCK` (`F-01` S0)** |

---

## 6. Evidence Vật Lý (`EV-...`)
| EV | Kind | Repo / Lệnh kiểm chứng | exit | Ghi chú |
| :--- | :--- | :--- | :---: | :--- |
| `EV-20261119T103914-cbeb` | `integration` | `centralized-data-service`: `go build ./... && go vet ./... && go test ./internal/handler/shadow ./internal/sinkworker ./internal/handler/master -run '...'` | `0` | Toàn bộ build, vet và test realtime gate + sinkworker + DDL guard đều `PASS` |
| `EV-20261119T103926-c2e0` | `integration` | `cdc-cms-service`: `go build ./... && go vet ./... && go test ./internal/api/scheduler ./internal/api/master ./internal/app/commands/master ./internal/infra/observability ./internal/router` | `1` | 4/5 gói (`scheduler`, `api/master`, `observability`, `router`) `PASS`; riêng `create_master_mongo_real_test.go:66` lỗi thiếu seed `shadow_devcoretrans.transaction_history` ở DB local (theo `INV-5` là lỗi fixture môi trường test, không phải lỗi hệ thống) |
| `EV-20261119T103934-fe0c` | `unit` | `cdc-cms-web`: `npx tsc -b --noEmit && npm run lint && npm run build` | `1` | Repo tồn đọng 151 lỗi ESLint `no-explicit-any` ở các trang cũ (`TransmuteSchedules.tsx`, `api.ts`...) |
| `EV-20261119T104006-d355` | `unit` | `cdc-cms-web`: `npx tsc -b --noEmit && npm run build && npx eslint <7 file mới/refactor>` | `0` | TypeScript build, Vite bundle và ESLint trên toàn bộ file mới/tách (`TargetConnectionsDrawer`, `SystemHealthBufferCards`, `masterScheduleUtils`, `masterConnectionForm`...) sạch 100% |
| `EV-20261119T105326-b578` | `runtime` | `repro_datahub_audit.py`: Probe thực tế trên PostgreSQL `:5433` (trong `BEGIN..ROLLBACK`), Node/TypeScript (`ReconPipelineGrid` + `masterScheduleUtils`) và Go source (`cdc-cms-service`) | `0` | Tái hiện vật lý chính xác cả `F-01`, `F-02`, `F-03`, `F-05` |

---

## 7. Không-Finding Đáng Ghi Nhận (Đã Kiểm Chứng Kỹ, An Toàn)
- **Kiểm tra `layer_violations` của `scope.py` trên `cdc-cms-service`:** `scope.py` báo 6 dòng `infra -> domain/ports/queries`, nhưng theo kiến trúc Hexagonal + CQRS (`review_profile.md §1`: `api > app/commands,queries > domain,ports <- infra`), việc adapter `infra/persistence` import `domain` và `ports` là đúng chuẩn Dependency Inversion (chỉ do mảng `layer_order` trong `cdc-cms-service/.agent-project.json` xếp `"infra"` cuối mảng). Không phải lỗi kiến trúc.
- **Tương thích PostgreSQL 16 vs PostgreSQL 17+ ở `postgres_buffer_flush.go:19-53`:** Đã kiểm tra bằng `to_regclass('pg_catalog.pg_stat_checkpointer') IS NOT NULL` trước khi query `pg_stat_checkpointer`/`pg_stat_io`, không gây lỗi SQL trên PG $\le 16$ và không cần quyền superuser (`EV-20261119T103926-c2e0`).
- **Tương thích Ant Design v6 (`antd ^6.3.5`) trên `cdc-cms-web`:** Prop `<Drawer size={840}>` trong `TargetConnectionsDrawer.tsx:173` và `<Space orientation="vertical">` trong `SystemHealthPanels.tsx:365` hoàn toàn hợp lệ trên AntD v6 (`EV-20261119T104006-d355`).
- **Vệ sinh Git Working Tree:** Cả 3 repo đang có `.agent-project.json` ở trạng thái untracked (`??`); khi commit code nghiệp vụ cần lưu ý giữ hoặc đưa vào `.gitignore` tuỳ quy ước team để không đẩy nhầm file cấu hình local nếu chưa thống nhất.
