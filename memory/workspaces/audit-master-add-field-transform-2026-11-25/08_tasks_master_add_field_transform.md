# Tasks — audit-master-add-field-transform-2026-11-25

- [x] **T1 (S1):** Khởi tạo workspace `audit-master-add-field-transform-2026-11-25` (`01_requirements`, `05_progress`, `08_tasks`).
- [x] **T2 (S2 — Add/Approve & DDL):** Kiểm tra luồng thêm field, duyệt batch (`PublishMasterCreate`), `MasterDDLGenerator.Apply` (`ADD COLUMN` + `InvalidateRuleCache`) và `UpdateColumnMetadataHandler` (`pending_rename_from`, `pending_type_change`, `transform_fn`).
- [x] **T3 (S2 — Incremental vs Full Sync & OCC):** Kiểm tra nút `"Chạy ngay (tiếp theo)"` vs `"Chạy ngay (toàn bộ)"` (`run_type: "full"`), reset `last_gpay_id = 0` và `isFullSync` bypass OCC trên PostgreSQL, MongoDB, MySQL, ClickHouse.
- [x] **T4 (DG3):** Chạy `laya_gate.py run --stage dg3` kiểm chứng các phát hiện `A-F1..A-F5` (`GATE_FALLBACK :8222 -> :8200`, `trusted_rounds=["r1","r3"]`, 4 ACCEPT + 1 FLAG đã resolve -> `gate: PASS`, `06_laya_summary_dg3_20261125T172241.json`).
- [x] **T5 (S6 Close):** Ghi báo cáo vật lý `13_analysis_master_add_field_transform.md`, append `DONE` vào `05_progress` và chạy `verify_governance.py`.
