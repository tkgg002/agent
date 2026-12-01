# Final Adversarial Audit & Unified Delivery Report (Tier T2): User Pause / Resume thực thụ cho Transmute

- **Workspace:** `feature-transmute-user-pause-resume-2026-11-25`
- **Suffix:** `transmute_user_pause_resume`
- **Tier:** `T2` (Unified Report: Validation + Change Report + 6 mục Audit)
- **Ngày hoàn tất:** `2026-11-26`
- **Các repo thay đổi:** `cdc-cms-service` (`recon-heal`), `centralized-data-service` (`recon-heal`), `cdc-cms-web` (`recon-heal`)
- **Restore-point trước S4:** `/Users/trainguyen/.gemini/antigravity/brain/266003d8-61de-4d17-9796-b8b4217e8941/scratch/restore_point_pre_s4` (21 files backup nguyên vẹn; không `git push`).

---

## 1. Phản biện từng dòng diff, kiểm tra `wc -l` & Self-Healing (`S5 → S3 → S4 → S5`)

### 1.1. Bảng thay đổi & `wc -l` vật lý sau lần sửa cuối

| Repo | File | Loại | `wc -l` sau sửa | Ghi chú kiến trúc |
| :--- | :--- | :---: | :---: | :--- |
| `cdc-cms-service` | `migrations/schema/recon_dlq/106_add_user_pause_to_transmute_jobs.sql` | Mới | `14` | Zero-downtime `ADD COLUMN IF NOT EXISTS` (`pause_requested`, `paused_at`, `paused_by`) + partial index `WHERE status = 'USER_PAUSED'` (`EV-20261126T092446-0a16`) |
| `cdc-cms-service` | `internal/infra/persistence/transmute_job_repo.go` | Sửa | `462` | Thêm `RequestPause`, `RequestResume` (OCC `RETURNING`), `RollbackResume`, `FindUserPausedByBindingID`; mở rộng `RequestCancel` & `StripJobCheckpointTags` cho `USER_PAUSED` |
| `cdc-cms-service` | `internal/infra/persistence/transmute_job_repo_test.go` | Sửa | `297` | Thêm `TestUserPauseResumeAndCancelPriority_RealLocalPostgres_RollbackTx` & `StripJobCheckpointTags("USER_PAUSED", ...)` (`EV-20261126T091758-9cdb`) |
| `cdc-cms-service` | `internal/api/master/master_transmute_job_handler.go` | Sửa | `248` | Thêm `PauseTransmute`, `ResumeTransmute`, gom helper `resolveLatestJob` + `transmuteJobStatusPayload`, mở rộng `CancelTransmute` cho `USER_PAUSED` |
| `cdc-cms-service` | `internal/api/master/master_transmute_job_handler_test.go` | Mới | `172` | Test HTTP end-to-end Fiber + real Postgres rollback-tx: Pause, Resume NATS fail → RollbackResume (500), Resume thành công (`run_type=full`), Duplicate Resume (409) (`EV-20261126T091758-9cdb`) |
| `cdc-cms-service` | `internal/router/router.go` | Sửa | `446` | Đăng ký 4 route `admin.Post` cho `transmute-pause` & `transmute-resume` (`/v1/masters/:name/...`, `/v1/master-bindings/:id/...`) |
| `cdc-cms-service` | `internal/app/commands/scheduler/run_now.go` | Sửa | `133` | Thêm `TransmuteJobUserPausedError` chặn `RunNow` khi `master_binding_id` đang có job `USER_PAUSED` |
| `cdc-cms-service` | `internal/api/scheduler/transmute_schedule_handler.go` | Sửa | `257` | Trả HTTP `409 transmute_job_user_paused` khi `RunNow` gặp job `USER_PAUSED` |
| `cdc-cms-service` | `internal/infra/messaging/stuck_job_reaper.go` | Sửa | `209` | Reaper tôn trọng `WHEN pause_requested = true THEN 'USER_PAUSED'` (sau `cancel_requested`), giữ nguyên `error_message`, không chạm hàng đã `USER_PAUSED` |
| `cdc-cms-service` | `internal/infra/observability/system_health_queries.go` | Sửa | `229` | Bổ sung `'USER_PAUSED'` và cột `pause_requested/paused_at/paused_by` vào danh sách active transmutes |
| `cdc-cms-service` | `internal/infra/persistence/master/master_read_repo_gorm.go` | Sửa | `125` | Trả thêm `last_transmute_pause_requested`, `last_transmute_paused_at`, `last_transmute_paused_by` |
| `cdc-cms-service` | `internal/app/queries/master/list_masters.go` | Sửa | `93` | Thêm 3 field DTO tương ứng cho `MasterListItem` |
| `centralized-data-service` | `internal/repository/transmute_job_repo.go` | Sửa | `387` | Thêm `IsPauseRequested`, OCC guards cho `UpdateStatus`/`UpdateProgress`, `TouchHeartbeat` (`AND pause_requested = false`), `ClaimRecoverableJobs` (sweep stale `pause_requested` → `USER_PAUSED`, loại trừ hoàn toàn `USER_PAUSED` & `pause_requested=true`) |
| `centralized-data-service` | `internal/repository/transmute_job_repo_test.go` | Mới | `153` | Test real Postgres rollback-tx: `ClaimRecoverableJobs` loại `USER_PAUSED`/`pause_requested=true` nhưng vẫn claim `PAUSED` nội bộ; `TouchHeartbeat` & OCC guard (`EV-20261126T091742-8e66`) |
| `centralized-data-service` | `internal/service/master/transmuter.go` | Sửa | `1821` | **Giảm 42 dòng** (từ 1863 → 1821) bằng cách thay 6 khối cancel/stop lặp lại bằng `t.checkInterrupt`; thêm `UserPaused`, startup guard, `TotalRows > 0` vào `isResumedJob` |
| `centralized-data-service` | `internal/service/master/transmuter_lifecycle.go` | Sửa | `303` | Thêm `WithPauseSignal`, `isPauseRequested`, `checkInterrupt` (`CANCELLED > USER_PAUSED > PAUSED`), kiểm tra pause trong `syncUpdatedShadowRowsBeforeCursor` |
| `centralized-data-service` | `internal/service/master/transmuter_multi_shadow_catchup.go` | Sửa | `118` | Truyền `jobID` vào `syncLaggingSecondaryShadowRows` và kiểm tra Cancel/UserPause/Stopping mỗi batch |
| `centralized-data-service` | `internal/service/master/transmute_scheduler.go` | Sửa | `264` | Thêm `NOT EXISTS` chống cron chen vào job `USER_PAUSED`/active và chống `cleanupStuckSchedules` đánh `'failed'` oan schedule đang `USER_PAUSED` |
| `centralized-data-service` | `internal/service/master/transmuter_user_pause_test.go` | Mới | `193` | Test ưu tiên `checkInterrupt` (`EV-20261126T091750-51c8`) + real Postgres rollback-tx test cho `cleanupStuckSchedules` và `TransmuteScheduler.tick` (`EV-20261126T091754-2b38`) |
| `centralized-data-service` | `internal/handler/master/transmute_handler.go` | Sửa | `786` | Thêm `SubjectTransmutePause`, `activeJobPauses`, bơm `WithPauseSignal(bgCtx, pauseFlag)`, siết guard `activeTables` vô điều kiện |
| `centralized-data-service` | `internal/handler/master/transmute_handler_lifecycle.go` | Sửa | `342` | Thêm `HandleTransmutePause` bật cờ atomic không hủy `bgCtx` |
| `centralized-data-service` | `internal/handler/master/transmute_pause_handler_test.go` | Mới | `44` | Test `HandleTransmutePause` bật flag không hủy `ctx`, đối chiếu `HandleTransmuteCancel` hủy `ctx` (`EV-20261126T091742-8e66`) |
| `centralized-data-service` | `internal/server/server_setup.go` | Sửa | `615` | Đăng ký `Subscribe(SubjectTransmutePause, HandleTransmutePause)` (fan-out broadcast tới mọi worker pod) |
| `cdc-cms-web` | `src/components/master/TransmuteJobStatus.tsx` | Mới | `371` | Tách SRP từ `MasterRegistry.tsx`: đủ trạng thái `RUNNING`/`PENDING`/`Pausing...`/`PAUSED`/`USER_PAUSED` với nút Pause/Resume/Cancel (`EV-20261126T091748-a4bc`) |
| `cdc-cms-web` | `src/pages/MasterRegistry.tsx` | Sửa | `1623` | **Giảm 151 dòng** (từ 1774 → 1623); nối prop pause/resume + cảnh báo & khóa nút RunNow trong modal Sync khi `USER_PAUSED` |
| `cdc-cms-web` | `src/pages/SystemHealthPanels.tsx` | Sửa | `568` | Hiển thị `<Tag color="orange">USER PAUSED</Tag>` riêng biệt với `PAUSED` nội bộ (`EV-20261126T091748-a4bc`) |
| `cdc-cms-web` | `src/components/master/MasterGroupedCollapse.tsx` | Sửa | `396` | Bổ sung type fields `last_transmute_pause_requested/paused_at/paused_by` |

### 1.2. Ba lỗi thật phát hiện & tự sửa trong S5 Self-Healing (`S5 → S3 → S4 → S5`)
1. **Full Sync paused sau chunk 1 bị skip 100% (`RowsAffected == 0, TotalRows > 0`):** Trước khi sửa, `isResumedJob` trong `transmuter.go:222` chỉ kiểm tra `RowsAffected > 0`, khiến Full Sync bị reset cursor về `0` khi Resume nếu chunk đầu tiên chỉ có bản ghi skipped. Đã bổ sung `|| existingJob.TotalRows > 0` (chỉ `> 0` sau khi worker đã chạy qua bước reset cursor và ghi `total_rows`; job pause lúc `PENDING` vẫn có `TotalRows == 0` nên vẫn reset đúng về `0`).
2. **Đồng bộ bất biến `pause_requested = true` khi worker ghi `USER_PAUSED`:** Đã bổ sung `updates["pause_requested"] = true` trong nhánh `status == "USER_PAUSED"` tại `centralized-data-service/internal/repository/transmute_job_repo.go:167`.
3. **Stale local `job` state trong `TransmuteJobStatus.tsx`:** Trước khi sửa, nếu local state còn giữ `job_old` ở trạng thái `CANCELLED`/`COMPLETED`, khi user khởi chạy `job_new` (`activeJobId` đổi sang ID mới), `effectiveStatus` vẫn đọc `job_old.status` nên `shouldPoll` bị `false` và không poll job mới. Đã sửa bằng `currentJob = (!activeJobId || !job || job.job_id === activeJobId) ? job : null` tại `TransmuteJobStatus.tsx:110-122`.

---

## 2. Chống suy diễn Smoke Test & Bằng chứng Biên lai Vật lý (`EV-...` sau lần sửa cuối)

Mọi kết quả dưới đây đều là biên lai vật lý chạy **sau lần sửa cuối cùng** (`2026-11-26 09:17–09:24+07:00`) từ `evidence_run.py`:

| Thành phần | Lệnh thực thi | Loại | Biên lai (`EV-...`) | Exit |
| :--- | :--- | :---: | :--- | :---: |
| `centralized-data-service` | `go build ./...` | runtime | `EV-20261126T091733-3ffc` | `0` |
| `centralized-data-service` | `go vet ./...` | unit | `EV-20261126T091741-9033` | `0` |
| `centralized-data-service` | `go test -count=1 ./internal/repository/... ./internal/handler/master/... ./internal/service/master/transmute/...` *(gồm real Postgres rollback-tx)* | integration | `EV-20261126T091742-8e66` | `0` |
| `centralized-data-service` | `go test -count=1 ./internal/service/master -run TestCheckInterrupt` | integration | `EV-20261126T091750-51c8` | `0` |
| `centralized-data-service` | `go test -count=1 ./internal/service/master -run TestTransmute` *(gồm real Postgres rollback-tx `TransmuteScheduler`)* | integration | `EV-20261126T091754-2b38` | `0` |
| `cdc-cms-web` | `npx tsc -b --noEmit` | unit | `EV-20261126T091745-5bd8` | `0` |
| `cdc-cms-web` | `npx eslint src/components/master/TransmuteJobStatus.tsx src/pages/SystemHealthPanels.tsx` | unit | `EV-20261126T091748-a4bc` | `0` |
| `cdc-cms-web` | `npm run build` (`✓ built in 676ms`) | runtime | `EV-20261126T091750-1ccd` | `0` |
| `cdc-cms-service` | `go build ./...` | runtime | `EV-20261126T091755-53ff` | `0` |
| `cdc-cms-service` | `go vet ./...` | unit | `EV-20261126T091758-da08` | `0` |
| `cdc-cms-service` | `go test -count=1` trên 9 package liên quan *(gồm real Postgres rollback-tx `transmute_job_repo_test` & `master_transmute_job_handler_test`)* | integration | `EV-20261126T091758-9cdb` | `0` |
| Local Postgres (`gpay-postgres-cdc`) | `docker exec gpay-postgres-cdc psql ... -c "\d cdc_system.transmute_jobs"` xác minh 3 cột mới + partial index `idx_transmute_jobs_binding_user_paused` tồn tại thật trên `cdc_dw` | runtime | `EV-20261126T092446-0a16` | `0` |

**Khai báo minh bạch các giới hạn chưa trace trên môi trường local (không che giấu, không suy diễn):**
- Các tiến trình live `cdc-cms-service` (`:8083`), `centralized-data-service` (`:8082`) và `cdc-cms-web` dev server hiện **không đang chạy nền** trên máy local tại thời điểm audit, nên chưa bấm thử trực tiếp trên trình duyệt end-to-end với NATS container thật; toàn bộ SQL/OCC/Fiber handler/worker repo/scheduler đều đã chạy trực tiếp với **PostgreSQL thật (`gpay-postgres-cdc:5433/cdc_dw`)** qua rollback-tx (`EV-20261126T091758-9cdb`, `EV-20261126T091742-8e66`, `EV-20261126T091754-2b38`).
- Khi chạy `go test ./...` toàn repo, có các lỗi **pre-existing** ở các package không đụng tới (`TestClickHouseLiveDDLAndTypeModify` do không chạy ClickHouse `:9000`; `cdc-cms-service/pkgs/natsconn`, `test/internal/api/master_connection_handler_test.go`, `test/internal/infra/observability/probes/worker_test.go`; và 149 lỗi ESLint `no-explicit-any` cũ trong `cdc-cms-web`).

---

## 3. Kiểm tra Concurrency, Timeout & Data Continuity

1. **Multi-worker NATS broadcast vs QueueSubscribe:**
   - `cdc.cmd.transmute-pause` dùng `natsClient.Conn.Subscribe` (fan-out tới mọi worker pod, giống `cdc.cmd.transmute-cancel`), nên pod đang chạy `job_id` luôn nhận tín hiệu ngay lập tức; nếu NATS broadcast bị mất gói, kiểm tra DB `IsPauseRequested` (independent 3s context) tại ranh giới chunk vẫn đảm bảo dừng sạch.
   - `cdc.cmd.transmute` (khi Resume) dùng `QueueSubscribe(..., "transmute-workers", ...)` nên chỉ đúng 1 worker pod nhận lệnh.
2. **Thứ tự ưu tiên & Race Conditions:**
   - `CANCELLED > USER_PAUSED > PAUSED`: `checkInterrupt` kiểm tra `IsCancelRequested` trước `isPauseRequested`, và `isPauseRequested` trước `IsStopping()`.
   - Double-click Resume: `RequestResume` dùng `UPDATE ... WHERE job_id = ? AND status = 'USER_PAUSED' AND cancel_requested = false RETURNING ...` (OCC nguyên tử) + `RollbackResume` nếu NATS publish lỗi (`L111`).
   - Double-click Pause trên fresh `RUNNING`: `RequestPause` giữ nguyên `updated_at` (`ELSE updated_at`, bài học E2), không đẩy lùi ngưỡng stale 45s và reaper 10m; đồng thời `TouchHeartbeat` gắn điều kiện `AND pause_requested = false` để job bị treo khi đang chờ pause vẫn được sweep sang `USER_PAUSED` sau 45s.
   - Chống chồng chéo trên cùng `master_binding_id`: `TransmuteScheduler.tick` bỏ qua cron khi có job `PENDING/RUNNING/PAUSED/USER_PAUSED`; `RunNow` trả `409 transmute_job_user_paused`; `TransmuteHandler.HandleTransmute` chặn `activeTables[req.MasterTable]` vô điều kiện.
3. **Watermark / Checkpoint Continuity:**
   - Pause không hủy `bgCtx` giữa chunk (`HandleTransmutePause` chỉ đặt `pauseFlag.Store(true)`), đảm bảo chunk đang ghi commit xong và cập nhật `sync_runtime_state.last_cursor_json` (`last_gpay_id`) trước khi thoát.
   - `[run_type=full]` được giữ nguyên trong `error_message` khi Pause và được đọc từ raw SQL trong `RequestResume` trước khi `StripJobCheckpointTags` lọc cho UI; kết hợp `existingJob.TotalRows > 0` đảm bảo Full Sync resume tiếp từ `last_gpay_id` thay vì reset về `0`.

---

## 4. Kiểm tra Chống Suy diễn / Báo cáo láo & Security Gate (`/security-agent`)

- **Quét Secret / PII:** Đã chạy `rg` quét toàn bộ file mới/sửa trên 3 repo → **CLEAN** (0 hardcoded password/secret/token/URI có mật khẩu).
- **Authorization:** 4 endpoint mới (`transmute-pause`, `transmute-resume`) đều đặt trong nhóm `admin` của Fiber router (đồng nhất với `transmute-cancel`).
- **SQL Injection:** Toàn bộ SQL trong `RequestPause`, `RequestResume`, `RollbackResume`, `FindUserPausedByBindingID`, `IsPauseRequested`, `ClaimRecoverableJobs`, `TransmuteScheduler` đều dùng parameterized placeholders `?`, không nối chuỗi đầu vào người dùng.
- **No Production Mock Closures & No `git push`:** Không gắn closure mock `*Fn` nào vào struct production; chưa chạy `git push` trên bất kỳ repo nào.

---

## 5. Self-Improvement Loop & Lesson Audit

- **Lessons đã áp dụng thành công:**
  - `L111` (OCC guard `RequestResume`, compensating `RollbackResume`, DDL migration `106_add_user_pause_to_transmute_jobs.sql`).
  - `L087` & `L090` (tách biệt hoàn toàn User Pause của batch job khỏi luồng realtime NATS JetStream `cdc.cmd.transmute-shadow`).
  - Quy tắc chống God-file (`.agent-project.json`): giảm `-42` dòng ở `transmuter.go` và `-151` dòng ở `MasterRegistry.tsx`.
  - Bài học E2 (bảo toàn `updated_at` trên fresh `RUNNING` khi request pause/cancel).
  - Tripwire `LS-GLOBAL-026` được Hook `H4t-Code` nhắc ở test helper → đã dọn sạch ngay bằng `t.Cleanup`.
- **Vi phạm chưa khắc phục:** Không có.

---

## 6. Kết quả Decision Gates (`DG0` / `DG1` / `DG2` / `DG3`)

- **DG0 (`06_laya_summary_dg0_20261125T171944.json`):** `gate: PASS` (`trusted_rounds: ["r3"]`, toàn bộ 6 claims `C-REQ1`, `C-REALITY1..3`, `C-CONTRA1..2` đạt `ACCEPT`; xác nhận cùng chuỗi biên lai `EV-20261126T091758-9cdb`).
- **DG1 + DG2 (`06_laya_summary_dg1_20261125T172435.json` & `06_laya_summary_dg2_20261125T172435.json`):** `gate: PASS` (`trusted_rounds: ["r2"]`, 4 `ACCEPT` + 3 `FLAG` đã `resolve` kèm `REF:` tại `04_decisions_dg1.md`; xác nhận cùng biên lai `EV-20261126T091742-8e66`).
- **DG3 (`06_laya_summary_dg3_20261126T092226.json` — chạy sau lần sửa code cuối):** `gate: PASS` (`trusted_rounds: ["r2", "r3"]`, toàn bộ 5 claims `A-R1`, `A-R2`, `A-R3`, `A-R4`, `A-SCOPE1` đạt `ACCEPT`, đối chiếu biên lai `EV-20261126T091758-9cdb`, `EV-20261126T091742-8e66`, `EV-20261126T091750-1ccd`, `EV-20261126T092446-0a16`).
