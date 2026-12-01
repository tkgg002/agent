---
tier: T2
project: data-hub
suffix: recon_in_flight
created_at: 2026-11-26T11:57:00+07:00
status: APPROVED
---

# 01. Requirements — Điều tra lỗi `reconcile ALL skipped - previous cycle in flight` lặp lại ở mọi lần chạy

## 1. Yêu cầu gốc từ User
> `reconcile	ALL	skipped	-	-	scheduler	-	previous cycle in flight => sao lần chạy reconcile nào cũng erorr này`

## 2. Phân rã yêu cầu & Mục tiêu điều tra (S2)
1. Xác định chính xác điểm phát sinh thông báo `reconcile` / `*` (UI hiển thị `ALL`) / `skipped` / `scheduler` / `previous cycle in flight` (bước đầu tìm thấy tại `centralized-data-service/internal/server/server_jobs.go:193`).
2. Điều tra nguyên nhân gốc rễ (Root Cause — `VERIFIED` bằng `file:line`, log thực tế nếu có, cấu hình, và luồng concurrency):
   - Cơ chế lock/guard `inFlight` (hoặc atomic/mutex/semaphore/channel) tại scheduler reconcile hoạt động như thế nào?
   - Tại sao cycle trước bị giữ trạng thái "in flight" kéo dài hoặc kẹt vĩnh viễn khiến **mọi** lần chạy reconcile sau đều bị skip?
   - Kiểm tra xem cycle reconcile có thực sự đang chạy lâu hơn chu kỳ lịch (ví dụ chạy không có timeout, bị deadlock/hang ở tầng recon/DB/NATS/worker/WaitGroup/channel/panic không `defer` release, hay kẹt lock phân tán) hay đang có bug rò rỉ cờ `inFlight` (không reset, `defer` đặt sai chỗ, blocking channel, missing context timeout, v.v.).
   - Kiểm tra cả phía runtime/logs/DB cục bộ (read-only) nếu dịch vụ đang chạy trên máy hoặc bảng `activity_logs` / `reconcile_*` có dữ liệu thật để phân biệt rõ giữa `VERIFIED` và `HYPOTHESIS`.
3. Kiểm tra đối chiếu với toàn bộ call chain liên quan (`server_jobs.go`, `reconcile` service/runner/scheduler, config interval & timeout, `cdc-cms-service` nếu có hiển thị/lập lịch liên quan).
4. Đề xuất **ĐÚNG 1 phương án sửa tối ưu nhất** kèm **Code Demo** vào `09_tasks_solution_recon_in_flight.md`, chạy `DG0` + `DG1/DG2` (`laya_gate.py`), và **DỪNG CHỜ `APPROVE`** (Propose-Only).

## 3. Ràng buộc Kỹ thuật từ Lessons (S0 Boot)
- **`L025` (Long-Running Job Lifecycle & Panic Recovery):** Bọc `recover()` trong goroutine nền và đảm bảo vòng đời context/timeout/heartbeat rõ ràng, không bỏ rơi cờ/bản ghi trạng thái đang chạy khi panic hoặc kẹt I/O.
- **`L074` (No Mutex Across Network I/O):** Không giữ mutex qua network I/O; tách trạng thái in-flight bằng atomic/guard an toàn và giải phóng đúng vòng đời.
- **`L075` (Ticker-Lock TTL Invariant & Heartbeat Reaper):** Bất biến giữa chu kỳ scheduler/ticker, timeout của mỗi cycle và cơ chế thu hồi/hủy khi tác vụ bị treo.
- **`L076` (Atomic Schedule Claim & Fixed-Time vs Interval Mode):** Đảm bảo claim/schedule không chạy đúp nhưng cũng không khóa chết vô thời hạn hoặc lệch lịch.
- **`G2` (Propose-Only):** Tuyệt đối KHÔNG sửa source code trước khi User `APPROVE`.
- **`Rule #9` & `Rule #20`:** Mọi khẳng định phải gắn `file:line` hoặc output runtime thật; mask toàn bộ secret/PII khi ghi vào memory.
