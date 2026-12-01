---
tier: T2
suffix: conn_mgr_lock_free
workspace: TransmuteBatchConfig20261126
status: PROPOSE_ONLY
---

# 01. Requirements — Lock-Free ConnectionManager, Registry & Recon Pool Dial (`conn_mgr_lock_free`)

## 1. Bối cảnh & Mục tiêu
- Từ báo cáo root-cause [`audit_report_payment_bills_7s_lock_stall.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/TransmuteBatchConfig20261126/audit_report_payment_bills_7s_lock_stall.md), `ConnectionManager.GetMasterDB` (`connection_manager.go:308-421`) giữ độc quyền `m.masterPoolMu.Lock()` xuyên suốt I/O mạng (`sysDB` + `OpenGormWithEngine`), khiến 8 lượt dial timeout ~7s tới `devpaymentv2` từ cron `recon.smoke.cycle_unified` khóa cứng toàn bộ `RLock()` của `default_master` trong `bulkUpsertMaster`.
- User gửi bản nhận định kiến trúc gồm **5 điểm khóa chặt Production** + mẫu triển khai `GetMasterDB` + yêu cầu test concurrency (`dead_db` vs 50 goroutines `default_master` `< 5ms`) để rà soát phản biện đối chiếu mã nguồn thật và chuẩn bị phương án thiết kế + Code Demo (Propose-Only, chờ `APPROVE`).

## 2. Yêu cầu chức năng & 5 Ràng buộc từ Nhận định Kiến trúc
- **R1 (Chống hủy chéo `context` trong `singleflight`):** Dùng `sf.DoChan` + `select <-ctx.Done()` ở lớp caller; bên trong `DoChan` tách ngữ cảnh hủy bằng `context.WithTimeout(context.WithoutCancel(ctx), m.dialTimeout)` để giữ OTel trace/span gốc trên SigNoz nhưng không chết lây khi 1 caller timeout sớm.
- **R2 (Negative Backoff phân loại lỗi & minh bạch log SigNoz):** Chỉ lưu negative backoff (`20s`, trong ngưỡng `15–30s`) cho lỗi hạ tầng/cấu hình thật (dial timeout, connection refused, lỗi truy vấn `connection_registry`, thiếu URI MongoDB); TUYỆT ĐỐI KHÔNG cache lỗi `ctx.Err()` từ caller, KHÔNG cache lỗi xác định kiểu engine mismatch (`mongodb` gọi `GetMasterDB`), KHÔNG cache `ErrConnectionManagerClosed`. Message trả từ cache backoff phải rõ ràng: `in dial backoff (<rem> remaining): <err>`.
- **R3 (Xóa Backoff + `sf.Forget` + Chặn Stale Re-Poison khi `InvalidatePool`/`Close`):** Mọi `InvalidatePool(key)` (được gọi qua NATS `connection.config.changed` tại `server_config_reload.go:65`) và `Close()` phải xóa backoff, gọi `sf.Forget(...)`, và chặn hoàn toàn dial đang bay dở (in-flight) ghi ngược lỗi/pool cũ vào cache.
- **R4 (Đóng kết nối dư an toàn khi đua ghi cache hoặc Shutdown):** Re-check pool + backoff dưới `RLock()` trong `DoChan`; đóng kết nối mới mở ở **ngoài lock** khi `closed`, generation đổi, hoặc `existing != nil` — tuyệt đối không rò rỉ socket Postgres/MongoDB.
- **R5 (Rà soát đồng bộ toàn bộ `connection_manager.go` & các pool anh em + xác minh `default_master` vs `default`):**
  - Xác minh `default_master` có bị tạo 2 pool trùng với `default` không.
  - Giữ nguyên gọi `GetMasterDB` theo từng batch trong `transmuter.go` (chi phí vài nanosecond `RLock`, giữ an toàn xoay pool động).
  - Xử lý dứt điểm toàn bộ điểm giữ `Lock()` qua I/O mạng trong cùng 1 PR: `ConnectionManager.GetMasterDB`, `ConnectionManager.GetMasterMongoClient`, `database.Registry.GetDB` / `GetPgxPool`, `ReconCore.GetMasterAgent`, `ChunkStreamBucketEngine.GetMasterAgent`, và `ReconSourceAgent.getClient` / `getPGClient`.

## 3. Ràng buộc Kỹ thuật từ Mã nguồn Thật & Bài học Hệ thống (S0/S2.5)
- **TC1 (`L073` — Atomic Dual-Cache Eviction & Stale Dial Prevention):** `ConnectionManager` quản lý 2 tầng cache (`m.masterDBPool[key]` và `m.reg.gormDBs["master:"+key]`) với thứ tự lock bất biến `m.masterPoolMu -> r.mu`. Phải bổ sung `OpenDetachedGormWithEngine` + `RegisterRole` trên `database.Registry` kết hợp `masterKeyGen map[string]uint64` để dial không ghi sớm vào `r.gormDBs` trước khi kiểm tra generation/closed, loại bỏ triệt để race đóng nhầm pool mới `db2` hoặc re-poison cache sau `InvalidatePool`.
- **TC2 (Cấm đóng nhầm `sharedDestDB` / `RoleDestination`):** `connection_manager.go:395-400` gán `m.masterDBPool["default_master"] = m.reg.GetDB(database.RoleDestination)` (cùng con trỏ với `"default"`). Cờ `owned bool` bắt buộc phân biệt pool mới mở vs pool dùng chung `RoleDestination` để không bao giờ đóng nhầm `sharedDestDB` (khớp guard ở `connection_manager_lifecycle.go:49,151`).
- **TC3 (Bổ sung `connect_timeout=5` cho PostgreSQL DSN):** `OpenGormWithEngine` không nhận `context.Context` (`multi_dialector.go:31`), còn `normalizeMasterSQLDSN` (`connection_manager_sql_masters.go:42-97`) mới gắn timeout cho MySQL/ClickHouse nhưng bỏ qua PostgreSQL. Cần gắn `connect_timeout=5` cho PostgreSQL (cả URI lẫn key=value) và `timeout=5s` cho MySQL `@tcp(...)` khi chưa có.
- **TC4 (Đồng bộ `m.closed` an toàn không xung đột thứ tự lock):** `m.closed` hiện nằm dưới `m.mu` (`connection_manager_lifecycle.go:72,117`), trong khi pool nằm dưới `m.masterPoolMu`. Chuyển `closed` sang `atomic.Bool` để kiểm tra an toàn trong `masterPoolMu` mà không tạo deadlock `m.mu <-> m.masterPoolMu`.
- **TC5 (Bảo toàn hợp đồng MongoDB Fast-Path & `INV-1`/`INV-2`):** Giữ nguyên toàn bộ public signatures (`GetMasterDB`, `GetMasterMongoClient`, `InvalidatePool`, `Close`, `OpenGormWithEngine`, `EvictRole`), giữ nguyên nhánh trả lỗi deterministic `"MongoDB master destination"` (`connection_manager_mongo_test.go:35-38`) và tách namespace `singleflight` `"sql:"+key` vs `"mongo:"+key`.
- **TC6 (`L074` — Zero Mutex Across Network I/O):** Tuyệt đối không giữ bất kỳ `Mutex`/`RWMutex` nào trong lúc chạy `sysDB` query, `gorm.Open`, `OpenDetachedGormWithEngine`, `openGorm`, `openPgx`, `mongo.Connect`, hay `SHOW TIMEZONE`.
- **TC7 (Rule #9 Step 7 & Rule #12 — Không gắn mock closure `*Fn` vào struct production):** Test concurrency `dead_db` (350ms) vs 50 goroutines `default_master` (`< 5ms`) dùng `net.Listen("tcp", "127.0.0.1:0")` thật ngủ 350ms rồi đóng socket qua `cfg.ConnectionOverrides["dead_db"]` — **0 trường mock/fake trong struct production**.
- **TC8 (Rule #1, #13 — Propose-Only):** Tuyệt đối không sửa bất kỳ file source code `.go` nào cho tới khi User phản hồi `APPROVE`.
