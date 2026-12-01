---
tier: T2
project: data-hub
suffix: qc_audit_20261126
parent_suffix: recon_in_flight
mode: propose-only-audit
created_at: 2026-11-26T13:54:25+07:00
status: AUDIT_COMPLETE
---

# QC Audit Report (Độc lập & Phản biện gắt) — Kiểm toán quá trình sửa `reconcile ALL skipped - previous cycle in flight`

> **Nguyên tắc kiểm toán:** 100% Read-Only / Propose-Only (`L035`, `G2`) — tuyệt đối không sửa source code trong phiên audit này. Phản biện thẳng thắn mọi sai sót, thiếu hụt, suy diễn và báo cáo quá mức ở lượt triển khai `recon_in_flight`.
> **Decision Gate:** `DG3` Mode A đạt cổng (`06_laya_summary_dg3_20261126T134636.json`), `DG3` Mode B bổ sung riêng cho `recon_smoke.go` đạt cổng (`06_laya_summary_dg3review_20261126T134153.json`).
> **Đề xuất khắc phục kèm Code Demo (Propose-Only):** `09_tasks_solution_qc_audit_20261126.md`.

---

## 1. Bảng tóm tắt phát hiện QC (Executive Issues Summary — `L047`)

| Mã | Mức độ | Phân loại | Vị trí (`file:line`) | Tóm tắt phát hiện | Trạng thái |
| :--- | :---: | :--- | :--- | :--- | :---: |
| **`QC-F1`** | **HIGH (S1)** | Bug regression ẩn kích hoạt bởi F4 (`L022`) | `recon_smoke.go:182,482`, `recon_engine_run.go:131-141`, `server_jobs.go:225-240` | `finishRun` chạy trong `defer` bằng `cycleCtx` đã hủy khi cycle chạm timeout `50s` -> `UPDATE cdc_system.recon_runs` lỗi `context deadline exceeded`, bỏ rơi `status='running'` làm kẹt `recon_runs_one_running` trong 5 phút tiếp theo. | **CẦN VÁ** |
| **`QC-F2`** | **HIGH (S1)** | Vá nửa vời ở F3 (`L069`) | `recon_stream_bucket_engine.go:822-825`, `recon_smoke.go:1235-1238`, `recon_tier_b.go:37-40,345-348,536-539,604-615,779-790` | 7 caller khác của `GetMasterAgent` (cùng 2 nhánh `masterDB`/`masterPlane` trong `RunRowDiffB` và `TimeBoundedDiffMissingFromMaster`) vẫn fallback sang `rc.masterAgent` / `e.masterAgent` / `rc.masterPlane` khi named master connection lỗi — vô hiệu hóa bản sửa ở `ChunkStreamBucketEngine.GetMasterAgent` và tiếp tục query nhầm `default_master` ở Deep Check / Bucket / RowDiff / Heal. | **CẦN VÁ** |
| **`QC-F3`** | **HIGH (S1)** | Xung đột sửa song song ngoài phiên (Environment Hazard) | `pkgs/database/multi.go`, `multi_dialector.go`, `connection_manager*.go`, `recon_source_agent.go` | Phiên song song `audit-cdc-transmute-dlq-recovery-2026-11-26` liên tục chỉnh đè trực tiếp lên các file dùng chung trong repo lúc `13:41–13:53` (đổi cooldown `30s -> 20s`, đổi `closed` sang `atomic.Bool`, đẩy `connection_manager.go` từ `527` lên `789` LOC vượt trần `god_file_loc: 600`, cập nhật lại `multi.go` lúc `13:53:57` & `multi_dialector.go` lúc `13:53:34`, làm hết hiệu lực các biên lai `EV` chụp trước đó!). | **CẦN ĐỒNG BỘ** |
| **`QC-F4`** | **MEDIUM (S2)** | Thiết kế timeout & concurrency chưa kín | `connection_manager.go` (`singleflight.Do`), `recon_smoke.go:861-875`, `connection_manager_sql_masters.go:73-80` | (a) `singleflight.Do` không nghe `ctx.Done()` (nên dùng `DoChan` + `select`); (b) STEP 2 gọi `GetMasterAgent` tuần tự không kiểm `ctx.Err()` nếu có nhiều host chết khác nhau; (c) MySQL native DSN `@tcp(...)` vẫn thiếu `timeout=5s`. | **NÊN VÁ** |
| **`QC-F5`** | **MEDIUM (S2)** | **Suy diễn / Báo cáo quá mức & sót quy trình** (`L028`, `L051`, `L067`, `L069`) | `audit_report_recon_in_flight.md`, `09_tasks_solution_recon_in_flight.md`, `06_laya_summary_dg3review_20261126T132623.json` | 4 điểm báo cáo thiếu chặt chẽ ở lượt trước: (1) bỏ sót `recon_smoke.go` khỏi `DG3 Mode B` do thiếu header `diff --git`; (2) khẳng định `<= 5.2s` / *"chấm dứt hoàn toàn"* từ test closed-port `1ms` thay vì đo TCP blackhole & test nhánh `timedOut == true`; (3) bỏ sót 5 package caller ở Gate G5 lượt trước; (4) S5 Self-Heal sửa thêm `pkgs/database/multi*.go` nhưng không cập nhật `09_tasks_solution` (status vẫn `PROPOSED`). | **ĐÃ ĐÍNH CHÍNH** |
| **`QC-F6`** | **LOW (S3)** | Dead code & context key smell | `recon_smoke.go:556-588`, `server_scheduler.go:127`, `server_jobs.go:47` | `handleError` + `_ = handleError` là dead closure; raw string context key `"schedule_interval_minutes"` (theo pattern cũ nhưng nên dùng typed key). | **TÙY CHỌN** |

**Kết luận QC tổng thể (Verdict):** **`REQUEST_CHANGES`** — Lõi sửa `F1`–`F4` đi đúng hướng gốc rễ (`pgx/v5` xác minh tại `pgconn.go:252-260` và `database/sql/sql.go:1574-1582` đúng là chỉ dial 1 lần `5s` cho `sslmode=disable`), nhưng **chưa đạt chuẩn đóng tuyệt đối** vì tồn tại **2 lỗ hổng kỹ thuật S1 (`QC-F1`, `QC-F2`)**, **1 rủi ro xung đột sửa file song song đang diễn ra (`QC-F3`)**, và **4 điểm thiếu chặt chẽ trong báo cáo lượt trước (`QC-F5`)**.

---

## 2. Phân tích chi tiết từng dòng cập nhật & đối chiếu với Plan `09_tasks_solution_recon_in_flight.md`

### 2.1. Đối chiếu Plan vs Thực tế (`L028`)
- **Khớp Plan:**
  - `F1` (`connection_manager_sql_masters.go:94-109`): Khớp 1-1 với Code Demo; đối chiếu trực tiếp mã nguồn `pgx/v5` (`pgconn.go:252-260`: `config.ConnectTimeout` tạo `context.WithTimeout` bọc toàn bộ quá trình kết nối gồm cả TCP lẫn auth handshake; `database/sql/sql.go:1574-1582`: `retry` chỉ chạy lại khi `errors.Is(err, driver.ErrBadConn)`, không retry `i/o timeout`). Live DB xác nhận `devpaymentv2` có `sslmode = disable`.
  - `F4` (`server_scheduler.go:127,284`, `server_jobs.go:38-60,225-275`): Khớp 1-1 với Code Demo.
- **Lệch / Thiếu so với Plan & Kiến trúc:**
  1. **S5 Self-Heal vượt phạm vi 8 file trong `09_tasks_solution` mà chưa sync Plan:** Đã sửa thêm `pkgs/database/multi.go` (`EvictRoleIfMatch`) và `pkgs/database/multi_dialector.go` (`OpenGormWithEngineOwned`), đồng thời `09_tasks_solution_recon_in_flight.md:6` vẫn còn `status: PROPOSED`. Về kỹ thuật là đúng chuẩn `INV-1`/`INV-2` (additive, bảo toàn chữ ký cũ), nhưng quy trình `S5->S3->S4->S5` yêu cầu phải cập nhật lại `09_tasks_solution` trước khi đóng S6.
  2. **Kiến trúc `CP-5` & `L022` bị hở ở `finishRun` (`QC-F1`):**
     - `withScopedTableLock` (`recon_tier_a.go:73`) dùng `context.Background()` để `pg_advisory_unlock`.
     - `persistSmokeResultDetached` (`recon_smoke_skip.go:28-30`) dùng `context.WithoutCancel(ctx)` + timeout `2s`.
     - **Riêng `finishRun` (`recon_engine_run.go:131`) vẫn dùng `rc.db.WithContext(ctx)` thô!** Khi bản vá F4 đặt `cycleCtx` timeout `50s`, nếu `cycleCtx` hết hạn giữa chừng, `defer rc.finishRun(ctx, ...)` ở cả `RunTotalOnlyA:182` và `RunTotalOnlyB:482` đều thất bại vì `ctx` đã hủy, bỏ rơi dòng `cdc_system.recon_runs` ở `status = 'running'`!
  3. **Kiến trúc `F3` bị hở ở 7 caller còn lại (`QC-F2`):**
     - Bản sửa `ChunkStreamBucketEngine.GetMasterAgent` (`recon_stream_bucket_engine.go:167`) bỏ fallback về `e.masterAgent`, **nhưng caller duy nhất của nó ở `recon_stream_bucket_engine.go:822-825` vẫn gán lại `msAgent = e.masterAgent` khi `errA != nil`** -> vô hiệu hóa hoàn toàn bản sửa ở L167!
     - Tương tự tại `recon_smoke.go:1235-1238` (`runLookbackCheckB`) và 5 vị trí trong `recon_tier_b.go` (`L37-40`, `L345-348`, `L536-539`, `L604-615`, `L779-790`, bao gồm cả 2 nhánh `masterDB := rc.masterPlane` trong `RunRowDiffB` và `TimeBoundedDiffMissingFromMaster`): đều âm thầm fallback về `default_master` bất chấp `GetMasterAgent`/`GetMasterDB` trả lỗi -> nguy cơ false drift và auto-heal nhầm!
  4. **God-File & Concurrent Cross-Session Drift (`QC-F3`):**
     - Tại thời điểm chúng ta kết thúc S4 (`13:24`), `connection_manager.go` là `527` LOC (`< 600` LOC).
     - Từ `13:41:12` đến `13:53:59`, phiên song song `audit-cdc-transmute-dlq-recovery-2026-11-26` đã chỉnh đè trực tiếp lên `pkgs/database/multi.go`, `multi_dialector.go`, `connection_manager.go`, `connection_manager_lifecycle.go`, `connection_manager_sql_masters.go`, `recon_source_agent.go`, đẩy `connection_manager.go` lên **`789` LOC** (vượt trần `god_file_loc: 600` trong `.agent-project.json`!). Cần chốt đồng bộ 2 phiên trước khi sửa tiếp.

---

## 3. Kiểm toán "Chống Suy diễn & Báo cáo Láo" (Anti-Speculation & Honesty Audit — `QC-F5`)

| Khẳng định ở lượt trước | Kết quả kiểm chứng gắt gao | Đánh giá trung thực |
| :--- | :--- | :--- |
| Báo cáo Mode B đã duyệt đủ toàn bộ diff trên 10 file | Kiểm tra `06_laya_summary_dg3review_20261126T132623.json:36-62`: **bỏ sót hoàn toàn `internal/service/recon/recon_smoke.go`** do đoạn ghép `diff -U15` thiếu dòng `diff --git a/... b/...`! (Đã chạy bù Mode B riêng cho `recon_smoke.go`: `06_laya_summary_dg3review_20261126T134153.json` `ACCEPT`, `confidence: 0.0312` trên fallback `:8200`). | **BÁO CÁO THIẾU SÓT NGHIÊM TRỌNG** — nhận lỗi thẳng và đã chạy bù. |
| Khẳng định *"mỗi cycle giờ chỉ mất `<= 5.2s` (lần đầu) và `~0.2s` (trong cooldown 30s), chấm dứt hoàn toàn `previous cycle in flight`"* | Các test trước chỉ dùng `127.0.0.1:<closedPort>` (`connection refused`, `1ms`) + `pgconn.ParseConfig` tĩnh; **chưa từng đo live TCP blackhole 5s**, **chưa test đường chạy `timedOut == true` của `server_jobs.go:264-274`**, và không tính trường hợp VPN tắt khiến nhiều bảng MongoDB source timeout ở STEP 4 (`5s/bảng`) hoặc nhiều host master khác nhau cùng chết ở STEP 2. | **SUY DIỄN QUÁ TUYỆT ĐỐI** — đúng ra phải ghi là ước lượng dựa trên `connect_timeout=5` + negative-cache + trạng thái `devpaymentv2` (`sslmode=disable`), có điều kiện biên. |
| Gate G5 khẳng định callers không vỡ | Lượt trước chỉ chạy `server`, `governance`, `recon`, `pkgs/database` — **bỏ sót 5 package caller của `GetMasterDB`**: `handler/recon`, `handler/shadow`, `handler/master`, `service/sourcecount`, `service/master`! | **KIỂM THỬ G5 THIẾU PHẠM VI** — đã chạy bổ sung ở mục 4. |
| Ghi nhận chưa tự tắt tiến trình worker của User (PID `27940`, child `27953`) | Đã nêu trung thực giới hạn trên tiến trình worker đang chạy của User. | **TRUNG THỰC** |

---

## 4. Bằng chứng kiểm thử QC (Read-Only Execution)

- **Biên lai mới nhất khớp trạng thái disk hiện tại (`13:54:16`, sau lần ghi `13:53:59` của phiên song song):**
  - **`EV-20261126T135416-a2fd`**: `go test -race -count=1 -run TestConnectionManager_GetMasterDB ./internal/service/source/...` -> `exit=0` (`ok centralized-data-service/internal/service/source 1.734s`).
- **Kết quả kiểm thử QC bổ sung trước khi phiên song song sửa thêm lúc `13:53:34` (lưu lịch sử trong `06_evidence/`):**
  - `go test -race -count=1 -skip TestDLQMasterReplay ./internal/server/... ./internal/handler/recon/... ./internal/handler/shadow/... ./internal/handler/master/... ./internal/service/recon/... ./pkgs/database/...`: `exit=0` tại thời điểm `13:51:41` (`06_evidence/EV-20261126T135141-05ca.json`).
  - `go test -race -count=1 ./internal/service/master/...`: `exit=1` tại thời điểm `13:39:04` (`06_evidence/EV-20261126T133904-1798.json`), xác minh 3 lỗi **ngoài phạm vi bản vá của chúng ta**: (1) `TestClickHouseLiveDDLAndTypeModify` (`dial tcp [::1]:9000: connection refused` — không bật ClickHouse local, `INV-5`); (2) data race sẵn tại `pkgs/idgen/sonyflake.go:35` trong `TestTransmuter_PerMasterBatchSize_RealPostgres_EndToEnd`; (3) live CDC traffic drift trong `TestLiveBindings_46_47_48_TransmuteAndVerifyZeroDrift` (`activeShadow=68023` vs `masterCount=68026`). Zero lỗi thuộc `ConnectionManager.GetMasterDB`.

---

## 5. Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)

### 5.1. Những bài học đã vi phạm ở lượt trước (nhận lỗi thẳng thắn)
- **Vi phạm `L022` (`QC-F1`):** Thêm `context.WithTimeout` ở tầng gọi (`server_jobs.go`) nhưng không rà hết mọi `defer` DB cleanup phía dưới (`finishRun`), tạo ra bug bỏ rơi `recon_runs` ở `status='running'` khi timeout.
- **Vi phạm `L069` (`QC-F2` & Gate G5):** Sửa hành vi trả lỗi ở hàm lõi (`GetMasterAgent`) nhưng không truy vết toàn bộ caller cùng pattern (`recon_tier_b.go`, `recon_stream_bucket_engine.go:822`, `recon_smoke.go:1235`) và không chạy đủ 5 package caller của `GetMasterDB` ở Gate G5.
- **Vi phạm `L051` & `L067` (`QC-F5`):** Ghép diff thủ công bằng `diff -U15` thiếu header `diff --git` làm `DG3 Mode B` bỏ sót `recon_smoke.go` mà không kiểm đếm tên từng file trong summary JSON; suy diễn con số `<= 5.2s` và kết luận tuyệt đối từ test `connection refused` `1ms`.
- **Vi phạm `L028`:** Tự chữa lành ở S5 thêm 2 file `pkgs/database/multi*.go` nhưng quên cập nhật ngược vào `09_tasks_solution`.

### 5.2. Hướng khắc phục (Propose-Only — chờ anh `APPROVE` theo [09_tasks_solution_qc_audit_20261126.md](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/FixReconPreviousCycleInFlight20261126/09_tasks_solution_qc_audit_20261126.md))
1. Vá **`QC-F1`** (`finishRun` dùng `context.WithoutCancel(ctx)` + timeout `3s` + unit test chứng minh khi `ctx` đã hủy).
2. Vá **`QC-F2`** (gỡ silent fallback sang `default_master` tại 7 caller còn lại trong `recon_stream_bucket_engine.go`, `recon_smoke.go:1235`, `recon_tier_b.go`).
3. Đồng bộ **`QC-F3`** với phiên `audit-cdc-transmute-dlq-recovery-2026-11-26` và vá **`QC-F4`** (`ctx.Err()` guard ở STEP 2, `timeout=5s` cho native MySQL DSN, `singleflight.DoChan`, test nhánh `timedOut == true` và TCP blackhole timeout).
4. Dọn **`QC-F6`** (xóa dead closure `handleError` ở `recon_smoke.go:556-588`).
