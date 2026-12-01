---
tier: T2
project: ai-orchestrator
repo_path: /Users/trainguyen/Documents/work/ai-orchestrator
branch: refactor/v2-p0-hygiene-security
head_commit: a5d61a4
phase_scope: Trọn bộ 3 Đợt · 6 Pha (P0 Hygiene/Security → P1 Strangler Patterns → P2 3-Tier/Wave/Extents → P3 CQRS API/SSE → P4 Light-First Bright CMS → P5 Cutover/CI & S5 Self-Healing)
completed_at: 2026-11-28T01:40:00+07:00
---

# Audit Report & Validation (Hoàn Tất Pha P4 + P5 · Bright CMS Embedded UI, Cutover, CI & S5 Self-Healing) — `refactor_ai_orchestrator_v2`

> **Trạng thái Cổng Nghiệm Thu Cuối Cùng (`P0 → P5`, commit `a5d61a4`):** Đạt chuẩn nghiệm thu toàn tuyến (**`EV-20261128T013456-a922`**, **`EV-20261128T013507-da6a`**, **`EV-20261128T013510-1c58`**, **`EV-20261128T013525-1453`**, **`EV-20261128T013731-8b2d`**, **`EV-20261128T013736-8962`**, **`EV-20261128T013850-cd75`**, **`EV-20261128T013851-ed0c`**) — Sau khi User phê duyệt `APPROVE P4+P5`, toàn bộ Pha P4 (Light-First Bright CMS `web/` bằng Vite 6 + React 19 + TS strict + Tailwind v4 + duy nhất `cms-tokens.css` nhúng vào binary qua `internal/adapters/webui/embed.go` `//go:embed all:dist`, 0 Node.js lúc chạy, kiểm chứng trực quan trình duyệt ở `1440×900` và `1024×768`), Pha P5 (xóa sạch `internal/webui/static/*` `-10,003 LOC`, gỡ stub `resume`/`monitor` khỏi `cmd/orchestrator/main.go`, cập nhật `Makefile` `ui-build` → `build`, tạo `.github/workflows/ci.yml`, cập nhật `README.md`) và vòng **S5 Self-Healing (`a5d61a4`)** (vá trích đúng `agent_panes[slot="C"].lines` trong `DeveloperDrawer.tsx` & điền mặc định `WorkspaceName` + 1-shot startup `Branch` trong `cmd/orchestrator/bootstrap.go`) đã hoàn tất, vượt qua cả `DG3` Mode A (`06_laya_summary_dg3_20261128T013901.json`) lẫn `DG3` Mode B (`06_laya_summary_dg3review_20261128T013908.json`). KHÔNG `git push` (Rule #15).

---

## 0. Bảng Đối Chiếu 11 Biên Lai Vật Lý Sau Commit Cuối (`a5d61a4`, nhánh `refactor/v2-p0-hygiene-security`)

| Hạng mục | Lệnh thực thi | Trạng thái | Biên lai |
| :--- | :--- | :--- | :--- |
| Static Analysis (`.agent-project.json` checks) | `go vet ./...` | PASS (`exit=0`) | `EV-20261128T013456-a922` |
| Frontend Strict Typecheck & Component Tests | `make ui-test` (`tsc --noEmit && vitest run`) | PASS (`exit=0`, `4 passed (4)` trong `1.60s`) | `EV-20261128T013507-da6a` |
| Default Full 43-Package Go Race Suite (`<15s`) | `go test -race ./...` | PASS (`exit=0`, 0 data race; `webui` `9.589s`, `runner` `5.608s`) | `EV-20261128T013510-1c58` |
| Uncached `-count=1` Race Suite trên các gói P4+P5 | `go test -race -count=1 ./cmd/orchestrator/... ./internal/adapters/webui/... ./internal/adapters/api/... ./internal/webui/...` | PASS (`exit=0`, `cmd` `1.400s`, `adapters/webui` `2.823s`, `api` `2.463s`, `webui` `10.952s`) | `EV-20261128T013525-1453` |
| Biên dịch toàn bộ gói `//go:build integration` | `go test -tags=integration -run '^$' ./internal/webui ./internal/runner` | PASS (`exit=0`) | `EV-20261128T013539-993e` |
| Sidecar VegaML Python Regression | `.orchestrator/vega-venv/bin/python -m unittest discover -s sidecar/vegaml -p 'test_*.py'` | PASS (`Ran 25 tests in 26.822s — OK`) | `EV-20261128T013539-6656` |
| Full Pipeline Build (`ui-build` → `go build`, L038) | `make build` | PASS (`exit=0`, rebuild `dist/` + `./bin/orchestrator`) | `EV-20261128T013731-8b2d` |
| Runtime Check (`.agent-project.json`) | `go run ./cmd/orchestrator daemon --once` | PASS (`exit=0`, bảo toàn `76 round(s)`) | `EV-20261128T013736-8962` |
| Live Binary Cutover + Embedded Bright CMS + 4-Layer Security + `SIGINT` `<5s` | `bash .../scratch/p4_p5_live_smoke.sh` trên `./bin/orchestrator ui --addr 127.0.0.1:18094` | PASS (`CLI_CUTOVER_OK`, `EMBEDDED_BRIGHT_CMS_OK`, `CQRS_AND_SECURITY_OK`, `GRACEFUL_SIGINT_OK (18ms)`) | `EV-20261128T013850-cd75` |
| P4+P5 Cutover Hygiene, LOC Ceiling (`<=400`), Zero-Leak & Clean Worktree | `bash .../scratch/p4_p5_hygiene.sh` | PASS (`CUTOVER_STRUCTURE_OK`, `MAX_P4_P5_FILE_LOC=393 <= 400`, `ZERO_SECRET_OR_PERSONAL_LEAK`, `ZERO_DEAD_CLI_STUBS`, `WORKTREE_CLEAN_OK`, `52 files, +8881/-10010`) | `EV-20261128T013851-ed0c` |
| Live SQLite 11-Table Schema & Data Continuity (Gate G6) | `python3 .../scratch/verify_db.py` đọc `.orchestrator/queue.db` thật | PASS (`schema_migrations: 1`, `autopilot_rounds: 76`, `tasks: 2`, `sub_tasks: 2` nguyên vẹn) | `EV-20261128T013851-ff25` |

---

## 1. Phản Biện Từng Dòng `git diff` & Bản Đồ Kiến Trúc Pha P4 + P5 (`Line-by-Line Audit`)

Chuỗi 3 commit cục bộ của Đợt 3 phần cuối (`P4 + P5 + P5.S5`) trên nhánh `refactor/v2-p0-hygiene-security` (KHÔNG `git push`, Rule #15; rà soát trực tiếp qua `git show HEAD` & `git diff 37379ef..a5d61a4`; tổng thay đổi P4+P5: `52 files changed, +8,881 / -10,010 LOC` — ròng giảm `-1,129 LOC`, toàn bộ file nguồn `<= 400 LOC`, `MAX_P4_P5_FILE_LOC=393`, `EV-20261128T013851-ed0c`):

### Commit `d072799` — Pha P4: Light-First Bright CMS UI Extension (`web/`) & Zero-Node `//go:embed all:dist`
1. **Single-Token Bright CMS Foundation (`web/src/styles/cms-tokens.css` `205` LOC, `web/{package.json, tsconfig.json, vite.config.ts, index.html}`):**
   - Duy nhất 1 bộ token `cms-tokens.css` Light-first (`#f6f8fc`, card trắng bán mờ `rgba(255,255,255,0.86)` + `backdrop-filter: blur(12px)`, dark mode là nút toggle phụ `[data-theme="dark"]`); 0 tồn dư `glass-tokens.css` / `ambient-canvas.css`.
   - `tsconfig.json` bật chặt `strict`, `noUnusedLocals`, `noUnusedParameters` (`L106`); `vite.config.ts` xuất thẳng bundle `dist/` vào `../internal/adapters/webui/dist/`.
2. **Typed CQRS Client & Resilient Delta SSE (`web/src/api/{types.ts, client.ts}`, `web/src/hooks/useSSEStream.ts`):**
   - Ánh xạ chính xác 100% JSON schema của `/api/v1/*`; mọi mutation gửi `Content-Type: application/json` + `X-Orch-Request: 1` khớp `LocalSecurityMiddleware`; hỗ trợ đổi `ORCH_API_TOKEN` sang `HttpOnly; SameSite=Strict` cookie (`POST /api/auth/session`) khi chạy `--allow-remote`.
   - `useSSEStream` giữ `lastEventId`, tự reconnect qua `?last_event_id=`, debounced refresh tuân thủ in-flight mutation guard (`L108`).
3. **App Shell & 3-Tier Workspace (`web/src/App.tsx`, `web/src/components/{AppHeader, StorySidebar, CanonicalStepsBar, CreateStoryModal, StoryWorkspace, StoryTasksSection, TaskDetailPanel, TaskSubTasksSection, WaveDAGView, WorkflowsView, ExtentsView, AgentsView, SettingsView, DeveloperDrawer, StatusBadge}.tsx`):**
   - Bố cục full-height flex scroll container chuẩn `L107` (`h-dvh overflow-hidden`, `min-h-0 overflow-y-auto`), không cắt cụt text (`L109`).
   - Hỗ trợ đầy đủ Story CRUD (sửa 100% trường + `story_revisions` + cảnh báo `BRD Drift`), import Jira URL/Keys/JQL/Snapshot, chạy `/brd_review`, đề xuất & duyệt Draft Task/SubTask (`DRAFT_PROPOSED → APPROVED/REJECTED`), chọn `Direct` vs `Wave SubTasks`, bật/tắt step optional (khóa `Required`), rerun đơn lẻ step, Wave DAG, Wave-Extents (khóa `sync_fail_closed`), Agent Telemetry + ModelCall Ledger (`L040`), Settings sạch secret, và Developer Drawer trượt cạnh phải.
4. **Embedded Driving Adapter (`internal/adapters/webui/embed.go` `56` LOC & `adapter.go` `129` LOC):**
   - `//go:embed all:dist` phục vụ Bright CMS trực tiếp từ binary Go (0 Node.js lúc chạy): trả `404` cho mọi unknown `/api/*`, `Cache-Control: public, max-age=31536000, immutable` cho `/assets/*`, fallback `index.html` (`no-cache`) cho client SPA routes, toàn bộ bọc chung trong 1 `LocalSecurityMiddleware`.

### Commit `e896e61` — Pha P5: Cutover, Cleanup & CI
5. **Xóa sạch Legacy Static Assets & Dead CLI Stubs:**
   - Xóa toàn bộ `internal/webui/static/*` (8 file, `-9,730 LOC`), gỡ `staticFS` & `//go:embed static/*` khỏi `internal/webui/server.go`, cập nhật `test_helpers_test.go` và `repo_memory_trace_test.go`.
   - Gỡ hoàn toàn 2 stub chết `case "resume":` & `case "monitor":` khỏi `cmd/orchestrator/main.go` và cập nhật `usage()`.
6. **Build Pipeline, CI & Documentation:**
   - Cập nhật `Makefile` (`ui-install`, `ui-test`, `ui-build`, `build: ui-build build-go`, `build-go`, `verify`).
   - Tạo `.github/workflows/ci.yml` gồm 3 job độc lập: `web-cms` (Node 22 typecheck/Vitest/Vite build), `go-core` (Go 1.26 `go vet` + `go test -race ./...` + `-tags=integration` compile + `make build-go`), `sidecar-vegaml` (`unittest`).
   - Cập nhật `README.md` phản ánh kiến trúc v2 thực tế.

### Commit `a5d61a4` — P5.S5: Self-Healing từ Live Browser Verification & Line-by-Line Audit
7. **`web/src/api/client.ts`, `web/src/components/DeveloperDrawer.tsx`, `web/src/App.test.tsx` (Vá lệch contract Slot C):**
   - Kiểm chứng live browser tại `http://127.0.0.1:18095/` phát hiện `POST /api/agents/message` trả `DashboardResponse` (`agent_panes[].lines`) thay vì `{ output }`, khiến `DeveloperDrawer` in raw JSON dashboard. Đã vá trích đúng 25 dòng cuối của `agent_panes[slot="C"].lines` và đồng bộ `App.test.tsx` theo contract thật (`EV-20261128T013507-da6a`).
8. **`cmd/orchestrator/bootstrap.go` (Vá header workspace/branch):**
   - Quan sát ảnh chụp trình duyệt thực tế (`final_step_9.png`) phát hiện góc trái trên hiển thị `"workspace"` do `bootstrapRuntime` truyền `WorkspaceName: ""` và chưa truyền `Branch`. Đã vá mặc định `WorkspaceName = filepath.Base(root)` và 1-shot startup `detectStartupGitBranch` qua `executil.CommandContext` timeout `2s` (0 git fork trên HTTP GET; `EV-20261128T013525-1453`).

---

## 2. Chống Suy Diễn Smoke Test / Mockup / Hallucination & Kiểm Chứng Trình Duyệt Thật

- **Kiểm chứng trực quan trên trình duyệt thật (`http://127.0.0.1:18095/`, host-verified `BROWSER_HOST_FACTS`, `final_step_9.png`):**
  - Tại hai kích thước màn hình `1440×900` và `1024×768`: `<html data-theme="light">`, title `AI Orchestrator · Bright CMS`, ghi nhận `0` console errors, `0` failed HTTP requests, hộp khung `html`/`body` khớp đúng `1440×900` và `1024×768` (sidebar `320px` + main `704px` = `1024px`, không tràn ngang, không chồng chéo; phối hợp xác minh HTTP nhúng qua `EV-20261128T013850-cd75`).
  - Thực hiện thao tác người dùng thật: duyệt `CMS-DEMO-1-T1` chuyển ngay `DRAFT_PROPOSED → APPROVED` kèm toast + SSE event `#3 task.approval_decided` trong `Dev Drawer`; chuyển đủ 6 tab `Stories & Tasks`, `Wave DAG`, `Lifecycles`, `Wave-Extents`, `Agents & Cost`, `Settings`.
- **Kiểm chứng binary độc lập không phụ thuộc Node.js (`EV-20261128T013850-cd75`):**
  - `./bin/orchestrator ui --addr 127.0.0.1:18094` tự phục vụ `index.html`, `/assets/index-ChNjB9vL.js` (`immutable`), `/assets/index-CZztoXau.css` (`--cms-bg`), SPA fallback `/workflows`, trả `404` cho `/api/v1/does-not-exist`, chặn DNS Rebinding (`403`) & CSRF (`403`), chạy full flow Story → Draft Task (`DRAFT_PROPOSED`) → `APPROVED`, và tắt sạch `SIGINT` mã `0` trong **`18ms < 5000ms`**.

---

## 3. Kiểm Tra Concurrency, Timeout / Heartbeat & Data Continuity

- **Graceful Shutdown & Lock-Free SSE:** `SIGINT` thoát `0` trong **`18ms`** (`EV-20261128T013850-cd75`); `go test -race ./...` trên toàn 43 gói Go đạt exit `0` với **0 data race** (`EV-20261128T013510-1c58`).
- **In-Flight SSE Guard (`L108`) & Zero Git Fork on GET:** Frontend trì hoãn SSE auto-refresh khi đang submit mutation; `detectStartupGitBranch` chỉ chạy đúng 1 lần lúc startup với timeout `2s` qua `executil.CommandContext` (`Setpgid`), toàn bộ `GET /api/v1/*` giữ 100% thuần SQLite `ReadDB`.
- **Data Continuity:** Live `.orchestrator/queue.db` bảo toàn đủ `11` bảng chuẩn, `autopilot_rounds: 76`, `tasks: 2`, `sub_tasks: 2` (`EV-20261128T013851-ff25`).

---

## 4. Kiểm Tra Trung Thực (Honesty) & Minh Bạch Thực Thi

- **Điểm minh bạch 1 (Engine Fallback ở DG3):** Khi chạy song song nặng tải, primary VegaML `:8222` bị timeout `3s` ở vòng kiểm định cuối nên `laya_gate.py` tự động chuyển dự phòng sang Laya `:8200` (in cảnh báo `GATE_FALLBACK`) và hoàn tất đánh giá bình thường — không che giấu.
- **Điểm minh bạch 2 (Test `repo_memory_trace_test.go` ở P5):** Khi xóa `internal/webui/static/*`, lượt chạy đầu phát hiện `repo_memory_trace_test.go:206` vẫn kiểm tra file cũ `/task_transparency.js` và `/task_transparency.css` → đã cập nhật khẳng định legacy asset trả `404` trên `webui.Server` (vì Bright CMS SPA nay nằm ở `internal/adapters/webui/embed.go`), sau đó `go test -race -count=1` đạt exit `0` (`EV-20261128T013525-1453`).
- **Điểm minh bạch 3 (Phát hiện thực từ Live Browser):** 2 lỗi trong commit `a5d61a4` (`DeveloperDrawer` Slot C JSON contract và `bootstrapRuntime` `WorkspaceName`/`Branch`) đều được phát hiện từ kiểm chứng thực tế, KHÔNG suy diễn từ mock test.

---

## 5. Vòng Lặp Phản Tỉnh & Khắc Phục (`Self-Improvement Loop` & Lessons)

- **Self-Healing khép kín trong P4+P5 (5 cải tiến/vá thực trước khi chốt `a5d61a4`):**
  1. Tách `TaskDetailPanel.tsx` (`488` LOC) thành `TaskDetailPanel.tsx` (`221` LOC) + `TaskSubTasksSection.tsx` (`313` LOC), giữ 100% file nguồn P4+P5 `<= 400` LOC (`MAX_P4_P5_FILE_LOC=393`, `EV-20261128T013851-ed0c`).
  2. Chuyển sang `findAllByText` trong `App.test.tsx` loại bỏ flaky timing khi `STORY-101` xuất hiện đồng thời trên sidebar và main panel (`EV-20261128T013507-da6a`).
  3. Cập nhật `repo_memory_trace_test.go` và `test_helpers_test.go` sau khi xóa `internal/webui/static/*` ở P5 Cutover (`EV-20261128T013525-1453`).
  4. **[S5 Browser-Audit Fix #1]:** Vá `DeveloperDrawer.tsx` & `client.ts` trích đúng `agent_panes[slot="C"].lines` thay vì đổ nguyên `DashboardResponse` JSON (`EV-20261128T013507-da6a`).
  5. **[S5 Browser-Audit Fix #2]:** Vá `cmd/orchestrator/bootstrap.go` mặc định `WorkspaceName = filepath.Base(root)` và detect 1-shot startup `Branch` (`EV-20261128T013525-1453`).
- **Lessons đã áp dụng:** `L037` (trace chính xác endpoint/response thực tế của `/api/agents/message`), `L038` (rebuild binary `./bin/orchestrator` có embedded `dist/` trước khi smoke test), `L040` (Model Call Ledger minh bạch trên Task Detail & Agents view), `L067` (mọi kết quả gắn biên lai `EV-...` sau commit cuối `a5d61a4`), `L105` (semantic light-first palette duy nhất `cms-tokens.css`), `L106` (strict TS `noUnusedLocals`/`noUnusedParameters`), `L107` (full-height `h-dvh overflow-hidden` app shell), `L108` (in-flight SSE guard), `L109` (full Story/Task/SubTask CRUD không cắt cụt), Rule `#15` (0 `git push`), Rule `#17` (append-only memory).

---

## 6. Kết Quả QC & Kiểm Định `/laya_router` (`DG3` — Sau Commit Cuối `a5d61a4`)

- **DG3 Mode A (`06_laya_summary_dg3_20261128T013901.json`, `GATE_FALLBACK` → Laya `:8200`):** 5 claim đạt `ACCEPT` trực tiếp (`A-P4-ADAPTER-WIRE`, `A-P4-CLIENT-SECURITY`, `A-P4-DEVDRAWER-SLOTC`, `A-P5-BOOTSTRAP-BRANCH`, `A-P5-CI-PIPELINE`) và 1 `FLAG` (`A-P4-EMBED-SPA`) đã giải trình bằng `REF:` tuyệt đối vào `04_decisions_refactor-ai-orchestrator-2026-11-27.md` → `gate: "PASS"` (`EV-20261128T013850-cd75`).
- **DG3 Mode B (`06_laya_summary_dg3review_20261128T013908.json`, `GATE_FALLBACK` → Laya `:8200`):** Rà soát diff 12 file nguồn P4+P5 sau commit cuối `a5d61a4` (`ci.yml`, `Makefile`, `bootstrap.go`, `main.go`, `adapter.go`, `embed.go`, `server.go`, `App.tsx`, `client.ts`, `DeveloperDrawer.tsx`, `useSSEStream.ts`, `cms-tokens.css`): toàn bộ 12 file đạt `ACCEPT` (`APPROVE`) ngay Vòng 1 → `gate: "PASS"` (`EV-20261128T013851-ed0c`).

---

## 7. Đối Chiếu 8 Quality Gates (`G1–G8`) cho Toàn Bộ 6 Pha (`P0 → P5`)

- **G1 (Traceability):** Hoàn tất 100% lộ trình 3 Đợt · 6 Pha (`P0 → P5`) khớp `01_requirements_refactor_ai_orchestrator_v2.md`, `08_tasks_refactor_ai_orchestrator_v2.md`, và Sections 1–12 của `09_tasks_solution_refactor_ai_orchestrator_v2.md`.
- **G2 (Red→Green):** Tái hiện và vá xanh lỗi `repo_memory_trace_test.go:206` sau xóa static cũ, lỗi flaky `App.test.tsx`, lỗi lệch JSON contract `DeveloperDrawer` Slot C, và lỗi thiếu `WorkspaceName`/`Branch` lúc startup (`EV-20261128T013507-da6a`, `EV-20261128T013525-1453`).
- **G3 (Real Test & Runtime):** `go vet` (`EV-20261128T013456-a922`), `make ui-test` (`EV-20261128T013507-da6a`), `go test -race ./...` toàn 43 gói (`EV-20261128T013510-1c58`), uncached `-count=1` (`EV-20261128T013525-1453`), integration compile (`EV-20261128T013539-993e`), VegaML 25 tests OK (`EV-20261128T013539-6656`), `make build` (`EV-20261128T013731-8b2d`), `daemon --once` (`EV-20261128T013736-8962`), live binary smoke `SIGINT` `18ms` (`EV-20261128T013850-cd75`), và live browser visual verification `1440px`/`1024px` (`final_step_9.png`).
- **G4 (Edge Cases & Concurrency):** Phủ 0 data race, SPA fallback vs `/api/*` 404, `--allow-remote` HTTP 401 → `HttpOnly` cookie exchange, DNS rebinding `403`, CSRF `403`, `Required` & `sync_fail_closed` locks, `SIGINT` `18ms`, và in-flight SSE guard (`L108`) (`EV-20261128T013507-da6a`, `EV-20261128T013850-cd75`).
- **G5 (Regression):** Toàn bộ 43 gói Go (`EV-20261128T013510-1c58`), component test React/Vitest `4 passed` (`EV-20261128T013507-da6a`), sidecar VegaML `Ran 25 tests — OK` (`EV-20261128T013539-6656`) và `daemon --once` (`EV-20261128T013736-8962`) đều PASS.
- **G6 (Output Correctness):** `CUTOVER_STRUCTURE_OK`, 0 `internal/webui/static`, 0 `glass-tokens`/`ambient-canvas`, `MAX_P4_P5_FILE_LOC=393 <= 400`, `ZERO_DEAD_CLI_STUBS`, live `.orchestrator/queue.db` đủ 11 bảng & `autopilot_rounds: 76` (`EV-20261128T013851-ed0c`, `EV-20261128T013851-ff25`).
- **G7 (Adversarial Audit + DG3 + Security):** 5 self-healing fix trước commit cuối `a5d61a4`; `DG3` Mode A (`06_laya_summary_dg3_20261128T013901.json`) + Mode B (`06_laya_summary_dg3review_20261128T013908.json`) đều PASS; `ZERO_SECRET_OR_PERSONAL_LEAK` (`EV-20261128T013851-ed0c`).
- **G8 (Physical Evidence):** Toàn bộ 11 biên lai `EV-...` lưu vật lý tại `06_evidence/` khớp `a5d61a4` (cùng biên lai bổ sung cập nhật tài liệu `README.md` + `README_START.md` tại commit `0c98dab`, `EV-20261128T015027-553c`) và dẫn chiếu đầy đủ trong báo cáo này + `05_progress`.
