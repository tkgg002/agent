---
tier: T2
mode: propose-only
workspace: fix-recon-heal-shadow-missing-2026-11-26
suffix: recon_heal_shadow
status: PROPOSED_AWAITING_APPROVE
---

# Audit Report — Điều tra & Đề xuất Fix Bug Recon Heal không ghi vào Shadow DB + Debezium Connector FAILED khi tắt MongoDB

> **Trạng thái phiên:** `PROPOSE-ONLY` — **0 dòng source code bị chỉnh sửa** trên cả 3 repo (`centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`). Báo cáo hợp nhất Tier `T2` này tổng hợp kết quả điều tra S2, bằng chứng vật lý `EV-...`, thẩm định kiến trúc S3, kiểm tra chống suy diễn (Mục 4) và tự phản tỉnh (Mục 5).

---

## 1. Line-by-Line Diff & Task Critique (Phản biện từng dòng code & từng task)

> **Ghi chú Propose-Only:** Phiên này chưa tạo `git diff` (0 dòng source code bị sửa trên cả 3 repo). Bảng dưới đây đối chiếu 1-1 từng yêu cầu trong `01_requirements_recon_heal_shadow.md` với từng nguyên nhân gốc (`F1..F6`) và giải pháp đề xuất trong `09_tasks_solution_recon_heal_shadow.md`.

1. **Bug 1 (Critical — Recon Heal báo "đã chạy" nhưng Shadow DB không có dữ liệu):**
   - Đã truy vết end-to-end từ FE (`ExecuteHealModal.tsx`, `DataIntegrity.tsx`) → CMS (`reconciliation_handler_execute_heal.go`, `stuck_job_reaper.go`, `recon_read_repo_gorm.go`) → Worker (`recon_execute_heal_handler.go`, `recon_heal_fetch.go`, `recon_heal_route.go`, `recon_check_heal_handler.go`, `event_handler.go`, `batch_buffer.go`, `batch_buffer_utils.go`, `batch_buffer_lifecycle.go`, `server_setup.go`, `reconciliation_report_repo.go`).
   - Xác minh 5 nhóm nguyên nhân gốc độc lập nhưng cộng hưởng (`F1..F5`) giải thích chính xác tại sao UI báo đã chạy/success mà dữ liệu không hề nằm ở Shadow DB.
2. **Bug 2 (Operational — Tắt MongoDB khiến toàn bộ Debezium connector rơi vào `FAILED` vĩnh viễn):**
   - Đã truy vết luồng tạo/cập nhật connector (`system_connectors_credentials.go`, `SourceConnectors.tsx`), health probe & alert (`system_health_collector.go`, `probes/debezium.go`, `system_health_alerts.go`), và phát hiện thêm lỗi phụ đang nổ thực tế trên SigNoz (`registry_handler_update.go:88`, `registry_handler_register.go:92` bắn `RestartDebeziumCommand{}` rỗng `ConnectorName`).
   - Đề xuất phòng thủ 2 lớp trong `F6`: cấu hình resilience Debezium + `DebeziumAutoRecoverer` có exponential backoff, loại trừ `PAUSED`/`STOPPED` và lỗi vĩnh viễn (`AuthenticationFailed`, `ChangeStreamHistoryLost`, `resume token`).

---

## 2. Anti-Smoke-Speculation & Real Runtime Trace Verification (Chống Mockup, Smoke Test & Hallucination)

### 2.1. Biên lai Thực thi (`06_evidence/`) & Production Mock Pollution Check
- **Production Mock Pollution:** Xác nhận 0 hàm mock/closure giả (`*Fn`, `sqlmock`, `fakemodel`) được thêm vào production code (0 dòng source code bị chỉnh sửa trong phiên Propose-Only; toàn bộ Code Demo trong `09_tasks_solution_recon_heal_shadow.md` tuân thủ sạch chuẩn SRP).
- **Control-Plane DB Inspection (`EV-20261126T164139-47b0`, `exit=0`, runtime):** Truy vấn `gpay-postgres-cdc` (`cdc_system.sources` và 10 bản ghi `cdc_system.cdc_reconciliation_report` mới nhất) xác nhận 5 nguồn MongoDB đang tồn tại (`traitestpbs`, `traitestces`, `walletservice`, `devpaymentbillservice`, `devpaymentservice`) đều có `connector_name != source_db`, khẳng định rủi ro route fallback ở `recon_heal_route.go:85`.
- **Ghi nhận hiện trạng repo `centralized-data-service`:** Trong phiên điều tra Propose-Only, thư mục `centralized-data-service` đang có thay đổi song song từ phiên làm việc khác ngoài phạm vi task này (ghi nhận lỗi biên dịch tại `internal/handler/shadow/dlq_helper.go:8` chưa liên quan tới Recon Heal). Vì phiên này tuyệt đối **không chỉnh sửa source code** trước khi User `APPROVE`, bộ unit/integration test mới sẽ được chạy và xuất biên lai ở giai đoạn S4 sau khi User duyệt và repo ổn định.

### 2.2. Bảng Truy vết Nguyên nhân Gốc (`VERIFIED`)
| ID | Điểm lỗi (`file:line`) | Cơ chế gây triệu chứng |
| :--- | :--- | :--- |
| **F1** | `cdc-cms-service/internal/api/recon/reconciliation_handler_execute_heal.go:67-86`, `cdc-cms-web/src/components/ExecuteHealModal.tsx:216-238`, `centralized-data-service/internal/handler/recon/recon_execute_heal_handler.go:108,150-166,205-236`, `cdc-cms-service/internal/infra/messaging/stuck_job_reaper.go:33-52` | CMS trả HTTP `202` + log `"success"` tức thì trước khi worker chạy; modal Force Heal `>50,000` IDs bị dead code; worker chặn ngầm, `RespondError` no-op, `finalizeReport` không lưu `error_message`, reaper không quản lý `"execute-heal"`. |
| **F2** | `centralized-data-service/internal/handler/recon/recon_execute_heal_handler.go:128-148`, `centralized-data-service/internal/repository/recon/reconciliation_report_repo.go:111-128`, `centralized-data-service/internal/handler/recon/recon_heal_fetch.go:43-47,65,82` | `ClaimForHealing` bị skip/error trả `(0, nil)` → log `"success", rows=0`; 24-hex `_id` chỉ truy vấn `ObjectID` bỏ rơi string `_id`; hardcode `_id`; trả 0 docs từ Mongo không báo lỗi. |
| **F3** | `centralized-data-service/internal/handler/shadow/event_handler.go:278-298,504`, `centralized-data-service/internal/handler/recon/recon_heal_fetch.go:107`, `centralized-data-service/internal/service/source/metadata_registry_utils.go:270-283`, `centralized-data-service/internal/handler/recon/recon_heal_route.go:79-97` | `bindingScopeFromCtx` khớp 0 route trả `(0, nil)`, `processHealDocs` bỏ qua số dòng trả về (`_, err = HandleRaw(...)`); `extractPrimaryKey` chỉ unwrap `$oid` khi `sourceType == "mongodb"` (bỏ sót `"mongo"`); fallback route giả định `connection_code == source_db`. |
| **F4** | `centralized-data-service/internal/server/server_setup.go:160`, `centralized-data-service/internal/handler/shadow/batch_buffer_utils.go:41-58`, `centralized-data-service/internal/handler/shadow/batch_buffer.go:100,177-182`, `centralized-data-service/internal/handler/shadow/batch_buffer_lifecycle.go:86,109-110` | `resolveDB` fallback về `bb.db` (**Control-Plane DB `cdc_dw`**) khi `ConnectionKey == ""` hoặc `GetShadowDB` lỗi → ghi sai DB nhưng báo `written > 0`; `timerLoop()` 5s cướp records trước `FlushTableWithContext` khiến sync flush trả `0`. |
| **F5** | `centralized-data-service/internal/service/recon/recon_job_worker.go:408`, `centralized-data-service/internal/service/recon/recon_tier_a.go:1126-1146`, `cdc-cms-service/internal/infra/persistence/recon/recon_read_repo_gorm.go:608-616`, `centralized-data-service/internal/handler/recon/recon_check_heal_handler.go:119-189` | Lưu `segment="both"` bị `processSingleReport` từ chối; `ListUnhealedReports` trả về `bucket_hash` (0 record IDs); `proposeHealSegmentA` quét lại không tái dùng report và chặn ngầm `>1000 IDs` / `>5% drift`. |
| **F6** | `cdc-cms-service/internal/api/source/system_connectors_credentials.go:95-125`, `cdc-cms-web/src/pages/SourceConnectors.tsx:238-259`, `cdc-cms-service/internal/infra/observability/system_health_collector.go:205-208`, `cdc-cms-service/internal/infra/observability/probes/debezium.go:26-126`, `cdc-cms-service/internal/api/source/registry_handler_update.go:88`, `cdc-cms-service/internal/api/source/registry_handler_register.go:92` | Thiếu retry/heartbeat config khiến Debezium rơi vào `FAILED` vĩnh viễn khi Mongo tắt; CMS chỉ alert mà không có bounded auto-recovery; auto-sync bắn `RestartDebeziumCommand{}` rỗng `ConnectorName`. |

---

## 3. Concurrency, Timeout/Heartbeat & Data Continuity Audit (Kiểm tra Đa luồng, Timeout & Liên tục dữ liệu)

- **Concurrency / Race Condition (`F4` & `F2`):**
  - Đã phát hiện race trực tiếp giữa `timerLoop()` 5 giây (`batch_buffer_lifecycle.go:86,109-110`) và `FlushTableWithContext` (`recon_heal_fetch.go:118,136`) trên `healBatchBuffer` — giải pháp đề xuất tắt background timer (`NewManualBatchBuffer`) cho `healBatchBuffer`.
  - Đã kiểm tra atomic claim trong `ClaimForHealing` (`reconciliation_report_repo.go:111-128`) để tránh concurrent heal giữa Background Heal và Interactive Heal, đồng thời bổ sung stale-claim recovery khi worker crash giữa chừng.
- **Timeout / Heartbeat / Reaper (`F1` & `F6`):**
  - `HandleExecuteHeal` dùng `context.WithTimeout(parentCtx, 30*time.Minute)` (`recon_execute_heal_handler.go:90`), khớp với `"execute-heal": 30 * time.Minute` đề xuất thêm vào `stuck_job_reaper.go:33-52`.
  - Debezium connector được bổ sung `heartbeat.interval.ms="10000"` + `errors.max.retries="-1"` + `DebeziumAutoRecoverer` có backoff `30s → 5m` (tối đa 20 lần), tuyệt đối không tạo restart storm.
- **Data Continuity & Architecture/Security Check (`.agent-project.json` & `/security-agent`):**
  - `centralized-data-service`: Không thêm nhánh `if/else` vào `recon_heal_fetch.go` (`forbidden_ifelse_files`) — tách gọn logic MongoDB fetch sang file SRP mới `recon_heal_mongo.go`. Giữ diff tối thiểu trên `event_handler.go` (659 LOC) và `batch_buffer.go` (763 LOC).
  - `cdc-cms-service`: Tách `DebeziumAutoRecoverer` thành file SRP riêng `internal/infra/observability/debezium_auto_recovery.go`, tái sử dụng `KafkaConnectClient.Restart` có sẵn, không tạo God-file.
  - Security: Không có raw password, token, API key, hay connection URI có mật khẩu nào xuất hiện trong workspace `agent/memory/workspaces/fix-recon-heal-shadow-missing-2026-11-26/` (tuân thủ Rule #20). `DebeziumAutoRecoverer` bỏ qua lỗi vĩnh viễn (`AuthenticationFailed`, `Unauthorized`, `ChangeStreamHistoryLost`). Không chạy `git push` (Rule #15), 0 dòng source code bị sửa.

---

## 4. Anti-Speculation & Honesty Check (Kiểm tra suy diễn & báo cáo láo)

- **Phân tích điểm mù của bộ unit test hiện có (`recon_heal_source_conn_test.go`, `recon_heal_v4_test.go`):**
  - Đọc trực tiếp source test chứng minh các unit test Segment A hiện có **không thể bắt được cả 5 lỗi `F1..F5`**:
    1. `recon_heal_source_conn_test.go:218` khởi tạo `NewBatchBuffer(100, time.Second, db, nil, zap.NewNop())` với `schemaAdapter == nil`, chạm nhánh short-circuit `batch_buffer.go:412` (`if bb.db == nil || bb.schemaAdapter == nil`) nên **không bao giờ gọi `resolveDB`** (bỏ lọt hoàn toàn `F4` fallback sang `cdc_dw`).
    2. `recon_heal_source_conn_test.go:176-181` gán trùng `connection_code == source_database` (`'core-trans-proxy-history-service'`), không phản ánh cấu hình thực tế nơi cả 5 nguồn MongoDB trong `EV-20261126T164139-47b0` đều có `connector_name != source_db`.
    3. `recon_heal_source_conn_test.go:257-260` dùng stub `selectiveHealEventHandler`, bỏ qua nhánh MongoDB `$in` 24-hex string `_id` (`F2`), bỏ qua silent drop `(0, nil)` ở `event_handler.go:297` (`F3`), bỏ qua race của `timerLoop()` 5s (`F4`), và bỏ qua kịch bản `>50,000` IDs qua HTTP `202` (`F1`).
- **Ranh giới bằng chứng chưa thể quan sát ở giai đoạn Propose-Only:**
  - Tại thời điểm chụp DB local (`EV-20261126T164139-47b0`), bảng `cdc_reconciliation_report` không còn lưu row báo cáo lỗi của lần User bấm Heal trước đó (chưa xác định tên collection cụ thể User đã bấm Heal). Do đó, cả 5 cơ chế `F1..F5` đều đã được xác minh trực tiếp trên source code thật (`VERIFIED` qua `file:line`), nhưng **chưa thể chỉ định duy nhất 1 nhánh nào trong `F1..F5` là nhánh đã kích hoạt trên bảng cụ thể của User** cho tới khi User xác nhận tên bảng/collection hoặc thực thi tái hiện Red → Green ở giai đoạn S4.
  - Kịch bản dừng và khởi động lại `gpay-mongo` để kiểm tra Debezium auto-recovery sẽ chỉ được thực thi sau khi User gửi `APPROVE` cho giai đoạn S4.

---

## 5. Self-Improvement Loop (Vòng lặp Phản tỉnh & Khắc phục — Lessons Audit)

1. **Rà soát tuân thủ Global Lessons (`INDEX.md`, `L096`, `L097`, `L116`, `L118`):**
   - **Đã áp dụng tốt:** Boot S0 3 tầng tiết kiệm token (`INDEX.md` → `04_pipeline_cdc_and_kafka.summary.md` → trích đúng `L096`, `L097`, `L116`, `L118`); kiểm tra `.agent-project.json` của cả 3 repo trước khi viết Code Demo nên phát hiện sớm `recon_heal_fetch.go` nằm trong `forbidden_ifelse_files` và tách `recon_heal_mongo.go` ngay từ bản đề xuất; không sửa bất kỳ dòng source code nào ở chế độ Propose-Only.
   - **Điểm cần rút kinh nghiệm trong phiên:**
     - Ở lần chạy `DG12` đầu tiên (`06_laya_summary_dg1_20261126T165207.json`), `CTRL-FALSE-1` chọn câu phủ định trên map `DefaultJobTimeouts` có chứa token trùng lặp (`30 * time.Minute` và `recon.heal`), khiến bộ phân loại local không tách bạch được và trả `UNVALIDATED`. Đã khắc phục ngay bằng control tương phản tường minh (`Status: "success"` / `c.Status(202)` vs `Status: "failed"` / `c.Status(500)`), đưa `DG12` đạt cổng kiểm định Laya (`06_laya_summary_dg1_20261126T165304.json`).
     - Hook `H4c` đã phát hiện kịp thời sự sai lệch fingerprint khi `centralized-data-service` có thay đổi song song từ phiên làm việc khác (`dlq_helper.go`), giúp loại bỏ việc trích dẫn biên lai unit test lỗi thời và ghi nhận trung thực hiện trạng workspace.

---

## 6. Decision Gate `/laya_router` DG3 Final Verdict

- **DG0 (`06_laya_summary_dg0_20261126T164637.json`):** Đạt kiểm định Laya (7 claims `ACCEPT`, `trusted_rounds: ["r2", "r3"]`).
- **DG1 + DG2 (`06_laya_summary_dg1_20261126T165304.json`, `06_laya_summary_dg2_20261126T165304.json`):** Đạt kiểm định Laya (11 claims `ACCEPT`, `trusted_rounds: ["r1", "r3"]`).
- **DG3 (`06_laya_summary_dg3_20261126T165934.json`):** Đạt kiểm định Laya (5 claims `ACCEPT`, `trusted_rounds: ["r1", "r3"]`, 3 controls hiệu chuẩn `CTRL-TRUE-1` / `CTRL-FALSE-1` / `CTRL-FALSE-2` chuẩn xác).
- **Hành động tiếp theo:** Trình bày báo cáo nguyên nhân gốc + Code Demo trên khung chat và **DỪNG CHỜ User `APPROVE`** trước khi chuyển sang S4 thực thi.
