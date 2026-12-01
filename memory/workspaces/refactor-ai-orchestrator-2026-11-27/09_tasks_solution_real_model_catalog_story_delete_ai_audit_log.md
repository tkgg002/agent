---
tier: T2
suffix: real_model_catalog_story_delete_ai_audit_log
workspace: refactor-ai-orchestrator-2026-11-27
status: S3_PROPOSED
---

# 09 · Single Best Technical Solution — `real_model_catalog_story_delete_ai_audit_log`

## 1. Bảng Đối Chiếu Ground Truth (`F1..F5`) — Trả Lời Thẳng Câu Hỏi "Các Action Đã Qua Đúng Model AI Chưa?"

| Mã | Hiện trạng kiểm chứng (`file:line`) | Giải pháp duy nhất tối ưu |
|---|---|---|
| **F1** | `internal/runner/antigravity_agentapi_hidden.go:214-230` vứt bỏ toàn bộ model ID của User và ép cứng `--model=pro\|flash\|flash_lite`, dù `agentapi new-conversation --help` hỗ trợ trực tiếp `--model=<flash_lite\|flash\|pro\|model_id>`. Đồng thời `subtask_codegen_muscle.go:356` âm thầm bỏ qua gọi MUSCLE S4 nếu thiếu `.audit-remediation-ready`. | Thêm `resolveAgentAPIModelArg(model)` giữ nguyên `model_id` thật (`claude-opus-5-5-high`, `gemini-4-neon-xhigh`, `gemini-4-argon-high`, `gemini-3.8-flash-high`, `gpt-oss-120b-medium`, ...) truyền thẳng vào `--model=<model_id>`; map alias cũ `gemini-4-argon` -> `gemini-4-argon-high`; gỡ điều kiện thừa `.audit-remediation-ready` để S4 luôn gọi MUSCLE LLM thật sau khi User `APPROVE`. |
| **F2** | `internal/runner/antigravity.go:66-72` hardcode 5 tên model cũ sai định dạng (`antigravity/gemini-4-argon`, `antigravity/claude-opus-4-6`), còn `SettingsIntegrations.tsx:83-103` chỉ là ô `<input>` gõ tay. Kiểm tra `agentapi --help` xác nhận CLI chỉ có 3 lệnh (`new-conversation`, `send-message`, `get-conversation-metadata`) và không có lệnh `list-models`. | Tách `internal/runner/antigravity_models.go` (`<= 140 LOC`) cung cấp danh mục **27 model Antigravity thật** đang hoạt động trên tài khoản anh (kèm display name, group, 3 tier alias `pro`/`flash`/`flash_lite`, và mở rộng qua `ORCH_ANTIGRAVITY_MODELS`); expose `GET /api/v1/models` + trả trong `DashboardResponse` & `Settings -> CLI & Models` dạng `<select>` nhóm rõ theo họ model (vẫn có tùy chọn nhập custom model ID). |
| **F3** | `internal/adapters/api/router.go:226-236` và `internal/app/story/story_repo.go` hoàn toàn thiếu `DELETE /api/v1/stories/{id}`; UI `StoryWorkspace.tsx` chưa có nút Xóa Story. | Thêm `story.Service.DeleteStory(ctx, storyID)` xóa nguyên tử trong 1 transaction `BEGIN IMMEDIATE` (xóa `story_revisions`, `step_runs`, `model_calls`, `approvals`, `sub_tasks`, `tasks` thuộc Story và `stories`), trả danh sách `external_id` của Task con để `handleDeleteStory` gọi `execBridge.DeleteSingleTask` dọn sạch `task_queue` + worktree, phát SSE `story.deleted`; thêm nút `Xóa Story` có xác nhận trên `StoryWorkspace.tsx` & `AutopilotSidebar.tsx`. |
| **F4** | Nhật ký gọi AI bị xé đôi: `webui.Server` (`task_llm_trace.go:141-161`) chỉ ghi `llm_call_ledger.json` (không ghi vào SQLite `model_calls` nên `queue.db` đếm `0`); `brd_synthesizer.go:127-145` chỉ ghi SQLite `model_calls`; `ModelCallDTO` (`read_queries.go:42-55`) cắt bỏ `role`, `session_id`, `prompt_sha`, `response_preview`; `GetStoryDetail` không trả `model_calls`. | Bổ sung 2 cột idempotent vào `model_calls` (`entity_key`, `prompt_summary`); hợp nhất `webui.Server` (`serverTraceAdapter`) ghi song song vào **cả** SQLite `model_calls` lẫn `llm_call_ledger.json` (lọc secret trước khi lưu); `ModelCallDTO` & `GET /api/v1/model-calls` + `StoryDetailDTO.model_calls` trả đầy đủ `role`, `runner`, `model`, `session_id`, `duration_ms`, `status`, `prompt_summary`, `response_preview`. |
| **F5** | Trên UI, người dùng không nhìn thấy rõ sau mỗi lần bấm nút đã gọi model AI nào, prompt/phản hồi tóm tắt ra sao (đặc biệt trên Story và `Settings -> Agents & Cost`). | Tạo component dùng chung `web/src/components/AICallLogPanel.tsx` (`<= 210 LOC`, single sans font) gắn vào: (1) `StoryWorkspace.tsx`, (2) `TaskInspectorTabs.tsx` (tab `TRACE`), và (3) `AgentsView.tsx` (`Settings -> Agents & Cost`). Hiện rõ từng phiên: Thời gian, Bước/Action, Role, Runner, **Model ID thật đã gọi**, Trạng thái (`REAL_LLM_OK` / `LLM_ERROR`), Thời lượng, Session ID và khung mở rộng **Tóm tắt Prompt & Tóm tắt Kết quả trả về** (nếu không gọi AI thì hiện trung thực `0 phiên gọi AI`). |

---

## 2. Kiến Trúc & Code Demo Chi Tiết (Propose-Only — Chờ User APPROVE)

### Code Demo 1 — Truyền đúng `model_id` thật cho `agentapi` (`internal/runner/antigravity_agentapi_hidden.go` + `internal/runner/antigravity_models.go`)
```go
// internal/runner/antigravity_models.go
type ModelCatalogEntry struct {
	ID          string `json:"id"`
	DisplayName string `json:"display_name"`
	Runner      string `json:"runner"`
	Family      string `json:"family"`
}

func resolveAgentAPIModelArg(raw string) string {
	m := strings.TrimSpace(raw)
	if before, _, found := strings.Cut(m, " ("); found {
		m = strings.TrimSpace(before)
	}
	m = strings.TrimPrefix(m, "antigravity/")
	switch strings.ToLower(m) {
	case "", "default", "gemini-4-argon":
		return "gemini-4-argon-high"
	case "gemini-4-neon":
		return "gemini-4-neon-high"
	case "gemini-4-carbon":
		return "gemini-4-carbon-high"
	case "gemini-4-hydrogen":
		return "gemini-4-hydrogen-high"
	case "gemini-3.8-flash":
		return "gemini-3.8-flash-high"
	case "claude-opus-5-5":
		return "claude-opus-5-5-high"
	case "claude-sonnet-5-5":
		return "claude-sonnet-5-5-high"
	default:
		return m // Giữ nguyên model_id chính xác: claude-opus-5-5-high, gemini-4-neon-xhigh, gpt-oss-120b-medium, pro, flash, flash_lite
	}
}
```
```go
// internal/runner/antigravity_agentapi_hidden.go:completeWithAntigravityAgentAPI
modelArg := resolveAgentAPIModelArg(model)
newArgs := []string{"new-conversation", "--model=" + modelArg, "--title=" + sessionTitle, fullPrompt}
```

### Code Demo 2 — Xóa Story Nguyên Tử & Đồng Bộ `task_queue` (`internal/app/story/story_repo.go` + `internal/adapters/api/handlers_stories.go`)
```go
// internal/app/story/story_repo.go
func (s *Service) DeleteStory(ctx context.Context, storyID int64) (string, []string, error) {
	var storyKey string
	var taskKeys []string
	err := s.pool.WithImmediateTx(ctx, func(conn *sql.Conn) error {
		if err := conn.QueryRowContext(ctx, `SELECT external_key FROM stories WHERE id = ?`, storyID).Scan(&storyKey); err != nil {
			return err
		}
		rows, err := conn.QueryContext(ctx, `SELECT id, external_id FROM tasks WHERE story_id = ?`, storyID)
		if err != nil {
			return err
		}
		var taskIDs []int64
		for rows.Next() {
			var tid int64
			var ext string
			if err := rows.Scan(&tid, &ext); err != nil {
				_ = rows.Close()
				return err
			}
			taskIDs = append(taskIDs, tid)
			taskKeys = append(taskKeys, ext)
		}
		_ = rows.Close()
		for _, tid := range taskIDs {
			_, _ = conn.ExecContext(ctx, `DELETE FROM sub_tasks WHERE task_id = ?`, tid)
			_, _ = conn.ExecContext(ctx, `DELETE FROM step_runs WHERE entity_type = 'task' AND entity_id = ?`, tid)
			_, _ = conn.ExecContext(ctx, `DELETE FROM approvals WHERE entity_type = 'task' AND entity_id = ?`, tid)
			_, _ = conn.ExecContext(ctx, `DELETE FROM model_calls WHERE entity_type = 'task' AND entity_id = ?`, tid)
		}
		_, _ = conn.ExecContext(ctx, `DELETE FROM tasks WHERE story_id = ?`, storyID)
		_, _ = conn.ExecContext(ctx, `DELETE FROM story_revisions WHERE story_id = ?`, storyID)
		_, _ = conn.ExecContext(ctx, `DELETE FROM step_runs WHERE entity_type = 'story' AND entity_id = ?`, storyID)
		_, _ = conn.ExecContext(ctx, `DELETE FROM model_calls WHERE entity_type = 'story' AND entity_id = ?`, storyID)
		_, err = conn.ExecContext(ctx, `DELETE FROM stories WHERE id = ?`, storyID)
		return err
	})
	return storyKey, taskKeys, err
}
```
```go
// internal/adapters/api/handlers_stories.go -> DELETE /api/v1/stories/{id}
func (rt *Router) handleDeleteStory(w http.ResponseWriter, r *http.Request) {
	storyKey, taskKeys, err := rt.stories.DeleteStory(r.Context(), id)
	if err != nil { mapStoreError(w, err); return }
	if rt.execBridge != nil {
		for _, tk := range taskKeys {
			_, _, _ = rt.execBridge.DeleteSingleTask(r.Context(), tk)
		}
	}
	rt.sse.Publish("story.deleted", string(domain.EntityStory), id, map[string]any{"external_key": storyKey, "deleted_tasks": len(taskKeys)})
	writeJSON(w, http.StatusOK, map[string]any{"deleted": true, "story_id": id, "external_key": storyKey, "deleted_task_keys": taskKeys})
}
```

### Code Demo 3 — Hợp Nhất Ghi Sổ `model_calls` + Tóm Tắt Nội Dung Phiên (`internal/webui/task_llm_trace.go` & `internal/adapters/api/read_queries.go`)
```go
// ModelCallDTO trả đủ thông tin kiểm chứng chống báo cáo láo
type ModelCallDTO struct {
	ID              int64   `json:"id"`
	EntityType      string  `json:"entity_type"`
	EntityID        int64   `json:"entity_id"`
	EntityKey       string  `json:"entity_key"`
	StepID          string  `json:"step_id"`
	Role            string  `json:"role"`
	Runner          string  `json:"runner"`
	Model           string  `json:"model"`
	SessionID       string  `json:"session_id,omitempty"`
	InputTokens     int     `json:"input_tokens"`
	OutputTokens    int     `json:"output_tokens"`
	CostUSD         float64 `json:"cost_usd"`
	DurationMS      int64   `json:"duration_ms"`
	Status          string  `json:"status"`
	PromptSHA       string  `json:"prompt_sha,omitempty"`
	PromptSummary   string  `json:"prompt_summary,omitempty"`
	ResponsePreview string  `json:"response_preview,omitempty"`
	CreatedAt       int64   `json:"created_at"`
}
// serverTraceAdapter.RecordTrace ghi ĐỒNG THỜI vào llm_call_ledger.json VÀ SQLite model_calls
// (tóm tắt prompt_summary <= 320 ký tự & response_preview <= 600 ký tự, đã lọc dữ liệu nhạy cảm).
```

### Code Demo 4 — UI Chọn Model Từ Danh Mục Thật + Panel Nhật Ký Gọi AI (`web/src/components/AICallLogPanel.tsx`)
```tsx
// AICallLogPanel.tsx — dùng chung cho StoryWorkspace, TaskInspectorTabs (TRACE), và AgentsView
export function AICallLogPanel(props: {
  title: string;
  calls: ModelCallDTO[];
  emptyHint?: string;
}) {
  // Bảng hiển thị: Thời gian | Bước/Stage | Role | Runner & Model ID thật | Trạng thái | Thời lượng | Nút "Xem tóm tắt phiên"
  // Khi bấm mở 1 hàng: hiện Session ID, Prompt SHA, Tóm tắt yêu cầu đã gửi (prompt_summary)
  // và Tóm tắt nội dung AI trả về (response_preview) trong khung đọc rõ ràng.
}
```

---

## 3. Kế Hoạch Kiểm Thử (Sau Khi Được Anh APPROVE)
1. **Unit & Race Tests (Go):**
   - `TestResolveAgentAPIModelArg` xác nhận truyền đúng `claude-opus-5-5-high`, `gemini-4-neon-xhigh`, `gemini-4-argon-high`, `gpt-oss-120b-medium`, `flash`, `flash_lite` (không còn ép `--model=pro`).
   - `TestDeleteStoryCascadesAndSyncsQueue` xác nhận xóa Story xóa sạch revisions/tasks/subtasks/model_calls + dọn `task_queue` + phát SSE `story.deleted`.
   - `TestModelCallsAuditUnified` xác nhận cả Story LLM lẫn Task Trace đều ghi đủ vào `model_calls` kèm `prompt_summary` & `response_preview` và trả về qua `GET /api/v1/model-calls` & `GET /api/v1/stories/{id}`.
2. **Frontend Vitest + Live Browser Verification ngoài `/tmp`:**
   - Xác nhận `Settings -> CLI & Models` hiện dropdown đủ 27 model Antigravity thật; `StoryWorkspace` có nút Xóa Story hoạt động thật; bảng Nhật ký Gọi AI hiển thị rõ model đã gọi & tóm tắt phiên ở cả Story, Task và `Settings -> Agents & Cost`.

---

## Phụ lục S5 Self-Healing (Phát hiện & tự khắc phục trong quá trình Audit + Live Browser Verification)

1. **Stale React Closure Race Condition khi tạo Story mới từ trạng thái rỗng (`web/src/hooks/useOrchestratorState.ts`, `web/src/App.tsx`):**
   - *Root Cause:* `onCreated` gọi `setSelectedStoryId(created.id)` rồi gọi ngay `refreshAll()` trước khi React re-render, khiến closure cũ `loadSelectedStoryDetails` đọc `selectedStoryId === null` và ghi đè `setStoryDetail(null)` sau khi `getStory(id)` vừa tải xong.
   - *Fix:* Bổ sung `selectedStoryIdRef` & `selectedDraftTaskIdRef` (đồng bộ cùng pattern `selectedQueueKeyRef`), cung cấp `selectStory(id)` & `selectDraftTask(tid, sid)` chủ động load chi tiết theo ref mới nhất, bỏ race `refreshAll()` trong `onCreated`.
2. **Đồng bộ `ModelPolicy` với `.orchestrator/cli_settings.json` (`internal/adapters/api/handlers_ops.go`, `router.go`):**
   - *Root Cause:* `currentModelPolicy()` chỉ đọc `rt.cfg` lúc boot nên `Settings -> Agents & Cost` không phản ánh model vừa lưu ở `Settings -> CLI & Models`.
   - *Fix:* Thêm `applyCLISettingsPolicyOverlay(pol)` đọc `.orchestrator/cli_settings.json` vào `ModelPolicy`.
3. **Đảm bảo xóa sạch & truy vấn đủ `model_calls` theo cả `entity_id` lẫn `entity_key` (`internal/app/story/story_repo.go`, `internal/adapters/api/read_projections.go`, `read_queries.go`):**
   - *Root Cause:* `DeleteStory` bỏ qua lỗi `ExecContext` và chưa xóa `approvals` của story hay `model_calls` khớp `entity_key` khi `entity_id = 0`; `GetTaskDetail` chỉ lọc `entity_id`.
   - *Fix:* Kiểm tra mọi error trong `WithImmediateTx`, xóa cả `approvals` của story và `model_calls` theo `entity_id = ? OR LOWER(entity_key) = LOWER(?)`, và dùng `listEntityModelCalls` trong `GetTaskDetail`.
4. **Thêm JSON struct tags lowercase cho `ports.ModelSelection` (`internal/core/ports/ports.go:65-68`) & cập nhật tức thì sidebar Stories (`web/src/hooks/useOrchestratorState.ts:176-183`):**
   - *Root Cause:* `ports.ModelSelection` không có `json:"runner"` / `json:"model"` nên `/api/v1/agents` trả về PascalCase khiến bảng `ModelPolicy Routing` trong `Settings -> Agents & Cost` bị trống; và `onCreated` chưa cập nhật lạc quan mảng `stories` cho sidebar.
   - *Fix:* Gắn `json:"runner"` & `json:"model"` vào `ports.ModelSelection`, bổ sung `handleStoryCreated` để sidebar nhảy ngay `Stories (1)` ở frame đầu tiên.
