# 08. Tasks — fix-recon-heal-shadow-missing-2026-11-26 (recon_heal_shadow)

## Task 1: S2 Forensic Investigation — Recon Heal (UI → CMS → Worker → Shadow DB)
- **Context:**
  - FE: `cdc-cms-web/src/components/ExecuteHealModal.tsx`, `cdc-cms-web/src/components/ReconPipelineGrid.tsx`, `cdc-cms-web/src/hooks/useReconStatus.ts`, `cdc-cms-web/src/utils/reconHealPayload.ts`
  - CMS: `cdc-cms-service/internal/api/recon/reconciliation_handler_execute_heal.go`, `reconciliation_handler_heal.go`, `internal/app/commands/recon/recon_async.go`, `internal/infra/messaging/`
  - Worker: `centralized-data-service/internal/handler/recon/recon_execute_heal_handler.go`, `recon_check_heal_handler.go`, `recon_heal_fetch.go`, `recon_heal_route.go`, `recon_base_handler.go`, `internal/handler/shadow/event_handler.go`, `batch_buffer.go`, `batch_buffer_utils.go`, `internal/service/recon/`, `cmd/worker/server_setup.go`
- **Verification:** Read-only code trace + live local DB/log/runtime inspection via `evidence_run.py` (`EV-...`).
- **DoD:** Pinpoint every verified root cause (`VERIFIED` with `file:line`) where Recon detects mismatched/missing rows, Heal reports dispatched/success, yet 0 rows land in Shadow DB.

## Task 2: S2 Forensic Investigation — Debezium MongoDB Connector FAILED on MongoDB Outage
- **Context:**
  - `centralized-data-service/internal/handler/source/sync_handler.go`, `connector_resolver.go`
  - `cdc-cms-service` connector builder, Debezium config (`errors.retry.timeout`, `connection.timeout`, `heartbeat.interval.ms`), and any connector health watchdog/auto-recovery service.
- **Verification:** Read-only code trace + Debezium Connect API/config inspection (if running locally).
- **DoD:** Pinpoint exact root cause why MongoDB connectors transition to terminal `FAILED` requiring manual restart, and identify clean architectural auto-recovery mechanism.

## Task 3: S2.5 Pre-Plan Critique (DG0) + S3 Single Best Solution + Code Demo + DG1/DG2/DG3
- **Context:** `09_tasks_solution_recon_heal_shadow.md`, `audit_report_recon_heal_shadow.md`.
- **Verification:** `laya_gate.py run --stage dg0`, `dg12`, `dg3`; `verify_governance.py --workspace fix-recon-heal-shadow-missing-2026-11-26 --suffix recon_heal_shadow`.
- **DoD:** All Decision Gates `PASS`, governance `PASSED`, zero source files modified, Code Demo presented on chat awaiting User `APPROVE`.
