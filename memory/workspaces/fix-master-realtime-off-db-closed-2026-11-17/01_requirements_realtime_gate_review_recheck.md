---
tier: T2
mode: standard
suffix: realtime_gate_review_recheck
workspace: fix-master-realtime-off-db-closed-2026-11-17
created_at: 2026-11-18T11:22:15+07:00
---
# 01 Requirements — Kiểm Tra & Phản Biện 5 Điểm Review (`S1`, `S2 #1`, `S2 #2`, `S3 #1`, `S3 #2`) Sau Bản Vá Tắt Sync Realtime Ở Master

## 1. Yêu cầu của User
User gửi kết quả rà soát gồm 5 phát hiện (`S1`, 2 mục `S2`, 2 mục `S3`) và yêu cầu kiểm tra lại tính chính xác (`"phải không, kiểm tra lại"`):
1. **`S1` (`B-LOG-03`, `CP-4`):** Lệnh heal/prune bị rơi khi `post_ingest` đang tắt vì `transmute_handler.go:186-196` đoán nhãn `"heal"`, `"recon-heal"`, `"execute-heal"`, trong khi nơi phát thực tế gửi `"heal-seg-a"` (`recon_execute_heal_handler.go:280`), `"prune-seg-a"` (`recon_execute_heal_handler.go:311`), `"recon-heal-legacy"` (`recon_check_heal_handler.go:309`), và rỗng `""` (`recon_tier_a.go:566-572`) $\rightarrow$ bị gán đè thành `"kafka-consumer-hook"` rồi bị `shouldSkipDisabledRealtimeBatch` (`transmute_realtime_gate.go:90`) hủy bỏ khi `post_ingest` có `is_enabled=false`.
2. **`S2 #1` (`B-LOG-02`):** `InvalidateConnectionAdapter` (`batch_buffer_lifecycle.go:60-61`) xóa prefix `"master:" + connKey` không bao giờ tồn tại ngoài test vì chỉ có `"shadow"` được gán vào `ConnectionRole` (`event_handler.go:429`, `bridge_handler.go:519`); cần xác nhận lại chỗ chữa lỗi `"database is closed"` thực sự nằm ở đâu.
3. **`S2 #2` (`B-DES-10`, `B-LOG-11`):** `sinkworker/worker.go:104-111` gọi `_, _ = w.natsConn.Subscribe(...)` trong hàm khởi tạo, nuốt lỗi không log và không lưu `*nats.Subscription` để `Unsubscribe()` trong hàm `Stop/Close`.
4. **`S3 #1`:** Comment tại `batch_buffer_fanout_cache.go:15` ghi `"gia hạn thêm 1 TTL"` bị lệch với code dòng `21` (`postIngestFailOpenTTL = 5s`).
5. **`S3 #2`:** `shouldSkipDisabledRealtimeBatch` (`transmute_realtime_gate.go:93`) chạy thêm 1 câu query DB (timeout 2s) cho mỗi debounced group và xử lý lỗi theo hướng fail-open (`return err == nil && disabled`), trái ngược với `filterRealtimeMasterTargets` ở dòng `176` (trả lỗi để retry).

## 2. Ràng buộc Thực thi (Technical Constraints từ `GEMINI.md` & `lessons/INDEX.md`)
- **`L084` (Exhaustive Producer Label Inventory On Shared Subjects & Consistent Gate Error Semantics — bài học vừa ghi nhận theo Rule #5):** Bắt buộc kiểm kê 100% điểm phát thực tế vào `cdc.cmd.transmute-shadow`, bảo toàn nguyên vẹn mọi nhãn khác rỗng ngoài luồng thời gian thực, tách riêng thông điệp dọn rác không sự kiện (`recon_tier_a.go`), quản lý trọn vòng đời đăng ký NATS (`subs` + `Close()` + log lỗi) và thống nhất ngữ nghĩa trả lỗi retry giữa các tầng cổng lọc.
- **`L049` (`NOW <= HEAD`):** Giữ toàn bộ các file lớn (`transmute_handler.go`, `MasterRegistry.tsx`, `ReconPipelineGrid.tsx`) không vượt quá số dòng `HEAD` và không nhồi `if/else` vào `forbidden_ifelse_files` (`recon_tier_a.go`).
- **Rule #1, #9, #13 (Brain Propose-Only):** Xác minh 100% bằng chứng `file:line`, chạy `DG0`, lập **ĐÚNG 1 PHƯƠNG ÁN TỐI ƯU NHẤT** kèm **Code Demo** trong `09_tasks_solution_realtime_gate_review_recheck.md` + trên chat, qua cổng `DG1/DG2` và **DỪNG CHỜ `APPROVE`** (tuyệt đối không tự ý sửa code khi chưa có lệnh `APPROVE`).
