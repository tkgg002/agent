---
tier: T2
suffix: real_model_catalog_story_delete_ai_audit_log
workspace: refactor-ai-orchestrator-2026-11-27
status: DONE
commit: 108eabd
dg3_summary: 06_laya_summary_dg3_20261130T172229.json
---

# Adversarial Audit & Consolidated Validation Report — `real_model_catalog_story_delete_ai_audit_log`

## 1. Phạm vi & Line-by-Line Diff Audit (Commit `108eabd`)

- **Bằng chứng diff thật sau lần sửa cuối (`EV-20261130T172356-e2f8`, `exit=0`):** `git show --stat HEAD` ghi nhận `41 files changed, 2242 insertions(+), 815 deletions(-)` trên nhánh `refactor/v2-p0-hygiene-security` (chỉ commit local, KHÔNG `git push`).
- **Rà soát từng nhóm thay đổi cốt lõi:**
  1. **Truyền đúng Model ID vào `agentapi` & Danh mục 27 Model Antigravity thật:**
     - `internal/runner/antigravity_models.go:1-143` (143 LOC): Khai báo đầy đủ 27 model Antigravity thật trên tài khoản (`claude-opus-5-5-{high,medium,low}`, `claude-sonnet-5-5-{high,medium,low}`, `gemini-4-neon-{xhigh,high,medium,low}`, `gemini-4-hydrogen-{xhigh,high,medium,low}`, `gemini-4-argon-{high,medium,low}`, `gemini-4-carbon-{high,medium,low}`, `gemini-3.8-flash-{high,medium,low}`, `gemini-pro-orchestrator{,-argon,-neon}`, `gpt-oss-120b-medium`), 3 tier aliases (`pro`, `flash`, `flash_lite`), hỗ trợ mở rộng `ORCH_ANTIGRAVITY_MODELS`, cùng Claude/Gemini CLI trong `AllModelCatalog()`.
     - `internal/runner/antigravity_agentapi_hidden.go:214-228`: Thay logic cũ ép `--model=pro` bằng `modelArg := ResolveAgentAPIModelArg(model)` truyền nguyên vẹn `--model=<model_id>` vào `agentapi new-conversation`.
     - `internal/runner/antigravity.go:63-110`: `DiscoverAvailableModelRunners()` và `Complete()` nhận diện toàn bộ catalog model IDs (`IsAntigravityCatalogModel`).
     - `internal/webui/subtask_codegen_muscle.go:356-362` & `internal/webui/server.go:1584-1590`: Chỉ giữ chốt `.audit-remediation-ready` cho synthetic test tasks (`!isRealTask`), không bỏ qua gọi MUSCLE S4 ở task thật; tự ghi `.user-approved` khi `!cliCfg.EnforceApproveGate`.
  2. **Hợp nhất SQLite `model_calls` & Tóm tắt phiên gọi AI:**
     - `internal/queue/migrations.go:157-174, 225-320`: Thêm cột `entity_key` và `prompt_summary` vào `model_calls` + hàm `ensureModelCallsAuditColumns` nâng cấp idempotent DB cũ đã có `SchemaVersionV2`.
     - `internal/queue/store.go:570-622`: Thêm `ModelCallRecord` & `RecordModelCall` tự giải `tasks.id` theo `EntityKey`.
     - `internal/webui/task_llm_trace.go:35-141, 210-260`: Bổ sung `PromptSummary` & `ResponseSummary`, ghi song song cả `llm_call_ledger.json` lẫn SQLite `model_calls` (mask secret qua `scout.MaskSecrets`).
     - `internal/adapters/api/brd_synthesizer.go:58-165` & `internal/scout/scout.go:107-110`: Story LLM ghi `entity_key`, `prompt_summary`, `response_preview` đã mask secret (`scout.RedactAuditText`) vào `model_calls`.
     - `internal/adapters/api/read_queries.go`, `read_projections.go`, `handlers_ops.go`, `router.go`: Bổ sung `GET /api/v1/models`, `GET /api/v1/model-calls`, `StoryDetailDTO.model_calls`, `listEntityModelCalls` (khớp cả `entity_id` lẫn `LOWER(entity_key)`), và `applyCLISettingsPolicyOverlay` đồng bộ `GET /api/v1/agents` với `.orchestrator/cli_settings.json`.
  3. **Xóa Story nguyên tử (`DELETE /api/v1/stories/{id}`):**
     - `internal/app/story/story_repo.go:170-236` & `internal/adapters/api/handlers_stories.go:203-236`: Xóa nguyên tử trong `WithImmediateTx` (`sub_tasks`, `step_runs`, `approvals`, `model_calls` theo cả `entity_id` và `entity_key`, `tasks`, `story_revisions`, `stories`), kiểm tra mọi error SQL, dọn `task_queue` qua `execBridge.DeleteSingleTask`, phát SSE `story.deleted`.
  4. **Frontend CMS (`web/src/`, 100% file <= 394 LOC, 0 `text-[...]`, 0 `font-mono`):**
     - Tạo mới `AICallLogPanel.tsx` (257 LOC), `SettingsCLIForm.tsx` (185 LOC), `StoryBRDEditor.tsx` (128 LOC).
     - Cập nhật `SettingsIntegrations.tsx` (362 LOC), `DispatchTaskModal.tsx` (385 LOC), `StoryWorkspace.tsx` (362 LOC), `TaskInspectorTabs.tsx` (340 LOC), `TaskSubTasksSection.tsx` (284 LOC), `AgentsView.tsx` (165 LOC), `useOrchestratorState.ts` (394 LOC), `client.ts` (388 LOC), `types.ts` (312 LOC), `liveTypes.ts` (185 LOC), `useSSEStream.ts`, `AutopilotView.tsx`, `App.tsx`, `App.test.tsx`.

## 2. Chống Suy Diễn & Phản Biện Concurrency / Edge Cases (Gate G4)

- **Multi-writer SQLite & Transaction Atomicity:** `DeleteStory` chạy trong `s.pool.WithImmediateTx` (single-writer `MaxOpenConns=1`), kiểm tra lỗi từng `ExecContext`, tránh orphan row giữa `stories`, `tasks`, `approvals`, `model_calls`. `ensureModelCallsAuditColumns` kiểm tra `PRAGMA table_info(model_calls)` trước khi `ALTER TABLE` nên an toàn khi chạy lại trên DB hiện hữu.
- **Entity Key vs Entity ID continuity:** Khi `webui.Server` ghi log AI cho task tạo ở `task_queue` (`entity_id = 0`, `entity_key = TASK-xxx`), `listEntityModelCalls` và `DeleteStory` đều đối chiếu `entity_id = ? OR (? != '' AND LOWER(entity_key) = LOWER(?))`, bảo đảm không sót log và không rò rỉ dữ liệu khi xóa.
- **Heartbeat & Timeout:** `AntigravityRunner.Complete` giữ nguyên `withHeartbeat(ch, defaultHeartbeatInterval)` và timeout 90s ở `invokeStoryLLM`; lỗi thật trả thẳng HTTP 502 + ghi `LLM_ERROR` vào `model_calls`, tuyệt đối không fallback regex giả.
- **React Stale Closure Race Condition:** Đã xử lý triệt để bằng `selectedStoryIdRef` / `selectedDraftTaskIdRef` + `handleStoryCreated` cập nhật lạc quan sidebar trước `loadCore()`, không bao giờ làm trắng `storyDetail` khi tạo Story mới từ trạng thái rỗng.

## 3. Bằng Chứng Kiểm Định Vật Lý Sau Commit `108eabd` (Gates G1–G8)

| Kiểm định | Lệnh thực thi | Biên lai EV | Kết quả |
| --- | --- | --- | --- |
| Diff Stat HEAD | `git show --stat HEAD` | `EV-20261130T172356-e2f8` | `exit=0` (41 files, commit `108eabd`) |
| Go Static Vet | `go vet ./...` | `EV-20261130T172356-e424` | `exit=0` |
| Full Go Tests (27 pkgs) | `go test -count=1 ./...` | `EV-20261130T172403-4633` | `exit=0` (PASS) |
| Core Race Tests | `go test -race -count=1 ./internal/runner/... ./internal/queue/... ./internal/app/story/... ./internal/adapters/api/... ./internal/webui/...` | `EV-20261130T172424-a830` | `exit=0` (PASS) |
| TS Typecheck | `npm run typecheck` (`web/`) | `EV-20261130T172422-1e79` | `exit=0` |
| Frontend Vitest | `npm test` (`web/`) | `EV-20261130T172424-7b0d` | `exit=0` (4/4 tests PASS) |
| Runtime Daemon Check | `go run ./cmd/orchestrator daemon --once` | `EV-20261130T172358-5a35` | `exit=0` |
| Production Binary Build | `go build -o ./bin/orchestrator ./cmd/orchestrator` | `EV-20261130T172437-61b3` | `exit=0` |

### Kiểm thử trình duyệt thật & gọi AI `agentapi` thật (Non-`/tmp` Sandbox `http://127.0.0.1:18097`)
- **Host-verified origin (`BROWSER_HOST_FACTS`, subagent `d3b58414-947b-467a-a520-a60bfc4ffe48`):** `http://127.0.0.1:18097` (không bị block, `0` console error, `0` horizontal overflow tại viewport `1440x900`).
- **27 Antigravity Models:** `Settings -> CLI & Models` hiển thị badge `"27 Antigravity models"` và 34 `<option>` trong dropdown (có đủ `claude-opus-5-5-high`, `gemini-4-neon-xhigh`, `gemini-3.8-flash-low`, `gpt-oss-120b-medium`).
- **Gọi AI thật 100% qua `agentapi`:** Đổi Planner Model sang `gemini-3.8-flash-low` → bấm `AI Tự Đề Xuất Draft Tasks` trên Story `E2E-REAL-1` → `POST /api/v1/stories/1/tasks/auto-propose` trả `HTTP 201` sau `6958ms` (`396 in / 395 out`), sinh 2 Draft Tasks thật (`E2E-REAL-1-T1`, `E2E-REAL-1-T2`). `AICallLogPanel` trên Story và trên `Settings -> Agents & Cost` đều hiển thị `1 phiên gọi AI`, badge `antigravity / gemini-3.8-flash-low`, `REAL_LLM_OK`, mở rộng ra đầy đủ **Prompt Summary** và **Session Summary**.
- **ModelPolicy Routing & Story Create/Delete (sau S5 Self-Healing, screenshot `final_step_86.png`):** Lưu Planner Model `claude-opus-5-5-high` → `Settings -> Agents & Cost` hiển thị đủ 6 dòng bảng `ModelPolicy Routing` với `planner: antigravity / claude-opus-5-5-high`; tạo Story `E2E-FIX-3` cập nhật ngay cả sidebar `Stories (1)` lẫn main panel không cần reload; xóa Story `E2E-FIX-3` trả `HTTP 200`, về `Stories (0)`.

## 4. Security Gate (`/security-agent`)

- Quét `git diff` xác nhận **0** secret/token/private key cứng, **0** `dangerouslySetInnerHTML`/`innerHTML`/`eval()`, **0** `*Fn` mock field trên struct production (`SECURITY_DIFF_SCAN_CLEAN`, đối chiếu cùng `EV-20261130T172356-e2f8`).
- Mọi prompt và phản hồi AI trước khi ghi vào `llm_call_ledger.json` và SQLite `model_calls` đều đi qua `scout.MaskSecrets` / `scout.RedactAuditText` chuẩn RFC 3986 (`strings.LastIndex`).
- Tuân thủ Rule #15: chỉ commit local `108eabd`, tuyệt đối không `git push`.

## 5. Kết Quả Decision Gate DG3 (`/laya_router`)

- **File tóm tắt:** `06_laya_summary_dg3_20261130T172229.json` (`engine_url: http://127.0.0.1:8200/v1/predict`, `trusted_rounds: ["r1", "r3"]`).
- **Kết quả:** **GATE PASS** (`V-FIX-1`, `V-FIX-3`, `V-FIX-4`, `V-FIX-5`, `V-FIX-6` đạt `ACCEPT`; `V-FIX-2` được resolve `ACCEPT` kèm `REF: /Users/trainguyen/Documents/work/ai-orchestrator/internal/runner/antigravity_models.go:59-82` và đối chiếu `EV-20261130T172424-a830`).

## 6. Vòng Lặp Phản Tỉnh & Khắc Phục (Self-Improvement Loop)

Trong quá trình S5 Adversarial Audit & Live Browser Verification, đã tự phát hiện và khắc phục dứt điểm **4 lỗi thật** ngay trong cùng phiên (không đẩy trách nhiệm cho User):
1. **Stale React Closure khi tạo Story từ trạng thái rỗng (`useOrchestratorState.ts`):** `onCreated` gọi `refreshAll()` với closure cũ `selectedStoryId === null` đã ghi đè `storyDetail` về `null`. Đã khắc phục bằng `selectedStoryIdRef` + `selectStory` + `handleStoryCreated` (cập nhật tức thì cả sidebar lẫn detail) và thêm regression test trong `App.test.tsx` (`EV-20261130T172424-7b0d`).
2. **Bảng `ModelPolicy Routing` trống trơn do thiếu JSON struct tags trên `ports.ModelSelection` (`internal/core/ports/ports.go:65-68`):** Unit test frontend cũ mock lowercase nên giấu mất lỗi Go serialize PascalCase (`Runner`/`Model`). Kiểm thử trình duyệt thật đã bắt sống bug này; đã thêm `json:"runner"` & `json:"model"` + overlay `.orchestrator/cli_settings.json` (`applyCLISettingsPolicyOverlay`) và thêm assertion backend trong `exec_bridge_test.go` (`EV-20261130T172424-a830`).
3. **`DeleteStory` bỏ qua lỗi `ExecContext` & có thể bỏ sót `approvals`/`model_calls` theo `entity_key` (`internal/app/story/story_repo.go:204-235`):** Đã chuyển sang kiểm tra lỗi đầy đủ trong `WithImmediateTx` và xóa cả theo `entity_id` lẫn `LOWER(entity_key)`.
4. **`GetTaskDetail` chỉ lọc `model_calls` theo `entity_id` (`internal/adapters/api/read_queries.go:287`):** Đã chuyển sang `listEntityModelCalls` khớp cả `entity_id` và `entity_key`.
- **Bài học áp dụng:** `LS-GLOBAL-038` (RFC 3986 secret masking), Anti-Mockup Gate (luôn verify live browser thật để bắt lệch JSON contract giữa Go struct và TypeScript DTO), giữ mọi component mới `<= 400 LOC`.
