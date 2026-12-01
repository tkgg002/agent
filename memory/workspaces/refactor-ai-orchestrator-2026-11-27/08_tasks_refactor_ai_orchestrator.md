# 08. Tasks Breakdown — Lộ trình Refactor Tổng thể `ai-orchestrator` (`P0 → P5`)

> **Trạng thái:** `PROPOSE-ONLY` (chờ User `APPROVE` sau khi qua cổng `DG0` + `DG1/DG2`). Mọi task thực thi bên dưới chỉ được mở khóa ở bước `S4 EXECUTE`.

## Pha P0 — Working-Tree Hygiene, Broken Test Fix & Baseline Lock
- **Task P0.1 — Chốt Restore-Point cục bộ & Dọn rác working tree**
  - **Context (`file:line`):** 3 file đang sửa dở (`internal/agentgate/vega_sidecar.go`, `internal/webui/vega_human_gate.go`, `internal/webui/vega_human_gate_test.go`), 6 file backup `.bak_*` (`internal/agentgate/vega_sidecar.go.bak_20261118T1500`, `internal/webui/vega_human_gate*.bak_*`, `sidecar/vegaml/*.bak_*`), và `sidecar/vegaml/__pycache__/`.
  - **Logs/Test:** `git status --short` sạch sau khi commit cục bộ (Rule #15 cấm `git push`), `.gitignore` bổ sung `*.bak_*`, `__pycache__/`, `internal/webui/dist/*.map`.
  - **DoD:** Working tree sạch 100%, không mất 3 thay đổi VegaML hiện có, không còn file `.bak_*` trong repo.
- **Task P0.2 — Sửa bug vỡ test `internal/agentgate` (`LessonsIndexed == 0`) & hợp nhất parser `INDEX.md`**
  - **Context (`file:line`):** `internal/agentgate/kernel_bridge.go:169-176` đang đếm dòng `- L`, sai với format 3 tầng mới của `lessons/INDEX.md` (gây FAIL `internal/agentgate/direct_kernel_exec_test.go:144`), trong khi `internal/webui/task_inspector.go:180-207` nhân bản hàm `CountTotalLessonsInAgentIndex`.
  - **Logs/Test:** `go test -race ./internal/agentgate/...` PASS 100%.
  - **DoD:** Một hàm duy nhất `agentgate.CountLessonsInIndex(agentCoreDir)` hỗ trợ cả header `**Tổng số bài học:**` và fallback dòng; `webui` gọi lại `agentgate`, xóa bản nhân bản.
- **Task P0.3 — Loại bỏ 20+ đường dẫn cứng `/Users/trainguyen/...` & bot username cứng**
  - **Context (`file:line`):** `internal/agentgate/gate.go:20`, `internal/webui/server.go:282,2462`, `internal/webui/task_inspector.go:186,212,468,542,2706,3082`, `internal/webui/repo_memory_store.go:64,333`, `internal/webui/task_chat.go:815`, `internal/webui/subtask_edit_service.go:38`, `internal/runner/antigravity.go:124,328,362`, `internal/webui/telegram_config_persistence.go:95`.
  - **Logs/Test:** `grep -rn "/Users/" internal/ cmd/ --exclude="*_test.go"` trả về 0 kết quả; `go test ./internal/config/... ./internal/runner/...`.
  - **DoD:** Toàn bộ path được resolve động qua `internal/config/paths.go` (`AGENT_CORE_DIR`, `ORCH_WORK_ROOT`, `os.UserHomeDir()`, `exec.LookPath`).

## Pha P1 — Core Architecture Unification (Giải thể `webui` Monolith & Hợp nhất 2 Engine)
- **Task P1.1 — Trích xuất Domain & Application Layer ra khỏi `internal/webui` sang `internal/app/*`**
  - **Context (`file:line`):** `internal/webui/` đang phình 23,985 LOC Go (37 files), gom cả `task_inspector.go` (3,926 LOC), `server.go` (3,208 LOC), `telegram_bridge.go` (2,789 LOC), `task_chat.go` (1,588 LOC), `subtask_wave_engine.go`, `subtask_codegen_muscle.go`, `task_self_heal_loop.go`, `task_llm_bridge.go`.
  - **Logs/Test:** `go vet ./...`, `go test -race ./internal/app/... ./internal/webui/...`.
  - **DoD:** Tách rõ: `internal/app/taskservice` (lifecycle, isolation, wave execution, self-heal), `internal/app/subtask` (decompose, codegen muscle, git apply, overlap guard), `internal/app/architect` (LLM bridge, co-architect chat, repo memory/profile), `internal/adapters/telegram` (bot poller, forum topic, formatter, cards), `internal/adapters/tracker` (Jira/GitHub/Linear), `internal/webui` chỉ còn HTTP/SSE transport (`<= 450 LOC/file`).
- **Task P1.2 — Hợp nhất Engine A (`internal/orchestrator/task_runner.go`) & Engine B (`internal/webui`) qua `ExecutionEngine` Port**
  - **Context (`file:line`):** `internal/orchestrator/task_runner.go:69-1978` và `internal/webui/server.go:1032-1997` (`runSingleStageWithDelay` 796 LOC) đang vận hành 2 pipeline tách biệt.
  - **Logs/Test:** `go test -race ./internal/orchestrator/... ./internal/app/...`.
  - **DoD:** Định nghĩa `ExecutionEngine` & `StageExecutor` port chung; tách `runSingleStageWithDelay` thành từng Stage Handler đơn trách nhiệm (`S1Intake`, `S2Investigate`, `S25Critique`, `S3Solution`, `S4Execute`, `S5Audit`), hủy bỏ trùng lặp giữa CLI/TUI/Daemon/WebUI.
- **Task P1.3 — Chuẩn hóa `RunnerRegistry` (Open-Closed) & `ModelPolicy` tập trung**
  - **Context (`file:line`):** `internal/runner/factory.go:18-48` switch cứng; 91 vị trí hardcode tên model trong `internal/webui/*.go`.
  - **Logs/Test:** `go test -race ./internal/runner/...`.
  - **DoD:** Chuyển sang `runner.Register(name, factoryFn)` + bảng cấu hình `ModelPolicy` 1 nơi duy nhất cho Planner/CoderHigh/CoderStd/QA/Security/Gate; 0 chuỗi model hardcode rải rác.
- **Task P1.4 — Sửa lỗi Concurrency, Side-Effect-on-GET & Memory Leak**
  - **Context (`file:line`):** Data race `s.IndexedLessons` (`server.go:2466-2468`), mutating `ensureTaskIsolation` trong GET `/api/dashboard` (`server.go:2474`), ring buffer thiếu trên `appendPaneLog` (`server.go:2326-2335`), tách `bootstrap.go` cho `cmd/orchestrator/daemon_cmd.go:38-91` vs `235-285`.
  - **Logs/Test:** `go test -race ./internal/webui/...` dưới tải đồng thời (`t.Parallel()` + concurrent GET/POST).
  - **DoD:** `GET /api/dashboard` (và các endpoint đọc mới) 100% side-effect-free & race-free; log pane dùng `RingBuffer(cap=500)`; `cmd/orchestrator` có duy nhất 1 hàm `bootstrapRuntime`.
- **Task P1.5 — Phân cấp 3 Tầng `Story → Task → SubTask (Optional)` (Bỏ Epic) + Tích hợp Jira Auto-Fill & `/brd_review`**
  - **Context (`file:line`):** `internal/queue/store.go:110-130`, `internal/webui/task_llm_bridge.go:238` (đang ép cứng 2–4 subtasks), `agent/tooling/brd_review/{fetch_jira,lint,trace_check}.py`.
  - **Logs/Test:** Unit & integration tests cho CRUD Story + Jira link fetch (mock/offline `--from-json`) + `/brd_review` (`B0→B5`, cấm ghi ngược Jira) + Auto-Break Tasks/SubTasks trạng thái `DRAFT_PROPOSED` (scheduler bỏ qua tới khi User Approve) + Task `execution_mode = direct | subtasks`.
  - **DoD:** Bỏ hoàn toàn Epic; Story chỉnh sửa được 100% + lưu `story_revisions` + cảnh báo BRD Drift; Task bổ sung được BRD Description và SubTask hoàn toàn optional do User quyết định.
- **Task P1.6 — Lõi Vận hành AI (Patch-First Muscle + Context Budget) & Persistent Queue-Run-Wave Engine**
  - **Context (`file:line`):** `internal/webui/server.go:1131-1195` (`executeAllSubTasksWaveByWave` chạy tuần tự), `internal/webui/subtask_codegen_muscle.go:228-253` (one-shot whole-file JSON 60s + gọi cứng `runTracedAntigravityComplete`), `internal/webui/task_llm_bridge.go:249`.
  - **Logs/Test:** `go test -race ./internal/app/scheduler/... ./internal/app/subtask/...` kiểm chứng Wave 0 chạy song song thật bằng `errgroup` + `FileOverlapGuard` + Wave Barrier 3-way merge + Lease/Heartbeat recovery + Worker-Free Human Gate.
  - **DoD:** 100% LLM gọi qua `RunnerRegistry` + Decorator Stack; Muscle chạy Patch-First trong Worktree; Queue Dispatcher duy nhất phục vụ cả Web CMS, Telegram & Daemon.
- **Task P1.7 — Hệ thống Vòng đời Tùy biến (`StepRegistry` + `WorkflowDefinition`) & `Wave-Extent` Hub**
  - **Context (`file:line`):** `internal/webui/server.go:1193` (hardcode gọi Telegram cuối wave), `internal/webui/subtask_wave_engine.go:16-120` (dotfile ẩn `.user-approved`/`.subtask-stage`).
  - **Logs/Test:** Unit tests CRUD Workflow Template riêng cho `story`/`task`/`subtask`, thêm/bớt/đổi thứ tự step, chạy lẻ 1 step tùy biến, Static Graph Validator, và test bật/tắt `WaveExtent` (`telegram`, `web_cms`, `vegaml_flywheel`, `audit_receipt`).
  - **DoD:** 3 vòng đời mặc định tách biệt, cấu hình động không sửa code; 0 dotfile ẩn điều khiển trạng thái; mọi tích hợp ngoài chạy qua interface `WaveExtent`.

## Pha P2 — Operations, Security & Runtime Lifecycle Hardening
- **Task P2.1 — Graceful Shutdown (`SIGINT`/`SIGTERM`) & Goroutine Supervisor**
  - **Context (`file:line`):** `cmd/orchestrator/daemon_cmd.go:93-104,219-226,294-301`, `internal/webui/server.go:281-332`, `internal/webui/telegram_bridge.go:2439-2540`, `internal/webui/vega_human_gate.go:181`.
  - **Logs/Test:** Test tích hợp gửi `SIGINT`/cancel context xác nhận HTTP server, Telegram poller, Bus subscriber, và Vega outbox worker dừng sạch trong `<5s` không leak goroutine (`goleak` hoặc kiểm chứng `WaitGroup`).
  - **DoD:** Dùng `signal.NotifyContext`, `errgroup`/`sync.WaitGroup`, `httpSrv.Shutdown(ctx)`, không spawn goroutine trong constructor `NewServer` (chuyển sang `Start(ctx)`/`Shutdown(ctx)`).
- **Task P2.2 — Khóa Bảo mật Shell Execution, Local Session Auth & Mã hóa Credentials**
  - **Context (`file:line`):** `internal/webui/server.go:394,609-636,2200-2202`, `cmd/orchestrator/daemon_cmd.go:34`, `internal/webui/telegram_config_persistence.go:18,70`.
  - **Logs/Test:** Security unit tests xác nhận: request thiếu Origin/Token bị `403`, bind non-loopback yêu cầu cờ `--allow-remote` + bearer token, shell slot C chạy allowlist/sandboxed argv (không `sh -c` tự do), Telegram/Tracker token mã hóa AES-256-GCM hoặc đọc từ ENV/Keychain.
  - **DoD:** Đóng hoàn toàn lỗ hổng RCE qua CSRF/DNS-rebinding và plaintext token trên đĩa.
- **Task P2.3 — Khép vòng VegaML Outbox Replay Worker, Observability (`/healthz`, `/readyz`) & CI/Makefile**
  - **Context (`file:line`):** `internal/webui/vega_human_gate.go:147-166` (write-only `vega-outbox/pending.jsonl`), `.github/` rỗng, `Makefile:10,34` gọi `golangci-lint` chưa cài, `bin/orchestrator` lệch thời gian build so với source.
  - **Logs/Test:** Unit test replay outbox khi mock VegaML chuyển offline -> online; chạy `make check` + `python -m unittest discover -s sidecar/vegaml`.
  - **DoD:** Outbox tự replay có backoff + compaction; bổ sung `/healthz`, `/readyz`, structured `slog` JSON; thêm `.github/workflows/ci.yml`; `Makefile` có `ui-build`, `build` tự động nhúng asset mới nhất (L038), và graceful fallback nếu thiếu `golangci-lint`.

## Pha P3 — Split REST API, Typed Delta SSE & Decoupled Test Suite
- **Task P3.1 — Tách God-Endpoint `/api/dashboard` thành Resource APIs + Typed Delta SSE**
  - **Context (`file:line`):** `DashboardResponse` 51 fields (`server.go:198-250`), `handleSSEStream` chỉ emit `event: update` (`server.go:2320`), `app.js:86-97` fetch lại toàn bộ dashboard mỗi tick không debounce.
  - **Logs/Test:** Benchmark & integration tests xác nhận payload delta `<5KB` (thay vì full dump + subprocess git), giữ backward-compatible `/api/dashboard` (hoặc `/api/v1/*` song song) trong giai đoạn chuyển giao.
  - **DoD:** Các endpoint tách gọn (`/api/v1/overview`, `/api/v1/tasks`, `/api/v1/tasks/{key}`, `/api/v1/tasks/{key}/artifacts`, `/api/v1/tasks/{key}/chat`, `/api/v1/tasks/{key}/logs`, `/api/v1/dag`, `/api/v1/agents`, `/api/v1/settings/*`) + SSE typed events (`task.progress`, `task.stage`, `pane.log`, `gate.status`) kèm heartbeat 15s & `Last-Event-ID`.
- **Task P3.2 — Tách Test Suite Nhanh (Hermetic Unit) khỏi Live Repo Integration Tests**
  - **Context (`file:line`):** `internal/webui/server_test.go` (2,924 LOC) hardcode `/Users/trainguyen/Documents/work/data-hub/...`, grep thẳng raw CSS trong `/app.css` (`server_test.go:86`) và khiến `go test ./...` treo >2 phút.
  - **Logs/Test:** `go test -race ./...` (default hermetic) hoàn tất `<15s`; `go test -tags=integration ./...` chạy riêng khi kiểm thử live repo.
  - **DoD:** 100% unit tests dùng `t.TempDir()` + fixture repo git giả lập chuẩn, xóa kiểm tra chuỗi CSS thô khỏi Go test (chuyển sang frontend Vitest/Playwright).

## Pha P4 — UX/UI Refactor sang `Glassmorphism-Dashboard-UI-Design` (`web/` -> `go:embed`)
- **Task P4.1 — Khởi tạo Workspace Frontend `web/` (Vite + React + TypeScript + Tailwind v4) & Design Token Glassmorphism**
  - **Context (`file:line`):** `internal/webui/static/*` (9,705 LOC vanilla, 0 `backdrop-filter`, 0 `@media`, 65 `!important`, 30 `class="hidden"` chết, 58 `.innerHTML`, 50 inline `onclick=`, hardcoded `?v=20261105c`).
  - **Logs/Test:** `cd web && npm run build && npm test`; output đổ vào `internal/webui/dist/` được nhúng qua `//go:embed all:dist`.
  - **DoD:** Xây dựng hoàn chỉnh **Glassmorphism Design System** (Ambient Aurora Canvas, 3 cấp độ kính mờ Selective Glass Surface `--glass-shell`, `--glass-card`, `--glass-matte-code` bảo toàn độ tương phản WCAG AA >= 4.5:1 cho code/diff/log, Dark + Light Glass theme switch, Responsive `>=1440px` / `1024-1439px` / `<1024px`, `prefers-reduced-motion`).
- **Task P4.2 — Tái kiến trúc Information Architecture (IA) theo Glassmorphism Dashboard**
  - **Context (`file:line`):** Hiện dồn 11 nút header + 12 nút context bar + 9 tab inspector + inline chat + split console vào 1 viewport rối mắt (`index.html:13-455`).
  - **Logs/Test:** Playwright/Vitest visual & interaction tests cho 4 không gian cốt lõi:
    1. **Overview & Autopilot Command Center** (KPI Glass Cards: Active Tasks, Gate Health, VegaML Status, Token/Cost Ledger + Compact 6-Stage Glass Pipeline + Split Artifact/Diff Reader).
    2. **Hierarchical Wave 0..N DAG Canvas** (Interactive Pan/Zoom Glass Nodes + Smooth Cubic Bezier Paths + Filter Chips + Slide-over Sub-Task Drawer).
    3. **Multi-Agent Terminal Deck (Slots A..K)** (Bento Glass Grid + Ring-buffered Virtualized Logs + Safe Command Input).
    4. **Slide-Over Drawers & Modals** (Co-Architect Chat Drawer trượt mượt từ cạnh phải thay vì ép dẹt màn hình; Task Intake Modal; Settings Drawer: CLI/Model Routing, Telegram, VegaML Human Gate).
  - **DoD:** Giảm >50% visual clutter trên viewport chính, 0 `innerHTML` XSS, SSE delta update không mất scroll/focus, nhúng 100% vào `./bin/orchestrator` (single binary, không cần Node.js lúc chạy).

## Pha P5 — Deprecation, TUI/CLI Alignment & Full Verification
- **Task P5.1 — Xóa legacy `internal/webui/static/*` cũ sau khi xác nhận parity & dọn lệnh CLI chết**
  - **Context (`file:line`):** `cmd/orchestrator/main.go:47-54` (`resume`/`monitor` stub), `internal/tui/` (16,513 LOC — cần chốt với User giữa giữ làm thin adapter hay archive).
  - **Logs/Test:** `make build && go vet ./... && go test -race ./... && .orchestrator/vega-venv/bin/python -m unittest discover -s sidecar/vegaml`.
  - **DoD:** `bin/orchestrator` rebuild mới nhất, `orchestrator daemon --once` & `orchestrator ui` chạy mượt 100%, cập nhật `README.md`, `README_START.md`, `.agent-project.json`.
