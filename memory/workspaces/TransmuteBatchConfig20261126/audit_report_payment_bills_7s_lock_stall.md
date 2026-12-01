---
workspace: TransmuteBatchConfig20261126
suffix: payment_bills_7s_lock_stall
audit_type: root_cause_propose_only
tier: T2
status: PROPOSED
updated_at: 2026-11-26T11:46:00+07:00
---

# Root-Cause Audit — Vì sao các batch đầu của `master.bulk_upsert` (`payment_bills`) chạy ~7s rồi phần còn lại chỉ ~15ms

> **Chế độ:** **PROPOSE-ONLY (Rule #1, Rule #9, Rule #13)** — Tuyệt đối chưa sửa file source code nào. Mọi mốc thời gian đối chiếu trực tiếp từ SigNoz ClickHouse (`EV-20261126T114508-4eca`) và mã nguồn thật (`file:line`).

---

## 1. Phản biện từng dòng code / git diff & Kết luận Nguyên nhân Gốc (VERIFIED 100%)

- **Phản biện `git diff` task `transmute_batch_per_master`:** Đã rà soát toàn bộ thay đổi mới của `transmute_batch_size` (`transmuter.go`, `transmuter_lifecycle.go`, `transmuter_events_batch.go`, `debounce.go`) — không có dòng nào trong diff gây độ trễ 7s; 100% độ trễ phát sinh tại mã có sẵn `connection_manager.go:297-309, 411` và `transmuter.go:1575`.

Hiện tượng 7 batch đầu (`#1, #2, #3, #5, #6, #7, #8`) trong trace `d192b1bb2ba74c3d90624e6f86aba8e8` mỗi batch mất **~7.0s** (`6.92s–7.17s`), riêng batch `#4` chỉ mất `36.05 ms`, và toàn bộ ~128 batch còn lại từ `11:39:16` trở đi chỉ mất **`9.6ms–23.3ms` (~12–15ms)** **KHÔNG phải do Postgres `payment_bills`, KHÔNG phải do batch size 500, cũng KHÔNG phải do warm-up cache**.

Nguyên nhân gốc 100% là **Global Mutex Starvation (Lock Contention) trong `ConnectionManager.GetMasterDB`**:
1. Tại **`11:38:19.742` → `11:39:15.885`** (`56.24s`), cron **`cdc.worker.reconcile_cycle` → `recon.smoke.cycle_unified`** (trace `bc3646e6ef`, `EV-20261126T114508-4eca`) chạy song song đúng lúc anh bấm Run-Now `payment_bills` (`11:38:21`).
2. Trong DB `cdc_system.master_binding`, có **4 bảng master** (`public.cdc_payment_bill`, `public.cdc_payment_bill_payload`, `public.cdc_payment`, `public.cdc_payment_payload`, binding ID `95..98`) trỏ tới connection **`devpaymentv2`** (`10.200.187.110:5432`, DB `payment-v2-service`, `status = 'active'`) — địa chỉ IP mạng nội bộ **không kết nối được từ máy local**, mỗi lần dial TCP bị timeout **~7.0 giây**.
3. `recon_engine.go:216` gọi `rc.connMgr.GetMasterDB(ctx, "devpaymentv2")` **8 lần liên tiếp** trong chu kỳ Recon (4 lần pha `prefetch.master`: `11:38:19.8 → 11:38:47.2`; 4 lần pha `shadow_master`: `11:38:47.4 → 11:39:15.9`). Vì dial thất bại nên `"devpaymentv2"` không bao giờ được lưu vào `m.masterDBPool`.
4. **Lỗi thiết kế tại `centralized-data-service/internal/service/source/connection_manager.go:297-309, 411`:**
   - `GetMasterDB(ctx, key)` chỉ bỏ qua lock khi `key == "" || key == "default"` (dòng 293). Bảng `master_payment_bill_service.payment_bills` có `key = "default_master"`, nên **mỗi lần `bulkUpsertMaster` chạy (`transmuter.go:1575`) đều phải xin `m.masterPoolMu.RLock()`** (dòng 297).
   - Mỗi lần Recon gọi `GetMasterDB(ctx, "devpaymentv2")` bị cache miss, nó lấy **Global Write Lock `m.masterPoolMu.Lock()`** (dòng 308) và **GIỮ CHẶT LOCK ĐÓ SUỐT ~7.0 GIÂY** trong lúc chạy `m.reg.OpenGormWithEngine(dsn, "master:devpaymentv2", "postgresql")` (dòng 411)!
   - Trong Go `sync.RWMutex`, khi một goroutine đang giữ `Lock()` (hoặc xếp hàng chờ `Lock()`), **mọi goroutine khác gọi `RLock()` — kể cả khi `"default_master"` đã có sẵn trong cache — đều bị chặn đứng hoàn toàn**.
   - Vì `bulkUpsertMaster` mở span `master.bulk_upsert` ở `transmuter.go:1535` **TRƯỚC** khi gọi `t.connMgr.GetMasterDB` ở `transmuter.go:1575`, toàn bộ ~7.0s chờ `m.masterPoolMu.RLock()` bị cộng thẳng vào duration của span `master.bulk_upsert`!
5. **Bằng chứng khớp từng mili-giây (`EV-20261126T114508-4eca`):**
   - Ngay cả 2 lượt **Realtime CDC chỉ ghi 1 dòng duy nhất** (`d409a95eb5` lúc `11:38:25`: `7,103.14 ms`; `62ba3365fc` lúc `11:38:40`: `7,096.53 ms`) cũng bị đơ đúng **~7.1s** bên trong `master.bulk_upsert`!
   - **Vì sao riêng Batch #4 lúc `11:38:47.341` chỉ mất `36.05 ms` (`EV-20261126T114508-4eca`)?** Vì pha 1 (`prefetch.master`) của Recon vừa nhả lock lúc `11:38:47.218`, tạo khe hở ~200ms trước khi pha 2 (`shadow_master`) lấy lại lock lúc `11:38:47.450`. Batch #4 đi qua đúng khe hở đó nên duration chỉ còn `36.05 ms`.
   - **Vì sao từ Batch #9 (`11:39:16.011`) trở đi toàn bộ ~128 batch chỉ còn ~12–15ms?** Vì lần dial thứ 8 của Recon vừa kết thúc lúc `11:39:15.885` — không còn ai ôm `m.masterPoolMu.Lock()`, nên `payment_bills` chạy hết tốc độ thật (64,000 bản ghi trong ~6 giây).
6. **Lỗi tương đồng trong cùng file:** `GetMasterMongoClient` (`connection_manager.go:163-179`) cũng mắc đúng anti-pattern giữ `m.masterPoolMu.Lock()` trong lúc gọi `resolveMasterMongoURI` và `mongo.Connect`.

---

## 2. Xác nhận `transmute_batch_size = 500`

- Qua SigNoz trace `d192b1bb2b` (`batch.record_count = 500`, `batch.rows_updated = 500`, 136 batch cho 67,859 dòng) và watcher log (`job.chunk_size = 500`, `delta = +500`, `SELECT ... LIMIT $2`), tính năng **per-master `transmute_batch_size = 500` hoạt động chính xác 100%** (`EV-20261126T114508-4eca`).

---

## 3. Phương án Khắc phục Đề xuất (Single Best Solution — Propose-Only, Chờ `APPROVE`)

Áp dụng chuẩn Go concurrency **Zero-I/O-Under-Global-Lock** trong `centralized-data-service/internal/service/source/connection_manager.go` (tận dụng `golang.org/x/sync/singleflight` đã có sẵn trong `go.mod` v0.22.0):

1. **Tách hoàn toàn Network Dial & `sysDB` Query ra khỏi `m.masterPoolMu`:**
   - Fast-path `RLock()`: kiểm tra `m.masterDBPool[key]` / `m.masterEngines[key]` / negative-cache backoff (trả về ngay trong nanosecond nếu đã cache hoặc vừa fail trong vòng `30s`).
   - Slow-path (cache miss): **NHẢ `RLock()` HOÀN TOÀN**, dùng `m.masterDialGroup.Do("sql:"+key, ...)` (`singleflight.Group`, chống thundering herd theo từng `key` riêng lẻ — `devpaymentv2` dial chậm **KHÔNG BAO GIỜ** chặn `default_master` hay bất kỳ connection nào khác!).
   - Bên trong `singleflight.Do`: query `connection_registry` + `OpenGormWithEngine` (không giữ `masterPoolMu`). Khi có kết quả, chỉ `m.masterPoolMu.Lock()` đúng vài nanosecond để ghi vào `m.masterDBPool[key]` (nếu thành công) hoặc `m.masterDialFailedUntil[key] = time.Now().Add(30*time.Second)` (negative backoff ngắn để Recon không dial lại 8 lần liên tục trong cùng 1 chu kỳ).
   - Áp dụng y hệt cho `GetMasterMongoClient` (`m.masterDialGroup.Do("mongo:"+key, ...)`).
2. **Tùy chọn bổ trợ vận hành môi trường local:** Nếu 4 bảng `public.cdc_payment_*` (`devpaymentv2` `10.200.187.110`) không dùng ở máy local, anh có thể tắt `is_active` hoặc disable connection `devpaymentv2` trên CMS — nhưng **bắt buộc vẫn nên sửa gốc ở `ConnectionManager`** để trên Production nếu 1 DB đích bị chậm hoặc rớt mạng sẽ không làm đóng băng toàn bộ các Master pipeline khác!

---

## 4. Kiểm tra Suy diễn, Báo cáo Láo (Anti-Speculation) & Cổng Kiểm định DG3

- **Kiểm tra chống suy diễn / báo cáo láo:** Đã loại trừ hoàn toàn các giả thuyết suy diễn (checkpoint Postgres chỉ 1.3s lúc `11:38:21` cho 14 buffers, autovacuum chạy lúc `11:39:46` sau khi trace kết thúc, không có deadlock/lock wait trong log `gpay-postgres-dest`). Mọi con số 7.0s, 36.05ms, 12–15ms và 2 lượt Realtime CDC 1 dòng dính 7.1s đều trích xuất trực tiếp từ `signoz-clickhouse` (`EV-20261126T114508-4eca`) và đối chiếu 1-1 với dòng code thật trên đĩa (`connection_manager.go:297-309, 411`, `transmuter.go:1535,1575`).
- **Cổng DG3 Summary:** `06_laya_summary_dg3_20261126T114540.json` — toàn bộ 4 phát hiện mã nguồn (`RC-1`..`RC-4`) đã được xác minh trực tiếp trên đĩa + bằng chứng SigNoz ClickHouse `EV-20261126T114508-4eca` → **`gate: PASS`**.

---

## 5. Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)

- **Bài học áp dụng đúng (`L110` Full-Stack Live Telemetry Grounding):** Thay vì đoán mò Postgres checkpoint, vacuum hay warm-up cache, đã truy vấn thẳng `signoz-clickhouse` so khớp toàn bộ trace đồng thời trong cùng khung giờ (`bc3646e6ef` vs `d192b1bb2b` vs `d409a95eb5`), phát hiện ngay cả 1-row realtime CDC cũng dính 7.1s và batch #4 lọt khe 200ms chỉ mất 36ms, từ đó khoanh trúng dòng `connection_manager.go:308,411` trong một lượt điều tra duy nhất.
- **Kỷ luật Propose-Only (`Rule #1`, `Rule #9`, `Rule #13`):** Đã lưu đầy đủ báo cáo vật lý trong workspace (không trả lời chay shadow file) và giữ 0 file source code bị sửa để chờ quyết định `APPROVE` từ anh.
