# Review Report — `review_datahub_wt` (3 Service Data-Hub vs `origin/develop`)

- **Workspace:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-datahub-wt-2026-11-26`
- **Ngày:** `2026-11-26` | **Agent:** Gemini 4 Neon (XHigh) + 5 Lens Sub-Agents | **Mode:** Propose-Only (0 dòng source bị sửa)
- **Rules nạp:** L1 base (4: `security`, `logic`, `design`, `contract`) | L2 pack: `fintech` | L3 profile: `memory/global/project/data-hub/review_profile.md`
- **Ghi chú nhánh `dev`:** Cả 3 repo trên remote không có nhánh `dev`, chỉ có `origin/develop`. Đã `git fetch origin develop` lúc `15:15` & kiểm tra lại lúc `15:46`: `origin/develop` chỉ tiến thêm các merge commit của nhánh `recon-heal`, **tree `origin/develop` trùng khớp 100% với `HEAD` local (`overlap = 0 file`)**. Do đó toàn bộ diff review là **working tree chưa commit + file untracked** (snapshot bằng `git commit-tree` tạm, không chạm index/branch).

| Repo | Base (`origin/develop` == `HEAD`) | Snapshot (WT + untracked) | Trạng thái lúc `15:46` | Scope file |
| :--- | :---: | :---: | :--- | :--- |
| `centralized-data-service` | `c055a7f` (`origin/develop` `1ed9651`) | `5755dfd` | Còn mới (89 file) | `scope_centralized-data-service.json` |
| `cdc-cms-service` | `0a83bce` (`origin/develop` `6ec9211`) | `b5b196e` (v2 — cập nhật thêm `107_*.sql` & `system_health_queries.go` lúc `15:40`) | Còn mới (55 file) | `scope_cdc-cms-service_v2.json` |
| `cdc-cms-web` | `7154d18` (`origin/develop` `112f912`) | `a1edecf` | Còn mới (19 file) | `scope_cdc-cms-web.json` |

---

## 0. Design Verdict Tổng Hợp (R3.0 — Template-First)

| Repo | Design Verdict | Khuôn chuẩn trên `base` | Lệch khuôn đáng chú ý |
| :--- | :---: | :--- | :--- |
| **`centralized-data-service`** | **`ON-PATTERN`** | `98cf347` (`dlq_worker.go`), `f80b03e` (`failed_sync_log_repo.go`), `e82ed6e` (master agent cache), `ab37d47` (index probe, cancel, batch size), `9d41783` (core recon), `778dbad`/`b8970a8` (directive/strategy registry) | Gộp 2 stack DLQ song song thành 1 stack + `directive_registry.go` đúng khuôn. Lệch ở 3 điểm: (1) chép cơ chế dừng heartbeat + sweep 45s của trạng thái kết thúc `CANCELLED` sang trạng thái resumable `USER_PAUSED` (sinh S1); (2) copy-paste `GetMasterAgent` ~60 dòng giữa `ReconCore` và `ChunkStreamBucketEngine` đã phân kỳ; (3) raw SQL bảng cấu hình nằm ở `service/recon` và nhồi god-file `connection_manager.go` (+455 → 794 LOC). |
| **`cdc-cms-service`** | **`ON-PATTERN`** | `cb12df7` (`RegisterSync` + `ownedAlertNames`), `af71f66`/`8065db7` (`CancelTransmute` + router + reaper), `a26218b` (`recon_dlq/104`), `818064d` (`cdc_system_model/081`) | Bám khuôn ở command bus (`revert_failed_log_claim.go`), router `RequireRole(admin)`, alert rules, migrations (`IF NOT EXISTS`). Lệch nhẹ: `Pause/Resume` tiếp tục sao khuôn `Cancel` đi thẳng handler → infra repo song song command-bus (`B-DES-01` S2); `batch_size` dùng type-assertion ẩn thay vì mở rộng `ports.MasterRepo`; god-file `master_repo_gorm.go` (646) & `recon_read_repo_gorm.go` (651). *(Lưu ý: 9 `layer_violations` của `scope.py` là false-positive do manifest xếp `infra` trong cùng `layer_order`, trái hướng Hexagonal thực tế.)* |
| **`cdc-cms-web`** | **`ON-PATTERN`** | `7154d18` (inline `TransmuteJobStatus`/`FailedSyncLogColumns`, `useSystemHealth`), `babcaf2` (`ActivityLog` operation registry) | Tách `TransmuteJobStatus.tsx` (giảm LOC `MasterRegistry.tsx`, không vi phạm `forbidden_ifelse_files`), `FailedSyncLogColumns.tsx`, `DLQRecoveryPanel.tsx` đúng khuôn. Lệch: `TransmuteSchedules.tsx` tăng từ 564 → **875 LOC** (vượt `god_file_loc=600`), nhồi logic `resolveJobMeta` và lặp predicate trạng thái 3 lần trong Page (`B-DES-06` S1). |

---

## 1. Verdict Theo Từng Repo

| Service | Verdict | S0 (BLOCK) | S1 (MUST-FIX) | S2 (SHOULD) | S3 (NIT) | Lý do quyết định |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`centralized-data-service`** | **`BLOCK`** | **1** | **7** | **10** | **2** | **1 lỗi S0 (`B-SEC-02`)**: DLQ replay coi `raw_json` Kafka là `preMasked=true`, nhưng với Debezium Mongo `after` là chuỗi JSON lồng nên `MaskJSONPayload` bỏ qua → **PII ghi thô vào Shadow + `_raw_data` + fan-out Master**. Kèm 7 lỗi S1: Verify-Before-Resolve thủng khi shutdown/Scanned=0, sai PK `$oid`/float64 `%v`, replay payload wrapper `raw_base64`/`{raw:"***"}`, manual retry thiếu lease CAS, cache key `redactURL` gộp mọi cluster, `USER_PAUSED` sweep 45s thiếu fencing, `writeDLQ` lỗi không đặt watermark barrier. |
| **`cdc-cms-service`** | **`REQUEST_CHANGES`** | **0** | **2** | **9** | **2** | **2 lỗi S1**: (1) `RequestResume` chuyển `USER_PAUSED → PENDING` không có fencing token → race 2 worker song song với cơ chế sweep 45s bên CDS; (2) 4 migration untracked (`084`, `105`, `106`, `107`) chạy lúc CMS startup là tiền đề bắt buộc cho CDS working tree nhưng chưa có ràng buộc thứ tự deploy. Kèm test real-PG trong diff đang FAIL (`EV-20261126T152501-e607`). |
| **`cdc-cms-web`** | **`REQUEST_CHANGES`** | **0** | **1** | **2** | **1** | **1 lỗi S1 (`B-DES-06`)**: `TransmuteSchedules.tsx` vượt ngưỡng god-file (564 → 875 LOC) và lặp logic trạng thái 3 lần; kèm 2 S2 (N poller 3s + N toast trùng khi nhiều schedule chung binding; SystemHealth "false-green" khi `/api/alerts/*` lỗi và fallback `unresolved_count` sang `count_1h`). `tsc -b --noEmit` PASS (`EV-20261126T151828-b078`), contract API/DTO với `cdc-cms-service` khớp. |

---

## 2. Scope (R0 từ `scope.py`)

| Chỉ số | `centralized-data-service` | `cdc-cms-service` (v2) | `cdc-cms-web` |
| :--- | :---: | :---: | :---: |
| Files changed / added / deleted | `89 / 32 / 2` | `55 / 18 / 0` | `19 / 4 / 0` |
| LOC `+ / -` | `+13,131 / -1,913` | `+4,165 / -323` | `+1,917 / -567` |
| Layers touched | `server, handler, service, repository, model` | `api, commands, queries, ports, domain, infra` | `pages, components, hooks` |
| `chokepoints_touched` | `CP-1, CP-2, CP-4, CP-5` | `none` | `CP-WEB-API` |
| `god_files` (> 600 LOC) | 12 file (nặng nhất: `transmuter.go` 1870, `recon_smoke.go` 1284, `connection_manager.go` 794 [+455]) | 2 file (`master_repo_gorm.go` 646, `recon_read_repo_gorm.go` 651) | 5 file (`TransmuteSchedules.tsx` 875 [+393], `MasterMappingFieldsPage.tsx` 1463 [+152], `MasterRegistry.tsx` 1664, `ReconPipelineGrid.tsx` 1721, `useReconStatus.ts` 690) |
| `money_path` files | `11` | `9` | `0` |
| `layer_violations` (`scope.py`) | `0` | `9` *(false-positive do cấu hình `layer_order` manifest)* | `0` |

---

## 3. Findings Chi Tiết

### PHẦN A — `centralized-data-service` (`BLOCK`: 1 S0 · 7 S1 · 10 S2 · 2 S3)

#### [S0] `B-SEC-02` — DLQ replay coi `raw_json` Kafka là `preMasked=true` → PII trong Debezium Mongo `after` (chuỗi JSON) bị ghi thô vào Shadow & Master (`VERIFIED`)
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_executor.go:333-334` (liên đới `internal/handler/shadow/dlq_helper.go:230-232`, `internal/service/governance/masking_service.go:155-171,301-337`, `internal/service/recon/dlq_executor_helpers.go:155-158`)
- **Quote:**
  ```go
  preMasked := !refetchedFromSource
  mappedCols, rawJSONStr, pgPKField, mapErr := e.mapShadowPayload(ctx, bindingID, tableName, pkField, payload, isDelete, preMasked)
  ```
- **Vì sao:** Đường ghi Kafka DLQ chạy `MaskJSONPayload(table, msg.Value)` lên nguyên envelope Debezium (`dlq_helper.go:230-232`). Với Debezium MongoDB, trường `"after"` là **chuỗi JSON** (không phải object map). `maskMapRecursive`/`maskAnyRecursive` (`masking_service.go:301-337`) chỉ đệ quy vào `map`/`slice`, không parse chuỗi JSON trong `"after"` → PII nguyên vẹn lọt vào `failed_sync_logs.raw_json`. Khi replay, `unwrapDLQPayload` giải nén chuỗi `"after"` thành map, nhưng `dlq_executor.go:333` đặt `preMasked = true` nên `mapShadowPayload` gọi `MapDataPreMasked` (`dlq_executor_helpers.go:155-156`) và bỏ qua hoàn toàn bước mask → PII ghi thô vào cột Shadow, `_raw_data` và fan-out sang Master.
- **Root cause:** Giả định `raw_json` trong DLQ luôn đã được mask đúng cấp trường — sai với envelope có payload lồng dạng JSON string.
- **Blast-radius:** Toàn bộ collection MongoDB có cấu hình masking/sensitive_fields đi qua DLQ replay (`dlq_worker.go`, `recon_sysops_handler.go`).
- **Gợi ý sửa:** Tại `writeDLQ`, unwrap/parse chuỗi JSON của `after`/`before` trước khi mask (hoặc chỉ đánh cờ đã mask cho từng trường sau khi đi qua `MaskTableData` theo `bindingID`), và tại `DLQExecutor` không bỏ qua masking chỉ dựa vào `!refetchedFromSource` (mask idempotent trên cột nhạy cảm; cần xem thêm `S3 B-SEC-01` về `aesv1:` prefix).
- **Gate:** Mode A `A-CDS-S0-1a/1b` (`06_laya_summary_dg3_20261126T154412.json` — `r1/r2/r3 = CORRECT/YES`, batch `UNVALIDATED` do calibration; đã kiểm chứng trực tiếp bằng code).

---

#### [S1] `B-LOG-18` — Master replay đánh dấu DLQ `resolved` dù `TransmuterModule.Run` không ghi gì (`Paused`/`Cancelled`/`Scanned==0`) (`VERIFIED`)
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_master_replay.go:74-101` (liên đới `internal/server/server_setup.go:310,429-432`, `internal/service/master/transmuter_lifecycle.go:152-175`)
- **Quote:**
  ```go
  res, runErr := e.transmuter.Run(ctx, tgt.MasterFQN, []string{recordID}, "", "dlq-retry", tgt.MasterBindingID)
  if runErr != nil { ... continue }
  if strings.TrimSpace(res.ActiveGate) != "" { ... continue }
  if res.TypeErrors > 0 { ... continue }
  if !(res.OccSkipped > 0 && res.Inserted == 0 && res.Updated == 0 && res.Deleted == 0) {
      allSuperseded = false
  }
  ...
  return ResolvedByDLQWorker, nil
  ```
- **Vì sao:** `executeMasterReplay` chỉ chặn `runErr`, `ActiveGate`, `TypeErrors`. Khi `TransmuterModule.Run` gặp `IsStopping()`/`Paused`/`Cancelled`/`UserPaused` hoặc không tìm thấy bản ghi Shadow (`Scanned == 0`), hàm trả `(res, nil)` với các bộ đếm = 0 → `executeMasterReplay` trả `ResolvedByDLQWorker` và worker `MarkResolved` mà không ghi bất kỳ dòng nào vào Master. Đường này reachable thực tế khi graceful shutdown vì `server_setup.go:431` gọi `transmuteHandler.SetStopping(true)` **trước** khi `ws.RegisterOnStop` gọi `dlqWorker.Stop()` (`server_setup.go:310`).
- **Root cause:** Kết quả `TransmuterModule.Run` không được xác minh đủ điều kiện ghi thành công (Verify-Before-Resolve) và thứ tự shutdown đảo ngược.
- **Blast-radius:** Mọi dòng DLQ `master_transmute_dlq`/`master_poison_pill` đang replay lúc restart/deploy CDS bị đánh `resolved` oan → mất đồng bộ Master.
- **Gợi ý sửa:** Kiểm tra `res.Paused || res.Cancelled || res.UserPaused` hoặc `res.Scanned == 0 && res.Inserted+res.Updated+res.Deleted+res.OccSkipped == 0` → trả lỗi tạm thời (không resolve; không tăng retry nếu do shutdown); đồng thời gọi `dlqWorker.Stop()` trước `transmuteHandler.SetStopping(true)`.
- **Gate:** Mode A `A-CDS-S1-1` = `ACCEPT` (`06_laya_summary_dg3_20261126T154215.json`).

---

#### [S1] `B-LOG-05` — Replay Shadow ưu tiên `r.RecordID` trích từ Kafka key bằng `%v` (không coerce `$oid`, float64 $\ge 10^6 \to$ `1.234567e+06`) → upsert sai PK (`VERIFIED`)
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_executor.go:319-331` (nguồn: `internal/handler/shadow/dlq_helper.go:177-187`)
- **Quote:**
  ```go
  pkValue := strings.TrimSpace(r.RecordID)
  if pkValue == "" {
      if v, ok := payload[pkField]; ok && v != nil {
          pkValue = fmt.Sprintf("%v", v)
      } ...
  }
  ```
- **Vì sao:** `extractDLQMetadata` (`dlq_helper.go:179-182`) unmarshal Kafka key vào `map[string]interface{}` rồi định dạng `fmt.Sprintf("%v", v)`. Với Debezium Mongo key `{"id":"{\"$oid\":\"...\"}"}`, `RecordID` giữ nguyên chuỗi `{"$oid":"..."}` thay vì hex như `coerceID` của CP-2 (`event_handler.go:621-648`); với khóa số $\ge 10^6$ (JSON float64), `%v` tạo ký hiệu khoa học `1.234567e+06`. `executeShadowReplay` ưu tiên `r.RecordID` trước payload → upsert vào bảng Shadow với `_source_id` sai lệch, sinh dòng trùng/rác và đẩy trigger sang Master.
- **Root cause:** Đường ghi DLQ không dùng chung bộ chuẩn hóa PK (`coerceID` + `json.Decoder.UseNumber()`) với chokepoint CP-2.
- **Blast-radius:** Toàn bộ bảng MongoDB ObjectID và bảng SQL có PK số lớn bị rơi vào DLQ Kafka.
- **Gợi ý sửa:** Dùng chung helper chuẩn hóa PK của CP-2 (`UseNumber()` + `coerceID`) tại cả `extractDLQMetadata` và `executeShadowReplay` (ưu tiên trích PK đã chuẩn hóa từ payload theo `pkField` rồi mới fallback `RecordID` đã coerce).
- **Gate:** Mode A `A-CDS-S1-2` (xác minh trực tiếp `dlq_executor.go:319-331` & `dlq_helper.go:177-187`).

---

#### [S1] `B-LOG-13` — Payload wrapper (`{raw_base64,...}` / `{raw:"***"}`) bị replay như business document → chèn dòng Shadow rác (`VERIFIED`)
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/dlq_timestamp_parser.go:35-45` (nguồn: `internal/handler/shadow/dlq_helper.go:217-226`, `internal/service/governance/masking_service.go:159-161`)
- **Quote:**
  ```go
  if (hasOp || hasSource) && (hasAfter || hasBefore) {
      ...
      if inner := coerceMapPayload(targetRaw); len(inner) > 0 {
          return inner, envTs, nil
      }
  }
  return outer, envTs, nil
  ```
- **Vì sao:** Khi Kafka payload là binary/Avro/UTF-8 lỗi, `extractDLQMetadata` bọc thành `{"raw_base64":..., "encoding":"base64", "note":...}` (`dlq_helper.go:218-226`); khi JSON hỏng, `MaskJSONPayload` bọc thành `{"raw":"***"}` (`masking_service.go:159-161`). `unwrapDLQPayload` không nhận diện các wrapper này mà trả nguyên `outer` map → `executeShadowReplay` lấy `pkValue = RecordID`, `srcTsMs = 0`, rồi gọi `BuildInsertIfAbsentSQLInSchema` chèn dòng rác mang `_raw_data = {"raw_base64":...}` vào Shadow và kích hoạt transmute.
- **Root cause:** Thiếu kiểm tra nhận diện wrapper phi-document trước khi replay vào Shadow.
- **Blast-radius:** Mọi message Avro/binary lỗi decode hoặc JSON lỗi đi qua DLQ auto-worker.
- **Gợi ý sửa:** Phát hiện wrapper (`raw_base64` / `raw == "***"`) ngay sau unmarshal: bắt buộc refetch từ DB nguồn nếu có PK, hoặc trả lỗi terminal (`dead_letter` / yêu cầu xử lý thủ công), tuyệt đối không upsert wrapper vào Shadow.
- **Gate:** Mode A `A-CDS-S1-3` (xác minh trực tiếp `dlq_timestamp_parser.go:35-45` & `dlq_helper.go:217-226`).

---

#### [S1] `B-LOG-10` — Manual retry & DLQ worker thiếu lease CAS / fencing: `ExtendManualLease` vô điều kiện + nuốt lỗi, `MarkRetryFailure`/`MarkResolved` có thể ghi đè dòng đã `resolved` (`VERIFIED`, gộp từ `cds-dlq` + `cds-recon`)
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/recon/recon_sysops_handler.go:166-170` & `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/repository/shadow/failed_sync_log_repo.go:165-217`
- **Quote:**
  ```go
  exec := h.resolveDLQExecutor()
  _ = exec.ExtendManualLease(ctx, *row, time.Now().UTC(), 5*time.Minute)
  execCtx, execCancel := context.WithTimeout(ctx, 4*time.Minute)
  resolvedBy, applyErr := exec.ExecuteRow(execCtx, *row)
  execCancel()
  ```
- **Vì sao:** `HandleRetryFailed` gọi `ExtendManualLease` rồi bỏ qua lỗi (`_ = ...`). Bản thân `ExtendManualLease` (`failed_sync_log_repo.go:166`) chạy `UPDATE ... SET status = 'retrying' ... WHERE id = ? AND status <> 'resolved'` (không kiểm CAS xem đang thuộc manual claim hay đang do `DLQWorker` giữ lease) → cả manual retry lẫn `DLQWorker` có thể cùng thực thi 1 bản ghi song song. Tiếp đó `MarkResolved` và `MarkRetryFailure` (`failed_sync_log_repo.go:171-217`) không kiểm tra lease/fencing token (và `MarkRetryFailure` không chặn `status <> 'resolved'`), nên nhánh chạy chậm bị lỗi có thể ghi đè bản ghi đã `resolved` ngược về `retrying`/`dead_letter`.
- **Root cause:** State machine DLQ thiếu fencing/CAS giữa đường manual retry và đường auto worker ở cả bước giành lease lẫn bước kết thúc.
- **Blast-radius:** `HandleRetryFailed` (`recon_sysops_handler.go`), `DLQWorker.processRow` (`dlq_worker.go`), mọi thao tác retry thủ công từ CMS khi worker đang chạy.
- **Gợi ý sửa:** Dùng CAS có điều kiện trên `ExtendManualLease` (trả `rowsAffected` + lỗi; nếu không giành được lease thì dừng), thêm `AND status <> 'resolved'` (và lease/version token nếu nhiều pod) vào `MarkResolved`/`MarkRetryFailure`.
- **Gate:** Mode A `A-CDS-S1-4` = `ACCEPT` (`06_laya_summary_dg3_20261126T154215.json`).

---

#### [S1] `B-LOG-01` — Cache index-probe & Mongo ObjectID-PK dùng `redactURL` làm khoá → gộp mọi cluster cùng scheme+db+table, có thể che drift thật hoặc gây COLLSCAN production (`VERIFIED`)
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/recon/recon_source_index_probe.go:80-96` (liên đới `internal/service/recon/recon_legacy.go:33-43`)
- **Quote:**
  ```go
  func sourceIndexCacheKey(entry source.TableRegistry, fieldName string) string {
      return fmt.Sprintf("idx|%s|%s|%s|%s|%s",
          strings.ToLower(strings.TrimSpace(entry.SourceType)),
          redactURL(entry.SourceURL),
          entry.SourceDB,
          entry.SourceTable,
          strings.TrimSpace(fieldName),
      )
  }
  ```
- **Vì sao:** `redactURL` (`recon_legacy.go:33-43`) cắt toàn bộ chuỗi sau `://` và thay bằng `<redacted>`, tức mọi URI MongoDB khác cluster đều ra y hệt `"mongodb://<redacted>"`. Hai source cluster khác nhau có cùng tên `SourceDB.SourceTable` (ví dụ `wallet.transactions` trên 2 shard/môi trường) sẽ đè chung 1 mục cache TTL 30 phút cho cả `idxCache` lẫn `oidPKCache`. Hệ quả: cluster A không có ObjectID PK có thể kế thừa `true` từ cluster B → Path 2 `CountObjectIDWindow` trả `0 == 0` che drift thật; hoặc ngược lại kế thừa `true` trên field không có index → kích hoạt COLLSCAN trên DB nguồn production.
- **Root cause:** Dùng hàm redact dành cho logging (vốn xoá sạch host/port) làm khoá định danh cache.
- **Blast-radius:** `HasSourceFieldIndexCached`, `HasMongoObjectIDPKCached`, `adjustSourceCountAtFreezeCutoff`, `ReconSmoke` trên triển khai đa cluster.
- **Gợi ý sửa:** Đưa định danh kết nối chuẩn (`entry.SourceConnKey` hoặc `url.Parse` lấy `scheme://host:port` / SHA-256 của `SourceURL` đã bỏ userinfo) vào khoá cache thay vì `redactURL`.
- **Gate:** Mode A `A-CDS-S1-5a/5b` (đã xác minh `recon_source_index_probe.go:80-96` + `recon_legacy.go:33-43`; unit test recon PASS `EV-20261126T152247-b17f`).

---

#### [S1] `B-LOG-01` (Pause/Resume) — `USER_PAUSED` dừng heartbeat ngay khi `pause_requested=true` + sweep 45s không có fencing → Resume có thể chạy 2 runner song song và runner cũ ghi đè `USER_PAUSED` (`VERIFIED` chuỗi code / `HYPOTHESIS` tái hiện runtime)
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/repository/transmute_job_repo.go:366-401` (liên đới `transmute_job_repo.go:263-278`, `internal/service/master/transmuter_lifecycle.go:152-164`, và `cdc-cms-service/internal/infra/persistence/transmute_job_repo.go:373-384`)
- **Quote:**
  ```go
  // TouchHeartbeat (371):
  `UPDATE cdc_system.transmute_jobs SET updated_at = NOW() WHERE job_id = ? AND cancel_requested = false AND pause_requested = false AND status IN ('PENDING', 'RUNNING')`
  // ClaimRecoverableJobs (392-401):
  UPDATE cdc_system.transmute_jobs
     SET status = 'USER_PAUSED', paused_at = COALESCE(paused_at, NOW()), updated_at = NOW()
   WHERE pause_requested = true AND cancel_requested = false
     AND status IN ('PENDING', 'RUNNING', 'PAUSED') AND updated_at < NOW() - INTERVAL '45 seconds'
  ```
- **Vì sao:** Diff sao chép cơ chế dừng heartbeat + sweep 45s của `CANCELLED` (trạng thái terminal) sang `USER_PAUSED` (trạng thái resumable). Khi user bấm Pause, `TouchHeartbeat` ngừng gia hạn ngay lập tức. Nếu chunk đang chạy mất >45s, `ClaimRecoverableJobs` đổi trạng thái job sang `USER_PAUSED` khi worker #1 vẫn đang ghi. Nếu user bấm Resume lúc này, CMS `RequestResume` chuyển job sang `PENDING` và dispatch runner #2 chạy song song với runner #1. Khi runner #1 kết thúc chunk cũ, cờ cục bộ `pauseSignal` (`atomic.Bool`) vẫn là `true` → `checkInterrupt` gọi `UpdateStatus(ctx, jobID, "USER_PAUSED", ...)` — mà `UpdateStatus` (`transmute_job_repo.go:263-278`) chỉ kiểm `status NOT IN ('CANCELLED','COMPLETED','FAILED')` nên **ghi đè `status = 'USER_PAUSED'` và `pause_requested = true`** lên chính job vừa được resume, làm lệch/lùi cursor.
- **Root cause:** Thiếu phân biệt trạng thái "worker đang dừng" vs "đã dừng hẳn", và thiếu fencing token (`run_epoch` / `worker_id`) cho mỗi lượt chạy resumable.
- **Blast-radius:** Mọi job transmute có chunk chậm (>45s) trên ClickHouse/PG/MySQL khi người dùng Pause rồi Resume.
- **Gợi ý sửa:** Giữ `TouchHeartbeat` chạy khi `pause_requested = true` chừng nào worker còn sống (để sweep 45s chỉ cứu worker thật sự chết), hoặc bổ sung cột `run_epoch`/`lease_owner` tăng ở `RequestResume` và bắt buộc `WHERE run_epoch = ?` trong `UpdateStatus`.
- **Gate:** Mode A `A-CDS-S1-6` = `ACCEPT` (`06_laya_summary_dg3_20261126T154215.json`).

---

#### [S1] `B-LOG-12` — `writeDLQ` thất bại chỉ `continue`, nhưng message lỗi chưa nằm trong `StatefulWatermarkTracker` → offset commit của message sau vượt qua gây mất sự kiện (`VERIFIED`, gốc pre-existing nhưng rủi ro tăng mạnh bởi DLQ v2)
- **REF:** `/Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/handler/shadow/kafka_consumer.go:521-547`
- **Quote:**
  ```go
  if procErr != nil {
      if dlqErr := kc.writeDLQ(ctx, msg, procErr); dlqErr != nil {
          ...
          observability.Ctx(spanCtx, kc.logger).Error(fmt.Sprintf("kafka DLQ write failed skipping offset commit ..."))
          continue
      }
  ```
- **Vì sao:** Dù comment nói "skipping offset commit", việc commit Kafka được thực hiện qua `BatchBuffer` theo `StatefulWatermarkTracker`, vốn chỉ theo dõi các `UpsertRecord` đã được stage. Message lỗi ở `processMessage` chưa bao giờ tạo barrier trong watermark tracker; khi `writeDLQ` lỗi và vòng lặp `continue`, message thành công kế tiếp trên cùng partition sẽ đẩy watermark tiến lên và commit offset vượt qua message lỗi → mất sự kiện vĩnh viễn. Hunk `kafka_consumer.go:521-547` có sẵn từ base, nhưng diff DLQ v2 mở rộng `writeDLQ` (`dlq_helper.go`) ghi 5 cột mới (phụ thuộc migration 105) và ghi N dòng/message nên tăng mạnh xác suất `writeDLQ` fail.
- **Root cause:** Message lỗi trước bước staging nằm ngoài `StatefulWatermarkTracker`.
- **Blast-radius:** Toàn bộ luồng Kafka → Shadow khi Postgres control gặp lỗi hoặc deploy lệch pha migration 105.
- **Gợi ý sửa:** Đăng ký offset thất bại vào `StatefulWatermarkTracker` dạng barrier (`StatusFailed`) chặn commit, hoặc pause/seek lại partition khi `writeDLQ` thất bại.
- **Gate:** Mode A `A-CDS-S1-7` = `ACCEPT` (`06_laya_summary_dg3_20261126T154215.json`).

---

#### Các Finding `[S2]` & `[S3]` của `centralized-data-service` (10 S2 · 2 S3)

| Sev | Rule | Trạng thái | Tóm tắt & REF | Gợi ý sửa |
| :---: | :--- | :---: | :--- | :--- |
| **S2** | `B-CON-10` | `VERIFIED` | **Ràng buộc thứ tự deploy chéo repo (gộp `cds-dlq` + `cds-master`):** Model/query CDS đọc & ghi cứng 5 cột DLQ v2 + `operation` mới (`master_poison_pill`, `master_transmute_dlq`) + `pause_requested` + `transmute_batch_size`, phụ thuộc migrations `084`/`105`/`106` bên `cdc-cms-service` chưa commit — `internal/model/shadow/failed_sync_log.go:11-25`, `internal/service/master/transmuter.go:913`. | Ghi rõ thứ tự deploy CMS-migrate → CDS, hoặc dùng startup schema check fail-fast. |
| **S2** | `B-LOG-07` | `VERIFIED` | **Dedup poison-pill gộp lỗi mới vào dòng `dead_letter`/`retrying` mà không reset status** (và nuốt lỗi `UPDATE source_ts`) → lỗi mới hơn bị mắc kẹt không auto-retry — `internal/repository/shadow/failed_sync_log_repo.go:93-103`. | Chỉ dedup trên trạng thái `pending`/`failed`, hoặc reset trạng thái/retry khi `source_ts_ms` mới hơn; xử lý lỗi `UPDATE`. |
| **S2** | `B-LOG-02` | `VERIFIED` | **`adjustSourceCountAtFreezeCutoff` bỏ hẳn bước trừ bản ghi sau `hi` trên PostgreSQL** khi `HasSourceFieldIndexCached` trả `false` (kể cả lỗi tạm cache negative) vì fallback ObjectID chỉ cho Mongo → thổi phồng source count → false-positive drift — `internal/service/recon/recon_smoke_guard.go:265-288`. | Không negative-cache 30m cho lỗi tạm thời (timeout/network), tách TTL ngắn cho lỗi và có fallback phù hợp cho PG. |
| **S2** | `B-LOG-04` | `VERIFIED` | **`withScopedTableLock` gộp mọi lỗi DB/pool cạn/ctx cancel thành `acquired=false`** → báo `skipped: smokeA advisory lock already held` và giữ nguyên health gauge, che giấu sự cố DB — `internal/service/recon/recon_smoke.go:212-216`. | Đổi chữ ký trả `(acquired bool, unlock func(), err error)` để phân biệt contention vs lỗi DB. |
| **S2** | `B-CON-01` | `VERIFIED` | **Metric `cdc_pipeline_table_status` lệch chuẩn giữa 2 producer:** `recon_smoke.go` đổi label `table` thành `schema.table` và bỏ mã `3=skipped`, trong khi `CheckAllSegmentA` vẫn ghi tên bảng trần + `skipped=3` → 2 họ time-series lệch ngữ nghĩa — `internal/service/recon/recon_smoke.go:1074-1084`. | Đồng bộ chuẩn label `schema.table` và bộ mã trạng thái trên mọi producer của `cdc_pipeline_table_status`. |
| **S2** | `B-DES-01` | `HYPOTHESIS` | **`GetMasterAgent` bị nhân đôi ~60 dòng** giữa `ReconCore` và `ChunkStreamBucketEngine`, đã phân kỳ: bản bucket engine tạo SQL agent thiếu `engineType` — `internal/service/recon/recon_stream_bucket_engine.go:188-194`. | Tách 1 factory dùng chung cho cả 2 engine. |
| **S2** | `B-DES-01` | `VERIFIED` | **Raw SQL truy vấn bảng cấu hình** (`master_binding`, `shadow_binding`, `connection_registry`, `cdc_table_registry`) nằm trong `service/recon` thay vì `repository` — `internal/service/recon/dlq_master_replay.go:121-131`. | Di chuyển truy vấn target sang tầng `internal/repository/`. |
| **S2** | `B-LOG-02` | `VERIFIED` | **`syncDebouncerBatchSize` gọi DB `GetByID` đồng bộ trên MỖI message incremental** trên callback core-NATS khi `transmute_batch_size` là `NULL` (trạng thái mặc định của đa số bảng) — `internal/handler/master/transmute_handler.go:621-637`. | Cache trạng thái "đã tra cứu / NULL" theo vòng đời debouncer hoặc TTL thay vì kiểm tra `> 0` mỗi message. |
| **S2** | `B-LOG-03` | `VERIFIED` | **Mỗi lượt Incremental chạy thêm `COUNT(*)` quét toàn dải `_gpay_id <= init_cursor`** chỉ để tính mẫu số tiến độ UI, kể cả khi `jobID == ""` (realtime incremental không có UI job) — `internal/service/master/transmuter.go:470-474`. | Chỉ chạy `COUNT(*)` khi `jobID != ""` (và cân nhắc giới hạn/ước lượng trên bảng lớn). |
| **S2** | `B-DES-06` | `VERIFIED` | **Nhồi thêm nhiều code vào god-file:** `connection_manager.go` (+455 → 794 LOC), `transmute_handler.go` (+92 → 835 LOC), `transmuter.go` (+190 → 1870 LOC) — `internal/service/source/connection_manager.go:555-560`. | Tách các helper dial/pool/lifecycle sang file đơn trách nhiệm. |
| **S3** | `B-SEC-01` | `VERIFIED` | `EncryptValue` bỏ qua mã hóa với mọi chuỗi bắt đầu bằng `"aesv1:"` chỉ dựa vào prefix (không xác thực cấu trúc ciphertext) — `internal/service/governance/masking_service.go:511-513`. | Kiểm tra định dạng base64/nonce tối thiểu hoặc truyền trạng thái đã mã hóa tường minh. |
| **S3** | `B-DES-02` | `VERIFIED` | Dead code `OpenGormWithEngine` / `OpenGormWithEngineOwned` không còn caller sau refactor — `pkgs/database/multi_dialector.go:84-92`. | Xoá hàm không dùng nếu không thuộc public SDK. |

---

### PHẦN B — `cdc-cms-service` (`REQUEST_CHANGES`: 0 S0 · 2 S1 · 9 S2 · 2 S3)

#### [S1] `B-LOG-10` — `RequestResume` chuyển `USER_PAUSED → PENDING` không có fencing token (kết hợp sweep 45s bên CDS gây race 2 worker song song) (`VERIFIED` code / `HYPOTHESIS` runtime)
- **REF:** `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service/internal/infra/persistence/transmute_job_repo.go:373-384`
- **Quote:**
  ```go
  UPDATE cdc_system.transmute_jobs
     SET status = 'PENDING', pause_requested = false, paused_at = NULL, paused_by = NULL, updated_at = NOW()
   WHERE job_id = ? AND status = 'USER_PAUSED' AND cancel_requested = false
  RETURNING job_id, master_binding_id, master_table, ...
  ```
- **Vì sao:** `RequestResume` chỉ kiểm `status = 'USER_PAUSED'`, không phân biệt worker cũ đã dừng thật hay bị `ClaimRecoverableJobs` bên CDS sweep sau 45s khi chunk cũ vẫn đang chạy, và không tăng `run_epoch`/fencing token. Khi kết hợp với `TouchHeartbeat` và `UpdateStatus` của CDS, 2 worker có thể chạy song song trên cùng `job_id` rồi runner cũ ghi đè `USER_PAUSED`.
- **Root cause:** Thiếu fencing token (`run_epoch`) trong giao thức Pause/Resume giữa CMS và CDS.
- **Blast-radius:** `MasterTransmuteJobHandler.ResumeTransmute` (`master_transmute_job_handler.go`) + `TransmuteJobRepo` trên cả CMS và CDS.
- **Gợi ý sửa:** Bổ sung `run_epoch` tăng nguyên tử tại `RequestResume` (trả về NATS payload) và kiểm tra `run_epoch` khi CDS ghi tiến độ/kết thúc job.
- **Gate:** Mode A `A-CMS-S1-1` (`06_laya_summary_dg3_20261126T154412.json` — `r1/r2/r3 = CORRECT/YES`, xác minh trực tiếp code).

---

#### [S1] `B-CON-10` — Ràng buộc thứ tự deploy chéo repo: 4 migration untracked (`084`, `105`, `106`, `107`) thuộc CMS startup nhưng CDS phụ thuộc cứng (`VERIFIED`)
- **REF:** `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service/migrations/schema/recon_dlq/105_alter_failed_sync_logs_dlq_v2.sql:14-27` (cùng `084_add_transmute_batch_size.sql:1-14`, `106_add_user_pause_to_transmute_jobs.sql:1-14`, `107_optimize_failed_sync_logs_dlq_health_indexes.sql:13-19`)
- **Quote:**
  ```sql
  ALTER TABLE cdc_system.failed_sync_logs
      ALTER COLUMN operation TYPE VARCHAR(50),
      ADD COLUMN IF NOT EXISTS shadow_schema     VARCHAR(128),
      ADD COLUMN IF NOT EXISTS source_ts_ms      BIGINT,
      ADD COLUMN IF NOT EXISTS event_date        VARCHAR(10),
      ADD COLUMN IF NOT EXISTS master_table      VARCHAR(200),
      ADD COLUMN IF NOT EXISTS master_binding_id BIGINT;
  ```
- **Vì sao:** Toàn bộ DDL (`084`, `105`, `106`, `107`) hiện nằm untracked ở `cdc-cms-service` và chỉ chạy khi CMS khởi động, trong khi CDS working tree truy vấn/ghi trực tiếp các cột mới (`shadow_schema`, `source_ts_ms`, `event_date`, `master_table`, `master_binding_id`, `pause_requested`, `transmute_batch_size`) và giá trị `operation` > 20 ký tự (`master_transmute_dlq`, `master_poison_pill`). Nếu deploy CDS trước CMS, mọi thao tác DLQ, Transmute `UpdateStatus`, `loadMaster` sẽ lỗi SQL ngay lập tức.
- **Root cause:** Schema dùng chung do CMS sở hữu migration, CDS phụ thuộc ngầm mà không có release gate / tương thích ngược pha deploy.
- **Blast-radius:** Toàn bộ luồng DLQ và Transmute trên production nếu CI/CD triển khai CDS trước CMS.
- **Gợi ý sửa:** Bắt buộc thứ tự phát hành **Migration (`084`, `105`, `106`, `107`) / CMS deploy xong → mới deploy CDS → mới deploy Web**; bổ sung bước kiểm tra schema hoặc runbook migration trước khi roll CDS.
- **Gate:** Mode A `A-CMS-S1-2` (xác minh trực tiếp cả 4 file `.sql` và model CDS).

---

#### Các Finding `[S2]` & `[S3]` của `cdc-cms-service` (9 S2 · 2 S3)

| Sev | Rule | Trạng thái | Tóm tắt & REF | Gợi ý sửa |
| :---: | :--- | :---: | :--- | :--- |
| **S2** | `B-LOG-07` | `VERIFIED` | **Retry DLQ: claim row xong nhưng Dispatch bị idempotency short-circuit** → trả `202 retry dispatched` mà không publish lệnh sang CDS — `internal/api/recon/reconciliation_handler_retry.go:70-107`. | Đồng bộ khoá idempotency của Dispatch với trạng thái claim (hoặc revert claim nếu không publish). |
| **S2** | `B-LOG-09` | `VERIFIED` | **`RunNow` guard check-then-act không nguyên tử** → double-click / multi-instance CMS vẫn tạo 2 transmute job song song — `internal/app/commands/scheduler/run_now.go:92-120`. | Dùng unique partial index theo `master_binding_id` cho job đang active hoặc advisory lock trong DB. |
| **S2** | `B-LOG-04` | `VERIFIED` | **Alert DLQ chỉ đếm `failed_sync_logs` trong cửa sổ 30 ngày** (`WHERE created_at >= ? AND created_at <= ?`) → dòng `dead_letter` quá 30 ngày rơi khỏi đếm và làm alert bị auto-resolve sai — `internal/infra/observability/system_health_queries.go:124-156` *(đã cập nhật dòng sau snap v2)*. | Bỏ giới hạn 30 ngày cho truy vấn `unresolved` (index partial `idx_fsl_unresolved_health` migration 107 vốn nhỏ vì chỉ lọc trạng thái chưa xử lý). |
| **S2** | `B-SEC-04` | `VERIFIED` | **Lộ thông điệp lỗi DB thô (`dlqQueryErr.Error()`) ra JSON `/system-health`** ở trường `dlq_query_error_message` — `internal/infra/observability/system_health_queries.go:269-271` *(đã cập nhật dòng sau snap v2; Mode A `A-CMS-S2-1` = `ACCEPT`)*. | Chỉ log chi tiết lỗi DB ở server, trả mã/thông điệp tổng quát ra API. |
| **S2** | `B-LOG-03` | `VERIFIED` | **UPDATE `mapping_rule_master` dùng COALESCE-preserve đổi ngữ nghĩa:** không còn xoá trắng được `source_path`/`data_type`, và `source_field` bị đóng băng khi có `mapping_v2_id` — `internal/infra/persistence/master/master_mapping_rule_repo_gorm.go:195-206`. | Phân biệt tường minh field omit (`nil`) vs xoá giá trị (`""`) thay vì COALESCE toàn bộ cột. |
| **S2** | `B-DES-01` | `VERIFIED` | **Pause/Resume đặt state machine + NATS publish + compensation trực tiếp ở API handler/infra repo**, song song với command-bus — `internal/api/master/master_transmute_job_handler.go:204-236`. | Chuyển nghiệp vụ Pause/Resume/Cancel về `internal/app/commands/master/` sau đợt này. |
| **S2** | `B-DES-06` | `VERIFIED` | **God-file tiếp tục phình:** `master_repo_gorm.go` 646 LOC (+36), `recon_read_repo_gorm.go` 651 LOC (+77) (> 600) — `internal/infra/persistence/master/master_repo_gorm.go:375-408`. | Tách query đọc/ghi batch-size & DLQ sang file nhỏ chuyên biệt. |
| **S2** | `B-LOG-21` | `VERIFIED` | **Test real-PG bị sửa trong diff đang FAIL** (`TestGetDailyFlow_RealPostgres_ExportJobsPoisonPillAndMasterDeleted`: expected `250240`, actual `0`, `EV-20261126T152501-e607`) do phụ thuộc data cục bộ; CAS SQL `ClaimForManualRetry` chưa có test trên PG — `internal/infra/persistence/system/activity_log_read_repo_gorm_test.go:112-118`. | Tự tạo fixture trong transaction rollback thay vì dựa vào dữ liệu lịch sử của DB local; thêm test PG cho `ClaimForManualRetry`. |
| **S2** | `B-LOG-15` | `HYPOTHESIS` | **Migration `105` (`ALTER COLUMN` + `ADD COLUMN` + `CREATE INDEX` gộp 1 `DO $$`) và Migration `107` mới thêm (2 `CREATE INDEX` không `CONCURRENTLY`)** khoá bảng partitioned ghi nóng `failed_sync_logs` lúc CMS startup — `migrations/schema/recon_dlq/105_alter_failed_sync_logs_dlq_v2.sql:14-27`, `107_optimize_failed_sync_logs_dlq_health_indexes.sql:13-19`. | Chạy tạo index trên từng partition (`CREATE INDEX CONCURRENTLY` trên partition con rồi `ATTACH INDEX` vào parent) hoặc thực thi trong cửa sổ bảo trì. |
| **S3** | `B-LOG-18` | `VERIFIED` | `ListFailedLogs`: biểu thức lọc `shadow_schema` của câu `COUNT` khác câu `SELECT` dữ liệu → `total` lệch số dòng — `internal/infra/persistence/recon/recon_read_repo_gorm.go:548-553`. | Dùng chung 1 hàm build điều kiện `WHERE` cho cả `COUNT` và `SELECT`. |
| **S3** | `B-CON-04` | `VERIFIED` | Khi `dlqQueryErr != nil`, JSON bỏ hẳn key `unresolved_count` → `cdc-cms-web` fallback sang `count_1h` (khác ngữ nghĩa tồn đọng) — `internal/infra/observability/system_health_queries.go:269-284` *(đã cập nhật dòng sau snap v2)*. | Trả tường minh `unresolved_count: null` kết hợp xử lý `dlq_query_error` bên web. |

---

### PHẦN C — `cdc-cms-web` (`REQUEST_CHANGES`: 0 S0 · 1 S1 · 2 S2 · 1 S3)

#### [S1] `B-DES-06` — `TransmuteSchedules.tsx` vượt ngưỡng god-file (564 → 875 LOC) do nhồi logic trạng thái job/pause vào Page; `MasterMappingFieldsPage.tsx` (1463 LOC) tiếp tục phình (`VERIFIED`)
- **REF:** `/Users/trainguyen/Documents/work/data-hub/cdc-cms-web/src/pages/TransmuteSchedules.tsx:509-526`
- **Quote:**
  ```tsx
  render: (_: unknown, r: ScheduleRow) => {
    const meta = resolveJobMeta(r);
    const jobKey = getScheduleJobKey(r);
    const activeJobId = activeTransmuteJobs[jobKey] || null;
    const isBatchLiveOrPaused =
      !!activeJobId ||
      meta.status === 'RUNNING' || meta.status === 'PENDING' ||
      meta.status === 'PAUSED' || meta.status === 'USER_PAUSED';
  ```
- **Vì sao:** `TransmuteSchedules.tsx` tăng từ 564 lên **875 LOC** (+393 thêm, vượt xa `god_file_loc = 600` trong `.agent-project.json`), nhồi trực tiếp `MasterLookupRow`/`ResolvedJobMeta`/`resolveJobMeta`/`formatExactBigInt`/`parseLastStats` vào file Page và lặp lại nguyên khối predicate `RUNNING|PENDING|PAUSED|USER_PAUSED` tới 3 lần (dòng 470, 513, 636). Song song, `MasterMappingFieldsPage.tsx` tăng thêm +152 dòng lên 1463 LOC.
- **Root cause:** Logic domain giải mã trạng thái job đặt trực tiếp trong Page thay vì hook/helper dùng chung.
- **Blast-radius:** Khả năng bảo trì `TransmuteSchedules.tsx`, nguy cơ lệch trạng thái giữa `MasterRegistry` và `TransmuteSchedules` khi thêm trạng thái job mới.
- **Gợi ý sửa:** Tách `useScheduleJobMeta` + helper `isJobLiveOrPaused()` dùng chung với `TransmuteJobStatus.tsx` sang `src/hooks/` hoặc `src/components/scheduler/`.
- **Gate:** Mode A `A-WEB-S1-1` = `ACCEPT` (`06_laya_summary_dg3_20261126T154215.json`).

---

#### Các Finding `[S2]` & `[S3]` của `cdc-cms-web` (2 S2 · 1 S3)

| Sev | Rule | Trạng thái | Tóm tắt & REF | Gợi ý sửa |
| :---: | :--- | :---: | :--- | :--- |
| **S2** | `F-01` (Logic) | `VERIFIED` | **Nhiều schedule chung `master_binding_id` dùng chung `activeJobId`** → mở N poller `setInterval(..., 3000)` song song (`TransmuteJobStatus.tsx:148`) và bắn N toast `message.success` + N lần `onJobFinished` trùng lặp — `src/pages/TransmuteSchedules.tsx:509-523`. | Hoist polling lên cấp `binding` (1 `useQuery` duy nhất cho mỗi `jobKey`) hoặc chỉ bật widget điều khiển chủ động ở 1 dòng đại diện. |
| **S2** | `F-02` (Logic) | `VERIFIED` | **SystemHealth "false-green":** (1) `PersistentAlertsSection` không kiểm `active.isError`/`history.isError` → backend trả 503/500 vẫn hiện `"Không có cảnh báo đang hoạt động"` — `src/components/health/DLQRecoveryPanel.tsx:61-78`; (2) `SystemHealth.tsx:112-114` đổi section `alerts` bị thiếu từ `unknown` sang `ok`; (3) `SystemHealthPanels.tsx:200` fallback `dlqUnresolved = failed.unresolved_count ?? failed.count_1h ?? 0` khi query DLQ lỗi *(đã tách và hiệu chỉnh chính xác REF sau khi R5 v1 bắt lỗi REF gộp)*. | Hiển thị `<Alert type="error">` khi query lỗi; giữ `status: 'unknown'` nếu thiếu section; khi `dlq_query_error` thì hiển thị `"—"` kèm cảnh báo thay vì fallback `count_1h`. |
| **S3** | `F-03` (Logic) | `HYPOTHESIS` | `resolveJobMeta` fallback theo tên ngắn `master_name` (first-wins) có thể gắn nhầm trạng thái job của master khác schema cho schedule `master_binding_id=0` (backend vẫn chặn bằng 409) — `src/pages/TransmuteSchedules.tsx:186-205`. | Bỏ fallback tên ngắn khi có >1 master trùng `master_name`. |

*(Ghi chú lint web: `npx eslint` trên 19 file trả 35 lỗi, toàn bộ là `@typescript-eslint/no-explicit-any` và `react-refresh/only-export-components` kế thừa/style — không có lỗi React hook deps trong code mới; `npx tsc -b --noEmit` PASS 0 lỗi.)*

---

## 4. Blast-Radius Tổng Hợp (Chokepoints & Cross-Repo Contracts)

| Chokepoint / Contract | Thay đổi trong diff | Callers / Consumers liên đới | Trạng thái |
| :--- | :--- | :--- | :---: |
| **`CP-2` (`event_handler.go`, `kafka_consumer.go`, `dlq_helper.go`)** | Ghi DLQ v2 (5 cột mới) + `MaskJSONPayload` trên raw envelope Kafka | `dlq_executor.go:333`, `dlq_executor_helpers.go:155`, `dynamic_mapper.go:76` | **RISK (S0 PII + S1 PK + S1 Watermark)** |
| **`CP-4` (`transmute_handler.go`, `transmuter.go`, `transmute_job_repo.go`)** | Thêm `USER_PAUSED`, `pause_requested`, `transmute_batch_size`, `directive_registry` | `cdc-cms-service/transmute_job_repo.go:373`, `cdc-cms-web/TransmuteJobStatus.tsx`, `dlq_master_replay.go:74` | **RISK (S1 Pause/Resume fencing + S1 Master replay shutdown)** |
| **`CP-5` (`recon_smoke.go`, `recon_stream_bucket_engine.go`, `recon_source_index_probe.go`)** | Cache index probe & ObjectID PK; label `cdc_pipeline_table_status`; lock scope | `recon_smoke_guard.go:265`, `recon_legacy.go:33`, dashboard/alerts Prometheus | **RISK (S1 cache key `redactURL` + S2 metric label drift)** |
| **`CP-1` (`ResolveSourceRoutes`)** | `dlq_helper.go:53` gọi `ResolveSourceRoutes` để tạo DLQ theo từng shadow route | `kafka_consumer.go:455`, `dlq_helper.go:32-75` | **OK** (chỉ đọc route, giữ nguyên chữ ký) |
| **Schema dùng chung (`failed_sync_logs`, `transmute_jobs`, `master_binding`)** | Migrations `084`, `105`, `106`, `107` ở `cdc-cms-service`; model/SQL ở CDS | CDS startup & runtime (DLQ + Transmute), CMS `system_health_queries.go` | **RISK (S1 thứ tự deploy CMS → CDS + S2 lock migration 105/107)** |
| **`CP-WEB-API` (CMS REST API ↔ `cdc-cms-web`)** | Routes pause/resume, `transmute_batch_size`, DLQ v2 columns, `/api/alerts/*`, `run_type=full` | `cdc-cms-service/internal/router/router.go` ↔ `cdc-cms-web/src/{pages,components,hooks}` | **OK** về path/method/DTO (trừ S2/S3 `dlq_query_error`/`unresolved_count`) |

---

## 5. Gate (R5 — Laya Decision Gate, 0 LLM Token)

- **Mode A (`laya_gate.py run --stage dg3`):**
  - Lần 1 (`06_laya_summary_dg3_20261126T154215.json`, engine fallback `127.0.0.1:8200`, `trusted_rounds=["r2","r3"]`, controls `true=2, false=3`): **6 claim `ACCEPT`**, 6 claim `FLAG` (do text claim gộp nhiều file ngoài 1 REF), **1 claim `BLOCK` (`A-WEB-S2-1`)** — **bắt đúng lỗi REF**: `unresolved_count ?? count_1h` nằm ở `SystemHealthPanels.tsx:200`, không nằm trong `DLQRecoveryPanel.tsx:61-78`!
  - Lần 2 (`06_laya_summary_dg3_20261126T154412.json`, sau khi tách REF đơn file và sửa `A-WEB-S2-1a/1b`, 16 claim + 5 control): không còn claim nào `BLOCK` (các claim chính đều `CORRECT`/`YES` confidence 0.66–0.95), nhưng `trusted_rounds=[]` → `gate=UNVALIDATED` trên fallback Laya `:8200` (Vega `:8222` timeout >3s khi chạy song song). Theo Rule #10, báo rõ trạng thái `UNVALIDATED` và kết luận dựa trên kiểm chứng code vật lý từng REF.
- **Mode B (`laya_gate.py review --max-rounds 2`, engine tự sinh biến thể lỗi control):**
  - `cdc-cms-web`: `06_laya_summary_dg3review_20261126T154457.json` → `gate=BLOCK` (`ACCEPT=12`, `BLOCK=3`: `MasterRegistry.tsx`, `SystemHealth.tsx`, `apiError.ts`).
  - `cdc-cms-service`: `06_laya_summary_dg3review_20261126T154516.json` → `gate=BLOCK` (`ACCEPT=28`, `BLOCK=9`, trong đó có `transmute_job_repo.go`, `transmute_schedule_handler.go`, `stuck_job_reaper.go`, `master_repo_gorm.go`).
  - `centralized-data-service`: `06_laya_summary_dg3review_20261126T154543.json` → `gate=BLOCK` (`ACCEPT=39`, `BLOCK=17`, `UNVALIDATED=1`, trong đó có `event_handler.go`, `failed_sync_log.go`, `transmute_job_repo.go`, `server_setup.go`).
- **Dropped:** `none` (finding `F-02` sau khi sửa REF sang đúng cặp `DLQRecoveryPanel.tsx:61-78` + `SystemHealthPanels.tsx:200` đã được xác nhận đúng trong code).

---

## 6. Evidence (Biên Lai `EV-*` từ `evidence_run.py`)

| EV | Repo | Kind | Lệnh | Exit | Ghi chú |
| :--- | :--- | :---: | :--- | :---: | :--- |
| `EV-20261126T151828-b078` | `cdc-cms-web` | unit | `npx tsc -b --noEmit` | `0` | Typecheck PASS |
| `EV-20261126T152219-6142` | `cdc-cms-web` | unit | `npx eslint <19 file>` | `1` | 35 lỗi `no-explicit-any` / `react-refresh` |
| `EV-20261126T152447-02f5` | `cdc-cms-service` | unit | `go build ./...` | `0` | Build PASS |
| `EV-20261126T152500-9097` | `cdc-cms-service` | unit | `go vet ./internal/...` | `0` | Vet PASS |
| `EV-20261126T154021-598f` | `cdc-cms-service` | unit | `go test -count=1 ./internal/infra/observability/...` | `0` | PASS sau cập nhật `system_health_queries.go` v2 |
| `EV-20261126T152501-e607` | `cdc-cms-service` | unit | `go test -count=1 ./internal/{api,app/commands/master,infra/...}` | `1` | FAIL `TestGetDailyFlow_RealPostgres_*` (`B-LOG-21`) |
| `EV-20261126T152309-f741` | `centralized-data-service` | unit | `go build ./...` | `0` | Build PASS |
| `EV-20261126T152234-2e64` | `centralized-data-service` | unit | `go vet ./internal/service/recon/ ./internal/handler/recon/` | `0` | Vet PASS |
| `EV-20261126T152327-cc86` | `centralized-data-service` | unit | `go vet` (DLQ packages) | `0` | Vet PASS |
| `EV-20261126T152341-b6e4` | `centralized-data-service` | unit | `go vet` (Master/Source/DB packages) | `0` | Vet PASS |
| `EV-20261126T152247-b17f` | `centralized-data-service` | unit | `go test -count=1 -race ./internal/service/recon/ ./internal/handler/recon/` | `0` | Recon tests + `-race` PASS |
| `EV-20261126T152344-8dc3` | `centralized-data-service` | unit | `go test -count=1 ./internal/{service/recon,handler/shadow,handler/master,repository/shadow}/` | `0` | DLQ/Shadow/Master handler tests PASS |
| `EV-20261126T152654-4b17` | `centralized-data-service` | unit | `go test -race -count=1 -run '<pause|resume|batch-size|directive|...>'` | `0` | Unit tests mới của Master PASS |
| `EV-20261126T152512-439f` | `centralized-data-service` | unit | `go test -race -count=1 -skip 'Real|LocalDest|Integration' ./internal/service/master/` | `1` | 1 test `transmuter_orphan_test.go` cần `config-local.yml`/môi trường |

---

## 7. Không-Finding Đáng Ghi (Đã Kiểm, OK)

- **Xóa package `internal/handler/dlq` (CDS):** Đã grep toàn repo — không còn bất kỳ import/caller chết nào (chỉ còn 1 comment ở `server_setup.go:294`).
- **Contract REST API CMS ↔ Web (`B-CON-01`, `B-CON-13`):** Đã kiểm đối chiếu toàn bộ endpoint mới (`transmute-pause`, `transmute-resume`, `transmute-cancel`, `job-status` cả 2 biến thể `/masters/:name` và `/master-bindings/:id`, `/api/alerts/active|history`, `/api/failed-sync-logs`, `PATCH /v1/masters/:name/spec`, `POST /v1/schedules/:id/run-now`) cùng JSON tags (`transmute_batch_size`, `pause_requested`, `paused_at`, `paused_by`, `last_seen_id` kiểu string + `BigInt` chống mất chính xác 53-bit) → khớp hoàn toàn.
- **`forbidden_ifelse_files` (`MasterRegistry.tsx` & `transmuter.go`):** `MasterRegistry.tsx` giảm LOC nhờ tách `TransmuteJobStatus.tsx`, không thêm nhánh `if/else` theo type; `transmuter.go` gỡ nhánh `if` cũ ở `extractColumns` sang `directive_registry.go` đúng khuôn.
- **Bảo mật authz routes mới (`cdc-cms-service/internal/router/router.go:421-426`):** `transmute-pause` và `transmute-resume` nằm trong nhóm `admin` có `RequireRole(admin)`.
- **Không lộ secret/PII tĩnh trong diff code & migrations:** Các migration `084`, `105`, `106`, `107` đều dùng `IF NOT EXISTS` (idempotent về mặt cú pháp).
