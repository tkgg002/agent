---
tier: T2
project: ai-orchestrator
repo_path: /Users/trainguyen/Documents/work/ai-orchestrator
mode: propose-only
version: v2-unified
supersedes: 09_tasks_solution_refactor_ai_orchestrator.md
created_at: 2026-11-27T16:08:30+07:00
dg0_gate: PASS (06_laya_summary_dg0_20261127T142348.json)
---

# 09 (v2 Unified). System Design, Design Patterns & Phương án Refactor Tổng thể `ai-orchestrator`

> **Tài liệu Hợp nhất Duy nhất (Single Source of Truth — v2):** Viết lại hoàn chỉnh từ đầu để loại bỏ toàn bộ 5 mâu thuẫn nội tại (`C1..C5`), vá đủ 6 lỗ hổng kỹ thuật sâu (`2.1..2.6`) + 1 lỗi ẩn mới phát hiện tại `scout.go:21` (URI password chứa `@` lọt qua regex thay vì dùng `strings.LastIndex`), giải thể Big-Bang tại `P1`, và chốt sạch 8/8 mục trong checklist `REQUEST_CHANGES`. **Trạng thái: `PROPOSE-ONLY` (0 dòng source code trong `ai-orchestrator` bị sửa).**

---

## 1. Bảng Đối soát 8 Mục `REQUEST_CHANGES` (Đã Giải quyết 100%)

| # | Yêu cầu từ Review | Cách xử lý triệt để trong v2 | Mục chi tiết |
| :-: | :--- | :--- | :---: |
| **1** | Hợp nhất 1 Schema SQLite duy nhất + Migration & Backfill | Chốt duy nhất **11 bảng SQLite** (`schema_migrations`, `stories`, `story_revisions`, `tasks`, `sub_tasks`, `execution_jobs`, `step_runs`, `approvals`, `model_calls`, `autopilot_rounds` giữ nguyên `68` dòng thật, `outbox_events`) + Backup `VACUUM INTO` + backfill 1 lần từ disk/dotfiles. | Mục 2.3 |
| **2** | Xử lý dứt điểm `internal/orchestrator` & `internal/agent` (chống Split-Brain 2.0) | Bảng **File-by-File Disposition** cho đủ 8 file `internal/orchestrator`, 11 file `internal/agent`, 55 file `internal/tui` (`git tag archive/tui-20261127` rồi xóa ở P0), và `internal/beads` — xóa `~25K` LOC legacy. | Mục 3.1 |
| **3** | Thay Lease 30s/Heartbeat bằng `flock` + `owner_pid`/`boot_id` + `Setpgid` + Dual SQLite Pool | Bỏ hẳn distributed lease; dùng `flock` `.orchestrator/daemon.lock`, startup recovery theo `boot_id`, `executil.CommandContext` với `Setpgid: true` + `syscall.Kill(-pid, SIGKILL)`, và SQLite **Write Pool (`MaxOpenConns=1`, `BEGIN IMMEDIATE`)** tách **Read Pool (`mode=ro`, `MaxOpenConns=4`)**. | Mục 4.1–4.2, Demo 2 |
| **4** | Chốt Merge Conflict & Multi-Repo Saga Policy | Khóa Task-to-Task cùng repo ở Story Wave; SubTask Wave Barrier chuẩn 2 pha (Verify Worktrees → Merge → Compensate `git reset --hard <PreWaveSHA>` + `git clean -fd` trên nhánh task cô lập nếu fail + `git worktree prune`); conflict `<<<<<<<` dừng & escalate rõ ràng cho User. | Mục 4.3 |
| **5** | Vá 4 lỗi bảo mật trong `Code Demo 2` & SecretStore (+ `scout.go:21`) | Strict `Host` check chống DNS-rebinding; chặn `Sec-Fetch-Site: cross-site`, ép `Content-Type: application/json`, chặn missing `Origin` (trừ `X-Orch-Request: 1`/Bearer); Slot C mặc định chỉ **Closed Presets** (Interactive shell là `--enable-shell` opt-in); `SecretStore` dùng **ENV → macOS Keychain**; vá `scout.go:21` bằng `strings.LastIndex(..., "@")`. | Mục 4.4, Demo 3 |
| **6** | Bỏ `pending.jsonl` Outbox & cắt `When` DSL / Graph Editor | Chốt 100% SQLite `outbox_events` (migrate 1 lần rồi xóa `pending.jsonl`); dùng **3 Canonical Lifecycles cố định trong Go** + **Step Toggles (`enabled`, `extents`)** + **Single-Step Re-run** + pin `pinned_lifecycle_ver`. Không mâu thuẫn với FSM! | Mục 2.2, 5, Demo 1 |
| **7** | Capability Matrix `internal/runner` + Global Cap + Patch-First Fallback + Python `/brd_review` Contract | Kiểm toán thật 8 driver (`claude.go:83` bỏ rơi `ctx`, 8/8 thiếu `Setpgid`, `task_llm_trace.go:148-162` cần `WorkDir`/`SessionFile`/`isLLMErrorText`); Global LLM Semaphore + Cumulative Cost Cap; `SEARCH/REPLACE` context-anchored + 1 repair + fallback `<400 LOC`; Python bridge rõ venv/stdout/timeout/`MaskSecrets` (`strings.LastIndex` chuẩn RFC 3986) trên stderr; xác nhận `direct_kernel_exec_test.go:115,144`. | Mục 3.2, 4.5–4.6 |
| **8** | Tách lại pha `P0 → P5` (3 đợt sạch, bỏ Big-Bang P1) + đồng bộ 1 bộ token Bright CMS | **Đợt 1 (`P0` Hygiene/Security/Xóa TUI + `P1` Strangler Extraction 0 tính năng mới)** → **Đợt 2 (`P2` 3-Tier Engine + Queue/Wave + Patch-First + `Wave-Extents`)** → **Đợt 3 (`P3` CQRS API/Fast Tests + `P4` Light-First Bright CMS + `P5` Cutover/CI)**. Dọn sạch 100% tồn dư dark `glass-tokens.css`. | Mục 7 & 8 |

---

## 2. System Design — Kiến trúc 5 Mặt phẳng, Canonical Lifecycles & Single SQLite Schema

### 2.1. Kiến trúc 5 Mặt phẳng (Core & Vận hành = 80%, UI chỉ là Extension)

| Mặt phẳng (Plane) | Vai trò & Ranh giới | Package vật lý mục tiêu |
| :--- | :--- | :--- |
| **1. Ingestion & Triage** *(0 Token)* | Nhận Story thủ công hoặc từ Jira (`fetch_jira.py` GET-only + `MaskSecrets`), nhận Task/SubTask, xếp hạng ưu tiên `0..100` + FTS5 BM25 boost. | `internal/scout`, `internal/sorter`, `internal/adapters/brdreview` |
| **2. Control & Canonical Workflow** *(Single Core)* | Quản trị 3 tầng **`Story → Task (direct|subtasks) → SubTask`** (bỏ hẳn `Epic`). Chạy **3 Canonical Lifecycles** khớp 1-1 với FSM, bật/tắt step optional và cho phép chạy lẻ 1 step. Mọi thực thể AI sinh ra (`Task` từ Story, `SubTask` từ Task) khóa ở **`DRAFT_PROPOSED`** — Scheduler tuyệt đối bỏ qua tới khi có bản ghi trong `approvals`. | `internal/core/{domain,ports,dag}`, `internal/app/{story,taskservice,subtask,workflow}` |
| **3. Local-First Queue & Isolated Execution** | Single-daemon `flock` + SQLite `execution_jobs` (Dual Pool Write=1 / Read=4) + Bounded Parallel Wave Engine (`errgroup`) + Git Worktree Sandbox & Multi-Repo Saga + AI Stack (`RunnerRegistry` + Decorator + Global Semaphore/Cost Cap + Patch-First Muscle). | `internal/app/{scheduler,architect,muscle,auditor,hardgate}`, `internal/runner`, `internal/gitclient`, `internal/executil` |
| **4. Governance, Knowledge & Learning** | Cưỡng chế cổng cứng 0-token (`H3`, `H4b`, `H5`, `checks/test` manifest, biên lai `EV-...`), 1 parser duy nhất `agentgate.CountLessonsInIndex`, VegaML `:8222` (fallback Laya `:8200`) + **SQLite Transactional Outbox** (`outbox_events`), SQLite FTS5 BM25 (`memory.db`). | `internal/agentgate`, `internal/memory`, `sidecar/vegaml` |
| **5. `Wave-Extent` & Delivery Plane** *(Extensions)* | Toàn bộ **Bright Web CMS**, **Telegram Bot**, **VegaML Flywheel**, **Audit Receipt**, **Jira Reader**, **CLI/Daemon** đều là Extension gắn vào 6 điểm neo vòng đời (`on_step_enter`, `on_step_complete`, `on_human_gate_wait`, `on_human_gate_decision`, `on_wave_barrier`, `on_circuit_escalated`). | `internal/adapters/{webui,telegram,vegaml,secretstore}`, `cmd/orchestrator`, `web/` |

### 2.2. Canonical Lifecycles + Step Toggles + Single-Step Re-run (Không mâu thuẫn FSM!)

Thay vì xây custom `When` DSL hay Drag-and-Drop Graph Editor (over-engineering & đá nhau với FSM), hệ thống dùng **3 Canonical Lifecycles cố định bằng Go code** khớp 1-1 với FSM, kết hợp 3 cơ chế tùy biến thực dụng:
1. **Step Toggles (`StepOverride`):** Mỗi step optional có `enabled: bool` và `extents: []string` (VD: tắt `story.brd_review` cho story nhỏ, tắt `task.dg0_critique` cho hotfix, tắt `subtask.s3_micro_plan`, bật/tắt `telegram` từng bước). Các step an toàn (`human_gate`, `hard_gate`) khóa `required: true`.
2. **Branching thuần Go (`Task.ExecutionMode`):** `direct` chạy thẳng S4→S5 ở cấp Task; `subtasks` chạy Break SubTasks (`DRAFT_PROPOSED`) → Human Approval Gate → Wave `0..N` Fan-Out. Không cần parser biểu thức chuỗi.
3. **Single-Step Re-run (`ReRunStep`) & Lifecycle Pinning:** Mọi entity lưu `pinned_lifecycle_ver` khi tạo để đổi cấu hình mặc định không phá task đang chạy. Lệnh chạy lẻ 1 step kiểm tra artifact đầu vào tồn tại trong `step_runs`, chạy độc lập step đó ở sub-status `RERUNNING_STEP`, lưu bản ghi `step_runs` mới mà không làm hỏng trạng thái chính của FSM.

- **Story Canonical Lifecycle (`v1`):**
  `story.intake` *(Manual/Jira)* → `story.brd_lint` *(optional, 0-token B1)* → `story.brd_review` *(optional, B2–B5 Audit & Systematize FR/NFR/AC)* → `story.human_brd_gate` *(required, User sửa/chốt BRD)* → `story.break_tasks` *(optional, AI sinh `DRAFT_PROPOSED`)* → `story.task_approval_gate` *(required, User duyệt/thêm/sửa Tasks)* → `story.dispatch_tasks` *(Wave Fan-Out)* → `story.rollup_verify` *(FR coverage + Acceptance Report)*.
- **Task Canonical Lifecycle (`v1`):**
  `task.intake_brd` *(kế thừa Story FR/AC + User bổ sung)* → `task.s2_investigate` *(quét `file:line` + FTS5)* → `task.dg0_critique` *(optional)* → `task.s3_solution` *(1 phương án + Code Demo + DG1/DG2)* → `task.human_plan_gate` *(required, User duyệt S3 & chọn `direct` hay `subtasks`)* → *[Go branch `direct`: `task.direct_execute` | Go branch `subtasks`: `task.break_subtasks` → `task.subtask_approval_gate` → `task.wave_fanout_subtasks`]* → `task.s5_audit_merge` *(Cross-Model QA/Sec + DG3 + 3-way merge)* → `task.close`.
- **SubTask Canonical Lifecycle (`v1`):**
  `subtask.sandbox_prep` *(Worktree + RestorePoint)* → `subtask.s3_micro_plan` *(optional)* → `subtask.s4_codegen` *(Patch-First Muscle)* → `subtask.hard_gate` *(required, 0-token vet/test/H3/H4b/H5)* → `subtask.self_heal` *(Circuit Breaker S5↔S4)* → `subtask.wave_merge` *(Wave Barrier 3-way merge)*.

### 2.3. Hợp nhất Duy nhất 1 Schema SQLite (11 Bảng) + Kế hoạch Migration & Backfill

Trạng thái thực tế đo tại `.orchestrator/queue.db`: hiện chỉ có `autopilot_rounds` (**68 rows thật**) và `task_queue` (**0 rows**), cùng các file đĩa dưới `.orchestrator/tasks/<key>/` (`subtasks.json`, `self_heal_state.json`, `chat_history.json`, `06_evidence/*.json`).

**11 Bảng Chính thức (1 Nguồn Sự thật Duy nhất trong `.orchestrator/queue.db`):**
1. `schema_migrations(version PK, applied_at, checksum)`
2. `stories(id PK, external_key UNIQUE, source, jira_url, title, raw_brd_md, systematized_brd_md, fr_json, nfr_json, ac_json, open_questions_json, excluded_json, target_repos_json, state, active_revision_id, pinned_lifecycle_ver, workflow_overrides_json, created_at, updated_at)`
3. `story_revisions(id PK, story_id FK, rev_num, author, snapshot_json, diff_summary, created_at)`
4. `tasks(id PK, external_id UNIQUE, story_id FK NULL, story_revision_id NULL, linked_fr_ids_json, source, title, description, brd_description, severity, labels_json, sla_hours, priority_score, execution_mode CHECK IN ('direct','subtasks'), approval_status CHECK IN ('DRAFT_PROPOSED','APPROVED','REJECTED'), stage, wave_num, complexity, assigned_model, worktree_path, pinned_lifecycle_ver, workflow_overrides_json, created_at, updated_at)`
5. `sub_tasks(id PK, task_id FK, sub_task_key, title, description, target_repo, target_files_json, depends_on_json, wave_num, complexity, assigned_model, approval_status CHECK IN ('DRAFT_PROPOSED','APPROVED','REJECTED'), state, worktree_path, restore_point_sha, pinned_lifecycle_ver, workflow_overrides_json, created_at, updated_at)`
6. `execution_jobs(id PK, entity_type, entity_id, step_id, wave_num, priority, status CHECK IN ('QUEUED','RUNNING','PAUSED','RETRYABLE','DONE','FAILED'), owner_pid, boot_id, attempt, error_sig, created_at, updated_at)`
7. `step_runs(id PK, entity_type, entity_id, step_id, status, artifact_path, artifact_sha256, evidence_id, error_text, started_at, finished_at)`
8. `approvals(id PK, entity_type, entity_id, gate_step_id, decision, actor, note, story_revision_id, created_at)`
9. `model_calls(id PK, entity_type, entity_id, step_id, role, runner, model, session_id, input_tokens, output_tokens, estimated, cost_usd, duration_ms, status, prompt_sha, response_preview, created_at)`
10. `autopilot_rounds` *(GIỮ NGUYÊN 100% lược đồ & 68 dòng lịch sử hiện có để bảo toàn sổ cái cũ)*
11. `outbox_events(id PK, target, event_type, payload_json, status CHECK IN ('PENDING','SENT','DEAD'), attempts, next_retry_at, last_error, created_at, sent_at)`

**Kế hoạch Migration & Backfill An toàn (Chạy tự động ở P2, có test trên bản copy `queue.db` thật):**
1. **Online Backup trước DDL:** Nếu `schema_migrations` chưa có `v002`, chạy `VACUUM INTO '.orchestrator/queue.db.pre-v2.<ts>.bak'` (atomic, không khóa hỏng WAL).
2. **Idempotent DDL (`BEGIN IMMEDIATE`):** Tạo bảng mới; đổi tên/copy `task_queue` → `tasks` (tạo VIEW tương thích đọc `task_queue` chỉ trong thời gian chuyển giao P2, gỡ ở P5); giữ nguyên `autopilot_rounds`.
3. **One-Shot Disk Backfill:** Quét `.orchestrator/tasks/*` (`subtasks.json`, `self_heal_state.json`, `llm_call_ledger.json`, dotfile `.user-approved`/`.subtask-stage` nếu có) → ghi vào `sub_tasks`, `approvals`, `model_calls`. Quét `.orchestrator/vega-outbox/pending.jsonl` (nếu tồn tại) → `INSERT INTO outbox_events`, xác minh khớp số dòng rồi xóa `pending.jsonl` vĩnh viễn (0 dual-source outbox!).

---

## 3. Triệt tiêu Hoàn toàn Split-Brain & Audit `internal/runner`

### 3.1. File-by-File Disposition (`internal/tui`, `internal/orchestrator`, `internal/agent`, `internal/beads`)

Kiểm toán thực tế `grep` toàn repo xác nhận chỉ có 3 caller tới `internal/orchestrator` & `internal/agent`: `internal/tui`, `cmd/orchestrator`, và `internal/webui`. Xử lý dứt điểm như sau:

| Package / File hiện tại | LOC | Quyết định | Đích đến / Lý do |
| :--- | :---: | :---: | :--- |
| `internal/tui/*` (55 files) | 16,513 | **ARCHIVE & DELETE (P0)** | Chốt `git tag archive/tui-20261127` rồi xóa hoàn toàn (chốt cùng User). Gỡ khỏi `cmd/orchestrator/main.go`. |
| `internal/orchestrator/*` (8 non-test files: `task_runner.go` 1,978, `helpers.go`, `memory_hooks.go`, `resume_review.go`, `run_state.go`, `states.go`, `task.go`, `types.go`) | 2,965 | **DELETE (P1)** | Thay thế hoàn toàn bởi 1 Core duy nhất `internal/app/{taskservice,scheduler,workflow}`. Chấm dứt Engine A song song! |
| `internal/beads/*` (1 file) | 225 | **DELETE (P1)** | Chỉ phục vụ Engine A + TUI; SQLite `tasks`/`sub_tasks` thay thế hoàn toàn. |
| `internal/agent/pm.go` | 1,327 | **EXTRACT → DELETE (P1)** | Trích duy nhất `ComputeSubTaskWaves` (~80 LOC Kahn sort) + struct `SubTask` sang `internal/core/dag/waves.go`; xóa phần TUI PM negotiation còn lại. |
| `internal/agent/source_context.go` | 484 | **MERGE → DELETE (P1)** | Gộp logic symbol-scoped context vào `internal/app/architect/context_assembler.go`. |
| `internal/agent/review_parse.go` | 230 | **MERGE → DELETE (P1)** | Gộp vào `internal/app/auditor/review_parse.go`. |
| `internal/agent/helpers.go` + `toolchain.go` | 186 | **MERGE → DELETE (P1)** | Gộp `TestReport` & detect toolchain vào `internal/app/hardgate/`. |
| `internal/agent/{agent,base,coder,qa,security,ux_reviewer}.go` | 2,713 | **DELETE (P1)** | Legacy TUI agents — thay thế hoàn toàn bởi `StepUnit` trong `internal/app/{architect,muscle,auditor}`. |
| `internal/webui/*` (37 files Go) | 23,985 | **STRANGLER EXTRACT (P1)** | Rút toàn bộ nghiệp vụ sang `internal/app/*` và `internal/adapters/{telegram,tracker,vegaml}`; `internal/adapters/webui` chỉ còn HTTP/SSE adapter mỏng (`<=450 LOC/file`). |

→ **Tổng giảm nợ cấu trúc:** Gỡ bỏ `~25,000+` LOC Engine A + TUI dư thừa, chỉ còn **DUY NHẤT 1 Core (`internal/app/*`)**!

### 3.2. Capability Matrix Thực tế của 8 Driver `internal/runner` (`file:line` Verified)

| Driver (`internal/runner/`) | LOC | `Complete` | Stream | `Usage` | `CtxCancel` | `Setpgid` | Gap thật cần vá ở P0/P1 trước khi bỏ `runTracedAntigravityComplete` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `antigravity.go` (+ `agentapi_hidden.go`) | 734 | Yes | Yes | Real/Zero | Yes | **NO** | Cần nhận `WorkDir` qua `CompletionRequest` + `Setpgid` + giữ `SessionFile`/`SessionTitle` (`task_llm_trace.go:152-162`). |
| `claude.go` | 353 | Yes | Yes | Real+Est | **NO (`L83`!)** | **NO** | **BUG THẬT:** `claude.go:83` gọi `executil.Command` bỏ rơi `ctx` → sửa sang `executil.CommandContext(ctx, ...)` ở P0! |
| `codex.go` | 230 | Yes | Yes | Est | Yes | **NO** | Bổ sung `Setpgid` qua `executil.CommandContext`. |
| `copilot.go` | 296 | Yes | Yes | Est | Yes | **NO** | Bổ sung `Setpgid` qua `executil.CommandContext`. |
| `opencode.go` | 192 | Yes | Yes | Est | Yes | **NO** | Bổ sung `Setpgid` qua `executil.CommandContext`. |
| `ollama.go` / `lmstudio.go` / `mlx.go` | 1,146 | Yes | Yes | Est | Yes (HTTP) | N/A | Đã hỗ trợ `NewRequestWithContext`; cần nối vào chung `TraceLedgerDecorator`. |

- **Cầu nối thay thế `runTracedAntigravityComplete` (`task_llm_trace.go:141-240`):** Chuyển toàn bộ logic `isLLMErrorText` (chặn lỗi auth/quota trả ra stdout exit 0), `SessionID` reader, masking `scout.MaskSecrets`, và ghi bảng `model_calls` thành **`TraceLedgerDecorator`** bọc bên ngoài `RunnerRegistry.New(...)` → 100% parity cho cả 8 runner!
- **Xác nhận `direct_kernel_exec_test.go:144`:** Đã đọc trực tiếp [direct_kernel_exec_test.go:115,142-145](file:///Users/trainguyen/Documents/work/ai-orchestrator/internal/agentgate/direct_kernel_exec_test.go#L115-L145) — `gk := New(DefaultAgentCoreDir)` có đường dẫn đúng, `ConstitutionLoaded=true`, `MatchedTripwires` có 1 hit; lỗi **100% do `kernel_bridge.go:172`** chỉ đếm dòng `- L` trong khi `INDEX.md` mới dùng `**Tổng số bài học:** \`119\``.

---

## 4. Vá Triệt để 6 Lỗ hổng Concurrency, Git Saga, Security & Execution Contracts

### 4.1. SQLite Dual Connection Pool & Atomic Claim (Diệt `SQLITE_BUSY`)
- **Write Pool (`writeDB`):** `SetMaxOpenConns(1)`, `PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;`. Mọi thao tác ghi dùng `BEGIN IMMEDIATE` + atomic claim:
  `UPDATE execution_jobs SET status='RUNNING', owner_pid=?, boot_id=?, updated_at=? WHERE id=(SELECT id FROM execution_jobs WHERE status='QUEUED' ORDER BY priority DESC, id ASC LIMIT 1) RETURNING *`.
- **Read Pool (`readDB`):** Connection pool riêng `file:<db>?mode=ro&_pragma=busy_timeout=5000&_pragma=query_only=ON`, `SetMaxOpenConns(4)` phục vụ toàn bộ CQRS `GET` và SSE projection — đọc không bao giờ chặn ghi.

### 4.2. Local-First Single-Daemon Ownership (`flock` + `boot_id` + `Setpgid`)
- **Xóa hẳn Lease 30s / Heartbeat 10s** (tránh macOS clamshell/sleep làm dispatch đè 2 subprocess trên cùng Worktree!).
- **Exclusive Lock:** Khởi động daemon lấy `syscall.Flock(fd, LOCK_EX|LOCK_NB)` trên `.orchestrator/daemon.lock`, ghi `pid` + UUID `boot_id`. Nếu đã có daemon sống → fail-fast rõ ràng.
- **Boot Recovery Sweep (1 lần lúc start):** Chuyển mọi `execution_jobs` có `status='RUNNING' AND boot_id != currentBootID` sang `PAUSED` (và entity tương ứng sang `PAUSED`), không bao giờ thu hồi job đang chạy của chính process hiện tại.
- **Zero Zombie Subprocess:** `internal/executil/command.go` gắn `SysProcAttr{Setpgid: true}` + `cmd.Cancel = func() error { return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL) }` + `WaitDelay: 3*time.Second` cho mọi lệnh con (CLI runner, `git`, `go test`, `python3`).
- **Worker-Free Human Gate:** Khi chạm `human_gate`, cập nhật `status='DONE'` cho job bước trước, chuyển entity sang `NEEDS_APPROVAL`, bắn `Wave-Extent`, và **nhả worker ngay** (0 goroutine treo).

### 4.3. Git Worktree, Merge Conflict & Multi-Repo Saga Policy
1. **Tầng Story → Tasks (Cùng Repo):** `story.dispatch_tasks` nhóm các Task cùng chạm 1 `target_repo` thành Story-Waves tuần tự; các Task đánh vào các repo **không giao nhau** mới chạy song song.
2. **Tầng Task → SubTasks (Wave Barrier & Conflict Policy):**
   - Trước khi chạy Wave `k`, chụp `PreWaveRestoreSHA` cho từng repo đích (lưu vào `step_runs`).
   - Mỗi SubTask trong Wave `k` chạy trong `git worktree` riêng (`wt/<task>/<subtask>`).
   - Tại **Wave Barrier**, merge từng SubTask vào nhánh tích hợp `task/<taskKey>` theo thứ tự cố định bằng `git merge --no-commit --no-ff`.
   - **Nếu runtime đụng chung file ngoài dự đoán `FileOverlapGuard` (`<<<<<<<` conflict):** Chạy ngay `git merge --abort` (không bao giờ commit conflict marker!), chuyển SubTask xung đột sang `CONFLICT_ESCALATED`, tạm dừng Wave `k+1`, bắn `Wave-Extent` (`web_cms` + `telegram`) kèm danh sách file conflict + 2 diff để User chọn: *(a) Re-run SubTask trên base mới đã merge*, hoặc *(b) Resolve thủ công*.
3. **Multi-Repo Saga (All-or-Nothing trên nhánh Task cô lập):**
   - *Phase A (Verify in Worktrees):* Chạy Hard Gate (`vet`/`test`/`H3`/`H4b`) thành công trên **tất cả** worktree repo của Wave trước khi merge bất kỳ repo nào.
   - *Phase B (Commit Merge + Compensate):* Merge lần lượt vào nhánh `task/<taskKey>` của từng repo dưới per-repo mutex; nếu Repo B lỗi ở Phase B → compensate Repo A trên nhánh `task/<taskKey>` bằng `git reset --hard <PreWaveRestoreSHA>` + `git clean -fd` (dọn cả untracked files, **tuyệt đối chỉ chạy trên worktree nhánh task, KHÔNG chạm main repo!**). Khi đóng task chạy `git worktree remove --force` + `git worktree prune`.

### 4.4. Bảo mật Cục bộ 4 Lớp, SecretStore & Vá `scout.go:21`
1. **Strict `Host` Validation (Chặn DNS-Rebinding):** Khi `!cfg.AllowRemote`, tách host từ `r.Host` và **bắt buộc** thuộc `{"localhost", "127.0.0.1", "::1"}`, ngoài ra trả `403`.
2. **Strict Mutating Guard (`POST/PUT/PATCH/DELETE`):** Chặn `Sec-Fetch-Site: cross-site` (`403`); bắt buộc `Content-Type: application/json` (`415`); nếu có `Origin` phải khớp loopback (`403`); nếu thiếu `Origin` (khi local) phải có header `X-Orch-Request: 1` hoặc Bearer Token (`403`). Khi bật `--allow-remote` bắt buộc Bearer Token constant-time (`401`).
3. **Slot C Trung thực (Bỏ ảo giác argv allowlist):** Mặc định (`--enable-shell=false`) Slot C chỉ cho gọi **Closed Preset Enum** không nhận tham số tự do (`git_status`, `git_diff_stat`, `project_checks`, `project_test`). Chế độ Interactive Shell chỉ bật khi operator truyền tường minh `--enable-shell` + per-boot Bearer Token + Hook H5.
4. **SecretStore Không để key cạnh cipher:** Ưu tiên **1. Biến môi trường (`ENV`)** → **2. macOS Keychain (`security find/add-generic-password`)** cho Telegram Bot Token & Tracker API Token. Cấm lưu token plaintext hoặc file key AES trong `.orchestrator/*.json`.
5. **Vá lỗi URI Password chứa `@` tại `internal/scout/scout.go:21`:** Hiện `uriCredPattern` dùng `[^*\s@'"]+` nên mật khẩu có `@` sẽ bị lộ phần sau `@` — nâng cấp ở P0 dùng `strings.LastIndex(authority, "@")` theo RFC 3986 và vẫn bảo toàn placeholder `%s:%s@`.

### 4.5. Global Concurrency, Provider Rate-Limit & Cumulative Cost Cap
- **Global LLM Semaphore (`MaxConcurrentLLMCalls`, mặc định `3`)** nằm trong `RunnerDispatcher`, giới hạn tổng số lời gọi model đồng thời xuyên suốt mọi Story/Task/SubTask.
- **Shared Provider Backoff:** Gặp `429` / `QuotaExceeded` đặt `cooldownUntil` chung theo provider key để các worker khác không dội bom tiếp.
- **Cumulative Cost & Token Hard Cap:** `BudgetDecorator` kiểm tra tổng `SUM(cost_usd)` và `SUM(input_tokens + output_tokens)` từ bảng `model_calls` theo `story_id` và `task_id` trước mỗi call; vượt ngưỡng → dừng an toàn ở `PAUSED_BUDGET_CAP` và bắn `Wave-Extent` hỏi User nâng ngưỡng hay dừng.

### 4.6. Patch-First Muscle Failure Contract & Python `/brd_review` Bridge Contract
- **Patch-First Muscle:** File mới sinh toàn file; file có sẵn dùng định dạng **`<<<<<<< SEARCH / ======= / >>>>>>> REPLACE`** theo ngữ cảnh (không phụ thuộc line number), timeout `180s` (standard) / `300s` (high). Nếu `SEARCH` không khớp → **1 lần repair** kèm đoạn file thật xung quanh; nếu vẫn fail và file `< 400 LOC` → fallback bounded whole-file; nếu `>= 400 LOC` → đẩy về Self-Heal Circuit / `ESCALATED`, không làm hỏng file.
- **Python `/brd_review` Bridge (`internal/adapters/brdreview`):**
  - Python binary: `${ORCH_PYTHON_BIN}` → `.orchestrator/vega-venv/bin/python` → `python3` (qua `executil.CommandContext` có `Setpgid`).
  - Verified CLI contracts từ `agent/tooling/brd_review/`:
    - `fetch_jira.py --keys|--epic|--jql ... --suffix <s> --out-dir <dir>` (timeout `45s`, env `JIRA_URL` + `JIRA_EMAIL`/`JIRA_API_TOKEN` hoặc `JIRA_PAT`) → stdout JSON `{"issues", "snapshot", "brd_source"}`.
    - `lint.py --snapshot ... --brd-source ... --suffix <s> --out-dir <dir>` (timeout `20s`) → stdout JSON `{"verdict", "counts", "out"}`.
    - `trace_check.py --brd ... --snapshot ...` (timeout `20s`) → stdout JSON `{"pass": bool, ...}`, exit `0/1`.
  - **Bắt buộc `scout.MaskSecrets`** (dùng `strings.LastIndex(..., "@")` chuẩn RFC 3986, không mask nhầm `%s:%s@`) trên cả `stdout` lẫn `stderr`/traceback trước khi ghi log, DB hay phát SSE.

---

## 5. Bộ 11 Design Pattern Chuẩn (Gọn, Không Mâu thuẫn)

1. **Hexagonal Architecture (Ports & Adapters):** `core/ports` ← `app/*` ← `adapters/{webui,telegram,brdreview,vegaml,secretstore}`.
2. **CQRS:** Command mutate qua `writeDB` (`BEGIN IMMEDIATE`) + phát event; Query đọc từ `readDB` (`mode=ro`, 100% side-effect-free).
3. **Canonical Lifecycle + FSM (1-to-1):** 3 vòng đời cố định trong Go + `StepOverride` (`enabled`, `extents`) + `ReRunStep`.
4. **Pipeline (`StepUnit`):** Mỗi step là 1 struct đơn trách nhiệm triển khai `Execute(ctx, *StepRunContext) (StepResult, error)`.
5. **Registry + Strategy (Open-Closed):** `RunnerRegistry`, `StepRegistry`, `WaveExtentRegistry`, `ModelPolicy`.
6. **Decorator Stack (`LLMRunner`):** `BaseDriver → GlobalSemaphore → ProviderRateLimit → Skill → BudgetAndCostCap → TraceLedger`.
7. **Observer / `Wave-Extent` Hub:** 6 điểm neo vòng đời; `AsyncFailOpen` (Web CMS, Telegram) vs `SyncFailClosed` (Audit Receipt, Hard Gate).
8. **Transactional Outbox (SQLite duy nhất):** Bảng `outbox_events` + `VegaOutboxReplayWorker`.
9. **Circuit Breaker:** `SelfHealCircuit` (mở mạch khi lặp `>= 3` cùng chữ ký lỗi hoặc `hardCap`).
10. **DAG Kahn Scheduler + Bounded `errgroup` + Multi-Repo Saga:** Song song trong Wave, bù trừ rollback trên worktree nếu fail.
11. **Single-Daemon Supervisor (`flock` + `signal.NotifyContext` + `WaitGroup`):** 1 điểm khởi động/tắt sạch `<5s`.

---

## 6. Code Demo Đã Vá Sạch Lỗ hổng (1-to-1 Parity)

### Code Demo 1 — Canonical Lifecycle + Step Toggles + Single-Step Re-run (Không `When` DSL)

```go
// File: internal/core/workflow/lifecycle.go
package workflow

import (
	"context"
	"fmt"
)

type EntityKind string

const (
	EntityStory   EntityKind = "story"
	EntityTask    EntityKind = "task"
	EntitySubTask EntityKind = "subtask"
)

type StepSpec struct {
	ID       string
	Title    string
	Required bool     // true = không cho phép tắt (VD: human_gate, hard_gate)
	Extents  []string // mặc định, có thể override trong StepOverride
}

type StepOverride struct {
	Enabled *bool    `json:"enabled,omitempty"`
	Extents []string `json:"extents,omitempty"`
}

func IsStepEnabled(spec StepSpec, overrides map[string]StepOverride) bool {
	if spec.Required {
		return true
	}
	if ov, ok := overrides[spec.ID]; ok && ov.Enabled != nil {
		return *ov.Enabled
	}
	return true
}

type StepUnit interface {
	ID() string
	Execute(ctx context.Context, run *StepRunContext) (StepResult, error)
}

func ReRunSingleStep(ctx context.Context, unit StepUnit, run *StepRunContext, hasPrereqArtifact bool) (StepResult, error) {
	if !hasPrereqArtifact {
		return StepResult{}, fmt.Errorf("workflow: missing prerequisite artifact to re-run step %q", unit.ID())
	}
	return unit.Execute(ctx, run)
}
```

### Code Demo 2 — Local-First Process-Group `Setpgid` & SQLite Dual Pool

```go
// File: internal/executil/command.go (thay CommandContext hiện tại để diệt 100% zombie subprocess)
package executil

import (
	"context"
	"os/exec"
	"syscall"
	"time"
)

func CommandContext(ctx context.Context, name string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, name, args...) // #nosec G204 -- internal argv only
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error {
		if cmd.Process == nil {
			return nil
		}
		return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	}
	cmd.WaitDelay = 3 * time.Second
	return cmd
}
```

```go
// File: internal/queue/pool.go (Dual Write/Read SQLite WAL Pool — diệt SQLITE_BUSY)
package queue

import (
	"database/sql"
	"fmt"
)

type DualPool struct {
	WriteDB *sql.DB
	ReadDB  *sql.DB
}

func OpenDualPool(dbPath string) (*DualPool, error) {
	writeDSN := dbPath + "?_pragma=busy_timeout=5000&_pragma=journal_mode=WAL&_pragma=synchronous=NORMAL&_pragma=foreign_keys=ON"
	wdb, err := sql.Open("sqlite", writeDSN)
	if err != nil {
		return nil, fmt.Errorf("queue: open write pool: %w", err)
	}
	wdb.SetMaxOpenConns(1)

	readDSN := "file:" + dbPath + "?mode=ro&_pragma=busy_timeout=5000&_pragma=query_only=ON"
	rdb, err := sql.Open("sqlite", readDSN)
	if err != nil {
		_ = wdb.Close()
		return nil, fmt.Errorf("queue: open read pool: %w", err)
	}
	rdb.SetMaxOpenConns(4)
	return &DualPool{WriteDB: wdb, ReadDB: rdb}, nil
}
```

### Code Demo 3 — Hardened Local Security Middleware (Chặn DNS-Rebinding, CSRF & Closed Presets)

```go
// File: internal/adapters/webui/middleware_security.go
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
	APIToken    string
}

func LocalSecurityMiddleware(cfg SecurityConfig, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// 1. Chống DNS-Rebinding: bắt buộc Host thuộc loopback khi chạy local.
		if !cfg.AllowRemote {
			host := stripPort(r.Host)
			if !isLoopbackHost(host) {
				http.Error(w, "forbidden: non-loopback host header rejected", http.StatusForbidden)
				return
			}
		} else {
			got := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
			if cfg.APIToken == "" || subtle.ConstantTimeCompare([]byte(got), []byte(cfg.APIToken)) != 1 {
				http.Error(w, "unauthorized: missing or invalid bearer token", http.StatusUnauthorized)
				return
			}
		}

		// 2. Phòng thủ nhiều lớp cho mọi mutating request (POST/PUT/PATCH/DELETE).
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Method != http.MethodOptions {
			if strings.EqualFold(strings.TrimSpace(r.Header.Get("Sec-Fetch-Site")), "cross-site") {
				http.Error(w, "forbidden: cross-site request blocked", http.StatusForbidden)
				return
			}
			ct := strings.ToLower(strings.TrimSpace(r.Header.Get("Content-Type")))
			if !strings.HasPrefix(ct, "application/json") {
				http.Error(w, "unsupported media type: application/json required", http.StatusUnsupportedMediaType)
				return
			}
			origin := strings.TrimSpace(r.Header.Get("Origin"))
			if origin != "" {
				u, err := url.Parse(origin)
				if err != nil || (!cfg.AllowRemote && !isLoopbackHost(u.Hostname())) {
					http.Error(w, "forbidden: invalid origin", http.StatusForbidden)
					return
				}
			} else if !cfg.AllowRemote && r.Header.Get("X-Orch-Request") != "1" {
				http.Error(w, "forbidden: missing Origin or X-Orch-Request header", http.StatusForbidden)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func stripPort(hostport string) string {
	if h, _, err := net.SplitHostPort(hostport); err == nil {
		return h
	}
	return strings.Trim(hostport, "[]")
}

func isLoopbackHost(host string) bool {
	if strings.EqualFold(host, "localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}
```

---

## 7. Tầng UI Extension Thống nhất (1 Bộ Token Duy nhất: Light-First Bright CMS)

- **Dọn sạch 100% tồn dư dark `glass-tokens.css` / `ambient-canvas.css`:** Toàn bộ `web/` dùng duy nhất **`web/src/styles/cms-tokens.css`** (Light-first `#f6f8fc`, card trắng bán mờ `rgba(255,255,255,0.84)` + `backdrop-filter: blur(12px)`, chữ `14px` thoáng, vùng đọc Code/Diff tương phản cao `#0f172a`; Dark mode chỉ là nút chuyển phụ).
- **Trải nghiệm User-View xoay quanh 3 cấp `Story → Task → SubTask`:**
  - Sidebar trái: Danh sách **Story** (gắn badge `/brd_review` & trạng thái BRD Drift) → bung ra **Tasks** (`Direct` / `Wave SubTasks`) → bấm `+ New Story` (tạo tay hoặc dán link Jira).
  - Khung chính CMS: Thanh Canonical Steps của đối tượng đang chọn (nút bật/tắt step optional, nút chạy lẻ step, nút cấu hình `Wave-Extents` Telegram/VegaML) + **1 nút hành động chính theo ngữ cảnh** (*"Chạy `/brd_review`"*, *"Duyệt Tasks dự thảo"*, *"Duyệt S3 & Thực thi"*).
  - Các công cụ kỹ thuật sâu (Closed Presets Slot C / opt-in Shell, Raw Trace Ledger, Multi-Agent Deck, VegaML Status) gom gọn vào **Developer Drawer** trượt cạnh phải.

---

## 8. Lộ trình 3 Đợt · 6 Pha Sạch (Bỏ Big-Bang P1, Đưa An ninh & Xóa TUI lên P0)

| Đợt | Pha | Phạm vi Độc lập & Rạch ròi | Tiêu chí Xanh trước khi qua pha (DoD) |
| :-: | :---: | :--- | :--- |
| **Đợt 1**<br>*(Ổn định Lõi & An ninh — 0 tính năng mới)* | **P0** | Chốt local restore-point cho 3 file VegaML; `git tag archive/tui-20261127` & **xóa `internal/tui` (`16.5K` LOC)**; xóa 6 `.bak_*`; sửa `agentgate.CountLessonsInIndex`; xóa `20+` `/Users/...` sang `config/paths.go`; sửa `executil` `Setpgid` + `claude.go:83` `ctx` + `scout.go:21` `strings.LastIndex`; bật `LocalSecurityMiddleware` (Host/Origin/Sec-Fetch-Site/JSON/Closed Presets) + `KeychainSecretStore`/ENV + Graceful `SIGINT`/`SIGTERM` Shutdown (`<5s`). | `go test -race ./internal/agentgate/...` PASS; test DNS-rebinding/CSRF trả `403/415`; `Ctrl+C` dừng sạch `<5s`; `git status` sạch rác. |
| | **P1** | **Pure Strangler Extraction (0 tính năng mới):** Rút toàn bộ nghiệp vụ từ `internal/webui` sang `internal/app/*`; thực thi File-by-File Disposition **xóa hoàn toàn `internal/orchestrator/*`, legacy `internal/agent/*`, `internal/beads/*`**; xóa mutating GET & data race `IndexedLessons` & leak `appendPaneLog`; hợp nhất 8 runner qua `RunnerRegistry` + `TraceLedgerDecorator` + `ModelPolicy`. | Hành vi cũ giữ nguyên 100%; `internal/adapters/webui` chỉ còn HTTP mỏng; 0 file mới `>500 LOC`; `go test -race ./...` PASS. |
| **Đợt 2**<br>*(Engine Mới 3 Tầng + Wave + Extents)* | **P2** | Migration SQLite 11 bảng (`VACUUM INTO` backup + backfill từ disk + xóa `pending.jsonl`) + Dual Pool (`Write=1`, `Read=4`, `BEGIN IMMEDIATE`); `flock` + `owner_pid`/`boot_id` recovery; 3 tầng **`Story → Task (direct|subtasks) → SubTask`** (bỏ Epic) + `DRAFT_PROPOSED → APPROVED` Guard; Canonical Lifecycles + Step Toggles + Single-Step Re-run; Parallel Wave Engine + Merge Conflict & Multi-Repo Saga + Global Semaphore/Cost Cap; Patch-First `SEARCH/REPLACE` Muscle; `/brd_review` Python Bridge (`MaskSecrets` stderr); tách `telegram`, `vegaml_flywheel` (SQLite `outbox_events`), `audit_receipt`, `jira_reader` thành `WaveExtent`. | Test migration trên bản copy `.orchestrator/queue.db` thật (`68` rows `autopilot_rounds` nguyên vẹn); test parallel Wave + conflict rollback + `DRAFT_PROPOSED` guard + worker-free human gate + outbox replay + sidecar `unittest` (`25/25`) PASS. |
| **Đợt 3**<br>*(CQRS API + Bright CMS + Cutover)* | **P3** | Dựng `/api/v1/*` 100% read-only GET (`readDB`) + Typed Delta SSE (`Last-Event-ID`, heartbeat 15s); tách test tích hợp sang `//go:build integration`. | `go test -race ./...` `<15s`; SSE delta `<5KB` không fork `git`. |
| | **P4** | Dựng `web/` (Vite + React 19 + TS + Tailwind v4, Light-First Bright CMS dùng duy nhất `cms-tokens.css`) cho `Story → Task → SubTask` + Step Toggles/Re-run + Developer Drawer → `//go:embed all:dist`. | `npm run build && npm test` PASS; smoke test `1440px`/`1024px`; rebuild `./bin/orchestrator` (0 phụ thuộc Node lúc chạy). |
| | **P5** | Xóa `internal/webui/static/*` cũ & stub `resume`/`monitor`; thêm `.github/workflows/ci.yml` + `Makefile` (`ui-build` → `build`); cập nhật docs; chạy `DG3` + `verify_governance.py`. | Full loop `make build && go vet ./... && go test -race ./... && ./bin/orchestrator daemon --once` PASS kèm biên lai `EV-...`. |

---

## 9. Thiết kế Trực quan Chi tiết Pha P1 (Sau khi User xác nhận `OK P0`)

Mục tiêu cốt lõi của Pha P1 là **làm hiện hình rõ ràng từng Design Pattern ngay trên cây package Go** mà không thêm tính năng mới và không phá vỡ 38 test tích hợp hiện có:

| Design Pattern | Package / File đích (mỗi file `< 450` LOC) | Vai trò & Hợp đồng cụ thể |
| :--- | :--- | :--- |
| **1. Hexagonal Ports (DIP)** | `internal/core/ports/ports.go` | Định nghĩa các port thuần `ExecutionController`, `TaskProgressProvider`, `TraceRecorder`, `EventPublisher`, `ModelSelector` — cắt đứt phụ thuộc cứng vào `*orchestrator.TaskRunner`. |
| **2. Topological Wave DAG** | `internal/core/dag/waves.go` | Trích `TaskNode`, `ComputeWaves`, `GroupByWave` từ `internal/agent/pm.go:637,1125` kèm cycle guard; xóa hoàn toàn `internal/agent/*`, `internal/orchestrator/*`, `internal/beads/*`. |
| **3. Bounded Ring Buffer** | `internal/core/ringbuf/ringbuf.go` | Generic `RingBuffer[T]` & `AppendBounded[T](..., 500)` dập tắt memory leak không giới hạn trong `appendPaneLog` và `handleAgentMessage`. |
| **4. Open-Closed Registry** | `internal/runner/registry.go` | `RunnerRegistry` (`Register`/`Resolve`/`Build`/`Supported`) đăng ký 8 driver (`antigravity`/`claude`/`codex`/`copilot`/`opencode`/`ollama`/`mlx`/`lmstudio`), thay switch cứng trong `factory.go`. |
| **5. Strategy (`ModelPolicy`)** | `internal/runner/model_policy.go` | Định tuyến `(role, complexity) → ModelSelection` + `CrossModelAuditCheck()` (xác minh MUSCLE ≠ QA ≠ Laya), bỏ chuỗi model hardcode rải rác. |
| **6. Decorator Stack** | `internal/runner/decorators.go` | `Chain(base, Skill, Budget, TraceLedger)` + `TraceLedgerDecorator` tích hợp `IsLLMErrorText`, `SessionID`, `scout.MaskSecrets`, `CostUSD` dùng chung cho 8/8 runner thay `runTracedAntigravityComplete`. |
| **7. Circuit Breaker** | `internal/app/subtask/self_heal.go` | `SelfHealCircuit` tường minh (`MaxRetries`, `ConsecutiveSameSignature`, `RecordFailure`, `ShouldEscalateToHuman`) + `OverlapGuard` tại `internal/app/subtask/overlap_guard.go`. |
| **8. Domain Services (Strangler)** | `internal/app/{taskservice,architect,auditor,hardgate}/` | Trích `IsolationSpec`, `MatchLessonsForTask`, `DiscoverWorkspaceRepos`, `ContextAssembler`, `ReviewParser`, `DetectGoToolchain` (dùng `executil.CommandContext` thay `exec.Command` trần). |
| **9. Driving Adapter Facade** | `internal/adapters/webui/adapter.go` | Mặt tiền Hexagonal Adapter bọc `webui.Server`, `SecurityConfig`, `Start`/`Shutdown`; `BuildDashboardResponse` đổi `ensureTaskIsolation` thành read-only `buildTaskIsolationMeta` và khóa `IndexedLessons` bằng `atomic.Int64`. |

---

## 10. Thiết kế Triển khai Chi tiết Đợt 2 — Pha `P2a` & `P2b` (Sau khi User `APPROVE P2`)

Đợt 2 tách gọn thành 2 phân pha liên tiếp (`P2a` nền tảng dữ liệu/3 tầng → `P2b` vòng đời/wave/guardrails/extents), tích hợp đủ 4 ràng buộc kỹ thuật đã kiểm chứng trực tiếp trên mã nguồn thật:
- **`modernc.org/sqlite v1.50.1` (`sqlite.go:160-165`):** driver thực thi thẳng `"pragma " + v` từ query `_pragma`, nên chuẩn hóa DSN bằng `url.Values` với `_pragma=busy_timeout(5000)`, `_pragma=journal_mode(WAL)`, `_pragma=synchronous(NORMAL)`, `_pragma=foreign_keys(ON)` và gọi **`wdb.SetMaxOpenConns(1)` + `wdb.SetMaxIdleConns(1)` + `wdb.PingContext(ctx)`** *trước khi* mở `ReadDB` (`mode=ro`, `_pragma=query_only(ON)`, `MaxOpenConns(4)`).
- **Bảo toàn 100% dữ liệu sống & test cũ:** Migrator `v002` tạo backup `VACUUM INTO '<db>.pre-v2.<ts>.bak'`, tạo đủ 11 bảng chuẩn (`schema_migrations`, `stories`, `story_revisions`, `tasks`, `sub_tasks`, `execution_jobs`, `step_runs`, `approvals`, `model_calls`, giữ nguyên 100% `autopilot_rounds`, `outbox_events`), backfill 1 lần từ `.orchestrator/tasks/*` + migrate & xóa `.orchestrator/vega-outbox/pending.jsonl` sang `outbox_events`, đồng thời giữ tương thích bảng `task_queue` cũ suốt pha P2 cho tới lúc cutover P5.
- **`STALE` Invalidation trên `ReRunSingleStep`:** Chạy lại lẻ 1 step trong `internal/core/workflow` kiểm tra artifact tiên quyết tồn tại, lưu bản ghi `step_runs` mới và tự động đánh dấu mọi step hậu duệ trong vòng đời pinned là `status = 'STALE'`.
- **Zero Mock Pollution (Rule #12):** Mọi điểm mở rộng (`PatchRepairer`, `CostCapLedger`, `OutboxSender`, `WaveExtent`) đều dùng interface thuần, không dùng `*Fn` closure trên production struct; mọi file production mới `< 400 LOC`.

| Phân pha | Module / File đích (`< 400 LOC/file`) | Design Pattern & Trách nhiệm |
| :-: | :--- | :--- |
| **P2a** | `internal/queue/{pool.go, migrations.go, backfill.go, jobs.go}` | CQRS Dual Pool (`Write=1` `BEGIN IMMEDIATE` + `Read=4` `query_only`), 11-table Migration + `VACUUM INTO` backup, One-shot Backfill + xóa `pending.jsonl`, Atomic `ClaimNextJob` + `outbox_events`. |
| **P2a** | `internal/app/scheduler/daemon_lock.go` | Single-Daemon `flock` (`LOCK_EX|LOCK_NB`) + `boot_id` UUID + startup recovery chuyển stale `RUNNING` → `PAUSED`. |
| **P2a** | `internal/core/domain/entities.go` & `internal/app/story/store.go` | 3 tầng **`Story → Task (direct|subtasks) → SubTask`** (0 Epic), `story_revisions` + BRD Drift detection, khóa cứng `DRAFT_PROPOSED → APPROVED` Guard + transactional `approvals` & `outbox_events`. |
| **P2b** | `internal/core/workflow/lifecycle.go` | 3 Canonical Lifecycles (`Story`, `Task`, `SubTask`) + `StepOverride` (cấm tắt `Required` gates) + `StepRegistry` + Worker-Free Human Gate + `ReRunSingleStep` có `STALE` invalidation. |
| **P2b** | `internal/app/scheduler/{wave_engine.go, saga_merge.go}` | Story Same-Repo Serialization + Parallel Wave `errgroup` + 2-Phase Wave Barrier (`Verify` → `Merge --no-commit --no-ff`), `git merge --abort` khi conflict (`CONFLICT_ESCALATED`), Multi-Repo Saga compensate (`git reset --hard <PreWaveSHA>` + `git clean -fd` chỉ trên worktree nhánh task). |
| **P2b** | `internal/runner/guardrails.go` | Global LLM Semaphore + Shared Provider Rate-Limit Backoff + Cumulative Cost/Token Hard Cap Decorator (`ErrBudgetCapExceeded`). |
| **P2b** | `internal/app/muscle/patch_engine.go` | Patch-First `SEARCH/REPLACE` context-anchored + `180s/300s` timeout policy + 1-shot `PatchRepairer` + fallback `< 400 LOC` / safe escalation `>= 400 LOC`. |
| **P2b** | `internal/adapters/brdreview/bridge.go` | Python `/brd_review` Bridge (`fetch_jira.py` 45s, `lint.py` 20s, `trace_check.py` 20s) qua `executil.CommandContext` + `scout.MaskSecrets` trên cả stdout/stderr. |
| **P2b** | `internal/core/extents/hub.go` & `internal/adapters/extents/builtins.go` | Observer `Wave-Extent` Hub (6 điểm neo, `AsyncFailOpen` vs `SyncFailClosed`) + 4 built-in extents (`VegaMLFlywheel` + SQLite `OutboxReplayWorker`, `AuditReceipt`, `TelegramNotify`, `JiraReader`) + nối `internal/webui/vega_human_gate.go` vào SQLite `outbox_events`. |

---

## 11. Thiết kế Triển khai Chi tiết Pha `P3` (`P3.1` CQRS `/api/v1/*` + Typed Delta SSE & `P3.2` Fast Hermetic Tests `<15s`)

Pha P3 tuân thủ nghiêm ranh giới `APPROVE P3` (chưa đụng `web/` của P4 hay xóa `internal/webui/static/*` của P5), giữ 100% file production mới **`<= 400 LOC`**, 0 mock closure `*Fn` trong struct production, và kế thừa nguyên vẹn `LocalSecurityMiddleware` 4 lớp cho mọi route `/api/v1/*`:

| Phân pha | Module / File đích (`<= 400 LOC/file`) | Design Pattern & Hợp đồng Thực thi |
| :-: | :--- | :--- |
| **P3.1** | `internal/adapters/api/sse_broker.go` | **Typed Delta SSE Broker + Ring Replay (`256`) + Wave-Extent Bridge:** `DeltaEvent` có ID tăng dần nguyên tử, hỗ trợ `Last-Event-ID` catch-up, heartbeat `15s` (tùy biến cho unit test không sleep), payload compact `<5KB` (0 fork `git`), `Shutdown()` xả kết nối `<50ms` khi `SIGINT`, tích hợp `SSEExtent` nối 6 điểm neo `extents.Hub` sang SSE. |
| **P3.1** | `internal/adapters/api/read_queries.go` | **CQRS Read Model (100% `ReadDB` `mode=ro` + `query_only=ON`):** Truy vấn chỉ-đọc `ListStories`, `GetStoryDetail` (revisions, tasks, BRD drift, step_runs), `ListTasks`, `GetTaskDetail` (subtasks, step_runs, approvals, model_calls), `ListSubTasks`, `GetDAGProjection` (`dag.ComputeWaves`, 0 fork `git`), `GetAgentTelemetry`. Không bao giờ cầm con trỏ `WriteDB`. |
| **P3.1** | `internal/adapters/api/handlers_stories.go` | **Story & `/brd_review` CQRS Controller:** `GET/POST /api/v1/stories`, `GET/PUT/PATCH /api/v1/stories/{id}`, `POST /api/v1/stories/import-jira` (qua `brdreview.Bridge`), `POST /api/v1/stories/{id}/brd-review` (`Lint` + cập nhật state), `POST /api/v1/stories/{id}/tasks/propose` (khóa `DRAFT_PROPOSED`), `POST /api/v1/stories/{id}/tasks` (tạo tay). |
| **P3.1** | `internal/adapters/api/handlers_tasks.go` | **Task & Optional SubTask CQRS Controller:** `GET /api/v1/tasks`, `GET/PUT/PATCH /api/v1/tasks/{id}`, `POST /api/v1/tasks/{id}/{approve,reject}` (1 tx `approvals`+`outbox_events`), `POST /api/v1/tasks/{id}/subtasks/propose` (khóa `DRAFT_PROPOSED`), `POST /api/v1/tasks/{id}/subtasks`, `GET /api/v1/subtasks`, `POST /api/v1/subtasks/{id}/{approve,reject}`. |
| **P3.1** | `internal/adapters/api/handlers_workflows.go` | **Workflows, Extents, DAG, Agents & Secret-Safe Settings Controller:** `GET/PUT /api/v1/workflows`, `PUT /api/v1/workflows/{entity_type}/{entity_id}/overrides` (cấm tắt `Required: true` → `400`), `POST /api/v1/workflows/{entity_type}/{entity_id}/steps/{step_id}/rerun` (`STALE` invalidation + `EnqueueJob`), `GET/PUT /api/v1/extents` (cấm tắt `SyncFailClosed`), `GET /api/v1/dag`, `GET /api/v1/agents`, `GET/PUT /api/v1/settings` (0 lộ raw token). |
| **P3.1** | `internal/adapters/api/router.go` & `internal/adapters/webui/adapter.go` | **Hexagonal Composite Router:** Gắn `/api/v1/*` và legacy `/api/*` + `/` dưới cùng 1 lớp `LocalSecurityMiddleware`, và gắn `sseBroker.Shutdown()` vào `Adapter.BeginShutdown()`. |
| **P3.2** | `internal/webui/server_test.go`, `internal/webui/test_helpers_test.go`, `internal/runner/antigravity_agentapi_hidden_integration_test.go` | **Fast Hermetic Default Suite (`<15s`):** Gắn `//go:build integration` cho `server_test.go` (16 live-repo E2E test tốn `265s`) và `TestAntigravityRunner_RealHostLanguageServerHiddenE2E` (live host LLM); trích `newHermeticTestWebServer` vào `test_helpers_test.go` và bỏ đường dẫn `/Users/...` cứng trong `telegram_config_persistence_test.go:88`. |
| **P3.S5** | `internal/core/extents/hub.go`, `internal/adapters/api/{router.go, handlers_tasks.go}` | **S5 Self-Healing (2 lỗi thực bắt ở H7 Stop-Audit):** (1) Chống ghi trùng 2 dòng `outbox_events` (`vegaml`) khi `DecideTaskApproval`/`DecideSubTaskApproval` đã ghi transactional outbox trong SQLite tx bằng `enabledExtentIDsExcluding("vegaml_flywheel")`; (2) Chống hủy ngữ cảnh sớm (`context.Canceled`, L023) cho goroutine `ModeAsyncFailOpen` trong `extents.Hub.Dispatch` bằng `context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)`. |

---

## 12. Thiết kế Triển khai Chi tiết Pha `P4` (Light-First Bright CMS UI Extension) & Pha `P5` (Cutover, Cleanup & CI)

Pha `P4 + P5` triển khai theo phê duyệt **`APPROVE P4+P5`**, giữ 100% file nguồn mới **`<= 400 LOC`**, áp dụng duy nhất 1 bộ token **`web/src/styles/cms-tokens.css`** (Light-first `#f6f8fc`, card sáng bán mờ `rgba(255,255,255,0.86)` + `backdrop-filter: blur(12px)`, dark mode chỉ là toggle phụ; 0 `glass-tokens.css` / `ambient-canvas.css`), tuân thủ nghiêm `L105–L109` (strict TS, full-height flex scroll container, in-flight SSE guard, full CRUD không cắt cụt) và `L038` (rebuild `./bin/orchestrator` có embedded `dist/`):

| Phân pha | Module / File đích (`<= 400 LOC/file`) | Design Pattern & Hợp đồng Thực thi |
| :-: | :--- | :--- |
| **P4.1** | `web/{package.json, tsconfig.json, vite.config.ts, index.html}` & `web/src/styles/cms-tokens.css` | **Single-Token Bright CMS Foundation:** Vite + React 19 + TypeScript strict (`noUnusedLocals`, `noUnusedParameters`) + Tailwind v4 + Vitest/Testing Library; build đầu ra trực tiếp vào `../internal/adapters/webui/dist/` (`emptyOutDir: true`); dev proxy `/api` → `http://127.0.0.1:8090`. |
| **P4.1** | `web/src/api/{types.ts, client.ts}` & `web/src/hooks/useSSEStream.ts` | **Typed CQRS Client + Resilient Delta SSE:** 100% ánh xạ khớp JSON tags của `/api/v1/*`; mọi mutation luôn gửi `Content-Type: application/json` + `X-Orch-Request: 1` (khớp `LocalSecurityMiddleware`); hỗ trợ `--allow-remote` session cookie exchange (`POST /api/auth/session`); `useSSEStream` giữ `lastEventId`, auto-reconnect `?last_event_id=`, debounced refresh tôn trọng in-flight guard (`L108`). |
| **P4.1** | `web/src/components/{AppHeader.tsx, StorySidebar.tsx, CanonicalStepsBar.tsx}` | **Unified App Shell (`h-dvh overflow-hidden`, `L107`) & Reusable Step Pipeline:** Sidebar Story → Task (badge `/brd_review`, `BRD Drift`, `Direct`/`Wave SubTasks`, `DRAFT_PROPOSED`); thanh Canonical Steps hỗ trợ bật/tắt step optional, khóa cổng `Required: true`, và nút `Re-run step` hiển thị `staled_steps`. |
| **P4.1** | `web/src/components/{StoryWorkspace.tsx, StoryEditorModal.tsx, TaskDetailPanel.tsx}` | **3-Tier `Story → Task → SubTask` Workspace:** Contextual Primary CTA (`/brd_review`, Duyệt Draft Tasks, Tạo/Propose Task); chỉnh sửa 100% trường Story + xem `story_revisions` + cảnh báo `BRD Drift`; chuyển `execution_mode` (`direct` vs `subtasks`), sửa `brd_description`, duyệt `DRAFT_PROPOSED → APPROVED/REJECTED`, thêm/đề xuất SubTask tùy chọn, xem `Approvals` + `ModelCalls` ledger (`L040`). |
| **P4.1** | `web/src/components/{WaveDAGView.tsx, WorkflowsView.tsx, ExtentsView.tsx, AgentsView.tsx, SettingsView.tsx, DeveloperDrawer.tsx}` | **Operations Views & Developer Drawer:** Sơ đồ Wave DAG theo Story/Task; cấu hình 3 vòng đời chuẩn; bật/tắt `Wave-Extents` (khóa cứng `audit_receipt` `sync_fail_closed`) + bộ đếm `outbox_events`; bảng Agent Telemetry & ModelPolicy; Settings sạch secret; Developer Drawer trượt cạnh phải gồm Closed Presets Slot C (`POST /api/agents/message`), Live SSE Inspector & Outbox health. |
| **P4.2** | `internal/adapters/webui/embed.go` & `internal/adapters/webui/adapter.go` | **Zero-Node Embedded Driving Adapter (`//go:embed all:dist`):** Phục vụ Bright CMS SPA trực tiếp từ binary Go (fallback `index.html` cho client route không thuộc `/api/*`, `immutable` cache cho `/assets/*`, `no-cache` cho `index.html`), đứng chung dưới 1 lớp `LocalSecurityMiddleware`. |
| **P5.1** | Xóa `internal/webui/static/*`, sửa `internal/webui/server.go`, `cmd/orchestrator/main.go`, `Makefile`, `.github/workflows/ci.yml`, `.gitignore`, `README.md` | **Cutover, Cleanup & CI:** Gỡ hoàn toàn `staticFS` & `internal/webui/static/*` (legacy dark UI); gỡ 2 stub chết `resume`/`monitor` khỏi `cmd/orchestrator/main.go`; cập nhật `Makefile` (`ui-build` → `build`, `ui-test`, `verify`); thêm `.github/workflows/ci.yml` (Frontend + Go race + VegaML unittest); cập nhật `README.md` & test suite (`adapter_test.go`, `test_helpers_test.go`). |
| **P5.S5** | `cmd/orchestrator/bootstrap.go`, `web/src/api/client.ts`, `web/src/components/DeveloperDrawer.tsx`, `web/src/App.test.tsx` | **S5 Self-Healing (2 lỗi thực phát hiện từ Live Browser Verification + Line-by-Line Audit):** (1) Trích đúng `agent_panes[slot="C"].lines` từ `POST /api/agents/message` thay vì in JSON dashboard thô vào Developer Drawer và căn chỉnh test dùng đúng contract thật; (2) Điền mặc định `WorkspaceName = filepath.Base(root)` và 1-shot startup `Branch` (`executil.CommandContext` timeout 2s, 0 git fork trên HTTP GET) trong `bootstrapRuntime` để header Bright CMS luôn hiển thị đúng tên workspace & nhánh git. |
