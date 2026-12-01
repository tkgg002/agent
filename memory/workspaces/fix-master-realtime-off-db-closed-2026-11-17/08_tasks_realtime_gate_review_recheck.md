# 08 Tasks — `realtime_gate_review_recheck` (`fix-master-realtime-off-db-closed-2026-11-17`)

## Task List

### T1 — S2 Investigate & S2.5 Pre-Plan Critique (`DG0`): Đối chiếu `file:line` cả 5 mục Review (`S1`, `S2 #1`, `S2 #2`, `S3 #1`, `S3 #2`) [DONE]
- **Context:**
  - Kiểm chứng từng dòng tại `transmute_handler.go:184-196,625`, `transmute_realtime_gate.go:14-97`, `recon_execute_heal_handler.go:280,311`, `recon_check_heal_handler.go:309`, `recon_tier_a.go:566-572`, `batch_buffer_utils.go:45-76`, `batch_buffer_lifecycle.go:55-68`, `sinkworker/worker.go:89-114`, `cmd/sinkworker/main.go:114-148`, `batch_buffer_fanout_cache.go:13-24`.
- **Logs/Test:** Read-only (`grep`, `read_file`) + `$T/laya_gate.py run --stage dg0`.
- **Definition of Done:** Xác định chính xác 100% đúng/sai kèm sắc thái kỹ thuật của cả 5 mục review với bằng chứng `file:line` và vượt qua cổng `DG0`.

### T2 — S3 Single Best Solution + Code Demo + `DG1/DG2` [DONE]
- **Context:**
  - Thiết kế phương án duy nhất tối ưu nhất xử lý dứt điểm `S1`, `S2 #1`, `S2 #2`, `S3 #1`, `S3 #2` trong `09_tasks_solution_realtime_gate_review_recheck.md` kèm **Code Demo** đầy đủ, không đụng vào `forbidden_ifelse_files` (`recon_tier_a.go`), giữ `NOW <= HEAD` trên `transmute_handler.go`.
- **Logs/Test:** `$T/laya_gate.py run --stage dg1` đạt `PASS`.
- **Definition of Done:** Lưu `09_tasks_solution_realtime_gate_review_recheck.md`, append `05_progress_master_realtime_off_db_closed.md`, trình bày kết luận từng điểm + Code Demo trên khung chat, và **DỪNG CHỜ `APPROVE`**.

### T3 — S4 Execute + S5 Final Adversarial Audit + S6 Close [DONE]
- **Context:**
  - Sau khi User `APPROVE`, thực thi code + bổ sung integration test phủ đủ `"heal-seg-a"`, `"prune-seg-a"`, `"recon-heal-legacy"`, và payload rỗng `""` không có `events` của `orphan_prune` (`recon_tier_a.go`) khi `post_ingest` có `is_enabled = false`, cùng test hủy đăng ký `SinkWorker.Close()` và trả lỗi retry khi Control-Plane DB lỗi.
- **Logs/Test:** Chạy qua `$T/evidence_run.py`, `git diff` + `wc -l`, `laya_gate.py run --stage dg3` + `review`, `verify_governance.py`.
- **Definition of Done:** Đạt đủ `G1–G8` + `DG3` kèm biên lai `EV-...` trong `audit_report_realtime_gate_review_recheck.md` và `verify_governance.py` đạt `PASSED` 🟢.
