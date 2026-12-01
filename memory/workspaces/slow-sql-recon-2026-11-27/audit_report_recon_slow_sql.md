---
tier: T2
suffix: recon_slow_sql
project: cdc-cms-service
status: DONE
created_at: 2026-11-27T10:30:00+07:00
---

# Audit & Validation Report — Tối ưu 3 câu SLOW SQL Reconciliation (`cdc-cms-service`)

## (a) Phản biện từng dòng `git diff` & Kiểm soát kích thước (`wc -l`)
- `cdc-cms-service/internal/infra/persistence/recon/recon_read_repo_gorm.go` (`753` dòng — file vốn `666` dòng từ trước, chỉ cập nhật tại chỗ F1 + F2):
  - **F2 (`listLatestPrimary`):** Đổi `smoke_latest` sang `WITH RECURSIVE smoke_loose` với `WHERE shadow_table IS NOT NULL` ở cả anchor và recursive branch, giữ nguyên cast `::text` khớp từng ký tự với `idx_cdc_smoke_result_latest_distinct`, kèm comment cảnh báo phụ thuộc index (`EV-20261127T102821-1e9c`).
  - **F1 (`GetTableHistory`):** Áp `LEAST(r_cnt + s_cnt, countCap)` với `minHistoryCountCap = 1000`, trần cứng `maxHistoryCountCap = 5000`, short-circuit `selectQuery` khi `offset >= maxHistoryCountCap || int64(offset) >= total`, và giữ nguyên nhánh `excludeSmoke=true` chỉ đọc `cdc_reconciliation_report` (`EV-20261127T102821-1e9c`).
- `cdc-cms-service/internal/infra/persistence/system/activity_log_read_repo_gorm.go` (`579` dòng < `600` LOC):
  - **F3 (`GetDailyFlow`):** Push `al.operation IN ('kafka-consumer', 'transmute', 'transmute_sub', 'transmute_poison_pill')` vào `act_filtered`; dùng 6 CTE binding đã khử trùng (`sb_by_id`, `sb_by_schema_tbl`, `sb_by_tbl`, `mb_by_id`, `mb_by_name`, `mb_by_sb`) với `Hash Left Join`, bỏ hoàn toàn `scope_counts`, `so`, `tm_so` không sử dụng (`EV-20261127T102821-1e9c`).
- `cdc-cms-service/internal/infra/persistence/recon/recon_read_repo_perf_test.go` (`147` dòng) & `cdc-cms-service/internal/infra/persistence/system/activity_log_daily_flow_perf_test.go` (`213` dòng):
  - Khóa cứng cả 3 guardrail (EXPLAIN loose index scan + 24h NULL check, F1 cap + deep pagination + excludeSmoke, F3 wall-clock + 1:1 parity với `enrichmentFromClause`) trên PostgreSQL thật (`EV-20261127T102821-1e9c`).

## (b) Phản biện Concurrency, Runtime & Edge Cases (Chống suy diễn Smoke Test)
- **F2 `shadow_table IS NULL`:** Kiểm chứng thực tế `null_shadow_24h=0`, `EXPLAIN (ANALYZE, BUFFERS)` xác nhận dùng `Index Scan using idx_cdc_smoke_result_latest_distinct` và không rơi về `Seq Scan` (`EV-20261127T102821-1e9c`).
- **F1 Deep Pagination (`page=5000`):** Self-healing phát hiện `selectQuery` ban đầu chạy `LIMIT 150000 OFFSET 149970` mất `875.7ms`; đã bổ sung short-circuit `offset >= maxHistoryCountCap` kéo xuống `3.48ms` (`EV-20261127T102821-1e9c`).
- **F3 Parity & Wall-clock:** Đối chiếu 1:1 trên toàn bộ 14 ngày giữa `GetDailyFlow` mới và `enrichmentFromClause` gốc đạt `0` lệch, wall-clock end-to-end (Planning + Execution) `150.60ms < 200ms` (`EV-20261127T102821-1e9c`).
- **Security Gate:** 100% read-only parameterized SQL, không secret/PII, không `git push` (`EV-20261127T102821-1e9c`).

## (c) Bằng chứng Thực thi Vật lý (`EV-...` Receipts)
- `go build ./...`: `PASS` — biên lai `EV-20261127T102817-2f3b` (`exit=0`).
- `go vet ./...`: `PASS` — biên lai `EV-20261127T102820-bc2b` (`exit=0`).
- `go test ./internal/infra/persistence/recon/... ./internal/infra/persistence/system/... -count=1 -v`: `PASS` — biên lai `EV-20261127T102821-1e9c` (`exit=0`):
  - `TestReconReadRepo_ListLatest_UsesLooseIndexScan_RealPostgres`: `PASS` — `16 rows in 2.85ms`, `null_shadow_24h=0`, `Index Scan using idx_cdc_smoke_result_latest_distinct` [`EV-20261127T102821-1e9c`].
  - `TestReconReadRepo_GetTableHistory_CappedCountAndExcludeSmoke_RealPostgres`: `PASS` — `page=1` (`total=1000`, `10.75ms`), `page=5000` (`total=5000`, `3.48ms`), `excludeSmoke=true` (`25` non-smoke rows) [`EV-20261127T102821-1e9c`].
  - `TestActivityLogReadRepo_GetDailyFlow_ParityAndLatency_RealPostgres`: `PASS` — `wall_clock=150.60ms`, `1:1 parity verified across all 14 days with 0 drift` [`EV-20261127T102821-1e9c`].
  - Toàn bộ 6 integration test hiện hữu của `recon` và `system`: `PASS` [`EV-20261127T102821-1e9c`].

## (d) Self-Healing Log & Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)
- **Self-Healing S4/S5:** Lần chạy test đầu (`EV-20261127T102739-e06d`) phát hiện `GetTableHistory(page=5000)` vẫn tốn `875.7ms` vì `selectQuery` chạy `LIMIT 150000 OFFSET 149970` dù `COUNT` đã cap `5000`. Đã tự sửa thêm `fetchLimit` cap và short-circuit `offset >= maxHistoryCountCap`, kéo xuống `3.48ms` (`EV-20261127T102821-1e9c`).
- **Rà soát Lessons cuối phiên:** Tuân thủ đầy đủ `L083`, `L085`, kiểm chứng thực nghiệm bằng 2-way `EXCEPT` + `EXPLAIN (ANALYZE, BUFFERS)` thật trên `cdc_dw` (`EV-20261127T102821-1e9c`).

## (e) Decision Gate (`DG0` / `DG1` / `DG2` / `DG3`)
- `DG0`: `06_laya_summary_dg0_20261127T100413.json` (`PASS`, `EV-20261127T102821-1e9c`).
- `DG1` & `DG2`: `06_laya_summary_dg1_20261127T100607.json`, `06_laya_summary_dg2_20261127T100607.json` (`PASS`, `EV-20261127T102821-1e9c`).
- `DG3`: `06_laya_summary_dg3_20261127T102927.json` (`PASS` với `trusted_rounds: ["r1", "r3"]` sau lần sửa code cuối, `EV-20261127T102821-1e9c`).

## (f) Tổng kết Bàn giao & Definition of Done (G1–G8)
- Đạt đầy đủ G1–G8 và cả 3 guardrail từ User kèm biên lai vật lý `EV-20261127T102817-2f3b`, `EV-20261127T102820-bc2b`, `EV-20261127T102821-1e9c`.
