# 08. Tasks — Full Code Review `data-hub` (`cdc`, `api`, `cms`)

## T1 — Khảo sát Phạm vi & Tóm tắt Đã Làm Gì (`S2` + `R0`)
- **Context:** Working tree (`M` + `??`) và `HEAD` (`origin/develop`) của:
  - `/Users/trainguyen/Documents/work/data-hub/centralized-data-service` (`cdc`)
  - `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service` (`api`)
  - `/Users/trainguyen/Documents/work/data-hub/cdc-cms-web` (`cms`)
- **Action:** Đọc toàn bộ `git diff HEAD` + toàn bộ file untracked mới (`??`) trên cả 3 repo, đối chiếu với commit gần nhất `fix update db master` (`e82ed6e`, `dba21d8`, `933396b`) để phân nhóm rõ các hạng mục tính năng/bugfix đã thực hiện.
- **DoD:** Lưu scope & phân rã đầy đủ từng luồng nghiệp vụ đã làm qua 3 tầng `cdc ↔ api ↔ cms`.

## T2 — Rà soát Chuyên sâu 4 Lăng kính & Đối chiếu Cross-Repo (`R1–R4`)
- **Context:** Toàn bộ hunks thay đổi + callers liên quan (`CP-1..CP-5`, NATS `cdc.config.reload`, API routes, React UI components).
- **Action:** So khuôn (`R3.0`), kiểm tra Design Pattern (`layer_order`, `god_file_loc`, `forbidden_ifelse_files`), Logic/Concurrency/Teardown (`G5`, `L087`, `L091`), Cross-Repo Contract (`cdc ↔ api ↔ cms`), và Security (`L104`, PII/Secret).
- **DoD:** Mọi phát hiện đều gắn `REF: <abs_path>:<start>-<end>` và trích dẫn code thật; phân biệt rõ `VERIFIED` vs `HYPOTHESIS`.

## T3 — Thực thi Kiểm chứng Thực tế (`EV-...`) & Cổng Kiểm Định (`DG0`, `DG1/DG2`, `DG3`)
- **Context:** Build/vet/test/lint thực tế trên cả 3 repo qua `evidence_run.py` + kiểm chứng lỗi phát hiện được.
- **Action:** Chạy `evidence_run.py` lấy biên lai `EV-...`; chạy `laya_gate.py` (`dg0`, `dg1`, `dg3`) kiểm chứng claims và giải pháp đề xuất (`09_tasks_solution_datahub_3repos.md`).
- **DoD:** Tất cả cổng `laya_gate.py` đạt `PASS`, hoàn tất `review_report_datahub_3repos.md`, `09_tasks_solution_datahub_3repos.md`, `audit_report_datahub_3repos.md`, và `verify_governance.py --workspace review-datahub-3repos-2026-11-19 --suffix datahub_3repos` đạt `PASSED`.

## T4 — Thực thi S4 Vá Triệt Để `F-01..F-05` Sau Khi Có Lệnh `APPROVE` & Kiểm Định S5/S6
- **Context:** Đã có lệnh `APPROVE` từ User cho toàn bộ 5 phát hiện:
  - `F-01` (`cdc-cms-service`: `internal/domain/master/connection_secret_guard.go`, `connection_dsn.go:279-284`, `update_master_connection.go:156-177`, `master_registry_handler_connections.go:86-205`, `master_registry_handler_connections_probe.go:58-190`)
  - `F-02` (`centralized-data-service`: `internal/repository/master/master_binding_repo.go:203-218`)
  - `F-03` (`cdc-cms-web`: `src/components/master/masterScheduleUtils.ts:11-30`, `src/components/ReconPipelineGrid.tsx:1332-1350,1609-1624`)
  - `F-04` (`centralized-data-service`: `internal/server/server_config_reload.go:16-61`, `server_setup.go:503-506`; `cdc-cms-service`: `internal/api/system/nats_monitor_governance.go:72-93`, `nats_monitor_handler_test.go:155`)
  - `F-05` (`centralized-data-service`: `internal/handler/shadow/batch_buffer_fanout.go:212-235`, `internal/sinkworker/worker.go:433-458`)
- **Action:** Lưu restore-point patch local, cập nhật code đúng SRP + viết unit/integration tests Red→Green, chạy `evidence_run.py` trên cả 3 repo + runtime probe `repro_datahub_audit.py` xác nhận Green 100%, chạy lại `DG3` (`laya_gate.py`) và cập nhật `audit_report_datahub_3repos.md`.
- **DoD:** Tất cả `F-01..F-05` được vá sạch, test mới + test cũ + runtime probe đều `exit=0` qua `evidence_run.py`, `DG3` `PASS`, `verify_governance.py` `PASSED` 🟢, không chạy `git push`.

## T5 — Thực thi S4 Vòng 2 Vá Triệt Để `AF-01`, `AF-02`, `AF-04` & Đồng Bộ Spec `AF-03` Sau Khi Có `APPROVE`
- **Context:** User đã `approve` các phát hiện từ Post-Done Adversarial Audit:
  - `AF-01`: `cdc-cms-service/internal/api/master/master_registry_handler_connections_probe_sql.go:96-160` (che thông tin nhạy cảm bằng `SanitizeMasterConnectionString` cho MySQL & ClickHouse).
  - `AF-02`: `cdc-cms-service/internal/api/master/master_registry_handler_connections_probe.go:66-146` (đồng bộ định danh dòng `active` qua `connID > 0`, chặn rò rỉ/nạp DSN của dòng `inactive`).
  - `AF-03`: đồng bộ đặc tả mục 2 của `09_tasks_solution_datahub_3repos.md` khớp 1:1 với `SELECT EXISTS (... is_active = false OR schema_status <> 'approved')` (`L026`/`L049`).
  - `AF-04`: `cdc-cms-web/src/components/master/masterScheduleUtils.ts:40-46` (không fallback sang bảng khác schema khi `pipelineMasterName` đã chỉ định rõ `schema`).
- **Action:** Lưu restore-point patch local, cập nhật code + viết test tích hợp trên PostgreSQL `:5433` thật & NodeJS/TS probe, chạy `evidence_run.py` (`go test -v`, `tsc -b`, `vite build`, `eslint`), chạy `laya_gate.py` (`review` Mode B + `run --stage dg3` Mode A) và `verify_governance.py`.
- **DoD:** Tất cả `AF-01..AF-04` được đóng sạch, 0 test `SKIP` trên luồng kiểm chứng, `DG3` `PASS`, `verify_governance.py` `PASSED` 🟢, không chạy `git push`.
