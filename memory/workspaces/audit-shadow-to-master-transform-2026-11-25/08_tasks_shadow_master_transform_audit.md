# Tasks — audit-shadow-to-master-transform-2026-11-25

- [x] **T1 (S0/S1):** Đọc `GEMINI.md`, `lessons/INDEX.md`, `04_pipeline_cdc_and_kafka.summary.md` và khởi tạo hồ sơ workspace `audit-shadow-to-master-transform-2026-11-25` (`01_requirements`, `05_progress`, `08_tasks`).
- [x] **T2 (S2 — Worker Engine):** Kiểm tra `TransmuterModule`, chiến lược `transmute/*`, whitelist `transform_registry.go`, directives (`directive_registry.go`, `directive_other_fields.go`), và 3 luồng trigger (`transmute_handler.go`, `transmute_realtime_gate.go`, `transmute_scheduler.go`, `server_setup.go`) trong `centralized-data-service`.
- [x] **T3 (S2 — CMS Service & Web):** Kiểm tra API quản trị Master/Mapping/Preview/Schedules (`router.go`, `create_master.go`, `update_master_spec.go`) trong `cdc-cms-service` và các trang UI (`MasterRegistry.tsx`, `MasterMappingFieldsPage.tsx`, `SourceToMasterWizard.tsx`, `TransmuteSchedules.tsx`) trong `cdc-cms-web`.
- [x] **T4 (DG3):** Chạy `laya_gate.py run --stage dg3` kiểm chứng các phát hiện `A-F1..A-F5` kèm control claims (`>=2 control_false`, `>=1 control_true`) — `gate: PASS` (`06_laya_summary_dg3_20261125T171736.json`).
- [x] **T5 (S6 Close):** Hoàn thiện báo cáo vật lý `13_analysis_shadow_master_transform_audit.md`, cập nhật `05_progress` và chạy `verify_governance.py` tới khi `PASSED`.
