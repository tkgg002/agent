---
tier: T2
project: ai-orchestrator
repo_path: /Users/trainguyen/Documents/work/ai-orchestrator
mode: propose-only
created_at: 2026-11-27T14:25:00+07:00
dg0_gate: PASS (06_laya_summary_dg0_20261127T142348.json)
---

# 09. Tasks Solution — System Design, Design Pattern Catalog & Phương án Refactor Tổng thể `ai-orchestrator`

> **Định hướng cốt lõi (đã chốt cùng User 2026-11-27):** **System Design + Design Pattern + Core/Vận hành** là xương sống (80% trọng tâm). Tầng giao diện Web chỉ là **1 Extension (Driving Adapter)** đứng sau REST API + Typed Event Stream, định hướng chuyển từ **dark-mode kiểu terminal → Bright User-Centric CMS** (sáng, thoáng, trực quan cho người quản trị công việc; Soft Glassmorphism là chất liệu bề mặt tham khảo).

---

## 0. System Design & Bộ Design Pattern Chuẩn của `ai-orchestrator`

### 0.1. System Design — Kiến trúc 5 Mặt phẳng & Hợp đồng Vận hành

`ai-orchestrator` là một **Local-First Multi-Agent Software Engineering Control Plane & Execution Engine**: tiếp nhận công việc, xếp hạng ưu tiên 0-token, lập kế hoạch & phân rã đồ thị phụ thuộc `Wave 0..N`, thực thi sửa mã trong **Git Worktree cô lập đa-repo**, cưỡng chế hiến pháp `/agent` + cổng kiểm định Neural (`VegaML/Laya`), tự chữa lỗi có kiểm soát (`Self-Heal Circuit`), và mở cổng duyệt người dùng qua bất kỳ Extension nào (Web CMS, Telegram, CLI/Daemon).

#### (A) 5 Mặt phẳng Kiến trúc (5-Plane Architecture)

| Mặt phẳng (Plane) | Vai trò & Ranh giới Trách nhiệm | Thành phần vật lý sau refactor |
| :--- | :--- | :--- |
| **1. Ingestion & Triage Plane** *(0 LLM Token)* | Kéo/nhận task (Manual/BRD/Jira/GitHub/Linear), lọc sạch secret (`H3 MaskSecrets`), tính điểm ưu tiên `0..100` + tăng trọng số từ lịch sử bài học FTS5 BM25. | `internal/scout`, `internal/sorter`, `internal/adapters/tracker` |
| **2. Control & Workflow Plane** *(Single Orchestration Core)* | Quản trị vòng đời Task & Fractal Sub-Task bằng **1 Máy trạng thái duy nhất (FSM)**, lưu bền vững tại **1 nguồn sự thật (SQLite WAL)** — xóa bỏ hoàn toàn 5 nguồn trạng thái chồng chéo hiện tại (SQLite + dotfile `.user-approved`/`.subtask-stage` + JSON + in-memory + beads). | `internal/core/{domain,ports}`, `internal/app/taskservice`, `internal/queue` |
| **3. Isolated Execution Plane** *(Workers & Sandboxes)* | Lập lịch song song theo `Wave 0..N` (Kahn Topological Sort + `OverlapGuard`), cấp phát **Git Worktree cô lập + Restore-Point SHA** cho từng nhánh/repo, hợp nhất 3 chiều (`git merge-file`), định tuyến model qua `ModelPolicy` & `RunnerRegistry`. | `internal/app/subtask`, `internal/app/architect`, `internal/runner`, `internal/gitclient` |
| **4. Governance, Knowledge & Learning Plane** | Cưỡng chế cổng cứng 0-token (`H3`, `H4b`, `H5`, `go vet/test`, Evidence Receipt `EV-...`), chạy cổng kiểm định Neural (`VegaML :8222` / fallback `Laya :8200`), đẩy phản hồi duyệt thật qua **Transactional Outbox** (`outbox_events`), quản trị tri thức FTS5 BM25 (`INDEX.md` + Repo Memory). | `internal/agentgate`, `internal/memory`, `sidecar/vegaml` |
| **5. Pluggable Delivery & Extension Plane** *(UI chỉ là Extension)* | Mọi kênh giao tiếp (**Web CMS**, **Telegram Bot**, **CLI/Daemon**, tùy chọn **TUI**) đều là **Thin Driving Adapters**: chỉ gửi **Command** vào lõi, đọc **Query Read-Model**, và nghe **Typed Domain Events** qua `EventHub`. Có thể tắt hoặc thay hoàn toàn UI mà 0 dòng Core bị sửa. | `internal/adapters/{webui,telegram}`, `cmd/orchestrator`, `web/` |

#### (B) Máy trạng thái Chuẩn & Single Source of Truth (FSM + Persistence)

```mermaid
stateDiagram-v2
    [*] --> RAW: Scout / User CreateTask
    RAW --> PRIORITIZED: Sorter (0-token + FTS5)
    PRIORITIZED --> PLANNING: Command Plan (S1 -> S2 -> DG0 -> S3)
    PLANNING --> NEEDS_APPROVAL: DG1+DG2 PASS (Human Gate)
    PLANNING --> PAUSED: Cancel / Crash Recovery
    NEEDS_APPROVAL --> PLANNING: Command RevisePlan
    NEEDS_APPROVAL --> EXECUTING: Command Approve (S4 Wave 0..N)
    EXECUTING --> AUDITING: All Waves Merged (S5 QA/Sec/DG3)
    EXECUTING --> PAUSED: Command Stop / Shutdown
    AUDITING --> EXECUTING: Self-Heal Circuit CLOSED (New defect / progress)
    AUDITING --> ESCALATED: Circuit OPEN (same signature >= 3 or hardCap)
    AUDITING --> DONE: Hard Gates + DG3 PASS + Outbox Feedback
    ESCALATED --> PLANNING: Human Re-plan
    PAUSED --> PLANNING: Resume Phase 1
    PAUSED --> EXECUTING: Resume Phase 2
```

- **Chấm dứt trạng thái phân mảnh:** Loại bỏ hoàn toàn cơ chế kiểm tra file ẩn `.user-approved`, `.subtask-stage`, `.audit-remediation-ready` (`subtask_wave_engine.go:63-80`, `task_self_heal_loop.go:90-97`). SQLite WAL (`queue.db`) là **Single Source of Truth** duy nhất với 6 bảng chuẩn hóa: `tasks`, `sub_tasks`, `stage_runs`, `approvals`, `autopilot_rounds`, `outbox_events`. File `.md`/`.patch` trên đĩa chỉ là **Immutable Artifact Payload** được trỏ bằng đường dẫn + SHA-256 hash.
- **Concurrency, Recovery & Security Boundary:**
  - *Per-Task Lock + Bounded Worker Pool:* Mỗi task chỉ chạy tối đa 1 lifecycle tại 1 thời điểm (chống double-click/webhook đua nhau); các sub-task cùng wave chạy song song qua `errgroup` giới hạn `MaxParallelSubTasks`.
  - *Crash Recovery:* Khi process tắt/restart, mọi bản ghi `PLANNING`/`EXECUTING` còn dở tự chuyển an toàn về `PAUSED` từ checkpoint `stage_runs` — không mất dữ liệu, không corrupt WAL.
  - *Security Boundary:* Mặc định bind loopback `127.0.0.1`, Origin/CSRF guard cho mọi mutating request, `--allow-remote` bắt buộc Bearer Token, Slot C dùng `SafeCommandRunner` (argv + allowlist, bỏ `sh -c`), SecretStore mã hóa `AES-256-GCM` / ENV.

### 0.2. Design Pattern Catalog (12 Mẫu Thiết kế Cốt lõi của Hệ thống)

| # | Nhóm | Design Pattern | Thành phần áp dụng | Hợp đồng (Interface / Cơ chế) | Giải quyết vấn đề gì? |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | Kiến trúc | **Hexagonal Architecture (Ports & Adapters)** | Toàn repo (`core/ports` ← `app/*` ← `adapters/*`) | Lõi chỉ biết Interface (`Port`); Web CMS, Telegram, SQLite, Git, VegaML là Adapter ngoài. | Xóa tận gốc Split-Brain & `webui` ôm 23.9K LOC core (`F1`). |
| **2** | Kiến trúc | **CQRS (Command / Query Separation)** | `TaskCommandService` vs `ReadModelQueryService` | Mutate đi qua Command (transaction + domain event); mọi API `GET` 100% read-only từ Projection/Cache. | Diệt mutating GET (`ensureTaskIsolation`), data race `IndexedLessons` & bão `git` (`F3`, `F11`). |
| **3** | Hành vi | **Finite State Machine (State Pattern)** | `internal/app/taskservice/fsm.go` | Bảng `AllowedTransitions[State][Event] -> NextState` duy nhất cho Task & Sub-Task. | Diệt 5 nguồn trạng thái chồng chéo & dotfile ẩn. |
| **4** | Hành vi | **Pipeline / Chain of Responsibility** | `StagePipeline` (`S1Intake..S5Audit`) | Mỗi stage implement `StageExecutor.Execute(ctx, *StageContext) error`. | Xóa hàm quái vật `runSingleStageWithDelay` 796 LOC (`F2`). |
| **5** | Khởi tạo | **Registry + Strategy Pattern (Open-Closed)** | `runner.Registry`, `tracker.Registry`, `LanguageCheckStrategy` | Thêm LLM runner/tracker/ngôn ngữ mới = 1 file driver + `Register(...)`, 0 `switch` sửa core. | Thay `switch cfg.Runner` (`factory.go:18-48`) & 91 chỗ hardcode model (`F3`). |
| **6** | Cấu trúc | **Decorator Pattern** | `LLMRunner` stack (`Base → Skill → Budget → RateLimit → TraceLedger`) | Bọc cross-cutting concerns không làm phình driver LLM. | Tách gọn tracing/budget khỏi logic nghiệp vụ. |
| **7** | Hành vi | **Observer / Pub-Sub (Typed Event Bus)** | `EventHub` → `SSE Hub`, `Telegram`, `AuditLog`, `TUI` | Core phát sự kiện miền có kiểu (`TaskStageChanged`, `StepProgressed`, `PaneLogAppended`); extension tự nghe. | Tách hoàn toàn Core khỏi UI & Telegram; mở khóa Typed Delta SSE (`F11`). |
| **8** | Độ tin cậy | **Transactional Outbox Pattern** | Bảng `outbox_events` + `VegaOutboxReplayWorker` | Ghi feedback Human Gate cùng transaction duyệt; worker nền retry backoff đẩy về VegaML `:8222`. | Thay `pending.jsonl` write-only mồ côi (`F8`). |
| **9** | Độ tin cậy | **Circuit Breaker + Bounded Retry** | `SelfHealCircuit` (`internal/app/taskservice/self_heal.go`) | Đếm `sameSignatureStallCount`; chạm `>= 3` hoặc `hardCap` mở mạch `OPEN → ESCALATED` (Rule #15). | Ngăn vòng lặp tự sửa vô hạn đốt token. |
| **10** | Đồng thời | **DAG Topological Scheduler + Bounded Worker Pool + Saga Restore-Point** | `WaveScheduler` (Kahn sort) + `WorktreeSandbox` | Thực thi song song theo Wave với `errgroup`; thất bại rollback sạch về `RestorePoint SHA`. | Bảo toàn an toàn multi-repo & tránh xung đột file. |
| **11** | Bảo mật | **Proxy / Guard Middleware + Repository Pattern** | `LocalSecurityMiddleware`, `SafeCommandRunner`, `EncryptedSecretStore`, `TaskRepository` | Tách kiểm soát truy cập, mã hóa secret và SQLite persistence khỏi domain. | Bịt RCE `sh -c`, CSRF/DNS-rebinding, plaintext token (`F6`). |
| **12** | Vòng đời | **Supervisor / Managed Lifecycle Pattern** | `cmd/orchestrator/bootstrap.go` (`Service{Start, Shutdown}`) | Quản lý đồng bộ mọi goroutine nền qua `signal.NotifyContext` + `sync.WaitGroup`. | Chấm dứt goroutine mồ côi & tắt ngang hỏng WAL (`F5`). |

---

## 1. Tóm tắt Hiện trạng Định lượng & Bảng Phát hiện (`F1..F12`)

Khảo sát toàn diện `/Users/trainguyen/Documents/work/ai-orchestrator` (trạng thái thực tế ngày 2026-11-27):
- **Quy mô codebase:** `252` file Go (`71,043` LOC), `8` file Web UI tĩnh (`9,705` LOC), `10` file Python sidecar VegaML (`1,783` LOC).
- **Trạng thái kiểm định baseline:** `go vet ./...` PASS; `sidecar/vegaml` `unittest` PASS (`25/25` in `24.9s`); **`go test ./internal/agentgate` FAIL** (`direct_kernel_exec_test.go:144` vì `LessonsIndexed: 0`); `go test ./...` bị nghẽn >2 phút ở `internal/webui` do test phụ thuộc repo thật ngoài workspace.
- **Trạng thái làm việc:** `17` file Go non-test vượt ngưỡng God-file `>600 LOC`; `3` file đang sửa dở + `6` file `.bak_*` + `./bin/orchestrator` build cũ (`Nov 5`) lệch so với source mới nhất (`Nov 18`).

| Mã | Trụ cột | Phát hiện cốt lõi | Bằng chứng vật lý (`file:line`) | Mức độ | Pha xử lý |
| :--- | :--- | :--- | :--- | :---: | :---: |
| **F1** | Core | **Split-Brain 2 Engine & Đảo ngược phân lớp:** `internal/webui` phình `23,985` LOC Go ôm trọn Wave Engine, Codegen Muscle, Git Apply, Self-Heal, LLM Bridge, Repo Memory, Telegram Bot; còn `internal/orchestrator/task_runner.go` (`1,978` LOC) + `internal/agent` (`7,328` LOC) chạy tách biệt, chỉ nối với `webui.Server` ở 4 điểm. | `internal/webui/server.go:263,315,1371,2216,2383`, `internal/webui/subtask_wave_engine.go:16`, `internal/orchestrator/task_runner.go:69` | **P0** | P1 |
| **F2** | Core | **17 God-Files (`>600 LOC`) & hàm khổng lồ:** `task_inspector.go` (`3,926` LOC), `server.go` (`3,208` LOC, hàm `runSingleStageWithDelay` dài `796` LOC), `telegram_bridge.go` (`2,789` LOC), `task_chat.go` (`1,588` LOC), `task_runner.go` (`1,978` LOC), `coder.go` (`1,853` LOC). | `internal/webui/server.go:1201-1997`, `internal/webui/task_inspector.go:1-3926`, `internal/webui/telegram_bridge.go:1-2789` | **P0** | P1 |
| **F3** | Core | **Data Race, Mutating GET & Memory Leak:** `BuildDashboardResponse` ghi đè `s.IndexedLessons` không khóa `s.mu` và gọi `ensureTaskIsolation` (`git worktree add` + `git rev-parse`) ngay trong HTTP GET; `appendPaneLog` phình slice vô hạn; `runner/factory.go` switch cứng + `91` lần hardcode tên model trong `internal/webui`. | `internal/webui/server.go:2326-2335,2466-2476`, `internal/runner/factory.go:18-48` | **P0** | P1 |
| **F4** | Core | **Vỡ contract `agentgate` & Duplicate Bootstrap:** `kernel_bridge.go` chỉ đếm dòng `- L` trong `INDEX.md` khiến `LessonsIndexed=0` (vỡ test `agentgate`), trong khi `task_inspector.go` copy viết bản parser riêng; `daemonCmd` và `uiCmd` nhân bản >50 dòng khởi tạo; `resume`/`monitor` chết (`os.Exit(2)`). | `internal/agentgate/kernel_bridge.go:169-176`, `internal/webui/task_inspector.go:180-207`, `cmd/orchestrator/daemon_cmd.go:38-91,235-285`, `cmd/orchestrator/main.go:47-54` | **P0** | P0, P1, P5 |
| **F5** | Vận hành | **Không có Graceful Shutdown & Goroutine mồ côi:** `daemonCmd`/`uiCmd` không bắt `SIGINT`/`SIGTERM`, không gọi `httpSrv.Shutdown`; `NewServer` sinh goroutine trong constructor; `ensureTelegramApprovePoller` chạy vòng `for {}` vô hạn đọc JSON từ đĩa mỗi 3s không có `ctx.Done()`. | `cmd/orchestrator/daemon_cmd.go:93-104,219-226,294-301`, `internal/webui/server.go:281-332`, `internal/webui/telegram_bridge.go:2439-2540` | **P0** | P2 |
| **F6** | Vận hành | **Lỗ hổng Bảo mật Nghiêm trọng:** `POST /api/agents/message` (`slot="C"`) chạy `sh -c <cmdLine>` không cần auth/Origin/CSRF (cờ `--web :8090` bind `0.0.0.0` mở RCE nội mạng/DNS-rebinding); `telegram_config_persistence.go` lưu plaintext token dưới tên trường `BotTokenEncrypted` và hardcode bot username cá nhân. | `internal/webui/server.go:394,609-636,2200-2202`, `cmd/orchestrator/daemon_cmd.go:34`, `internal/webui/telegram_config_persistence.go:18,70,95` | **P0** | P2 |
| **F7** | Vận hành | **Khóa cứng máy cá nhân & Test Suite không độc lập:** >20 chuỗi `/Users/trainguyen/...` trong production Go; `server_test.go` (`2,924` LOC) hardcode repo ngoài (`data-hub/...`), chạy subprocess live gây treo `go test ./...` >2 phút và grep chuỗi CSS thô trong `/app.css`. | `internal/agentgate/gate.go:20`, `internal/runner/antigravity.go:124,328,362`, `internal/webui/server.go:282,2462`, `internal/webui/server_test.go:66,86,370` | **P1** | P0, P3 |
| **F8** | Vận hành | **VegaML Outbox mồ côi, Binary lệch & 0 CI:** `.orchestrator/vega-outbox/pending.jsonl` chỉ ghi không có worker replay khi sidecar hồi phục; `.github/` rỗng; `Makefile` gọi `golangci-lint` (không có trên máy); `6` file `.bak_*` rác; `./bin/orchestrator` build từ `Nov 5` lệch source `Nov 18`. | `internal/webui/vega_human_gate.go:147-166`, `Makefile:10,34`, `.github/`, `bin/orchestrator` | **P1** | P0, P2 |
| **F9** | UX/UI | **Frontend Vanilla Monolith chắp vá:** `9,705` LOC dàn trên `index.html` (`1,013` LOC), `app.css` (`3,741` LOC), `app.js` (`3,357` LOC, `103` hàm global, `50` `.innerHTML`, `42` inline `onclick=`, `24` `fetch()`) + `5` file patch đè `65` `!important` + cache-busting tay `?v=20261105c`. | `internal/webui/static/index.html:7-9,1008-1011`, `internal/webui/static/app.js:1-3357`, `internal/webui/static/task_transparency.css:4-18` | **P1** | P4 |
| **F10** | UX/UI | **0% Glassmorphism, Rối mắt IA & 0 Responsive:** `0` thuộc tính `backdrop-filter`, `0` `@media` query trên toàn bộ `4,324` dòng CSS; nền đặc `#090c12` + chữ chật `11.5px`; `30` khối DOM `class="hidden"` chết vẫn bị render mỗi nhịp SSE; dồn quá nhiều control lên header/context bar. | `internal/webui/static/app.css:1-38`, `internal/webui/static/index.html:13-455`, `internal/webui/static/app.js:1879-1904` | **P1** | P4 |
| **F11** | UX/UI | **Đồng bộ Real-time thô sơ gây giật DOM:** `GET /api/dashboard` trả 1 God-DTO `51` trường; SSE chỉ phát `event: update` khiến `app.js` gọi lại toàn bộ `fetchDashboard()` không debounce và ghi đè `innerHTML` làm mất scroll/focus/selection. | `internal/webui/server.go:198-250,2320`, `internal/webui/static/app.js:83-101` | **P1** | P3, P4 |
| **F12** | UX/UI | **Thiếu nền tảng Design System `Glassmorphism-Dashboard-UI-Design`:** Chưa có hệ token kính mờ phân tầng (Ambient Mesh Canvas + Floating Rail + Frosted Cards + Matte-Frosted Code/Diff Surfaces chống mờ chữ), chưa có Dark/Light Glass toggle và component architecture có type safety. | `internal/webui/static/app.css:1-21`, `internal/webui/server.go:31-32` | **P1** | P4 |

---

## 2. Kết quả Phản biện Trước Plan (`DG0 — PASS`)

Cổng `DG0` đã chạy và đạt `PASS` (`06_laya_summary_dg0_20261127T142348.json`), xác lập 4 sự thật nền tảng bác bỏ các giả định rủi ro:
1. **Tên repo & toolchain thực tế:** Repo vật lý là `/Users/trainguyen/Documents/work/ai-orchestrator` (`go 1.26.1`), máy có sẵn `node v22.18.0`, `npm 10.9.3`, `python3`, `uv`; **`pnpm` và `golangci-lint` KHÔNG có trên máy** -> toàn bộ toolchain mới chuẩn hóa bằng `npm` và `go vet` (cộng `golangci-lint` tùy chọn nếu có).
2. **Định nghĩa chuẩn `Glassmorphism-Dashboard-UI-Design`:** Không có file Figma/PNG tham chiếu cục bộ trong repo. Nếu áp `backdrop-filter: blur()` tràn lan lên bảng log, Git diff và markdown spec sẽ gây hiệu ứng kính-chồng-kính đục chữ và tụt FPS. Giải pháp tối ưu là **Selective Layered Glassmorphism**: kính mờ chân thực trên **Ambient Shell, Floating Rail, Topbar, KPI Cards, Pipeline Stepper, Wave Nodes, Drawers, Modals** kết hợp bề mặt **Matte-Frosted Độ tương phản cao (`WCAG AA >= 7:1`)** cho vùng đọc code/diff/terminal.
3. **Cấm Big-Bang Rewrite:** Repo đang chứa 3 thay đổi VegaML chưa commit và dữ liệu runtime thật tại `.orchestrator/` (`queue.db`, `memory.db`, `vega-data/`). Bắt buộc refactor theo chiến lược **Strangler Fig 6 pha (`P0 → P5`)**, pha nào xanh test và build binary mới được đi tiếp pha đó.
4. **Hợp nhất Core, không đập bỏ mù quáng `internal/tui`:** Trích xuất Core ra `internal/app/*` để cả `webui`, `telegram`, `daemon` và `tui` dùng chung 1 bộ máy duy nhất (quyết định giữ hay lưu trữ `internal/tui` 16.5K LOC được trình bày minh bạch cho User xác nhận ở cuối đề xuất).

---

## 3. Phương án Tối ưu Duy nhất (Single-Best Architecture Blueprint)

### 3.1. Kiến trúc Mục tiêu Tổng thể (Macro Topology)

```mermaid
flowchart TB
    subgraph Delivery["Tầng Delivery / Adapters (Mỏng, <=450 LOC/file)"]
        UI["Glassmorphism Dashboard SPA\nweb/ (Vite+React+TS+Tailwind v4)\n-> go:embed internal/webui/dist"]
        HTTP["internal/adapters/webui\nREST /api/v1/* · Typed Delta SSE\nAuth/Origin Guard · /healthz"]
        TG["internal/adapters/telegram\nBot Poller · Webhook · Forum Topics\nCards · Encrypted Secret Store"]
        CLI["cmd/orchestrator\nSingle bootstrapRuntime()\nsignal.NotifyContext · Shutdown"]
        TUI["internal/tui (Thin Adapter / Optional)"]
    end

    subgraph App["Tầng Application Core (1 Bộ máy Điều phối Duy nhất)"]
        TS["internal/app/taskservice\nLifecycle · StagePipeline (S1..S5)\nWorktree Isolation · Self-Heal Loop"]
        SUB["internal/app/subtask\nDecomposer · Wave DAG Engine\nCodegen Muscle · Git Apply · Overlap Guard"]
        ARCH["internal/app/architect\nCo-Architect Chat · LLM Bridge\nRepo Tech Profile · Repo Memory"]
    end

    subgraph DomainPorts["Tầng Domain & Infrastructure Ports"]
        PORTS["internal/core/ports\nExecutionEngine · StageExecutor\nSecretStore · EventHub · TaskRepo"]
        REG["internal/runner\nOpen-Closed RunnerRegistry\nModelPolicy (Zero Hardcode)"]
        GATE["internal/agentgate\nUnified INDEX.md Parser · H1..H7\nVegaML Client + Outbox Replay Worker"]
        STORES["internal/queue (SQLite WAL)\ninternal/memory (FTS5 BM25)\ninternal/config (Dynamic Paths)"]
    end

    UI <-->|"JSON + Delta SSE"| HTTP
    HTTP --> TS & SUB & ARCH
    TG --> TS & SUB
    CLI --> HTTP & TG & TS
    TUI --> TS

    TS & SUB & ARCH --> PORTS
    TS & SUB & ARCH --> REG & GATE & STORES
    GATE <-->|"HTTP :8222 + Outbox Replay"| VEGA["sidecar/vegaml\n(Python 3.12 FastAPI)"]
```

### 3.2. Sơ đồ Cây Thư mục Mục tiêu

```text
ai-orchestrator/
├── cmd/orchestrator/
│   ├── main.go                    # CLI router sạch (gỡ stub chết resume/monitor)
│   ├── bootstrap.go               # 1 điểm khởi tạo duy nhất (config, DB, memory, gate, app, lifecycle)
│   ├── daemon_cmd.go              # Daemon worker + optional WebUI qua bootstrapRuntime
│   ├── ui_cmd.go                  # Web Studio + graceful SIGINT/SIGTERM shutdown
│   ├── agent_cmd.go
│   └── memory_cmd.go
├── internal/
│   ├── config/
│   │   ├── config.go
│   │   ├── paths.go               # [MỚI] Dynamic PathResolver (ENV + UserHomeDir, 0 /Users/...)
│   │   └── model_policy.go        # [MỚI] 1 nguồn sự thật cho routing model & Cross-Model Diversity
│   ├── core/
│   │   ├── domain/                # Task, SubTask, Wave, Stage, Isolation, ExecutionEvent
│   │   └── ports/                 # ExecutionEngine, StageExecutor, SecretStore, EventHub
│   ├── app/
│   │   ├── taskservice/           # [TÁCH TỪ webui] Lifecycle, Stages S1..S5, Isolation, Self-Heal
│   │   ├── subtask/               # [TÁCH TỪ webui] Wave DAG, Decomposer, Codegen Muscle, Git Apply
│   │   ├── architect/             # [TÁCH TỪ webui] LLM Bridge, Co-Architect Chat, Repo Memory/Profile
│   │   └── observability/         # RingBuffer logs (cap 500), EventHub (typed SSE delta), Metrics
│   ├── adapters/
│   │   ├── webui/                 # [THAY internal/webui] HTTP handlers mỏng, middleware Auth/Origin, go:embed dist
│   │   │   ├── server.go          # Start(ctx)/Shutdown(ctx), router /api/v1/* + legacy /api/dashboard
│   │   │   ├── middleware_security.go # Loopback guard, Origin/CSRF check, Bearer token, Safe argv exec
│   │   │   ├── handlers_tasks.go
│   │   │   ├── handlers_dag.go
│   │   │   ├── handlers_agents.go
│   │   │   ├── handlers_settings.go
│   │   │   ├── handlers_vega.go
│   │   │   ├── sse_hub.go         # Typed delta SSE + heartbeat 15s + Last-Event-ID
│   │   │   └── dist/              # Build output từ web/ (//go:embed all:dist)
│   │   ├── telegram/              # [TÁCH TỪ webui] Poller có ctx cancel, Webhook, Forum Topic, Cards
│   │   ├── tracker/               # [TÁCH TỪ webui] Jira/GitHub/Linear connector + SecretStore
│   │   └── secretstore/           # [MỚI] AES-256-GCM encrypted store + ENV override (0 plaintext token)
│   ├── runner/                    # Open-Closed Registry (Register/Resolve) + các driver runner
│   ├── agentgate/                 # Hợp nhất CountLessonsInIndex, H1..H7, VegaML client + OutboxReplayWorker
│   ├── orchestrator/              # Chuyển TaskRunner thành implementation của core/ports.ExecutionEngine
│   ├── queue/                     # SQLite WAL (giữ nguyên schema tương thích 100%)
│   └── memory/                    # SQLite FTS5 BM25
├── web/                           # [MỚI] Glassmorphism Dashboard Frontend (Vite + React 19 + TS + Tailwind v4)
│   ├── package.json
│   ├── vite.config.ts             # outDir: ../internal/adapters/webui/dist
│   └── src/
│       ├── styles/
│       │   ├── glass-tokens.css   # Design System Glassmorphism (Dark + Light, 3-Tier Surfaces)
│       │   └── ambient-canvas.css # Mesh gradient aurora + prefers-reduced-motion
│       ├── api/                   # Typed client + useDeltaSSE hook (zero full-DOM wipe)
│       ├── store/                 # Lightweight reactive store (Zustand/Context slices)
│       ├── components/glass/      # GlassCard, GlassPanel, GlassBadge, GlassModal, GlassDrawer, GlassButton
│       └── features/
│           ├── shell/             # Floating Glass Rail + Slim Contextual Topbar
│           ├── overview/          # KPI Glass Cards + 6-Stage Stepper + Artifact/Diff Inspector
│           ├── wave-dag/          # Interactive SVG Bezier DAG (Pan/Zoom/Filter)
│           ├── agent-deck/        # Multi-Agent Bento Glass Grid (Slots A..K) + Safe Terminal
│           ├── co-architect/      # Slide-over Co-Architect Chat Drawer
│           └── settings/          # CLI/Model Policy, Telegram, VegaML Human Gate Drawers
├── sidecar/vegaml/                # Xóa .bak_*, giữ 25/25 unittest, thêm /healthz metadata
└── .github/workflows/ci.yml       # [MỚI] Go vet + Go test -race + Python unittest + Web build/test
```

### 3.3. Chi tiết Thiết kế theo 3 Trụ cột

#### Trụ cột 1 — Core (Giải thể Monolith & Hợp nhất Bộ máy)
1. **Dỡ bỏ Split-Brain:** Mọi nghiệp vụ điều phối (Stage `S1..S5`, Sub-Task Wave Engine, Codegen Muscle, Git Apply, Overlap Guard, Self-Healing Circuit, LLM Architect Bridge, Repo Memory) rời khỏi `internal/webui` sang `internal/app/{taskservice,subtask,architect}` phụ thuộc qua `internal/core/ports`. Hàm `runSingleStageWithDelay` (`796` LOC) được tách thành `StagePipeline` với các `StageExecutor` độc lập (`S1Intake`, `S2Investigate`, `S25Critique`, `S3Solution`, `S4Execute`, `S5Audit`), đảm bảo mỗi file `<= 400–500` LOC.
2. **Sửa triệt để Race & Side-Effect:**
   - Mọi thao tác đọc dashboard/overview (`GET`) **tuyệt đối read-only**: bỏ lời gọi `ensureTaskIsolation` khỏi GET (chỉ chạy trong command tạo/kích hoạt task `POST`), bọc `IndexedLessons` sau `atomic.Int64` / mutex, cache nhẹ `git status` ngắn hạn (TTL 3s hoặc invalidate theo sự kiện).
   - Thay slice log vô hạn trên `VibePaneDTO.Lines` bằng `RingBuffer[string]` cố định `cap = 500` dòng.
3. **Open-Closed `RunnerRegistry` & `ModelPolicy` tập trung:** Thay `switch cfg.Runner` tại `internal/runner/factory.go:18-48` bằng `Register(name, factory)` + `ModelPolicy` duy nhất quản lý routing model (xóa sạch `91` vị trí hardcode tên model trong `internal/webui`).
4. **Hợp nhất `agentgate.CountLessonsInIndex`:** Sửa bug `kernel_bridge.go:169-176` bằng parser chuẩn hỗ trợ format 3 tầng `**Tổng số bài học:** \`N\`` + fallback, khôi phục xanh `go test ./internal/agentgate` và xóa bản nhân bản trong `task_inspector.go`.

#### Trụ cột 2 — Vận hành, Bảo mật & Vòng đời Runtime
1. **Graceful Lifecycle Supervisor:** `cmd/orchestrator/bootstrap.go` khởi tạo `ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)`. Mọi thành phần nền (`HTTP Server`, `Telegram Poller`, `Bus Listener`, `VegaML Outbox Replay Worker`) chạy qua `Start(ctx)` và dừng đồng bộ trong `Shutdown(shutdownCtx)` có `sync.WaitGroup` trước khi đóng SQLite `queue.db` và `memory.db` (tuân thủ `L075`/G5).
2. **An ninh cục bộ (Local-First Defense in Depth):**
   - Mặc định chỉ lắng nghe `127.0.0.1:8090`; nếu người dùng bind non-loopback (`:8090` / `0.0.0.0`) bắt buộc bật cờ `--allow-remote` kèm `ORCH_API_TOKEN` (Bearer Auth).
   - Mọi request mutating (`POST`/`PUT`/`DELETE`) kiểm tra `Origin`/`Sec-Fetch-Site` chống CSRF/DNS-rebinding.
   - Terminal Slot C bỏ `sh -c <raw>` chuyển sang `SafeCommandRunner`: parse argv trực tiếp (`exec.CommandContext(ctx, bin, args...)`) kết hợp allowlist lệnh phát triển an toàn (`git`, `go`, `npm`, `python3`, `ls`, `cat`, `rg`) + chặn metacharacters shell injection (`;`, `&&`, `|`, `` ` ``, `$(...)`) trừ khi bật chế độ opt-in rõ ràng.
   - Mã hóa `BotToken` (Telegram) và Tracker API Token bằng `AES-256-GCM` (khóa sinh cục bộ `0600` hoặc biến môi trường `ORCH_TELEGRAM_BOT_TOKEN` — xóa sạch tên trường gây hiểu lầm `BotTokenEncrypted` lưu plaintext và xóa username cứng).
3. **Tính di động & Vận hành sạch:**
   - `internal/config/paths.go` tự nhận diện `AGENT_CORE_DIR`, `ORCH_WORK_ROOT`, `os.UserHomeDir()` — xóa 100% chuỗi `/Users/trainguyen/...`.
   - Bổ sung `VegaOutboxReplayWorker` định kỳ kiểm tra `/health` của VegaML `:8222` để đẩy nốt các dòng trong `.orchestrator/vega-outbox/pending.jsonl` và thu gọn file.
   - Thêm `/healthz` (liveness) & `/readyz` (SQLite + FTS5 + VegaML status), chuẩn hóa `Makefile` (`ui-build` -> `build` tự động nhúng asset mới theo `L038`, fallback `vet` nếu thiếu `golangci-lint`), và thêm `.github/workflows/ci.yml`.
   - Tách test hermetic mặc định (`<15s`) với integration test (`//go:build integration`).

#### Trụ cột 3 — Tầng UI Extension: Chuyển từ Dark-Mode Terminal → Bright User-Centric CMS (Soft Frosted Glass)
> **Nguyên tắc số 1:** UI chỉ là **1 Extension cắm ngoài (`internal/adapters/webui` + `web/`)** kết nối qua REST API `/api/v1/*` + Typed Delta SSE. Mọi logic lõi không bao giờ phụ thuộc UI.
1. **Chuyển dịch Phong cách & Trải nghiệm (Dark Terminal → Bright Clean CMS):**
   - **Light-First tươi sáng, thoáng mắt (mặc định Light Mode, Dark Mode chỉ là tùy chọn phụ):** Thay thế hoàn toàn nền terminal đen đặc `#090c12` + chữ chật `11.5px` bằng nền CMS sáng tinh tế (`#f6f8fc` pha ánh pastel xanh lam/oải hương rất nhẹ), card trắng bán mờ (`rgba(255, 255, 255, 0.82)` + `backdrop-filter: blur(14px)` + viền mảnh `rgba(15, 23, 42, 0.08)` + bóng đổ nhẹ), font `Inter` / `Plus Jakarta Sans` chuẩn `14px` dễ đọc dài giờ.
   - **Bề mặt đọc mã/diff sắc nét (Matte Contrast Surface):** Riêng vùng xem Code Demo / Git Diff dùng thẻ đọc mã tương phản cao tách biệt rõ ràng, không kính chồng kính đục chữ.
2. **Tư duy "User-View" thay vì "Terminal-View":**
   - **Trang chủ CMS (Workspace Overview & Task Board):** Mở ra thấy ngay **Danh sách Công việc (Tasks) theo Dự án/Repo** dạng thẻ/bảng sạch, thanh tiến trình trực quan bằng ngôn ngữ tự nhiên (*Phân tích → Chờ duyệt → Đang triển khai → Kiểm định → Hoàn tất*), KPI tổng quan (số việc đang chạy, chờ anh duyệt, tỷ lệ đạt cổng chất lượng).
   - **1 Hành động Chính đúng ngữ cảnh (Zero Button Overload):** Bỏ 23 nút chằng chịt trên header/context bar; mỗi công việc chỉ hiển thị nổi bật **1 nút hành động chính** theo trạng thái hiện tại (*"Lập kế hoạch"*, *"Xem & Duyệt phương án"*, *"Dừng tiến trình"*, *"Xem kết quả & Diff"*).
   - **Tách riêng Chế độ Kỹ thuật (Progressive Disclosure):** Các chi tiết sâu cho developer (Multi-Agent Terminal Slots A..K, Raw JSON Trace, VegaML Tuning, Live Shell) được gom gọn vào tab **Developer / Execution View** hoặc **Slide-Over Drawer (`440px`)** trượt khi cần — giữ màn hình quản trị chính sạch sẽ, không còn 30 khối DOM `class="hidden"` chết.
3. **Kỹ thuật Frontend & Single-Binary Embed:**
   - Dựng gọn trên `web/` (**Vite + React 19 + TypeScript + Tailwind CSS v4**), build xuất ra `internal/adapters/webui/dist/` (content-hash tự động, bỏ `?v=20261105c`), nhúng bằng `//go:embed all:dist` → **vẫn giữ 1 file binary `./bin/orchestrator` duy nhất, 0 phụ thuộc Node.js lúc runtime**.
   - Dùng **CQRS Read Endpoints (`/api/v1/*`) + Typed Delta SSE** cập nhật đúng slice state thay đổi → không giật DOM, không mất scroll/selection.

---

## 4. Code Demo Minh họa (1-to-1 Parity với Pha Triển khai)

### Code Demo 1 — Core: Hợp nhất `CountLessonsInIndex`, `RunnerRegistry` (Open-Closed) & `StageExecutor`

```go
// File: internal/agentgate/lessons_index.go
// Hợp nhất 1 parser duy nhất thay cho kernel_bridge.go:169-176 (đang lỗi LessonsIndexed=0)
// và xóa bản nhân bản tại internal/webui/task_inspector.go:180-207.
package agentgate

import (
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

var totalLessonsHeaderRe = regexp.MustCompile(`\*\*Tổng số bài học:\*\*\s*` + "`" + `(\d+)` + "`")

// CountLessonsInIndex parses both 3-tier INDEX.md header totals and legacy "- L..." lists.
func CountLessonsInIndex(agentCoreDir string) int {
	if strings.TrimSpace(agentCoreDir) == "" {
		return 0
	}
	raw, err := os.ReadFile(filepath.Join(agentCoreDir, "memory", "global", "lessons", "INDEX.md"))
	if err != nil {
		return 0
	}
	content := string(raw)
	if m := totalLessonsHeaderRe.FindStringSubmatch(content); len(m) == 2 {
		if n, convErr := strconv.Atoi(m[1]); convErr == nil && n > 0 {
			return n
		}
	}
	count := 0
	for _, ln := range strings.Split(content, "\n") {
		trimmed := strings.TrimSpace(ln)
		if strings.HasPrefix(trimmed, "- L") || strings.HasPrefix(trimmed, "| `L") {
			count++
		}
	}
	return count
}
```

```go
// File: internal/runner/registry.go
// Thay switch cứng tại internal/runner/factory.go:18-48 bằng Open-Closed Registry.
package runner

import (
	"fmt"
	"strings"
	"sync"

	"github.com/Open-Makers/ai-coding-agents-orchestrator/internal/config"
	"github.com/Open-Makers/ai-coding-agents-orchestrator/internal/skills"
)

type FactoryFunc func(cfg config.AgentConfig) (LLMRunner, error)

var (
	registryMu sync.RWMutex
	registry   = map[string]FactoryFunc{}
)

func Register(names []string, fn FactoryFunc) {
	registryMu.Lock()
	defer registryMu.Unlock()
	for _, name := range names {
		registry[strings.ToLower(strings.TrimSpace(name))] = fn
	}
}

func NewFromRegistry(cfg config.AgentConfig, skillLoader *skills.Loader) (LLMRunner, error) {
	key := strings.ToLower(strings.TrimSpace(cfg.Runner))
	if key == "" {
		key = "opencode"
	}
	registryMu.RLock()
	fn, ok := registry[key]
	registryMu.RUnlock()
	if !ok {
		return nil, fmt.Errorf("runner: unsupported runner %q", cfg.Runner)
	}
	base, err := fn(cfg)
	if err != nil {
		return nil, err
	}
	if skillLoader != nil {
		base = &SkillRunner{inner: base, loader: skillLoader}
	}
	if cfg.MaxContextTokens > 0 {
		base = &BudgetRunner{inner: base, maxTokens: cfg.MaxContextTokens}
	}
	return base, nil
}
```

### Code Demo 2 — Vận hành & An ninh: Graceful Lifecycle Supervisor, Local Security Guard & VegaML Outbox Replay

```go
// File: internal/adapters/webui/middleware_security.go
// Chặn CSRF/DNS-rebinding trên mọi mutating endpoint và khóa RCE khi bind ngoài loopback.
package webui

import (
	"crypto/subtle"
	"net"
	"net/http"
	"net/url"
	"strings"
)

type SecurityConfig struct {
	AllowRemote bool
	APIToken    string // bắt buộc khi AllowRemote == true
}

func LocalSecurityMiddleware(cfg SecurityConfig, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// 1. Khi mở remote, bắt buộc Bearer token theo constant-time compare.
		if cfg.AllowRemote {
			got := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
			if cfg.APIToken == "" || subtle.ConstantTimeCompare([]byte(got), []byte(cfg.APIToken)) != 1 {
				http.Error(w, "unauthorized: missing or invalid bearer token", http.StatusUnauthorized)
				return
			}
		}
		// 2. Chống CSRF / DNS-rebinding cho mọi request thay đổi trạng thái.
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Method != http.MethodOptions {
			if origin := strings.TrimSpace(r.Header.Get("Origin")); origin != "" {
				u, err := url.Parse(origin)
				if err != nil || !isLoopbackHost(u.Hostname()) && !cfg.AllowRemote {
					http.Error(w, "forbidden: cross-origin mutation blocked", http.StatusForbidden)
					return
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}

func isLoopbackHost(host string) bool {
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}
```

```go
// File: cmd/orchestrator/bootstrap.go (trích đoạn Graceful Lifecycle)
// Khắc phục F5: 1 điểm khởi tạo + signal.NotifyContext + WaitGroup shutdown sạch.
func runHTTPServerGracefully(ctx context.Context, addr string, handler http.Handler, onStop func(context.Context)) error {
	httpSrv := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}
	errCh := make(chan error, 1)
	go func() {
		if err := httpSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		defer cancel()
		_ = httpSrv.Shutdown(shutdownCtx)
		if onStop != nil {
			onStop(shutdownCtx)
		}
		return nil
	}
}
```

```go
// File: internal/app/taskservice/fsm.go
// Design Pattern #3 (Finite State Machine) + #4 (StagePipeline):
// Thay 5 nguồn trạng thái chồng chéo (dotfile .user-approved/.subtask-stage) & hàm 796 LOC.
package taskservice

import (
	"context"
	"fmt"
)

type TaskState string
type TaskEvent string

const (
	StateRaw           TaskState = "RAW"
	StatePrioritized   TaskState = "PRIORITIZED"
	StatePlanning      TaskState = "PLANNING"
	StateNeedsApproval TaskState = "NEEDS_APPROVAL"
	StateExecuting     TaskState = "EXECUTING"
	StateAuditing      TaskState = "AUDITING"
	StatePaused        TaskState = "PAUSED"
	StateEscalated     TaskState = "ESCALATED"
	StateDone          TaskState = "DONE"
)

var allowedTransitions = map[TaskState]map[TaskEvent]TaskState{
	StateRaw:           {"TRIAGE": StatePrioritized},
	StatePrioritized:   {"PLAN": StatePlanning},
	StatePlanning:      {"PLAN_READY": StateNeedsApproval, "STOP": StatePaused},
	StateNeedsApproval: {"APPROVE": StateExecuting, "REVISE": StatePlanning},
	StateExecuting:     {"WAVES_MERGED": StateAuditing, "STOP": StatePaused},
	StateAuditing:      {"AUDIT_PASS": StateDone, "SELF_HEAL": StateExecuting, "CIRCUIT_OPEN": StateEscalated},
	StateEscalated:     {"REPLAN": StatePlanning},
	StatePaused:        {"RESUME_PLAN": StatePlanning, "RESUME_EXEC": StateExecuting},
}

func Transition(cur TaskState, evt TaskEvent) (TaskState, error) {
	if next, ok := allowedTransitions[cur][evt]; ok {
		return next, nil
	}
	return cur, fmt.Errorf("fsm: invalid transition %s --(%s)--> ?", cur, evt)
}

type StageExecutor interface {
	Name() string
	Execute(ctx context.Context, sc *StageContext) error
}
```

### Code Demo 3 — UI Extension (Light-First Bright CMS + Soft Frosted Glass & Typed Delta SSE)

```css
/* File: web/src/styles/cms-tokens.css */
/* Light-First Bright CMS (User-View mặc định), Soft Frosted Glass tinh tế, Dark chỉ là tùy chọn phụ */
:root,
[data-theme="light"] {
  --canvas-bg: #f6f8fc;
  --aurora-1: radial-gradient(720px circle at 10% 8%, rgba(56, 189, 248, 0.14), transparent 60%);
  --aurora-2: radial-gradient(640px circle at 90% 14%, rgba(167, 139, 250, 0.12), transparent 58%);
  --aurora-3: radial-gradient(680px circle at 50% 96%, rgba(52, 211, 153, 0.10), transparent 62%);

  /* Tier 1: Floating CMS Sidebar & Topbar */
  --cms-shell-bg: rgba(255, 255, 255, 0.78);
  --cms-shell-blur: blur(18px) saturate(140%);
  --cms-border: rgba(15, 23, 42, 0.08);
  --cms-shadow: 0 8px 28px rgba(15, 23, 42, 0.06);

  /* Tier 2: Task Cards, KPIs, Approval Cards, Drawers */
  --cms-card-bg: rgba(255, 255, 255, 0.84);
  --cms-card-hover: rgba(255, 255, 255, 0.96);
  --cms-card-blur: blur(12px);

  /* Tier 3: Code Diff / Technical Log Surface (Sắc nét, tương phản cao) */
  --cms-code-surface: #0f172a;
  --text-primary: #0f172a;
  --text-secondary: #475569;
  --accent-primary: #2563eb;
  --accent-success: #059669;
  --accent-warning: #d97706;
  --accent-danger: #dc2626;
  --radius-card: 14px;
  --font-size-base: 14px;
}

.cms-glass-card {
  background: var(--cms-card-bg);
  backdrop-filter: var(--cms-card-blur);
  -webkit-backdrop-filter: var(--cms-card-blur);
  border: 1px solid var(--cms-border);
  border-radius: var(--radius-card);
  box-shadow: var(--cms-shadow);
}
```

```tsx
// File: web/src/api/useDeltaSSE.ts
// Thay cơ chế fetchDashboard() toàn cục mỗi tick ở app.js:83-101 bằng Typed Delta SSE + reconnect backoff.
import { useEffect } from "react";

export type DeltaEvent =
  | { type: "task.progress"; taskKey: string; step: number; pct: number; detail: string }
  | { type: "task.stage"; taskKey: string; stage: string }
  | { type: "pane.log"; slot: string; line: string }
  | { type: "gate.status"; name: string; status: string };

export function useDeltaSSE(onEvent: (evt: DeltaEvent) => void) {
  useEffect(() => {
    let closed = false;
    let retryMs = 1000;
    let es: EventSource | null = null;

    const connect = () => {
      if (closed) return;
      es = new EventSource("/api/v1/stream");
      const bind = (name: DeltaEvent["type"]) => {
        es?.addEventListener(name, (raw) => {
          retryMs = 1000;
          try {
            onEvent({ type: name, ...JSON.parse((raw as MessageEvent).data) });
          } catch { /* ignore malformed frame */ }
        });
      };
      bind("task.progress");
      bind("task.stage");
      bind("pane.log");
      bind("gate.status");

      es.onerror = () => {
        es?.close();
        if (!closed) {
          setTimeout(connect, retryMs);
          retryMs = Math.min(retryMs * 2, 15000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      es?.close();
    };
  }, [onEvent]);
}
```

---

## 5. Deep Core Engine: Vận hành AI Cốt lõi, Queue-Run-Wave, Phân cấp `Story → Task → SubTask` & `Wave-Extent`

### 5.1. 5 Yếu huyệt Hiện tại trong Lõi Vận hành AI & Wave (`file:line`)
1. **Wave giả tuần tự & tách rời Queue:** `executeAllSubTasksWaveByWave` ([server.go](file:///Users/trainguyen/Documents/work/ai-orchestrator/internal/webui/server.go#L1131-L1187)) là vòng `for w { for i }` chạy **tuần tự**, chạy ngay trong HTTP action thay vì đi qua Persistent Queue (`PopNextPrioritized` chỉ dùng ở `daemon_cmd.go:129`), và **hardcode gọi Telegram ngay cuối hàm** (`server.go:1193`).
2. **Bỏ qua `LLMRunner` Registry, gọi cứng Antigravity:** Cả Brain ([task_llm_bridge.go:249](file:///Users/trainguyen/Documents/work/ai-orchestrator/internal/webui/task_llm_bridge.go#L249)) lẫn Muscle ([subtask_codegen_muscle.go:250](file:///Users/trainguyen/Documents/work/ai-orchestrator/internal/webui/subtask_codegen_muscle.go#L250)) đều gọi thẳng `s.runTracedAntigravityComplete(...)`, bỏ qua 8 runner chuẩn trong `internal/runner`.
3. **Muscle One-Shot Whole-File JSON (`60s` timeout):** [subtask_codegen_muscle.go:228-237](file:///Users/trainguyen/Documents/work/ai-orchestrator/internal/webui/subtask_codegen_muscle.go#L228-L237) bắt model đổ toàn bộ nội dung mọi file vào 1 JSON object trong 60 giây → file lớn bị cắt cụt, hỏng JSON hoặc mất logic cũ; context cắt thô `planText[:3500]`, `peerContent[:2000]`.
4. **Ép cứng sinh 2–4 SubTasks & thiếu tầng `Story`:** Prompt Brain ([task_llm_bridge.go:238](file:///Users/trainguyen/Documents/work/ai-orchestrator/internal/webui/task_llm_bridge.go#L238)) ép buộc mọi Task phải đẻ 2–4 SubTasks (trái quy tắc SubTask là optional do User quyết định); chưa có thực thể `Story` & pipeline `/brd_review` (dù `agent/tooling/brd_review/{fetch_jira,lint,trace_check}.py` đã có sẵn!).
5. **1 Vòng đời cứng dùng chung:** Mọi bước chạy bị đóng đinh trong `runSingleStageWithDelay` (`796` LOC) & `executeSubTask12StepWaveLifecycle` (`430` LOC), không thể tách vòng đời riêng cho `Story`/`Task`/`SubTask`, không thể thêm/bớt/gọi lẻ từng bước hay bật/tắt extension.

### 5.2. Kiến trúc Lõi Vận hành AI & Persistent Queue-Run-Wave Engine

Tách rạch ròi 2 khái niệm trước đây bị gộp chung chữ "Wave":
- **`Workflow Lifecycle` (Chuỗi Step tùy biến của 1 thực thể):** Đồ thị các `StepUnit` chạy cho 1 `Story`, 1 `Task`, hoặc 1 `SubTask`.
- **`Execution Wave` (`Wave 0..N` — Lô thực thi song song):** Khi cha (`Story` hoặc `Task`) fan-out nhiều con đã được anh `APPROVED`, **DAG Scheduler (Kahn Topological Sort + `FileOverlapGuard`)** gom các con không phụ thuộc nhau & không trùng file thành từng `Wave 0..N` để chạy **song song thật** bằng Bounded Worker Pool (`errgroup`) rồi hội tụ tại **Wave Barrier** (3-Way Merge + Verify) trước khi mở Wave kế tiếp.

```text
[Any Command: Web CMS / Telegram / CLI / Daemon]
       │
       ▼ (1) SQLite WAL Transaction (Single Source of Truth):
             • Validate FSM Transition + Approval Guard (DRAFT_PROPOSED không bao giờ được enqueue!)
             • Insert `execution_jobs` (entity_type: story|task|subtask, entity_id, step_id, wave_idx, priority, status=QUEUED)
             • Insert `outbox_events` (nếu là quyết định Human Gate cho VegaML)
       │
       ▼ (2) Persistent Queue Dispatcher & Lease Supervisor (1 Loop duy nhất):
             • Claim job theo Priority + Dependencies Done + Per-Entity Lock
             • Lease 30s + Heartbeat mỗi 10s (crash/restart -> Lease Reaper tự thu hồi an toàn về PAUSED/RETRYABLE)
             • Nếu Step là `common.wave_fanout`:
               (a) Kahn Sort + FileOverlapGuard -> gán wave_idx 0..N cho các con đã APPROVED
               (b) Enqueue tất cả con thuộc Wave k -> Bounded Worker Pool chạy song song thật
               (c) Wave Barrier: đủ 100% con Wave k DONE -> 3-Way Merge (git merge-file) + Hard Gate -> mở Wave k+1
       │
       ▼ (3) Step Runner & AI Core Execution Stack:
             • Fire Wave-Extent: `on_step_enter`
             • Context Assembler (có ngân sách token theo model):
               Constitution/Role -> Story BRD (FR/NFR/AC) -> Task BRD -> FTS5 Lessons & Repo Memory -> Targeted AST/Callers -> Prev Artifact/Failure Diff
             • LLM Stack (100% qua RunnerRegistry):
               BaseDriver -> SkillDecorator -> BudgetDecorator -> RateLimitDecorator -> StructuredOutputValidator (1 auto-repair) -> TraceLedgerDecorator (`model_calls`)
             • Muscle Patch-First Codegen:
               File mới -> full file; File có sẵn -> Search/Replace Hunk / Unified Diff áp trong Git Worktree (RestorePoint SHA)
             • Deterministic Hard Gate (0 LLM token): H3 + H4b + H5 + manifest checks/test -> Evidence Receipt `EV-...`
             • Self-Heal Circuit Breaker: lỗi mới/tiến triển -> quay lại S4 kèm exact stderr; lặp >=3 cùng signature -> `CIRCUIT_OPEN -> ESCALATED`
             • Nếu gặp `common.human_gate`: lưu checkpoint DB -> Fire `on_human_gate_wait` -> **NHẢ WORKER NGAY (0 goroutine treo!)**
             • Fire Wave-Extent: `on_step_complete`
```

### 5.3. Phân cấp 3 Tầng `Story → Task → SubTask (Optional)` (Bỏ hẳn `Epic`)

1. **Tầng 1 — `Story` (Trọng tâm BRD, Bỏ hẳn `Epic`):**
   - **Khởi tạo:** Anh tạo thủ công HOẶC **dán link/key Jira** → gọi `agent/tooling/brd_review/fetch_jira.py` (GET-only, expand changelog/comments, ADF→text, mask secret/PII) tự điền đầy đủ thông tin Story & BRD thô.
   - **Chức năng `/brd_review` tích hợp sẵn:** Chạy trọn chuẩn `B0 → B5` (`fetch_jira.py` → `lint.py` 0-token 12 luật `B-BRD-01..12` → AI Audit mâu thuẫn/trùng/scope drift → Systematize ra `FR-xxx`, `NFR-xxx`, `AC`, `Excluded`, `Open Questions` → `trace_check.py` 0-token → `laya_gate` DG3; **KHÓA CỨNG không ghi ngược Jira**).
   - **Chỉnh sửa tự do & Version History:** Anh sửa được **100% mọi trường của Story** (Title, BRD, FR/NFR, AC, Target Repos, Open Questions), tự lưu `story_revisions`; nếu BRD thay đổi sau khi Task đã lập Plan -> gắn cờ **BRD Drift Warning** cho Task bị ảnh hưởng (không tự hủy duyệt).
   - **Tạo Tasks (Không tự approve!):** AI chạy `story.break_tasks` sinh danh sách Task ở trạng thái **`DRAFT_PROPOSED`** (gắn `linked_fr_ids`) chờ anh xem/sửa/xóa và **bấm Duyệt** mới chuyển sang `APPROVED`; anh cũng có thể **tự thêm Task tay** nếu Story đã break sẵn.
2. **Tầng 2 — `Task` (Optional SubTasks):**
   - **BRD Description:** Kế thừa tự động đúng các `FR/NFR/AC` liên kết từ Story **+** anh bổ sung/chỉnh sửa BRD Description riêng.
   - **Chế độ Thực thi Do Anh Quyết định (`execution_mode`):**
     - `direct` *(mặc định cho task gọn)*: Chạy thẳng `S4 Codegen → Hard Gate → S5 Audit` ở cấp Task trong Worktree mà **không cần tạo SubTask**.
     - `subtasks` *(khi anh bật)*: AI chạy `task.break_subtasks` sinh danh sách SubTask ở trạng thái **`DRAFT_PROPOSED`** (KHÔNG tự approve!) HOẶC anh tự tạo SubTask sẵn → anh sửa & **Duyệt** rồi mới bung Wave `0..N`.
3. **Tầng 3 — `SubTask` (Optional):**
   - Đơn vị thực thi vi mô trong Worktree riêng theo Wave `0..N`, có `InputContract` / `OutputContract`, chạy song song qua `FileOverlapGuard` và tự 3-way merge về nhánh Task khi hết Wave.

### 5.4. Hệ thống hóa 3 Vòng đời Riêng Tùy biến (`StepRegistry` + `WorkflowDefinition`) & `Wave-Extent`

Mỗi cấp (`story`, `task`, `subtask`) có bảng `workflow_templates` riêng (lưu SQLite + seed YAML, CRUD thêm/bớt/đổi thứ tự/bật-tắt bước ngay trên CMS, có **Static Graph Validator** cảnh báo nếu thiếu input hoặc thiếu `human_gate` trước bước ghi code, và cho phép **chạy riêng lẻ 1 Step bất kỳ**):

- **Default Story Lifecycle (`story-default`):**
  `1. story.intake` *(Manual / Jira Fetch)* → `2. story.brd_lint` *(0-token B1)* → `3. story.brd_review` *(B2–B5 Audit & Systematize FR/AC)* → `4. story.human_brd_gate` *(Anh sửa/chốt BRD)* → `5. story.break_tasks` *(AI đề xuất `DRAFT_PROPOSED` hoặc bỏ qua nếu anh đã nhập tay)* → `6. story.task_approval_gate` *(Anh duyệt danh sách Tasks)* → `7. story.dispatch_tasks` *(Wave Fan-Out các Task đã duyệt)* → `8. story.rollup_verify` *(Kiểm phủ 100% FR & Acceptance Report)*.
- **Default Task Lifecycle (`task-default`):**
  `1. task.intake_brd` → `2. task.s2_investigate` *(Quét repo thật `file:line` + FTS5)* → `3. task.dg0_critique` → `4. task.s3_solution` *(Single-Best Solution + Code Demo + DG1/DG2)* → `5. task.human_plan_gate` *(Anh duyệt S3 & chọn `direct` hay `subtasks`)* → `[when: direct] 6a. task.direct_execute` | `[when: subtasks] 6b. task.break_subtasks → 6c. task.subtask_approval_gate → 6d. task.wave_fanout_subtasks` → `7. task.s5_audit_merge` *(Cross-Model QA/Sec + DG3 + 3-way merge)* → `8. task.close`.
- **Default SubTask Lifecycle (`subtask-default`):**
  `1. subtask.sandbox_prep` *(Worktree + RestorePoint)* → `2. subtask.s3_micro_plan` *(tùy chọn tắt/bật)* → `3. subtask.s4_codegen` *(Patch-first Muscle)* → `4. subtask.hard_gate` *(0-token vet/test/H3/H4b/H5)* → `5. subtask.self_heal` *(Circuit Breaker S5↔S4)* → `6. subtask.wave_merge` *(3-way merge + OutputContract)*.

**Mô hình `Wave-Extent` (Toàn bộ kênh giao tiếp & tích hợp là Extension gắn theo điểm neo vòng đời):**
- Các điểm neo chuẩn: `on_step_enter`, `on_step_complete`, `on_human_gate_wait`, `on_human_gate_decision`, `on_wave_barrier`, `on_circuit_escalated`.
- Mọi thành phần ngoại vi là plugin triển khai interface `WaveExtent`:
  - `web_cms` (`AsyncFailOpen`): đẩy Typed Delta SSE lên Bright CMS & nhận Command REST.
  - `telegram` (`AsyncFailOpen`): gửi Approval Card vào Forum Topic ở các bước được tick `extents: ["telegram"]` & nhận callback `Approve/Revise/Stop` đẩy ngược vào Command Core.
  - `vegaml_flywheel` (`TransactionalOutbox`): bắt `on_human_gate_decision` ghi `outbox_events` đẩy về `:8222`.
  - `audit_receipt` (`SyncFailClosed`): bắt `on_step_complete` xuất biên lai `EV-...` & ghi `05_progress`.
  - `jira_reader` (`OnDemand ReadOnly`): chạy tại `story.jira_fetch` (cấm tuyệt đối ghi ngược Jira).

### Code Demo 4 — Core Composable Workflow Engine, `StepUnit` & `WaveExtent` Contracts

```go
// File: internal/core/workflow/contracts.go
// Hệ thống hóa Step nguyên tử (gọi tùy biến), Workflow Template riêng cho Story/Task/SubTask,
// và mô hình Wave-Extent (Telegram, Web CMS, VegaML, Audit Receipt cắm theo điểm neo).
package workflow

import "context"

type EntityKind string
type ExtentPoint string
type ExtentMode string

const (
	EntityStory   EntityKind = "story"
	EntityTask    EntityKind = "task"
	EntitySubTask EntityKind = "subtask"

	PointStepEnter         ExtentPoint = "on_step_enter"
	PointStepComplete      ExtentPoint = "on_step_complete"
	PointHumanGateWait     ExtentPoint = "on_human_gate_wait"
	PointHumanGateDecision ExtentPoint = "on_human_gate_decision"
	PointWaveBarrier       ExtentPoint = "on_wave_barrier"
	PointCircuitEscalated  ExtentPoint = "on_circuit_escalated"

	ModeAsyncFailOpen  ExtentMode = "async_fail_open"  // Web CMS, Telegram, Notify
	ModeSyncFailClosed ExtentMode = "sync_fail_closed" // Security Guard, Audit Receipt
)

type StepConfig struct {
	ID         string            `json:"id" yaml:"id"`
	StepType   string            `json:"step_type" yaml:"step_type"` // tra trong StepRegistry
	Title      string            `json:"title" yaml:"title"`
	Enabled    bool              `json:"enabled" yaml:"enabled"`
	When       string            `json:"when,omitempty" yaml:"when,omitempty"` // VD: "task.execution_mode == 'subtasks'"
	Extents    []string          `json:"extents,omitempty" yaml:"extents,omitempty"`
	Params     map[string]string `json:"params,omitempty" yaml:"params,omitempty"`
}

type WorkflowDefinition struct {
	ID         string       `json:"id" yaml:"id"`
	EntityKind EntityKind   `json:"entity_kind" yaml:"entity_kind"`
	Version    int          `json:"version" yaml:"version"`
	Steps      []StepConfig `json:"steps" yaml:"steps"`
}

type StepResult struct {
	Status       string            // "COMPLETED" | "WAITING_HUMAN" | "FAILED" | "SKIPPED"
	ArtifactPath string
	ArtifactSHA  string
	EvidenceID   string            // "EV-..."
	Metadata     map[string]string
}

type StepUnit interface {
	Type() string
	Execute(ctx context.Context, run *StepRunContext) (StepResult, error)
}

type WaveExtent interface {
	ID() string
	Points() []ExtentPoint
	Mode() ExtentMode
	Handle(ctx context.Context, evt ExtentEvent) error
}
```

---

## 6. Lộ trình Thực thi Chia pha An toàn (`P0 → P5`) & Kiểm soát Rủi ro

| Pha | Trọng tâm | Sản phẩm bàn giao (Deliverables) | Cổng Kiểm định Bắt buộc (DoD) |
| :---: | :--- | :--- | :--- |
| **P0** | Hygiene & Baseline Lock | Chốt local restore-point cho 3 file VegaML đang sửa dở; xóa 6 file `.bak_*`; sửa `agentgate.CountLessonsInIndex`; xóa 20+ đường dẫn `/Users/...` sang `internal/config/paths.go`. | `git status` sạch; `go vet ./...` PASS; `go test -race ./internal/agentgate/...` PASS; 0 chuỗi `/Users/` trong non-test Go. |
| **P1** | **Core Engine, `Story→Task→SubTask` & Composable Workflows** | Giải thể `internal/webui` monolith sang `internal/core/{domain,ports,workflow}` + `internal/app/{story,taskservice,subtask,architect,scheduler}`; bỏ Epic, thêm Schema SQLite 3 tầng (`stories`, `story_revisions`, `tasks` + `execution_mode`, `sub_tasks`, `workflow_templates`, `execution_jobs`, `step_runs`, `approvals`, `outbox_events`); xây Persistent Queue + Lease/Heartbeat + Bounded Parallel Wave Engine + `StepRegistry` + `WaveExtentHub` + tích hợp `/brd_review` (`fetch_jira`/`lint`/`trace_check`) + Patch-First Muscle qua `RunnerRegistry`. | 0 file Go mới `>500 LOC`; `go test -race ./...` PASS; test song song Wave 0→Wave 1 + Worker-Free Human Gate + `DRAFT_PROPOSED` không bao giờ tự chạy khi chưa có `approval`. |
| **P2** | Operations, Security & `Wave-Extents` | `bootstrapRuntime` + `signal.NotifyContext` graceful shutdown (`<5s`); tách `telegram`, `vegaml_flywheel` (Outbox Replay), `audit_receipt`, `jira_reader` thành `WaveExtent` độc lập; `LocalSecurityMiddleware` (Origin/CSRF + Bearer khi remote) + Safe argv command runner + AES-256-GCM SecretStore; `/healthz`, `/readyz`, `Makefile` + `.github/workflows/ci.yml`. | Security tests + outbox replay test + WaveExtent isolation tests + `unittest` sidecar `25/25` PASS. |
| **P3** | Split CQRS API & Fast Tests | Xây REST `/api/v1/{stories,tasks,subtasks,workflows,extents,dag,agents,settings,stream}` (tất cả `GET` 100% read-only) + Typed Delta SSE (`step.*`, `wave.*`, `gate.*`, `pane.log`); tách hermetic unit tests (`<15s`) khỏi `//go:build integration`. | `go test -race ./...` hoàn tất `<15s`; SSE delta `<5KB` không fork `git`. |
| **P4** | **UI Extension: Bright User-Centric CMS** | Xây mới `web/` (Vite + React 19 + TS + Tailwind v4) theo phong cách **Bright Clean CMS (Light-first, Soft Frosted Glass nhẹ, chữ 14px thoáng)** xoay quanh 3 cấp `Story (BRD & /brd_review) → Task (Direct / SubTasks) → SubTask` + Workflow Editor (thêm/bớt/bật-tắt bước & `Wave-Extents`) + Developer Drawer -> build vào `internal/adapters/webui/dist/` (`go:embed`). | `npm run build && npm test` PASS; smoke test `1440px` & `1024px`; rebuild `./bin/orchestrator` (`L038`). |
| **P5** | Cleanup & Final Verification | Gỡ bỏ `internal/webui/static/*` cũ; dọn stub `resume`/`monitor` & chốt `internal/tui`; cập nhật `README.md`, `README_START.md`, `.agent-project.json`; chạy `DG3` + `verify_governance.py`. | Full loop `make build && go vet ./... && go test -race ./... && ./bin/orchestrator daemon --once` PASS kèm biên lai `EV-...`. |

### Các Điểm Cần Anh Chốt Trước Khi `APPROVE`
1. **Chốt mô hình 3 tầng + Vòng đời tùy biến + `Wave-Extent`:** Anh thấy kiến trúc lõi `Story (Jira/BRD + /brd_review) → Task (Direct | Optional SubTasks) → SubTask`, Persistent Queue + Bounded Parallel Waves + Worker-Free Human Gate, và `Wave-Extent` đã đúng ý và đủ độ sâu chưa ạ? Anh muốn thêm/bớt bước mặc định nào trong 3 vòng đời không?
2. **Nhịp triển khai:** Chạy cuốn chiếu **Đợt 1 (`P0 + P1 + P2` — Toàn bộ Lõi AI, Queue-Run-Wave, 3 tầng Story/Task/SubTask, Workflow Engine & Wave-Extents)** kiểm thử xanh 100% trước, rồi mới làm **Đợt 2 (`P3 + P4 + P5` — CQRS API & Bright CMS UI Extension)**?
3. **Số phận `internal/tui` (`16,513` LOC):** Giữ lại làm Thin Adapter hay lưu trữ/gỡ bỏ?
