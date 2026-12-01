---
tier: T2
mode: propose-only-audit
workspace: review-datahub-3repos-2026-11-19
suffix: datahub_3repos
repos:
  - /Users/trainguyen/Documents/work/data-hub/centralized-data-service
  - /Users/trainguyen/Documents/work/data-hub/cdc-cms-service
  - /Users/trainguyen/Documents/work/data-hub/cdc-cms-web
base_ref: origin/develop
head_ref: WORKTREE
---

# 01. Requirements — Full Code Review `data-hub` (`cdc`, `api`, `cms`)

## 1. Mục tiêu
Thực hiện rà soát toàn diện (Propose-Only Code Review & Audit) trên 3 repository chính của hệ thống `data-hub`:
1. **`cdc` (`centralized-data-service`)** — Core CDC / Shadow Buffer / Master Transmute / Recon & Heal / Sinkworker
2. **`api` (`cdc-cms-service`)** — CMS Backend (Hexagonal + CQRS + Observability + Scheduler)
3. **`cms` (`cdc-cms-web`)** — CMS Frontend (React + TypeScript + Ant Design)

Trả lời rõ 2 trọng tâm của anh:
- **(A) Đã làm gì:** Tổng hợp đầy đủ bức tranh thay đổi hiện tại trên cả 3 repo (bao gồm toàn bộ working tree chưa commit `M` + `??` trên nền `HEAD == origin/develop`, đối chiếu mạch công việc từ commit gần nhất `fix update db master`).
- **(B) Có những issues nào không:** Đánh giá xuyên suốt 4 lăng kính (`Design Pattern`, `Logic & Concurrency`, `Cross-Repo Contract`, `Security`) theo chuẩn `/diff-review` + `/audit-propose-only`, có bằng chứng vật lý `REF: path:line` và kiểm chứng runtime/test thực tế qua `evidence_run.py` (`EV-...`) + Decision Gate `laya_gate.py`.

## 2. Ràng buộc Thực thi từ Lessons & Kiến trúc Hệ thống (Technical Constraints)
- **`L087` (Exhaustive Producer Label Inventory On Shared Subjects & Consistent Gate Error Semantics):** Khi rà soát `transmute_realtime_gate.go`, `transmute_handler.go`, `worker_cache_reload.go`, `server_config_reload.go`, bắt buộc kiểm kê toàn bộ nhãn `TriggeredBy` phát vào subject dùng chung, kiểm tra vòng đời NATS subscription (`Unsubscribe`/`Close`) và tính nhất quán xử lý lỗi DB tại cổng lọc realtime.
- **`L088` (Per-Pipeline Report Scope By Full Source Identity):** Kiểm tra mọi truy vấn đếm/thống kê/binding lookup tránh gộp nhầm nhiều nguồn hoặc thiếu filter trạng thái.
- **`L091` (JetStream FIFO, AckWait vs InProgress & Poison Pill Guard):** Khi rà soát `BatchBuffer` (`batch_buffer_lifecycle.go`, `server_setup_buffers.go`, `batch_buffer_fanout_cache.go`) và `TransmuteHandler`, kiểm tra tương tác giữa goroutine lifecycle, memory guard, cache invalidation và JetStream ACK/NAK.
- **`L104` (Host-Bound Secret Merge Across Update/Recover):** Khi rà soát `masterConnectionForm.ts` / `TargetConnectionsDrawer.tsx` / `MasterRegistry.tsx` và luồng update kết nối Master, đối chiếu cơ chế giữ/che mật khẩu theo host-port-username và fail-closed guard.
- **`INV-1..INV-5` (`review_profile.md`):** Bảo toàn 100% tương thích ngược 5 Shared Chokepoints (`CP-1..CP-5`), hợp đồng NATS subjects (`cdc.cmd.*`, `cdc.config.reload`), write-owner bảng `cdc_system.*`, và Clean Teardown (`G5`: dừng goroutine nền trước khi đóng DB/Redis).
- **Chế độ Propose-Only (`Rule #1A`, `Rule #13`, `Rule #15`):** Tuyệt đối không sửa source code dự án khi chưa có lệnh `APPROVE`, không chạy `git push` / `git reset --hard`.
