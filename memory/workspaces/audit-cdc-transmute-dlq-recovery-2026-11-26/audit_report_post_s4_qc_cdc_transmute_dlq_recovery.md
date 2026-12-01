---
tier: T2
mode: audit-propose-only
suffix: post_s4_qc_cdc_transmute_dlq_recovery
base_solution: 09_tasks_solution_cdc_transmute_dlq_recovery.md
verdict: REQUEST_CHANGES
audited_at: 2026-11-26T13:48:00+07:00
source_code_edits_in_this_audit: 0
---

# Báo Cáo Kiểm Toán Phản Biện & QC Gắt Gao Sau S4 (`CDC_TRANSMUTE` DLQ Recovery)

> **Kết luận QC:** **`REQUEST_CHANGES`** — Phát hiện **8 khiếm khuyết có bằng chứng vật lý** (**2 P0**, **4 P1**, **2 P2**), bao gồm **1 lỗi P0 làm mất trắng tab Lịch sử cảnh báo trên UI khi hết cảnh báo**, **1 lỗi P0 phá ngân sách timeout 10s & cắt heartbeat sớm trước khi sơ tán lô lớn**, **1 lỗi P1 đóng nhầm cảnh báo khi truy vấn DB chập chờn**, **1 lỗi P1 làm biến mất log DLQ khỏi Drawer Pipeline**, và **3 điểm suy diễn quá đà trong báo cáo S5 trước đó**.
> **Trạng thái kỷ luật:** Phiên kiểm toán này chạy **100% Read-Only (Propose-Only)** — **0 dòng mã nguồn sản xuất bị chỉnh sửa**. Toàn bộ phát hiện đã qua cổng thẩm định `DG3` (tệp `06_laya_summary_dg3_20261126T134209.json`, 3 mục `FLAG` đã đối chiếu `REF:` và giải quyết tại `04_decisions_cdc_transmute_dlq_recovery.md`). **DỪNG CHỜ `APPROVE`** của Anh trước khi khắc phục `QC-1..QC-7`.

---

## 1. Mục 1: Phản biện từng dòng update (`git diff`), Phạm Vi Kiểm Toán & Phương Pháp QC

- **Đối tượng kiểm toán:** Phản biện line-by-line toàn bộ thay đổi (`git diff`) và quá trình `S0 → S6` vừa thực thi đối chiếu trực tiếp với tài liệu thiết kế đã duyệt [`09_tasks_solution_cdc_transmute_dlq_recovery.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/audit-cdc-transmute-dlq-recovery-2026-11-26/09_tasks_solution_cdc_transmute_dlq_recovery.md), bộ quy chuẩn dự án [`review_profile.md`](file:///Users/trainguyen/Documents/work/agent/memory/global/project/data-hub/review_profile.md), manifest `.agent-project.json` của các repo, và mã nguồn thực tế trên 3 repository (`centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`).
- **Tư duy kiểm toán:** Không tin vào kết quả tự đánh giá của lượt S4/S5 trước; đọc từng hàm vừa sửa, truy vết luồng gọi chéo service (`centralized-data-service` → PostgreSQL `cdc_dw` → `cdc-cms-service` → `cdc-cms-web`), kiểm tra hành vi trên tiến trình đang chạy (`http://127.0.0.1:8083/api/v1/system/health/snapshot`, `http://127.0.0.1:18222/varz`), và đo `wc -l` vật lý trên toàn bộ 28 tệp liên quan.

---

## 2. Mục 2 & Mục 3: Phản Biện Chống Suy Diễn Smoke/Mockup, Trace Runtime, Concurrency / Timeout-Heartbeat & 8 Phát Hiện QC (`QC-1..QC-8`)

| ID | Mức độ | Repo / Vị trí (`file:line`) | Tóm tắt khiếm khuyết & tác động thực tế |
| :--- | :---: | :--- | :--- |
| **`QC-1`** | **P0** | `cdc-cms-service/internal/infra/observability/system_health_compute.go:20`, `cdc-cms-web/src/pages/SystemHealth.tsx:110-116,140-158,461-463` | **Sập toàn bộ khối Cảnh báo & mất trắng tab Lịch sử cảnh báo khi không có cảnh báo sống:** `computeAlerts` khai báo `var alerts []map[string]any` (slice `nil` trong Go → serialize JSON thành `"alerts": null`). Đã xác minh trực tiếp qua `curl http://127.0.0.1:8083/api/v1/system/health/snapshot` trả về `"alerts": null`. Tại `SystemHealth.tsx:112`, `fallback('alerts')` gặp `null` liền trả `{ status: 'unknown' }`, khiến `HealthSection` (`L140-158`) ngắt sớm về `<Empty description="Không thể lấy dữ liệu." />` và **không bao giờ render `children` (`<PersistentAlertsSection />`)**. Hệ quả trực tiếp: ngay khi lỗi DLQ được khôi phục về 0, toàn bộ tab **"Lịch sử cảnh báo"** (`/api/alerts/history`) biến mất khỏi màn hình `SystemHealth` — **gãy trực tiếp Trục 2 của bài toán!** |
| **`QC-2`** | **P0** | `centralized-data-service/internal/handler/master/transmute_poison_pill_dlq.go:324-336`, `centralized-data-service/internal/handler/master/transmute_handler_lifecycle.go:358-367` | **Hai lỗ hổng đồng thời trên đường sơ tán lô lớn (Batch Evacuation):** **(a) Xóa sạch hạn mức timeout 10s của `evacCtx`:** Dù `evacuateExhaustedJetStreamMessage` đặt `evacCtx` tổng 10s, bên trong vòng lặp `for _, rawID := range recordIDs` (`transmute_poison_pill_dlq.go:326`) lại bọc lại `context.WithTimeout(context.WithoutCancel(baseCtx), 5*time.Second)` cho **từng bản ghi × 2 lần thử**! Nếu 1 bản tin `BatchBuffer` chứa 500–1000 ID khi `cdc_dw` treo kết nối, vòng lặp sẽ chặn worker tới `500 × 10s = 5000s` thay vì thoát sớm sau 10s và trả `NakWithDelay`. **(b) Tắt `msg.InProgress()` heartbeat trước khi sơ tán:** `completeTargetTask` (`transmute_handler_lifecycle.go:360`) gọi `close(t.stopCh)` **trước** `finalizeJetStreamMessageWithTargets` (`L365`). Nếu bước sơ tán DB tốn thời gian (gần ngưỡng `AckWait = 30s`), NATS hết hạn `AckWait` và giao lại bản tin cho worker khác trong lúc worker đầu vẫn đang ghi DLQ. |
| **`QC-3`** | **P1** | `cdc-cms-service/internal/infra/observability/system_health_queries.go:112-134`, `cdc-cms-service/internal/infra/observability/system_health_alerts.go:68-95` | **Đóng nhầm (false auto-resolve) toàn bộ cảnh báo `DLQDeadLetter` & `DLQUnresolvedBacklog` khi truy vấn `cdc_dw` chập chờn:** `queryFailedCount` (`system_health_queries.go:120-134`) gọi `db.Raw(...).Scan(&dlqRow)` nhưng **bỏ qua `.Error`**. Nếu truy vấn hết hạn hoặc DB nghẽn thoáng qua, `dlqRow` giữ toàn giá trị `0`, đưa `"unresolved_count": 0, "dead_letter_count": 0` vào snapshot. Ngay nhịp sau, `evaluateAlerts` (`system_health_alerts.go:80-94`) thấy không có điều kiện DLQ nào trong `detectedFP` nên gọi `c.alerts.Resolve(...)` **tự đóng sạch cảnh báo DLQ đang thật sự tồn đọng**, gây nhấp nháy cảnh báo và ghi sai lịch sử khôi phục! |
| **`QC-4`** | **P1** | `cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go:53-74`, `cdc-cms-service/internal/infra/persistence/system/activity_log_list_clear_gorm.go:57,111,217-218`, `cdc-cms-web/src/components/ReconPipelineGrid.tsx:1204` | **Bỏ sót `transmute_dlq` & `dlq_auto_recover` trong SQL CTE `enrichmentFromClause` dùng chung:** S4 chỉ thêm 2 operation mới vào `ClearActivity` (`activity_log_list_clear_gorm.go:217-218`) nhưng **bỏ sót** `enrichmentFromClause` (`activity_log_read_repo_gorm.go:60`: `WHERE al.operation IN ('transmute', 'transmute_sub', 'transmute_poison_pill')`). Vì nhánh `LEFT JOIN LATERAL (...) tm` không khớp nên mọi dòng `transmute_dlq` / `dlq_auto_recover` có `tm = NULL`: (1) Bộ lọc theo `source_database` (`activity_log_list_clear_gorm.go:57,111`) dùng trong Drawer lịch sử của `ReconPipelineGrid` và màn `ActivityLog` **lọc mất toàn bộ log DLQ** mỗi khi `master_table != shadow_table`; (2) `ClearActivity` theo `master_table` không khớp `tm.master_table`. Ngoài ra `ReconPipelineGrid.tsx:1204` mới chỉ gắn nhãn badge cho `transmute_poison_pill`, chưa có badge cho `transmute_dlq` / `dlq_auto_recover`. |
| **`QC-5`** | **P1** | `centralized-data-service/internal/service/recon/dlq_master_replay_test.go:136-141`, `dlq_master_replay.go:240-345`, `internal/service/master/transmuter.go:545` | **Chênh lệch kiểm thử nghiêm trọng so với Kế hoạch V2 (`09_tasks_solution:605`):** Kế hoạch V2 yêu cầu Test 2 kiểm chứng đọc bảng Shadow thật & kiểm soát OCC trên bảng Master thật (`M2` có `source_ts=1500` không bị ghi đè). Thực tế `dlq_master_replay_test.go:136-141` tiêm `spyMasterTransmuteRunner` và để `connMgr == nil`. Hệ quả: **(a) 0 dòng lệnh** trong `isMasterStrictlyNewerThanShadowOrDLQ` và `readCurrentShadowSourceTs` (`dlq_master_replay.go:258-345`) từng được chạy qua (hàm thoát ngay tại `if e.connMgr == nil { return false }` dòng 260); **(b) 0 lượt kiểm thử** đi qua `TransmuterModule.Run(..., "dlq-retry", ...)` tại `transmuter.go:545` trên PostgreSQL thật; **(c) chưa chạy đầy đủ `go test ./...`** như Kế hoạch V2 (`L608`) cam kết. |
| **`QC-6`** | **P1** | `centralized-data-service/internal/handler/master/transmute_poison_pill_dlq.go:487-494`, `centralized-data-service/internal/service/governance/text_sanitizer.go:17-27` | **Byte NUL (`\x00`) trong payload hỏng làm sập câu INSERT `JSONB`:** `sanitizeCorruptPayloadJSON` chỉ gọi `governance.SanitizeFreeformText`, hàm này **không lọc byte `\x00`** và không chuẩn hóa chuỗi UTF-8 lỗi. Khi `json.Marshal` chạy trên byte `\x00`, Go xuất chuỗi `\u0000` — PostgreSQL `JSONB` từ chối cứng với `SQLSTATE 22P05 (unsupported Unicode escape sequence)`. Bản tin corrupt sẽ bị `NakWithDelay` đủ 8 lần rồi biến mất thay vì lưu xuống `dead_letter`. |
| **`QC-7`** | **P2** | `transmute_consumer_pool.go:234-236`, `SystemHealth.tsx:416-422`, `FailedSyncLogColumns.tsx:237-245`, `transmute_poison_pill_dlq.go:117,193` | **4 điểm hoàn thiện vận hành & UX:** **(a)** `transmute_consumer_pool.go:234` nuốt lặng lỗi `upErr` của `js.UpdateConsumer` thay vì ghi log `Warn` khi nâng `MaxDeliver` thất bại; **(b)** Nút "Làm mới" (`SystemHealth.tsx:418`) chỉ gọi `health.refetch()`, không gọi `invalidateQueries` cho `['persistent-alerts-active']` và `['persistent-alerts-history']`; **(c)** `FailedSyncLogColumns.tsx:237-245` vẫn hiện nút `"Thử lại"` cho dòng `error_type === 'transmute_bad_payload'` dù backend từ chối cố định; **(d)** `transmute_poison_pill_dlq.go:117,193` dùng cặp `Start` + `FailWithDetails` (2 lệnh ghi DB mỗi sự kiện) thay vì `Quick` (1 lệnh INSERT). |
| **`QC-8`** | **P2** | `centralized-data-service/.agent-project.json`, `cdc-cms-service/.agent-project.json`, `internal/service/source/connection_manager_lifecycle.go:4` | **Bỏ sót `go vet ./...` ở S4/S5 & phát hiện nhiễu đồng thời ngoài phạm vi:** Lượt S4/S5 chưa chạy `go vet ./...` theo `.agent-project.json`. Khi QC bổ sung ở phiên này: `cdc-cms-service` `go vet ./...` sạch `exit=0` (`EV-20261126T134306-c0a7`), `cdc-cms-web` sạch qua 3 bước `tsc -b` (`EV-20261126T133258-9fe1`), `vite build` (`EV-20261126T133304-2c4f`), `eslint` (`EV-20261126T133305-c429`). Riêng `centralized-data-service`, lệnh `go vet` bị fail (`EV-20261126T134239-0dd3`, `EV-20261126T134252-2fba`) **chỉ tại 1 tệp ngoài phạm vi do chỉnh sửa đồng thời khác gây ra**: `internal/service/source/connection_manager_lifecycle.go:4:2: "context" imported and not used` (tuân thủ `L056` & chế độ Read-Only, không chạm tệp này). |

---

## 3. Đối Chiếu Thiết Kế Kế Hoạch V2, Kiến Trúc & Ngân Sách LOC

### 3.1 Sai lệch so với Kế hoạch V2 (`09_tasks_solution_cdc_transmute_dlq_recovery.md`)

| Hạng mục trong Kế hoạch V2 | Trạng thái thực tế sau S4 | Đánh giá sai/thiếu |
| :--- | :--- | :--- |
| Điểm 1: Write-Before-Ack, `EvacuateAtDeliver=5` < `MaxDeliver=8`, tách `context.WithoutCancel` 10s | Đã cài đặt ở `transmute_consumer_pool.go`, nhưng bị `QC-2` phá ngân sách 10s bên trong vòng lặp `persistTransmuteDLQRows` (chính Kế hoạch V2 `L411` cũng thiết kế sai chỗ bọc lại 5s/lần trong loop!) và `close(t.stopCh)` đặt sớm trước `finalize` | **Sai thiết kế kế thừa sang S4 (`QC-2`)** |
| Điểm 2: Replay đọc từ Shadow, giữ OCC `transmuter.go:545`, 3 nhánh biên F1 (`bad_payload`, pre-fanout, debounce dedup) | Logic chính đã cài, `transmuter.go:545` đã sửa, nhưng `QC-6` (byte `\x00` ở `bad_payload`) chưa được xử lý và Test 2 (`L605`) chưa kiểm chứng trên Shadow/Master PostgreSQL thật (`QC-5`) | **Thiếu bảo vệ biên `\x00` (`QC-6`) & thiếu kiểm thử thật (`QC-5`)** |
| Điểm 3: Single Alert Owner (`cdc-cms-service`) cho `DLQUnresolvedBacklog` & `DLQDeadLetter` + lưu lịch sử | Đã tuân thủ Single Alert Owner (worker không ghi `cdc_alerts`), nhưng bị `QC-1` (UI ẩn tab lịch sử khi `alerts: null`) và `QC-3` (DB lỗi tự đóng nhầm cảnh báo) | **Gãy trải nghiệm lịch sử cảnh báo (`QC-1`) & nguy cơ flapping (`QC-3`)** |
| Điểm 4: Cooldown `20s`, `PollInterval=30s`, gom `cdc_activity_log` theo nhóm `(source_table, master_table)` | Đã cài `dlq_worker_activity.go` gom batch, nhưng bỏ sót `activity_log_read_repo_gorm.go:60` nên log DLQ bị lọc mất trên UI khi lọc theo `source_database` (`QC-4`) | **Thiếu wiring SQL enrichment (`QC-4`)** |
| Điểm 5: `< 600` LOC mọi file mở rộng/mới, 1-1 Parity, UI không trùng `CDC_EVENTS`, nhãn `Lỗi trước khi khôi phục` | Toàn bộ file mở rộng/mới đều `< 600` LOC (`SystemHealthPanels.tsx` = 595 sát ngưỡng, `DataIntegrity.tsx` giảm từ 680 → 561). Tuy nhiên nhiều file phình gần gấp đôi dự toán Kế hoạch V2 (`transmute_poison_pill_dlq.go` 515 vs ~310; `dlq_master_replay.go` 345 vs ~165; `DLQRecoveryPanel.tsx` 311 vs ~155) | **Đạt trần `< 600` LOC nhưng sai số ước lượng LOC lớn; cần giữ `SystemHealthPanels.tsx` không vượt 600** |

### 3.2 Đối chiếu Kiến trúc, Core Systems & Design Patterns (`review_profile.md`)

- **Tuân thủ tốt:** Zero DDL migration mới; Single Alert Owner trong `cdc-cms-service`; tách trách nhiệm rõ vào 4 helper mới (`dlq_master_replay.go`, `dlq_worker_activity.go`, `DLQRecoveryPanel.tsx`, `FailedSyncLogColumns.tsx`); áp dụng partition-pruned queries trên `failed_sync_logs`; không gắn closure mock vào struct production (trừ interface `masterTransmuteRunner` chỉ phục vụ unit test nhưng đã bị lạm dụng thành chứng cứ duy nhất trong `QC-5`).
- **Vi phạm / Lệch chuẩn cần sửa:**
  1. **Clean Contract Go → JSON (`QC-1`):** Vi phạm quy ước khởi tạo slice rỗng (`make([]map[string]any, 0)`) tại ranh giới API JSON; đồng thời vi phạm tính bền bỉ UI khi coupling một panel đọc API độc lập (`PersistentAlertsSection`) vào điều kiện `section.status !== 'unknown'` của snapshot tổng.
  2. **Context Deadline Propagation (`QC-2`):** Vi phạm nguyên tắc cốt lõi của Go `context`: chỉ được gọi `context.WithoutCancel` **một lần duy nhất** ở biên `evacuateExhaustedJetStreamMessage` với deadline tổng (10s), mọi hàm bên dưới phải kế thừa deadline đó (`min(remaining, 3s)`) thay vì tái tạo `context.WithoutCancel` bên trong vòng lặp.
  3. **Fail-Closed Observability (`QC-3`):** Không bao giờ coi lỗi truy vấn DB tương đương `count = 0` trong hệ thống cảnh báo trạng thái (reconciliation loop).
  4. **Single Source of Truth cho SQL Operation Taxonomy (`QC-4`):** Danh sách operation thuộc luồng Master/Transmute bị tách ở nhiều nơi (`activity_log_read_repo_gorm.go` vs `activity_log_list_clear_gorm.go` vs `ReconPipelineGrid.tsx`) nên dễ sửa thiếu 1 chỗ khi thêm operation mới.

### 3.3 Bảng đo `wc -l` Vật lý Thực tế (28 tệp liên quan)

| Repo | Tệp | LOC thực tế (`wc -l`) | Trần Governance |
| :--- | :--- | :---: | :--- |
| `centralized-data-service` | `internal/handler/master/transmute_consumer_pool.go` | 510 | `< 600` |
| `centralized-data-service` | `internal/handler/master/transmute_handler_lifecycle.go` | 368 | `< 600` |
| `centralized-data-service` | `internal/handler/master/transmute_poison_pill_dlq.go` | 515 | `< 600` |
| `centralized-data-service` | `internal/handler/master/transmute_poison_pill_split.go` | 306 | `< 600` |
| `centralized-data-service` | `internal/handler/master/transmute_handler.go` | 835 | Legacy (+4 wiring) |
| `centralized-data-service` | `internal/service/master/transmuter.go` | 1870 | Legacy (+1 OCC) |
| `centralized-data-service` | `internal/repository/shadow/failed_sync_log_repo.go` | 353 | `< 600` |
| `centralized-data-service` | `internal/service/recon/dlq_executor.go` | 458 | `< 600` |
| `centralized-data-service` | `internal/service/recon/dlq_master_replay.go` *(NEW)* | 345 | `< 600` |
| `centralized-data-service` | `internal/service/recon/dlq_worker.go` | 469 | `< 600` |
| `centralized-data-service` | `internal/service/recon/dlq_worker_activity.go` *(NEW)* | 185 | `< 600` |
| `centralized-data-service` | `internal/handler/recon/recon_sysops_handler.go` | 510 | `< 600` |
| `centralized-data-service` | `internal/server/server_setup.go` | 622 | Legacy (+4 wiring) |
| `cdc-cms-service` | `internal/infra/observability/system_health_queries.go` | 284 | `< 600` |
| `cdc-cms-service` | `internal/infra/observability/system_health_compute.go` | 205 | `< 600` |
| `cdc-cms-service` | `internal/infra/observability/system_health_alerts.go` | 323 | `< 600` |
| `cdc-cms-service` | `internal/infra/persistence/system/activity_log_list_clear_gorm.go` | 234 | `< 600` |
| `cdc-cms-service` | `internal/infra/persistence/system/activity_log_read_repo_gorm.go` | 496 | `< 600` *(cần bổ sung cho QC-4)* |
| `cdc-cms-web` | `src/hooks/useReconStatus.ts` | 690 | Legacy (+4 interface) |
| `cdc-cms-web` | `src/hooks/useSystemHealth.ts` | 122 | `< 600` |
| `cdc-cms-web` | `src/components/health/DLQRecoveryPanel.tsx` *(NEW)* | 311 | `< 600` |
| `cdc-cms-web` | `src/pages/SystemHealth.tsx` | 486 | `< 600` |
| `cdc-cms-web` | `src/pages/SystemHealthPanels.tsx` | 595 | `< 600` *(sát ngưỡng)* |
| `cdc-cms-web` | `src/pages/SystemHealthBufferCards.tsx` | 217 | `< 600` |
| `cdc-cms-web` | `src/components/recon/FailedSyncLogColumns.tsx` *(NEW)* | 251 | `< 600` |
| `cdc-cms-web` | `src/pages/DataIntegrity.tsx` | 561 | `< 600` *(giảm từ 680)* |
| `cdc-cms-web` | `src/pages/ActivityLog.tsx` | 340 | `< 600` |
| `cdc-cms-web` | `src/components/ReconPipelineGrid.tsx` | 1719 | Legacy (+1 wiring) |

---

## 4. Giới Hạn & Kiểm Tra Suy Diễn / Báo Cáo Láo (Anti-Speculation Audit)

Thẳng thắn tự soi lại báo cáo S5 cũ (`audit_report_cdc_transmute_dlq_recovery.md`) — phát hiện **3 điểm suy diễn / báo cáo quá sự thật** cần thừa nhận rõ với Anh:

| # | Tuyên bố cũ trong báo cáo S5 trước | Sự thật kiểm chứng khi QC gắt | Phân loại |
| :-: | :--- | :--- | :--- |
| 1 | Khẳng định `isMasterStrictlyNewerThanShadowOrDLQ`, `readCurrentShadowSourceTs` (lỗ hổng `M1 → M2 → M3`) và đường replay Shadow→Master qua `transmuter.go:545` đã được kiểm chứng xanh bằng test `dlq_master_replay_test.go` | `dlq_master_replay_test.go:136-141` dùng `spyMasterTransmuteRunner` và truyền `connMgr == nil`. **0 dòng** trong `isMasterStrictlyNewerThanShadowOrDLQ` & `readCurrentShadowSourceTs` thực sự được thực thi; `transmuter.go:545` cũng chưa từng chạy qua trên bảng Shadow/Master thật | **Báo cáo quá sự thật (Spy Test Speculation — vi phạm Gate G3/G4 & `L119`)** |
| 2 | Báo cáo `cdc-cms-web` hoàn tất Trục 2 (hiển thị lịch sử cảnh báo ở `SystemHealth`) dựa trên `tsc -b` + `vite build` + `eslint` | Không đối chiếu payload thực của `GET /api/v1/system/health/snapshot` khi không có cảnh báo (`"alerts": null`), dẫn đến bỏ lọt lỗi P0 `QC-1` làm `HealthSection` ẩn trắng `<PersistentAlertsSection />` | **Suy diễn Build-OK = Runtime-OK (vi phạm Gate G3)** |
| 3 | Kế hoạch V2 mục 5 (`L608`) cam kết chạy toàn bộ `go test ./...` & `.agent-project.json` yêu cầu `go vet ./...` | Lượt S4/S5 chỉ chạy một số package/test riêng lẻ, chưa chạy full `go test ./...` và bỏ sót `go vet ./...` | **Thực thi thiếu so với cam kết kiểm thử** |

---

## 5. Vòng Lặp Phản Tỉnh & Khắc Phục (Self-Improvement Loop)

- **Bài học Global mới đã ghi nhận:** **`L119`** — *Bảo toàn Hạn mức Timeout Vòng lặp, Chặn Auto-Resolve Cảnh báo Khi Truy vấn Lỗi & Cấm Suy diễn Nhánh Code Chưa Thực thi (Preserve Loop Timeout Budgets, Guard Alert Auto-Resolve On Query Errors & Reject Unexecuted Branch Claims)* trong [`lessons.md`](file:///Users/trainguyen/Documents/work/agent/memory/global/lessons.md).
- **Đồng bộ tri thức:** Đã chạy `build_lessons_index.py` đồng bộ toàn bộ 3 tầng (đủ 119 bài học trên `lessons.md`, các tệp `topics/*.md`, và `INDEX.md` dung lượng 2310 bytes, `summary_bytes_max = 7979 < 8000`).
- **Cơ chế tự phòng ngừa áp dụng cho lượt khắc phục kế tiếp:**
  1. Mọi vòng lặp ghi DB dưới một `ctx` đã có deadline tổng đều phải suy diễn `perCall = min(remaining, 3s)` trực tiếp từ `ctx`, tuyệt đối không gọi `context.WithoutCancel` bên trong vòng lặp.
  2. Mọi vòng đối soát cảnh báo phải kiểm tra lỗi truy vấn nguồn và chuyển chế độ *fail-closed* (giữ nguyên trạng thái cảnh báo cũ) thay vì coi lỗi DB là giá trị `0`.
  3. Mọi báo cáo kết quả kiểm thử phải đối chiếu trực tiếp những nhánh hàm thực sự được thực thi; bất kỳ nhánh nào bị `nil` guard hoặc bị mock/spy bỏ qua phải khai báo rõ ở mục *Chưa kiểm* hoặc viết integration test trên hạ tầng PostgreSQL sống trước khi kết luận.

---

## 6. Phương Án Khắc Phục Duy Nhất & Code Demo Cho `QC-1..QC-7` (Chờ `APPROVE`)

### 6.1 `QC-1` [P0] — Khởi tạo slice rỗng + tách `<PersistentAlertsSection />` không bị `HealthSection` nuốt

- **`cdc-cms-service/internal/infra/observability/system_health_compute.go:19-21`:**
```go
func computeAlerts(snap *Snapshot) []map[string]any {
	alerts := make([]map[string]any, 0)
```
- **`cdc-cms-web/src/pages/SystemHealth.tsx:461-463`:**
  - Bọc `<PersistentAlertsSection />` trong `<Card>` độc lập thay vì đặt bên trong `HealthSection` (để tab **"Lịch sử cảnh báo"** `/api/alerts/history` luôn hiển thị ngay cả khi snapshot trả `"alerts": null` từ backend cũ hoặc snapshot đang gặp sự cố):
```tsx
      <Card size="small" title="Cảnh báo" style={{ marginBottom: 16 }}>
        <PersistentAlertsSection
          snapshotAlerts={Array.isArray(sections.alerts.data) ? sections.alerts.data : []}
        />
      </Card>
```

### 6.2 `QC-2` [P0] — Bảo toàn ngân sách timeout 10s của `evacCtx` & giữ heartbeat bằng `defer close(t.stopCh)`

- **`centralized-data-service/internal/handler/master/transmute_poison_pill_dlq.go:324-348`:**
```go
		if baseCtx.Err() != nil {
			if firstErr == nil {
				firstErr = fmt.Errorf("evacuation budget exhausted before persisting record %s: %w", id, baseCtx.Err())
			}
			break
		}
		var dbErr error
		for attempt := 0; attempt < 2; attempt++ {
			if baseCtx.Err() != nil {
				dbErr = baseCtx.Err()
				break
			}
			// Kế thừa trực tiếp deadline tổng của baseCtx (10s từ evacuateExhaustedJetStreamMessage),
			// chỉ giới hạn mỗi lệnh ghi tối đa 3s — TUYỆT ĐỐI KHÔNG gọi context.WithoutCancel trong vòng lặp.
			writeCtx, cancel := context.WithTimeout(baseCtx, 3*time.Second)
			_, dbErr = h.failedSyncLogRepo.CreateMasterPoisonPillDeduped(writeCtx, row)
			cancel()
			if dbErr == nil {
				break
			}
			if attempt == 0 {
				select {
				case <-time.After(150 * time.Millisecond):
				case <-baseCtx.Done():
					dbErr = baseCtx.Err()
				}
			}
		}
```
- **`centralized-data-service/internal/handler/master/transmute_handler_lifecycle.go:358-367`:**
```go
	if atomic.AddInt32(&t.remaining, -1) <= 0 {
		t.finishOnce.Do(func() {
			defer close(t.stopCh)
			t.mu.Lock()
			finalErr := t.firstErr
			failedReqs := append([]TransmuteRequest(nil), t.failedReqs...)
			t.mu.Unlock()
			finalizeJetStreamMessageWithTargets(t.parentCtx, t.msg, failedReqs, finalErr, t.policy)
		})
	}
```

### 6.3 `QC-3` [P1] — Fail-closed trên lỗi truy vấn `failed_sync_logs`

- **`cdc-cms-service/internal/infra/observability/system_health_queries.go:120-185`:**
```go
	dlqQueryErr := db.Raw(`...`, twentyFourHoursAgo, thirtyDaysAgo, now).Scan(&dlqRow).Error
	res := map[string]any{
		"count_24h":             row.Count24h,
		"count_1h":              row.Count1h,
		"recent_dlq_recoveries": recentDLQRecoveries,
	}
	if dlqQueryErr != nil {
		res["dlq_query_error"] = true
		res["dlq_query_error_message"] = dlqQueryErr.Error()
		return res
	}
	res["unresolved_count"] = dlqRow.UnresolvedCount
	res["failed_count"] = dlqRow.FailedCount
	res["retrying_count"] = dlqRow.RetryingCount
	res["dead_letter_count"] = dlqRow.DeadLetterCount
	res["resolved_24h_count"] = dlqRow.Resolved24hCount
	res["transmute_dlq_unresolved"] = dlqRow.TransmuteDLQUnresolved
	return res
```
- **`cdc-cms-service/internal/infra/observability/system_health_alerts.go:80-95`:**
```go
	dlqQueryFailed, _ := snap.FailedSync["dlq_query_error"].(bool)
	for _, row := range activeRows {
		if _, still := detectedFP[row.Fingerprint]; still {
			continue
		}
		if dlqQueryFailed && (row.Name == "DLQDeadLetter" || row.Name == "DLQUnresolvedBacklog") {
			continue
		}
		if !c.ownsAlertName(row.Name) {
			continue
		}
		...
	}
```

### 6.4 `QC-4` [P1] — Đồng bộ `transmute_dlq` & `dlq_auto_recover` vào `enrichmentFromClause` & `ReconPipelineGrid`

- **`cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go:60`:**
```sql
WHERE al.operation IN ('transmute', 'transmute_sub', 'transmute_poison_pill', 'transmute_dlq', 'dlq_auto_recover')
```
- **`cdc-cms-web/src/components/ReconPipelineGrid.tsx:1204`:**
```tsx
{r.operation === 'transmute_poison_pill' && <Tag color="volcano" style={{ fontSize: 10, margin: 0 }}>POISON PILL</Tag>}
{r.operation === 'transmute_dlq' && <Tag color="magenta" style={{ fontSize: 10, margin: 0 }}>DLQ</Tag>}
{r.operation === 'dlq_auto_recover' && <Tag color="cyan" style={{ fontSize: 10, margin: 0 }}>AUTO RECOVER</Tag>}
```

### 6.5 `QC-5` [P1] — Bổ sung Integration Test PostgreSQL Thật Cho OCC Shadow→Master & `M1→M2→M3`

- Bổ sung tệp kiểm thử tích hợp trên PostgreSQL sống (`gpay-postgres-cdc:5433` — `t.Cleanup` dọn sạch bảng/bản ghi test):
  1. Tạo 1 bảng Shadow thật + 1 bảng Master thật + `shadow_binding` + `master_binding` + `ConnectionManager` thật (`connMgr != nil`).
  2. **Ca 1 (OCC Superseded `M1` vs `M2`):** Master đã có `M2` (`_source_ts = 1500`), Shadow còn `M1` (`_source_ts = 1000`), `failed_sync_logs` có `RawJSON` đã mask `{"secret":"***"}` và `source_ts_ms = 1000` → thực thi `DLQExecutor.ExecuteRow` đi trực tiếp qua `isMasterStrictlyNewerThanShadowOrDLQ` & `readCurrentShadowSourceTs` → xác nhận trả `dlq-occ-superseded` và dữ liệu Master giữ nguyên `M2`.
  3. **Ca 2 (`M1 → M2 → M3`):** Master có `M2` (`1500`), Shadow đã có `M3` (`2000`) chưa mask, `failed_sync_logs` vẫn lưu `source_ts_ms = 1000` (hoặc nâng lên `2000`) → thực thi trực tiếp qua `TransmuterModule.Run(..., "dlq-retry", ...)` (`transmuter.go:545`) → xác nhận Master nhận đúng dữ liệu gốc chưa mask của `M3` (không chứa `***`), `failed_sync_logs` chuyển `resolved` và **giữ nguyên `last_error`**.

### 6.6 `QC-6` [P1] — Lọc `\x00` & UTF-8 lỗi trong `sanitizeCorruptPayloadJSON`

- **`centralized-data-service/internal/handler/master/transmute_poison_pill_dlq.go:487-494`:**
```go
func sanitizeCorruptPayloadJSON(rawData []byte) json.RawMessage {
	cleaned := strings.ReplaceAll(strings.ToValidUTF8(string(rawData), "\uFFFD"), "\x00", "")
	preview := governance.SanitizeFreeformText(cleaned, 512)
	b, _ := json.Marshal(map[string]any{
		"corrupt_payload_preview": preview,
		"byte_length":             len(rawData),
	})
	return json.RawMessage(b)
}
```
(Kèm test chèn payload chứa `\x00\xff` trực tiếp vào cột `JSONB` của `cdc_system.failed_sync_logs` trên PostgreSQL thật.)

### 6.7 `QC-7` [P2] — 4 điểm vận hành & UX

1. `transmute_consumer_pool.go:234-237`: ghi `p.logger.Warn("failed to update transmute JetStream consumer config", ...)` khi `upErr != nil`.
2. `SystemHealth.tsx:416-422`: nút "Làm mới" gọi `health.refetch()` đồng thời `queryClient.invalidateQueries({ queryKey: ['persistent-alerts-active'] })` và `['persistent-alerts-history']`.
3. `FailedSyncLogColumns.tsx:237-245`: chặn `canRetry` khi `record.error_type === 'transmute_bad_payload'` (hiển thị nhãn chú thích `Payload hỏng — cần kiểm tra thủ công`).
4. `transmute_poison_pill_dlq.go:117,193`: chuyển `Start` + `FailWithDetails` sang `h.activity.Quick(...)` (1 câu INSERT thay vì 2 lệnh ghi DB).

---

## 7. Biên Lai Kiểm Chứng Tươi Đã Thu Thập Trong Phiên QC

| Hạng mục | Lệnh chạy | Kết quả | Biên lai (`06_evidence/`) |
| :--- | :--- | :---: | :--- |
| `cdc-cms-service` `go vet` | `go vet ./...` | `exit=0` | `EV-20261126T134306-c0a7` |
| `cdc-cms-web` TypeScript | `npx tsc -b` | `exit=0` | `EV-20261126T133258-9fe1` |
| `cdc-cms-web` Vite Build | `npx vite build` | `exit=0` | `EV-20261126T133304-2c4f` |
| `cdc-cms-web` ESLint | `npx eslint ...` | `exit=0` | `EV-20261126T133305-c429` |
| `centralized-data-service` `go vet` | `go vet ./...` | `exit=1` (`FAILED` chỉ tại tệp ngoài phạm vi `connection_manager_lifecycle.go:4`) | `EV-20261126T134239-0dd3`, `EV-20261126T134252-2fba` |
| Cổng thẩm định `DG3` cho báo cáo QC | `laya_gate.py run --stage dg3` (`claims_post_s4_qc.json`) | Đạt cổng (3 mục `FLAG` đã đối chiếu `REF:`) | [`06_laya_summary_dg3_20261126T134209.json`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/audit-cdc-transmute-dlq-recovery-2026-11-26/06_laya_summary_dg3_20261126T134209.json) |
| Kiểm tra tiến trình sống CMS (`:8083`) | `curl -sS http://127.0.0.1:8083/api/v1/system/health/snapshot` | Xác nhận `"alerts": null` gây lỗi P0 `QC-1` | Xác minh trực tiếp trong phiên |
| Kiểm tra `gpay-nats` (`:18222`) | `curl -sS http://127.0.0.1:18222/varz` | Xác nhận NATS Server `v2.9.25` | Xác minh trực tiếp trong phiên |
