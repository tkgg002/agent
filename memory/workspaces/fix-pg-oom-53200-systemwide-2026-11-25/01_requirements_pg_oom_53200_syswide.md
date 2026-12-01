---
tier: T2
target_project: centralized-data-service
secondary_project: cdc-cms-service
suffix: pg_oom_53200_syswide
status: propose-only
created_at: 2026-11-25T14:03:00+07:00
---

# 01. Yêu cầu Điều tra & Khắc phục Lỗi `ERROR: out of memory (SQLSTATE 53200)` Toàn Hệ Thống

## 1. Triệu chứng User Báo cáo (Production — 25/11/2026 13:40:10..13:40:38)
- **Kênh thực thi:** `transmute` / `kafka-consumer-hook` (realtime CDC Shadow → Master).
- **Bảng bị lỗi đồng loạt (toàn bộ 4 bảng Master trên cả 2 source payment):**
  - `shadow_payment_service.payments` → `public.cdc_payment` và `public.cdc_payment_payload`
  - `shadow_payment_bill_service.payment_bills` → `public.cdc_payment_bill` và `public.cdc_payment_bill_payload`
- **Thông điệp lỗi chính xác:** `failed to verify master table existence: ERROR: out of memory (SQLSTATE 53200)`
- **Độ trễ & nhịp lặp:** `7ms–11ms` / lỗi, lặp mỗi `2s` rồi `4s` (`13:40:10, 12, 14, 16, 18, 20, 22, 24, 26, 30, 34, 38`).
- **Hồi quy nghiêm trọng User phản ánh:** Trước bản sửa gần đây chỉ bị `53200` khi chạy snapshot lớn; sau khi deploy bản mới thì bị **toàn hệ thống** ngay cả ở luồng realtime CDC thông thường.

## 2. Mục tiêu & Phạm vi (Scope — Propose-Only)
1. Cô lập chính xác điểm ném lỗi và phân tách rõ:
   - **VERIFIED (từ source code + git diff + runtime local):** Các regression và lỗ hổng khuếch đại OOM (`F1–F6`) xuất hiện sau mốc prod cũ (`centralized-data-service@a5dd18e`, `cdc-cms-service@8c5f07d`) đến bản release mới (`05158cd` / `a8815b7` và `HEAD`).
   - **HYPOTHESIS (chờ kiểm chứng trên PostgreSQL remote):** Trạng thái bộ nhớ thực tế bên trong instance PostgreSQL remote (MemoryContext log, `pg_stat_activity`, cấu hình RAM/`max_connections`, việc chia sẻ instance giữa SystemDB/ShadowDB/MasterDB, và job tồn đọng auto-resume).
2. Thiết kế **đúng 1 phương án tối ưu nhất** (ánh xạ 1-1 `F1..F6`) kèm **Code Demo chuẩn 1:1** lưu tại `09_tasks_solution_pg_oom_53200_syswide.md` và trình bày trên chat.
3. Cung cấp bộ **3 truy vấn/kiểm tra Read-Only** để User xác minh trực tiếp trên PostgreSQL production mà không gây thêm tải.
4. **Propose-Only:** TUYỆT ĐỐI KHÔNG chỉnh sửa bất kỳ source code nào trong `centralized-data-service` hoặc `cdc-cms-service` cho đến khi User `APPROVE` rõ ràng.

## 3. Ràng buộc Kỹ thuật (Technical Constraints trích từ `lessons/INDEX.md` & `topics/03_database_and_sql`)
- **`L079` (DB Query Plan & Indexing Safety):** Không sinh câu truy vấn nặng / view hệ thống (`information_schema.tables`) lặp lại liên tục trên hot path realtime; mọi truy vấn tồn tại bảng phải dùng catalog nhẹ (`to_regclass`) + cache TTL có invalidation rõ ràng.
- **`L080` (Database CLI Prohibition):** CẤM chạy CLI database (`psql`, `docker exec ... psql`, `mongosh`, `redis-cli`); mọi quan sát trạng thái DB local chỉ qua HTTP API / `docker logs` / `docker stats`, còn kiểm tra PG remote do User trực tiếp thực thi.
- **`L081` (No Runtime DDL / No Cheat DB):** Không tự ý chạy DDL trong luồng worker realtime hay sửa dữ liệu DB thủ công để che triệu chứng; giữ nguyên hành vi fail-closed nếu bảng Master không tồn tại.
- **Bảo toàn Contract Hiện tại:** Giữ nguyên hành vi `MaxDeliver` → `msg.Term()` đối với lỗi thiếu bảng (`does not exist on target database`) để không phá vỡ integration test `TestTransmuteShadowTask_RealPostgres_NakRetryAndMaxDeliverOnMissingTable`; chỉ áp dụng backoff dài + circuit breaker + DLQ exhaustion persistence cho nhóm lỗi tài nguyên (`SQLSTATE 53xxx` / `out of memory` / `too many clients`).
- **Không chạm uncommitted working tree:** Cả 2 repo đang có thay đổi DLQ V2 chưa commit — chỉ đề xuất bản vá sạch tách biệt, không hoàn tác thay đổi có sẵn.
