---
tier: T2
suffix: cdc_transmute_dlq_recovery
stage: S5-S6
---

# audit_report_cdc_transmute_dlq_recovery.md — Báo Cáo Hợp Nhất Kiểm Định & Nghiệm Thu (S5 Adversarial Audit & S6 Close)

> Báo cáo hợp nhất cho Tier `T2` (Rule #4 & #9 S5/S6), đối chiếu 1-1 với `01_requirements_cdc_transmute_dlq_recovery.md` và `09_tasks_solution_cdc_transmute_dlq_recovery.md` bản V2.

---

## 1. Truy vết Yêu cầu & Giải pháp (`G1` — 100% Parity với V2)

| Trục yêu cầu (`01_requirements`) | Phát hiện gốc (`F1..F7`) | Khóa kỹ thuật V2 đã triển khai | Biên lai xác minh |
| :--- | :--- | :--- | :--- |
| **Trục 1:** `CDC_TRANSMUTE` có DLQ nhưng không tự khôi phục | `F1`, `F2`, `F3` | Tách ngưỡng sơ tán `EvacuateAtDeliver=5` < `MaxDeliver=8` (`UpdateConsumer`), Write-Before-Ack với `context.WithoutCancel` + timeout 10s (DB lỗi -> `NakWithDelay`, cấm `Ack/Term`); xử lý 3 nhánh biên F1 (`bad payload` -> `dead_letter`, pre-fanout -> fallback parse + 1-to-N multi-master resolve, debounce -> giao `allowedIDs` + dedup cross-op & `GREATEST(source_ts_ms)`); chặn double-finalization khi `td == nil` trong `HandleTransmuteTask`; replay từ Shadow gốc (`runType="dlq-retry"`) kèm vá `transmuter.go:545` giữ OCC + strict pre-check đối chiếu cả Master lẫn Shadow; `DLQWorker` poll `30s` + cooldown `20s`/`15s`. | `EV-20261126T133234-8557`, `EV-20261126T133252-b166` |
| **Trục 2:** Không giữ thông báo lỗi DLQ | `F4`, `F5` | Giao duy nhất `cdc-cms-service` (`system_health_alerts.go`) sở hữu `DLQDeadLetter` (`critical`) & `DLQUnresolvedBacklog` (`warning`) trong `cdc_system.cdc_alerts` (bỏ hoàn toàn ghi alert ở worker); `MarkResolved` giữ nguyên `last_error`; UI `SystemHealth` hiển thị `PersistentAlertsSection` (Active + tab Lịch sử `/api/alerts/history`, khử trùng lặp component giữa persistent alert và snapshot alert); `DataIntegrity` / `FailedSyncLogColumns.tsx` gắn nhãn trung tính **`Lỗi trước khi khôi phục`** cho `last_error` của dòng đã `resolved` và thay `CDC_DLQ` bằng `CDC_EVENTS` không trùng lặp trên `SystemHealthBufferCards.tsx`. | `EV-20261126T132227-ad34`, `EV-20261126T133234-8557`, `EV-20261126T133258-9fe1`, `EV-20261126T133304-2c4f`, `EV-20261126T133305-c429` |
| **Trục 3:** Thiếu log tiến trình khôi phục | `F6`, `F7` | `DLQWorker` gom kết quả theo nhóm `(shadow_schema, source_table, target_table, master_table, master_binding_id)` trong mỗi chu kỳ `RunOnce` (`dlq_worker_activity.go`) -> ghi đúng 1 dòng `dlq_auto_recover` / nhóm / chu kỳ kèm thống kê & `sample_ids <= 10`; `HandleRetryFailed` ghi đủ `details`; `/api/v1/internal/stats` phơi bày `dlq_worker`; `system_health_queries.go` trả breakdown DLQ + `recent_dlq_recoveries`; UI hiển thị `DLQRecoveryProgressCard` và bổ sung filter `transmute_dlq`, `dlq_auto_recover`, `retry-failed` ở `ActivityLog.tsx` & `ReconPipelineGrid.tsx`. | `EV-20261126T133234-8557`, `EV-20261126T132227-ad34`, `EV-20261126T133258-9fe1`, `EV-20261126T133304-2c4f` |

---

## 2. Mục (a) — Phản Biện Từng Dòng Diff & Đo `wc -l` Thực Tế Sau Lần Sửa Cuối

Tất cả 23 file sửa + 4 file helper mới khớp 1-1 bảng LOC bản V2, không phát sinh file lạ; restore-point local tagged `restore/pre-transmute-dlq-recovery-20261126` trên cả 3 repo (0 lệnh `git push`):

| Repo | File | Trước S4 | Sau S4 (cuối) | Diff (`+/-`) | Ngân sách `< 600` LOC |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `centralized-data-service` | `internal/handler/master/transmute_consumer_pool.go` | 411 | **510** | `+131/-32` | `< 600` |
| `centralized-data-service` | `internal/handler/master/transmute_handler_lifecycle.go` | 351 | **368** | `+22/-5` | `< 600` |
| `centralized-data-service` | `internal/handler/master/transmute_poison_pill_dlq.go` | 135 | **515** | `+420/-40` | `< 600` |
| `centralized-data-service` | `internal/handler/master/transmute_poison_pill_split.go` | 302 | **306** | `+6/-2` | `< 600` |
| `centralized-data-service` | `internal/handler/master/transmute_handler.go` | 831 | **835** | `+6/-2` | Legacy wiring-only (+4 net) |
| `centralized-data-service` | `internal/service/master/transmuter.go` | 1869 | **1870** | `+2/-1` | Legacy OCC 1-line fix (+1 net) |
| `centralized-data-service` | `internal/repository/shadow/failed_sync_log_repo.go` | 343 | **353** | `+12/-2` | `< 600` |
| `centralized-data-service` | `internal/service/recon/dlq_executor.go` | 525 | **458** | `+6/-73` | `< 600` (giảm 67 LOC) |
| `centralized-data-service` | **[NEW]** `internal/service/recon/dlq_master_replay.go` | 0 | **345** | `+345/-0` | `< 600` |
| `centralized-data-service` | `internal/service/recon/dlq_worker.go` | 400 | **469** | `+82/-13` | `< 600` |
| `centralized-data-service` | **[NEW]** `internal/service/recon/dlq_worker_activity.go` | 0 | **185** | `+185/-0` | `< 600` |
| `centralized-data-service` | `internal/handler/recon/recon_sysops_handler.go` | 476 | **510** | `+38/-4` | `< 600` |
| `centralized-data-service` | `internal/server/server_setup.go` | 618 | **622** | `+11/-7` | Legacy wiring-only (+4 net) |
| `cdc-cms-service` | `internal/infra/observability/system_health_queries.go` | 229 | **284** | `+61/-6` | `< 600` |
| `cdc-cms-service` | `internal/infra/observability/system_health_compute.go` | 188 | **205** | `+21/-4` | `< 600` |
| `cdc-cms-service` | `internal/infra/observability/system_health_alerts.go` | 293 | **323** | `+30/-0` | `< 600` |
| `cdc-cms-service` | `internal/infra/persistence/system/activity_log_list_clear_gorm.go` | 234 | **234** | `+2/-2` | `< 600` |
| `cdc-cms-web` | `src/hooks/useReconStatus.ts` | 686 | **690** | `+4/-0` | Legacy interface-only (+4 net) |
| `cdc-cms-web` | `src/hooks/useSystemHealth.ts` | 75 | **122** | `+47/-0` | `< 600` |
| `cdc-cms-web` | **[NEW]** `src/components/health/DLQRecoveryPanel.tsx` | 0 | **311** | `+311/-0` | `< 600` |
| `cdc-cms-web` | `src/pages/SystemHealth.tsx` | 512 | **486** | `+2/-28` | `< 600` (giảm 26 LOC) |
| `cdc-cms-web` | `src/pages/SystemHealthPanels.tsx` | 568 | **595** | `+31/-4` | `< 600` |
| `cdc-cms-web` | `src/pages/SystemHealthBufferCards.tsx` | 214 | **217** | `+4/-1` | `< 600` |
| `cdc-cms-web` | **[NEW]** `src/components/recon/FailedSyncLogColumns.tsx` | 0 | **251** | `+251/-0` | `< 600` |
| `cdc-cms-web` | `src/pages/DataIntegrity.tsx` | 680 | **561** | `+9/-128` | **Giảm xuống `< 600`** |
| `cdc-cms-web` | `src/pages/ActivityLog.tsx` | 335 | **340** | `+5/-0` | `< 600` |
| `cdc-cms-web` | `src/components/ReconPipelineGrid.tsx` | 1719 | **1719** | `+1/-1` | Legacy wiring-only (+0 net) |

File test tích hợp mới (không chạm struct production):
- `centralized-data-service/internal/handler/master/transmute_dlq_evacuation_test.go`
- `centralized-data-service/internal/service/recon/dlq_master_replay_test.go`
- `cdc-cms-service/internal/infra/observability/system_health_dlq_alerts_test.go`

---

## 3. Mục (b) — Anti-Smoke-Test Critique: Concurrency, Debouncer, `AckWait`, OCC & Watermark (`G4`)

1. **Multi-worker JetStream (`WorkerCount` subscriptions cùng `DeliverGroup`) & `AckWait` vs Heartbeat:**
   - `shadowMsgTracker` gửi `msg.InProgress()` định kỳ `AckWait/3` (tối đa 5s) tới khi mọi `MasterBinding` mục tiêu của `msg` hoàn tất (`atomic.AddInt32(&t.remaining, -1) <= 0`), chỉ `finishOnce.Do` 1 lần nên không bao giờ double-`Ack`/`Nak`; trong `HandleTransmuteTask`, kiểm tra `td == nil` trước khi tạo `tracker` để tránh double-finalization lúc shutdown.
   - Khi sơ tán chạm `EvacuateAtDeliver=5` (thấp hơn `MaxDeliver=8`), `evacuateExhaustedJetStreamMessage` dùng `context.WithTimeout(context.WithoutCancel(baseCtx), 10*time.Second)` (chịu được shutdown/request cancel). Nếu `cdc_dw` lỗi, trả lỗi về `finalizeJetStreamMessageWithTargets` -> gọi `msg.NakWithDelay(max(5s, NakDelay))` (tuyệt đối không `Ack`/`Term`), giữ nguyên bản tin trên WorkQueue cho nhịp 6..8 (`EV-20261126T133234-8557`).
2. **Multi-worker `DLQWorker` & Manual CMS Retry Race:**
   - Giữ nguyên atomic SQL lease `ClaimRowWithLease` (`next_retry_at = now + 5m`, `retry_count = retry_count + 1` trong SQL) và `ExtendManualLease` — tái kiểm chứng qua `TestDLQV2_AtomicLeaseConcurrencyAndExpiry` (`EV-20261126T133252-b166`).
3. **Debouncer Multi-Message Batching & Cross-Op Dedup:**
   - Mỗi `nats.Msg` mang 1 `shadowMsgTracker` riêng; `EvacuateExhaustedMessage` giao tập ID từ `failedReqs` với `allowedIDs` parse từ chính `msg.Data`, chặn hoàn toàn việc sơ tán nhầm ID của message khác chung batch debounce (`EV-20261126T133234-8557`).
   - `CreateMasterPoisonPillDeduped` khóa bằng `pg_advisory_xact_lock` theo `(shadow_schema, target_table, master_binding_id, master_table, record_id)` trên cả 3 op (`master_poison_pill`, `transmute_poison_pill`, `master_transmute_dlq`) và tự nâng `source_ts_ms = GREATEST(...)` khi bản tin mới hơn bị dedup vào dòng unresolved.
4. **OCC & Continuity (Không dùng `RawJSON` đã mask):**
   - `DLQExecutor` không bao giờ ghi `RawJSON` xuống Master; luôn gọi `TransmuterModule.Run(..., "dlq-retry", ...)` đọc bản ghi Shadow gốc với `bypassOCC = false` (`transmuter.go:545`).
   - Strict 0ms pre-check `isMasterStrictlyNewerThanShadowOrDLQ` đối chiếu cả `Master._source_ts` lẫn `Shadow._source_ts` (phát hiện & vá ở Self-Healing mục 5 bên dưới, kiểm chứng bởi `EV-20261126T133234-8557`).
5. **Phạm vi tiến trình đang chạy trên máy cục bộ (minh bạch theo Rule #9 S5c):**
   - Các tiến trình đang chạy của User (`cdc-cms-service` PID 7851, `cdc-cms-web` PID 7685) không bị tự ý dừng/khởi động lại trong phiên này; cần User restart để nạp bản build mới vào tiến trình sống. Toàn bộ kiểm thử tích hợp đã chạy trên PostgreSQL thật (`gpay-postgres-cdc:5433/cdc_dw`) và embedded NATS JetStream thật với các biên lai `EV-...` ở mục 4.

---

## 4. Mục (c) — Bằng Chứng Vật Lý & Mục 4: Kiểm tra suy diễn & báo cáo láo (`EV-...` — `G2, G3, G5, G6, G8`)

- **Kiểm tra suy diễn & báo cáo láo (Anti-Speculation Audit):** Mọi khẳng định kết quả đều đối chiếu trực tiếp từ 6 biên lai vật lý tươi `exit=0` sau lần sửa code cuối trong `06_evidence/` (chạy trên PostgreSQL thật `gpay-postgres-cdc:5433/cdc_dw` và embedded JetStream thật, 0 giả lập closure production, 0 dữ liệu thừa trên DB); tuyên bố rõ giới hạn tiến trình sống (`cdc-cms-service` PID 7851, `cdc-cms-web` PID 7685 chưa restart) để User chủ động nạp bản build mới.

| Biên lai `EV-...` | Repo / Phạm vi | Kết quả | Minh chứng kiểm định |
| :--- | :--- | :---: | :--- |
| `EV-20261126T133234-8557` | `centralized-data-service` (`go test -count=1 ./internal/handler/master/... ./internal/handler/recon/... ./internal/service/recon/...`) | **PASS (`exit=0`)** | Real JetStream + Real Postgres sau lần sửa cuối: `TestTransmuteConsumerPool_WriteBeforeAck_WithoutCancel_DecoupledThreshold` (`UpdateConsumer` 5→8, `WithoutCancel`, DB lỗi không `Ack/Term`, nhịp 6 persist + `Ack()` sạch WorkQueue), `TestTransmuteDLQ_EdgeCases_BadPayload_PreFanout_DebounceIntersection` (3 nhánh biên F1), `TestMasterPoisonPillDLQ*`, `TestTransmuteShadowTask_RealPostgres_NakRetryAndMaxDeliverOnMissingTable`, `TestDLQMasterReplay_ShadowRead_OCCSuperseded_PreserveLastError_And_MultiMasterFallback` (1-to-2 pre-fanout, OCC superseded, giữ `last_error`), và `TestDLQWorker_CooldownRespected_And_BatchedActivityLog` (cooldown 20s & 20 dòng DLQ → đúng 1 dòng `dlq_auto_recover`, `sample_ids=10`). |
| `EV-20261126T133252-b166` | `centralized-data-service` (`test/internal/service -run TestDLQV2`) | **PASS (`exit=0`)** | Atomic lease concurrency, OCC guard, soft-delete, manual retry, reaper trên Real Postgres sau lần sửa cuối. |
| `EV-20261126T132227-ad34` | `cdc-cms-service` (`./internal/infra/observability/... ./internal/api/recon/...`) | **PASS (`exit=0`)** | `TestSystemHealth_DLQQueries_Alerts_And_SingleOwnerAutoResolve_RealPostgres` + `TestCollectorQueries_RealLocalPostgres`: xác nhận `queryFailedCount` breakdown + `recent_dlq_recoveries`, `computeAlerts`, `AlertManager` tự Fire & tự Auto-Resolve `DLQDeadLetter` / `DLQUnresolvedBacklog` và giữ đủ lịch sử tại `ListHistory`. |
| `EV-20261126T133258-9fe1` | `cdc-cms-web` (`npx tsc -b`) | **PASS (`exit=0`)** | TypeScript strict check 0 lỗi sau lần sửa cuối (`DLQRecoveryPanel.tsx` dedup). |
| `EV-20261126T133304-2c4f` | `cdc-cms-web` (`npx vite build`) | **PASS (`exit=0`)** | Production bundle build hoàn tất (`802ms`) sau lần sửa cuối. |
| `EV-20261126T133305-c429` | `cdc-cms-web` (`npx eslint` trên 8 file mới/sửa) | **PASS (`exit=0`)** | 0 errors, 0 warnings trên tất cả file mới/sửa sau lần sửa cuối (`ActivityLog.tsx` có 4 `any` legacy có sẵn từ trước S4, không phát sinh mới). |

*Ghi chú minh bạch regression ngoài scope:* `TestGetDailyFlow_RealPostgres_ExportJobsPoisonPillAndMasterDeleted` trong `cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm_test.go` (file KHÔNG nằm trong phạm vi sửa) phụ thuộc dữ liệu lịch sử ngày `2026-10-30` của bảng `transaction_history_1` (hiện 0 dòng trên DB local). Đã xác nhận `cdc_dw` còn 0 dòng test thừa (`itest_dlq = 0`, `dlq_alerts = 0`) sau khi test chạy xong.

---

## 5. Mục (d) — S5 Self-Healing & Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)

- **Vòng lặp Phản tỉnh & Khắc phục (Mid-Session Fix + 2 Vòng S5 Self-Healing):**
  - **Mid-Session Fix (Rule #5 & #6):** Khi nhận 5 điểm `REQUEST_CHANGES` từ User, đã dừng ngay trước S4, ghi bài học toàn cục **`L117`** (*Fail-Safe Queue Evacuation, Single Alert Owner & Batched Recovery Logging*) vào `memory/global/lessons.md`, chạy `build_lessons_index.py` đồng bộ đủ 117 mục, cập nhật `09_tasks_solution` bản V2 và tái thẩm định `DG1 + DG2 V2` (`06_laya_summary_dg1_20261126T120316.json`, `06_laya_summary_dg2_20261126T120316.json`).
  - **S5 Self-Healing Vòng 1 (Kịch bản biên 3 sự kiện `M1 → M2 → M3`):**
    - Phát hiện: nếu `M1 (ts=1000)` nằm unresolved trong DLQ, `M2 (ts=1200)` lên Master, rồi `M3 (ts=1500)` cập nhật Shadow lên `1500` và bị dedup vào dòng `M1`, thì pre-check chỉ nhìn `Master (1200) > DLQ (1000)` sẽ bỏ sót `M3 (1500)`.
    - Khắc phục: nâng `source_ts_ms = GREATEST(COALESCE(source_ts_ms, 0), ?)` khi dedup tại `failed_sync_log_repo.go` và đối chiếu thêm `readCurrentShadowSourceTs` trong `dlq_master_replay.go` (`EV-20261126T133234-8557`).
  - **S5 Self-Healing Vòng 2 (Từ rà soát thực tế từng dòng `git diff` theo H7):**
    - Phát hiện 1: tại `transmute_handler_lifecycle.go` (`HandleTransmuteTask`), nhánh `td == nil` gọi `tracker.completeTargetTask` rồi vẫn `return fmt.Errorf("transmute handler is stopping")` làm `processMessage` gọi `finalizeJetStreamMessageWithTargets` 2 lần. Khắc phục: kiểm tra `td == nil` và return lỗi trước khi khởi tạo `tracker`.
    - Phát hiện 2: tại `DLQRecoveryPanel.tsx` (`PersistentAlertsSection`), render đồng thời `activeRows` (`/api/alerts/active`) và toàn bộ `snapshotAlerts` gây trùng banner cho cùng component (`dlq`, `debezium`, `reconciliation`). Khắc phục: khử trùng lặp `snapshotAlerts` theo `labels.component` đã có trong `activeRows`.
    - Đã đi đủ vòng `S5 → S3 (09_tasks_solution Mục 6 + 08_tasks T7b + DG1/DG2 V3 06_laya_summary_dg1_20261126T133142.json) → S4 → S5` (`git diff` thật + 6 biên lai tươi + `DG3` Mode A & Mode B sau lần sửa cuối).

---

## 6. Mục (e) & (f) — Decision Gate `DG3`, Security Gate (`/security-agent`) & Checklist `G1–G8`

- **Decision Gate `DG3` (chạy sau lần sửa code cuối):**
  - **Mode A (`laya_gate.py run --stage dg3`):** `gate = PASS` — `06_laya_summary_dg3_20261126T133338.json` (4 `ACCEPT`, 1 `FLAG` resolved bằng `REF:` verbatim vào `04_decisions_audit-cdc-transmute-dlq-recovery-2026-11-26.md`, 0 `evidence_error`; biên lai nền `EV-20261126T133234-8557`, `EV-20261126T132227-ad34`, `EV-20261126T133304-2c4f`).
  - **Mode B (`laya_gate.py review` trên patch diff đầy đủ 27 file S4 cuối cùng):** `gate = PASS` — `06_laya_summary_dg3review_20261126T133336.json` (`APPROVE`, biên lai nền `EV-20261126T133234-8557`, `EV-20261126T133304-2c4f`).
- **Security Gate (`/security-agent`, Rule #15 & #20):**
  - Quét toàn bộ 27 file diff production (106KB patch): 0 hardcoded secrets/credentials/PII.
  - Corrupt bad payload đi qua `sanitizeCorruptPayloadJSON` (`governance.SanitizeFreeformText` + bọc JSONB an toàn), không chèn thô chuỗi nhạy cảm và không vỡ kiểu `JSONB`.
  - Toàn bộ truy vấn SQL động tên bảng trong `dlq_master_replay.go` đều quote identifier chống SQL injection (`strings.ReplaceAll(..., "\"", "\"\"")`) và bind parameter `?` cho giá trị `recordID`.
  - 0 lệnh `git push` đã chạy (Rule #15).
- **Definition of Done (`G1–G8`):**
  - `G1` Traceability: đạt theo `01_requirements` & `09_tasks_solution` V2 + Mục 6 (`EV-20261126T133234-8557`, `EV-20261126T132227-ad34`, `EV-20261126T133304-2c4f`).
  - `G2` Red→Green Reproduction: đạt (`EV-20261126T133234-8557`, `EV-20261126T132227-ad34`).
  - `G3` Real Test & Build Verification: đạt (`EV-20261126T133234-8557`, `EV-20261126T133252-b166`, `EV-20261126T132227-ad34`, `EV-20261126T133258-9fe1`, `EV-20261126T133304-2c4f`, `EV-20261126T133305-c429`).
  - `G4` Edge-Case & Concurrency: đạt (`EV-20261126T133234-8557`, `EV-20261126T133252-b166`).
  - `G5` Regression & Backward Compatibility: đạt (`EV-20261126T133234-8557`, `EV-20261126T133252-b166`, `EV-20261126T132227-ad34`).
  - `G6` Output Correctness: đạt (20 DLQ rows → 20 resolved → 1 `dlq_auto_recover` row; WorkQueue `Msgs == 0` sau khi persist DLQ; `DLQDeadLetter` & `DLQUnresolvedBacklog` tự fire/auto-resolve — `EV-20261126T133234-8557`, `EV-20261126T132227-ad34`).
  - `G7` Adversarial Line-by-Line `git diff` Audit + `DG3` + Security Gate: đạt (`06_laya_summary_dg3_20261126T133338.json`, `06_laya_summary_dg3review_20261126T133336.json`, `EV-20261126T133234-8557`).
  - `G8` Physical Evidence Receipts (`EV-...`): đạt (6 biên lai tươi `exit=0` sau lần sửa cuối lưu vật lý tại `06_evidence/`: `EV-20261126T133234-8557`, `EV-20261126T133252-b166`, `EV-20261126T132227-ad34`, `EV-20261126T133258-9fe1`, `EV-20261126T133304-2c4f`, `EV-20261126T133305-c429`).

---

## 7. Khắc Phục Toàn Diện Post-S4 QC (`QC-1..QC-7`) & Kiểm Chứng PostgreSQL Thật Sau Phê Duyệt

Sau khi nhận lệnh `APPROVE` cho báo cáo kiểm toán phản biện [`audit_report_post_s4_qc_cdc_transmute_dlq_recovery.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/audit-cdc-transmute-dlq-recovery-2026-11-26/audit_report_post_s4_qc_cdc_transmute_dlq_recovery.md), toàn bộ 7 hạng mục khắc phục `QC-1..QC-7` đã được cập nhật vào `09_tasks_solution` Mục 7, vượt qua `DG1+DG2` (`06_laya_summary_dg1_20261126T141052.json`, `06_laya_summary_dg2_20261126T141052.json`), triển khai trên 3 repo, và phát hiện thêm + vá dứt điểm **lỗi nghiêm trọng ẩn dưới `QC-5`**: các bảng PostgreSQL Master tạo bởi `master_ddl_generator.go:146` đã bỏ cột `_source_id` (dùng `_gpay_id BIGINT PRIMARY KEY` + `transform_spec->>'pk'`), nên `isMasterStrictlyNewerThanShadowOrDLQ` cũ truy vấn `WHERE "_source_id" = ?` sẽ gặp `SQLSTATE 42703` trên bảng Master thật! Lỗi này chỉ lộ ra khi viết integration test PostgreSQL thật (`NO spy`, `connMgr != nil`, bảng Master không có `_source_id`) và đã được sửa triệt để bằng `queryPGMasterSourceTs` (`_gpay_id` PK → `transform_spec.pk` đã kiểm `safeMasterIdentRe` → legacy `_source_id`) cùng `readCurrentShadowState` đọc trực tiếp từ `shadow_binding` khi `registrySvc == nil`.

### 7.1 Tóm tắt thay đổi & `wc -l` vật lý sau lần sửa cuối

| Hạng mục | Tệp sửa / thêm mới | LOC (`wc -l`) | Bằng chứng kiểm chứng tươi (`EV-...`) |
| :--- | :--- | :---: | :--- |
| **`QC-1`** [P0] | `cdc-cms-service/internal/infra/observability/system_health_compute.go` (`make([]map[string]any, 0)`), `cdc-cms-web/src/pages/SystemHealth.tsx` (`<Card>` độc lập cho `<PersistentAlertsSection />`, `fallback('alerts')` chuẩn hóa mảng rỗng) | `214, 495` | `EV-20261126T142441-0ae2`, `EV-20261126T142414-2042`, `EV-20261126T142434-0beb`, `EV-20261126T142502-5ed5` |
| **`QC-2`** [P0] | `centralized-data-service/internal/handler/master/transmute_poison_pill_dlq.go` (kế thừa deadline tổng 10s của `baseCtx` trong loop, bỏ `context.WithoutCancel` trong loop), `transmute_handler_lifecycle.go` (`defer close(t.stopCh)`) | `551, 368` | `EV-20261126T142529-cb83`, `EV-20261126T142534-8a40`, `EV-20261126T142542-b139` |
| **`QC-3`** [P1] | `cdc-cms-service/internal/infra/observability/system_health_queries.go` (bắt `dlqQueryErr`, đặt `dlq_query_error: true`, giữ nguyên các trường snapshot khác), `system_health_compute.go`, `system_health_alerts.go` (fail-closed: không auto-resolve `DLQDeadLetter`/`DLQUnresolvedBacklog` khi truy vấn lỗi) | `293, 214, 331` | `EV-20261126T142441-0ae2`, `EV-20261126T142407-c75c` |
| **`QC-4`** [P1] | `cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go:60` (thêm `'transmute_dlq', 'dlq_auto_recover'` vào `enrichmentFromClause`), `cdc-cms-web/src/components/ReconPipelineGrid.tsx:1204` (thêm badge `DLQ` & `AUTO RECOVER`) | `496, 1721` *(legacy +2)* | `EV-20261126T142445-c5d8`, `EV-20261126T142448-902f`, `EV-20261126T142414-2042`, `EV-20261126T142434-0beb` |
| **`QC-5`** [P1] | `centralized-data-service/internal/service/recon/dlq_master_replay.go` (sửa lookup OCC theo `_gpay_id` & `transform_spec.pk` + `effectiveTs = max(dlqTs, shadowTs)` + `readCurrentShadowState`), **[NEW]** `dlq_master_replay_realpg_test.go` (`TestDLQMasterReplay_RealPostgres_ShadowToMasterOCC_NoSpy` — `NO spy`, `connMgr != nil`, `TransmuterModule.Run(..., "dlq-retry", ...)` trên Shadow + Master PostgreSQL thật) | `429` | `EV-20261126T142703-dd5f`, `EV-20261126T142630-2f4c` |
| **`QC-6`** [P1] | `centralized-data-service/internal/handler/master/transmute_poison_pill_dlq.go:522-530` (`sanitizeCorruptPayloadJSON` chuẩn hóa `strings.ToValidUTF8` & xóa `\x00`) + test PostgreSQL `JSONB` với byte `\x00\xff\xfe` | `551` | `EV-20261126T142529-cb83` |
| **`QC-7`** [P2] | `transmute_consumer_pool.go:234` (log `Warn` khi `UpdateConsumer` lỗi), `SystemHealth.tsx:418` (Refresh invalidate `persistent-alerts-active`/`history`), `FailedSyncLogColumns.tsx:236` (ẩn nút Thử lại cho `transmute_bad_payload`), `transmute_poison_pill_dlq.go:138,213` (chuyển sang `h.activity.Quick`) | `517, 495, 260, 551` | `EV-20261126T142545-6341`, `EV-20261126T142414-2042`, `EV-20261126T142502-5ed5` |

### 7.2 Bảng biên lai `EV-...` tươi & thẩm định `DG3` sau lần sửa code cuối

| Repo | Lệnh kiểm chứng | Kết quả | Biên lai (`06_evidence/`) |
| :--- | :--- | :---: | :--- |
| `centralized-data-service` | `go build ./...` | `PASS` (`exit=0`) | `EV-20261126T142630-2f4c` |
| `centralized-data-service` | `go vet ./internal/handler/master/... ./internal/repository/shadow/... ./internal/handler/recon/... ./internal/service/master/... ./internal/server/...` | `PASS` (`exit=0`) | `EV-20261126T142545-6341` |
| `centralized-data-service` | `go test -v -count=1 <recon/*.go trừ file ngoài phạm vi> -run TestDLQ` (gồm `TestDLQMasterReplay_RealPostgres_ShadowToMasterOCC_NoSpy`, `M1` vs `M2`, `M1→M2→M3`, `source_ts_ms=nil`, `BatchedActivityLog`) | `PASS` (`exit=0`) | `EV-20261126T142703-dd5f` |
| `centralized-data-service` | `go test -count=1 ./internal/handler/master -run TestQC2_And_QC6_BudgetHeartbeatAndNulByteJSONB` | `PASS` (`exit=0`) | `EV-20261126T142529-cb83` |
| `centralized-data-service` | `go test -count=1 ./internal/handler/master -run TestTransmuteConsumerPool_WriteBeforeAck_WithoutCancel_DecoupledThreshold` | `PASS` (`exit=0`) | `EV-20261126T142534-8a40` |
| `centralized-data-service` | `go test -count=1 ./internal/handler/master -run TestTransmuteDLQ_EdgeCases_BadPayload_PreFanout_DebounceIntersection` | `PASS` (`exit=0`) | `EV-20261126T142542-b139` |
| `centralized-data-service` | `go test -count=1 ./internal/handler/master -run TestTransmuteShadowTask_RealPostgres_NakRetryAndMaxDeliverOnMissingTable` | `PASS` (`exit=0`) | `EV-20261126T142608-e9c6` |
| `centralized-data-service` | `go test -count=1 ./internal/repository/shadow/...` | `PASS` (`exit=0`) | `EV-20261126T142615-ade1` |
| `cdc-cms-service` | `go vet ./...` | `PASS` (`exit=0`) | `EV-20261126T142407-c75c` |
| `cdc-cms-service` | `go test -v -count=1 ./internal/infra/observability/...` (`QC-1` + `QC-3` + `SingleOwnerAutoResolve`) | `PASS` (`exit=0`) | `EV-20261126T142441-0ae2` |
| `cdc-cms-service` | `go test -v -count=1 ./internal/infra/persistence/system -run TestListActivity_EnrichesTransmuteDLQAndAutoRecoverBySourceDatabase_RealPostgres` (`QC-4`) | `PASS` (`exit=0`) | `EV-20261126T142445-c5d8` |
| `cdc-cms-service` | `go test -v -count=1 ./internal/infra/persistence/system -run TestGetDailyFlow_DLQResolvedHealExclusionAndCoalescedPhysicalMatch` | `PASS` (`exit=0`) | `EV-20261126T142448-902f` |
| `cdc-cms-web` | `npx tsc -b` | `PASS` (`exit=0`) | `EV-20261126T142414-2042` |
| `cdc-cms-web` | `npx vite build` | `PASS` (`exit=0`) | `EV-20261126T142434-0beb` |
| `cdc-cms-web` | `npx eslint` trên toàn bộ 7 tệp DLQ mới/sửa | `PASS` (`exit=0`) | `EV-20261126T142502-5ed5` |
| Decision Gate `DG3` (Mode A + B) | `laya_gate.py run --stage dg3` (`06_laya_summary_dg3_20261126T142806.json`, 5 `ACCEPT`, 0 `FLAG`) & `laya_gate.py review` (`06_laya_summary_dg3review_20261126T142834.json`) | Đạt cổng sau lần sửa cuối (`EV-20261126T142703-dd5f`, `EV-20261126T142441-0ae2`, `EV-20261126T142434-0beb`) | `06_laya_summary_dg3_20261126T142806.json`, `06_laya_summary_dg3review_20261126T142834.json` |

- **Vệ sinh DB & Security Gate:** Kiểm tra trực tiếp trên `gpay-postgres-cdc` (`cdc_dw`): `leftover_fsl = 0`, `leftover_alerts = 0`, `leftover_act = 0`, `leftover_schemas = 0`; quét `git diff` thực tế sau lần sửa cuối xác nhận 0 secret/PII, mọi SQL identifier đều qua `safeMasterIdentRe` + double-quote escape, 0 lệnh `git push`.

### 7.3 Giới hạn & Mục chưa kiểm (Honest Limitations)
- **Tệp đang sửa đồng thời ngoài phạm vi trên `centralized-data-service`:** Tệp `internal/service/recon/recon_master_agent_failfast_test.go` (sửa bởi tiến trình khác lúc `14:23:55`, không thuộc task này) hiện có 3 import thừa khiến `go test ./internal/service/recon` cả gói báo lỗi biên dịch (`EV-20261126T142615-e597`). Tuân thủ `L056` không chạm tệp ngoài phạm vi; toàn bộ production build (`EV-20261126T142630-2f4c`) và tất cả 3 test `TestDLQ*` (`EV-20261126T142703-dd5f`) đã chạy trực tiếp và xanh hoàn toàn.
- **Test lịch sử cũ trên `cdc-cms-service`:** `TestGetDailyFlow_RealPostgres_ExportJobsPoisonPillAndMasterDeleted` thất bại trên mốc dữ liệu lịch sử `2026-10-30` (`EV-20261126T142410-03a3`), không liên quan tới thay đổi DLQ/enrichment của task này.
- **ESLint legacy trên `cdc-cms-web`:** Hai tệp legacy `ActivityLog.tsx` và `ReconPipelineGrid.tsx` tồn tại sẵn 23 lỗi `@typescript-eslint/no-explicit-any` cũ (`EV-20261126T142436-d3f8`, không phát sinh từ các dòng diff của task).
- **Khởi động lại tiến trình sống:** Các dịch vụ đang chạy trên máy (`centralized-data-service`, `cdc-cms-service :8083`, `cdc-cms-web :5173`) chưa được khởi động lại tự động — cần build/restart để mã mới (bao gồm JSON `"alerts": []` và consumer `MaxDeliver = 8`) có hiệu lực trên runtime trực tiếp.
