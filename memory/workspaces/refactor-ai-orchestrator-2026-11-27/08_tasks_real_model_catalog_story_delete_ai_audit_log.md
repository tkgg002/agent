---
tier: T2
suffix: real_model_catalog_story_delete_ai_audit_log
workspace: refactor-ai-orchestrator-2026-11-27
status: S5_AUDIT
---

# 08 · Tasks — `real_model_catalog_story_delete_ai_audit_log`

- [x] **T1 — Sửa truyền đúng Model ID cho `agentapi` & Danh mục 27 Model Antigravity thật (`internal/runner/`)**
  - *Context:* `internal/runner/antigravity_agentapi_hidden.go:207-235`, `internal/runner/antigravity.go:20-115`, `internal/runner/antigravity_models.go`, `internal/webui/server.go:1584-1590`, `internal/webui/subtask_codegen_muscle.go:353-362`.
  - *Mô tả:* Thêm `ResolveAgentAPIModelArg(model)` giữ nguyên `model_id` thật thay vì ép `--model=pro`; tạo `AntigravityModelCatalog()` + `AllModelCatalog()` chứa đủ 27 model Antigravity thật (+ 3 tier aliases & `ORCH_ANTIGRAVITY_MODELS` & Claude/Gemini CLI); gỡ điều kiện thừa `.audit-remediation-ready` chặn MUSCLE S4 ở task thật; tự ghi `.user-approved` khi `!cliCfg.EnforceApproveGate`.
  - *DoD:* `go test -race ./internal/runner/... ./internal/webui/...` PASS, xác minh cờ `--model=claude-opus-5-5-high` & `--model=gemini-4-neon-xhigh` truyền nguyên vẹn.

- [x] **T2 — Hợp nhất SQLite `model_calls` cho MỌI phiên gọi AI + Tóm tắt Nội dung Phiên + Endpoint `GET /api/v1/models` & `GET /api/v1/model-calls`**
  - *Context:* `internal/queue/migrations.go`, `internal/queue/store.go`, `internal/webui/task_llm_trace.go`, `internal/adapters/api/brd_synthesizer.go`, `internal/adapters/api/read_queries.go`, `internal/adapters/api/read_projections.go`, `internal/adapters/api/handlers_ops.go`, `internal/adapters/api/router.go`.
  - *Mô tả:* Bổ sung cột `entity_key` + `prompt_summary` (migration idempotent `ensureModelCallsAuditColumns`); `appendTaskModelCallTrace` ghi song song vào cả `llm_call_ledger.json` lẫn SQLite `model_calls` qua `QueueStore.RecordModelCall`; `ModelCallDTO` trả đủ `entity_key`, `role`, `session_id`, `prompt_sha`, `prompt_summary`, `response_preview`; `GetStoryDetail` trả kèm `model_calls`; `GetTaskDetail` truy vấn theo cả `entity_id` lẫn `LOWER(entity_key)`; thêm `GET /api/v1/models` & `GET /api/v1/model-calls`; `currentModelPolicy()` overlay `.orchestrator/cli_settings.json`.
  - *DoD:* Mọi cuộc gọi AI (Story & Task) xuất hiện ngay trong `GET /api/v1/model-calls`, `StoryDetailDTO.model_calls`, `TaskDetailDTO.model_calls`, và `DashboardResponse.active_model_call_ledger` kèm `prompt_summary` + `response_preview` thật.

- [x] **T3 — Chức năng Xóa Story (`DELETE /api/v1/stories/{id}` + Đồng bộ `task_queue` + UI)**
  - *Context:* `internal/app/story/story_repo.go`, `internal/adapters/api/handlers_stories.go`, `internal/adapters/api/router.go`, `web/src/components/StoryWorkspace.tsx`, `web/src/hooks/useOrchestratorState.ts`.
  - *Mô tả:* Thêm `story.Service.DeleteStory(ctx, storyID)` xóa nguyên tử trong `WithImmediateTx` (`sub_tasks`, `step_runs`, `approvals`, `model_calls` theo cả `entity_id` và `entity_key`, `tasks`, `story_revisions`, `stories`) và kiểm tra mọi error trong tx; `handleDeleteStory` dọn `task_queue` qua `execBridge.DeleteSingleTask`, phát SSE `story.deleted`; thêm nút `Xóa Story` 2-bước xác nhận trên `StoryWorkspace.tsx`.
  - *DoD:* `TestStoryDirectStepsRealLLMAndTaskExecBridge` + Vitest + live browser DELETE PASS.

- [x] **T4 — UI Danh sách Model Antigravity + Bảng Nhật ký Gọi AI & Tóm tắt Phiên (`web/src/`) + S5 Self-Healing & Nghiệm thu thực tế ngoài `/tmp`**
  - *Context:* `web/src/components/SettingsCLIForm.tsx`, `web/src/components/SettingsIntegrations.tsx`, `web/src/components/DispatchTaskModal.tsx`, `web/src/components/AICallLogPanel.tsx`, `web/src/components/StoryBRDEditor.tsx`, `web/src/components/StoryWorkspace.tsx`, `web/src/components/TaskInspectorTabs.tsx`, `web/src/components/TaskSubTasksSection.tsx`, `web/src/components/AgentsView.tsx`, `web/src/hooks/useOrchestratorState.ts`.
  - *S5 Self-Healing fixes:* (1) Fix stale React closure race condition ở `useOrchestratorState.ts` (`selectedStoryIdRef` + `selectStory`) khiến tạo Story mới từ `Stories (0)` không mở ngay Story Detail; (2) Fix `currentModelPolicy()` overlay `.orchestrator/cli_settings.json` để `Agents & Cost` đồng bộ model đã lưu; (3) Fix `DeleteStory` xóa luôn `approvals` của story, `model_calls` theo cả `entity_key`, và check error; (4) Fix `GetTaskDetail` tải `model_calls` theo cả `entity_id` lẫn `entity_key`.
  - *DoD:* `npm run typecheck && npm test && npm run build`, `go test -race ./...`, `daemon --once`, live browser verified (kể cả gọi `agentapi` thật với `gemini-3.8-flash-low`), commit local (KHÔNG `git push`).
