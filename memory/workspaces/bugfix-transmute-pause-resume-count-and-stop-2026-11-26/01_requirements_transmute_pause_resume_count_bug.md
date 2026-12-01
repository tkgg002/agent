# Requirements: Điều tra & Sửa lỗi Pause dừng sớm ở row 35 và Resume báo `Synced (71 / 36)` trên `payment_bills` (#46)

tier: T2
mode: design-propose-only
workspace: bugfix-transmute-pause-resume-count-and-stop-2026-11-26
suffix: transmute_pause_resume_count_bug
created_at: 2026-11-26T11:31:30+07:00

## 1. Triệu chứng thực tế User báo lỗi (Binding `#46` — `payment_bills`)
- Master: `master_payment_bill_service.payment_bills` (`#46`, shadow `shadow_traitestpbs.payment_bills`, conn `default_master`).
- Trace ID: `d74a1c26…`, Last Seen ID: `119,293,525,803,139,120`, thời điểm `2026-11-26 11:29:28`.
- **Triệu chứng 1:** Shadow đang có ~60k record, nhưng khi chạy và bấm Pause thì job lại báo dừng ở **row 35** (hoặc rất nhỏ so với 60k).
- **Triệu chứng 2:** Khi bấm Resume chạy lại thì chạy lên **`Synced (71 / 36)`** (`rows_affected = 71` > `total_rows = 36`!) rồi báo **`COMPLETED` / `success`** (`Rows Processed: 36`) thay vì chạy tiếp đủ 60k record!

## 2. Yêu cầu điều tra & khắc phục
- **R1 (Truy vết runtime thật — Zero Speculation):** Truy vấn Read-Only trực tiếp `cdc_dw` (`transmute_jobs`, `transmute_schedule`, `sync_runtime_state`, `master_binding #46`, `shadow_binding`, số lượng record thật ở bảng shadow & bảng master) + đọc toàn bộ mã nguồn tính `rows_affected`, `total_rows`, `last_cursor_json`, `isResumedJob`, `run_type` và `checkInterrupt` trong `centralized-data-service` để xác định 100% nguyên nhân gốc.
- **R2 (Đề xuất 1 phương án sửa gốc rễ duy nhất + Code Demo — Propose-Only):** Vá dứt điểm cả 2 gốc lỗi (tính sai `total_rows`/`rows_affected` khiến `rows_affected > total_rows` như `71 / 36`, và lỗi dừng sớm/nhầm cursor/nhầm `run_type` khi Pause → Resume trên Full Sync / Incremental Sync), tái hiện Red → Green bằng test thật trước khi báo Done.
- **R3 (Chống vi phạm bài học & Governance):** Tuân thủ tuyệt đối Propose-Only (chờ `APPROVE` trước khi sửa source code), `DG0` + `DG1/DG2` + `DG3`, `L068` (chuẩn hóa tại Writer), `L111` (OCC), không cheat DB, không `git push`.
