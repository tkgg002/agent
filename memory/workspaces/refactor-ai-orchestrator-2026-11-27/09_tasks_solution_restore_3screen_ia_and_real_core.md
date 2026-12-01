---
tier: T2
suffix: restore_3screen_ia_and_real_core
workspace: refactor-ai-orchestrator-2026-11-27
status: S3_SOLUTION_PROPOSED
dg0_receipt: 06_laya_summary_dg0_20261130T151316.json
---

# 09 · Solution Design — Khôi Phục Đúng 3 Màn Hình Làm Task + Gom Config Vào Settings + Core/LLM/`/agent` Thật

> **Nguyên tắc:** Trình bày **ĐÚNG 1 phương án tối ưu nhất**, giữ nguyên luồng thực thi thật của `ai-orchestrator` (`GET /api/dashboard`, `/api/tasks/*`, `/api/stream`), gom toàn bộ cấu hình vào `Settings` dạng tabs, xóa sạch mã chết & regex giả danh AI, và dừng chờ anh **`APPROVE`** trước khi sửa bất kỳ file source code nào.

---

## 1. Bảng Ánh Xạ 1-1 (Phát hiện → Giải pháp)

| Mã | Vấn đề thực tế | Giải pháp dứt điểm | Tệp tác động |
|---|---|---|---|
| **F1** | 4 mục config (`Lifecycles`, `Wave-Extents`, `Agents & Cost`, `Settings`) nằm ngang hàng màn hình làm Task trên thanh điều hướng chính | **Top Nav chỉ giữ đúng 3 màn hình làm Task:** `Autopilot`, `Wave 0..N`, `Vibe Studio`. Góc phải Header chỉ giữ `SSE`, `Light/Dark`, và đúng **1 nút `⚙ Settings`** (mở `SettingsView` gồm **7 tab config**: `Runtime`, `CLI & Models`, `Telegram`, `Trackers`, `Lifecycles`, `Wave-Extents`, `Agents & Cost`). | `web/src/components/AppHeader.tsx`, `web/src/components/SettingsView.tsx`, `web/src/App.tsx` |
| **F2** | Phá vỡ luồng vận hành 3 màn hình cũ (`Autopilot`, `Wave 0..N`, `Vibe Studio`); `Vibe Studio` bị xóa khỏi nav chính và rỗng `Panes (0)`; `Wave DAG` tách rời `task_queue` | Nối trực tiếp 3 màn hình Bright CMS (1 font sans, 5 cỡ chữ `12/13/14/16/20px`) vào `GET /api/dashboard` + SSE `/api/stream` + `/api/v1/stream`: **(1) `AutopilotView`** giữ nguyên Sidebar Task Queue (`Tất cả/Chạy/Duyệt/Xong`, `+ Giao việc mới` đa repo + BRD + Tracker, tab phụ `Stories/BRD`), Action Bar (`Chạy Autopilot`, `Plan`, `Approve S3 & S4–S5`, `Implement`, `QA`, `Dừng`, `Sửa`, `Xóa`), 4-Card Live HUD, 9-Tab Inspector (`TRACE..STUDIO`), Co-Architect Chat, SubTasks & Autopilot Cycles; **(2) `WaveGraphScreen`** đọc `dashboard.waves` + `dashboard.edges`; **(3) `VibeStudioScreen`** hiển thị đủ Projects + Live `/agent` Gates + 17 Steps `/agent` + 11 Agent Panes `A..K` + Slot C Closed Presets. | `web/src/components/AutopilotView.tsx`, `WaveGraphScreen.tsx`, `VibeStudioScreen.tsx`, `DispatchTaskModal.tsx`, `web/src/hooks/useDashboardState.ts`, `web/src/api/dashboardTypes.ts` |
| **F3** | 5/8 gói `internal/app/*` là dead code (`non_test_imports = 0`), bảng `tasks` lệch `task_queue` (`RAW` kẹt vĩnh viễn) | Xóa sạch 5 gói chưa nối dây (`internal/app/{architect,auditor,hardgate,muscle,scheduler}` — kiểm chứng 0 caller ngoài chính nó). Thêm helper `syncTaskStageToV2(ctx, taskKey, stage)` trong `internal/webui/live_bridge.go` gọi mỗi khi `QueueStore.UpdateStage` thay đổi stage để bảng `tasks` luôn khớp `task_queue` 1:1. | Xóa 5 thư mục dead-code `internal/app/*`; cập nhật `internal/webui/live_bridge.go`, `internal/webui/server.go` |
| **F4** | `brd_synthesizer.go` dùng regex `numberedSectionRE` cắt tiêu đề Markdown (`User Story / Business Objective`, `Acceptance Criteria`) giả danh AI tách Task | Xóa hoàn toàn regex cắt tiêu đề giả AI. Thay `handleAutoProposeStoryTasks` & `story.brd_review` bằng cuộc gọi LLM thật qua `runner.DefaultRegistry` (dùng runner + model cấu hình trong `CLISettings` trên máy: `agentapi`/`claude`/`gemini`), parse JSON task thật có `title`, `brd_description`, `linked_fr_ids`, `execution_mode`, ghi thật vào `model_calls`. Nếu runner lỗi/hết quota trả HTTP `502` rõ nguyên nhân — **tuyệt đối không fallback regex tạo task rác**. | `internal/adapters/api/brd_synthesizer.go`, `internal/adapters/api/handlers_story_exec.go` |
| **F5** | `internal/webui/server.go:1439` nuốt kết quả `s.Gatekeeper.RunGovernanceLinter` bằng `_, _, _ =` nên `/agent` không hề chặn hay báo lỗi | Bắt trọn `(lintOK, lintOut, lintErr)` từ `s.Gatekeeper.RunGovernanceLinter(ctx, isoMeta.ArtifactDir, "S3", suffix)`: ghi verdict thật (`PASS` hoặc `BLOCK/WARN` kèm 12 dòng đầu output) vào `taskLogs`, `05_progress.md`, và `AutopilotRound.GateVerdict` (không hardcode `"PASS"`). | `internal/webui/server.go` |

---

## 2. Kiến Trúc Thanh Điều Hướng & 7 Tab Settings (Sau Khi Thu Gọn)

```text
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│ AO  AI Orchestrator   [ ▶ Autopilot ]  [ ⑂ Wave 0..N ]  [ ✦ Vibe Studio ]  │ SSE ◐ ⚙ Settings │
└─────────────────────────────────────────────────────────────────────────────────────────┘
  ├── ▶ Autopilot      : Sidebar (Task Queue [Tất cả|Chạy|Duyệt|Xong] + tab Stories/BRD)
  │                      + [+ Giao việc mới] + Action Bar + 4-Card HUD + 9-Tab Inspector + Chat
  ├── ⑂ Wave 0..N      : Live Wave Dependency Graph từ dashboard.waves & dashboard.edges
  ├── ✦ Vibe Studio    : 3 cột — Projects & /agent Gates | 17 Steps S0→S6 | 11 Panes A..K + Slot C
  └── ⚙ Settings       : 7 Config Tabs gọn gàng:
                         [Runtime] [CLI & Models] [Telegram] [Trackers] [Lifecycles] [Wave-Extents] [Agents & Cost]
```

---

## 3. Code Demo Cụ Thể (Minh Họa Trực Tiếp Trước Khi Triển Khai)

### Code Demo 1 — Top Navigation chỉ còn đúng 3 màn hình làm Task + 1 nút `Settings` (`web/src/components/AppHeader.tsx`)

```tsx
export type MainScreen = "autopilot" | "wave" | "vibe" | "settings";

const WORK_SCREENS: { id: Exclude<MainScreen, "settings">; label: string; icon: typeof Play }[] = [
  { id: "autopilot", label: "Autopilot", icon: Play },
  { id: "wave", label: "Wave 0..N", icon: Workflow },
  { id: "vibe", label: "Vibe Studio", icon: TerminalSquare },
];

// Bên trong <header>:
<nav aria-label="Task work screens" className="flex items-center gap-1">
  {WORK_SCREENS.map((scr) => {
    const Icon = scr.icon;
    const active = activeScreen === scr.id;
    return (
      <button
        key={scr.id}
        type="button"
        onClick={() => onSelectScreen(scr.id)}
        className={`cms-btn ${active ? "cms-btn-primary" : "cms-btn-secondary"}`}
      >
        <Icon size={15} />
        <span>{scr.label}</span>
      </button>
    );
  })}
</nav>

{/* Góc phải: chỉ giữ SSE status, Light/Dark, và 1 nút Settings gom toàn bộ config */}
<button
  type="button"
  onClick={() => onSelectScreen("settings")}
  className={`cms-btn ${activeScreen === "settings" ? "cms-btn-primary" : "cms-btn-secondary"}`}
>
  <Settings size={15} />
  <span>Settings</span>
</button>
```

### Code Demo 2 — Gom toàn bộ 7 mục Config vào các Tab trong `SettingsView.tsx`

```tsx
export type SettingsTab =
  | "runtime"
  | "cli"
  | "telegram"
  | "trackers"
  | "lifecycles"
  | "extents"
  | "agents";

const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: "runtime", label: "Runtime & Bảo mật" },
  { id: "cli", label: "CLI & Models" },
  { id: "telegram", label: "Telegram Bot" },
  { id: "trackers", label: "Jira / Trackers" },
  { id: "lifecycles", label: "Lifecycles" },
  { id: "extents", label: "Wave-Extents" },
  { id: "agents", label: "Agents & Cost" },
];
// Mỗi tab render đúng component chuyên trách:
// lifecycles -> <WorkflowsView ... />
// extents    -> <ExtentsView ... />
// agents     -> <AgentsView ... />
```

### Code Demo 3 — Gọi LLM thật qua `runner.DefaultRegistry` thay regex giả danh AI (`internal/adapters/api/brd_synthesizer.go`)

```go
func (rt *Router) proposeDraftTasksViaLLM(ctx context.Context, st domain.Story, existing []domain.TaskItem) ([]domain.TaskItem, error) {
	body := strings.TrimSpace(effectiveStoryBRD(st))
	if body == "" {
		return nil, fmt.Errorf("story %s chưa có nội dung BRD", st.ExternalKey)
	}
	runnerName, modelName := rt.resolveActiveRunnerAndModel()
	llmRunner, err := runner.DefaultRegistry.Resolve(config.AgentConfig{
		Runner: runnerName,
		Model:  modelName,
	})
	if err != nil {
		return nil, fmt.Errorf("không tìm thấy LLM runner %q: %w", runnerName, err)
	}
	callCtx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()

	stream, err := llmRunner.Complete(callCtx, runner.CompletionRequest{
		Model:        modelName,
		SystemPrompt: storyTaskBreakdownSystemPrompt,
		Messages:     []runner.ConvMessage{{Role: "user", Content: buildStoryTaskBreakdownPrompt(st, existing, body)}},
	})
	if err != nil {
		return nil, fmt.Errorf("gọi LLM (%s/%s) thất bại: %w", runnerName, modelName, err)
	}
	raw, streamErr := collectRunnerStream(stream)
	if streamErr != nil || runner.IsLLMErrorText(raw) {
		return nil, fmt.Errorf("LLM (%s/%s) trả lỗi — không tự bịa task bằng regex: %v %s", runnerName, modelName, streamErr, truncateRunes(raw, 220))
	}
	return parseLLMProposedTasksJSON(raw, st, existing)
}
```

### Code Demo 4 — Không nuốt lỗi `/agent` Gatekeeper & đồng bộ 2 chiều `task_queue` ↔ `tasks` (`internal/webui/server.go:1435-1460` & `live_bridge.go`)

```go
// Trong internal/webui/server.go (thay cho _, _, _ = s.Gatekeeper.RunGovernanceLinter(...)):
gateVerdict := "PASS"
blockingCount := 0
if s.Gatekeeper != nil {
	lintOK, lintOut, lintErr := s.Gatekeeper.RunGovernanceLinter(ctx, isoMeta.ArtifactDir, "S3", suffix)
	if !lintOK || lintErr != nil {
		gateVerdict = "WARN"
		blockingCount = 1
		detail := strings.TrimSpace(lintOut)
		if lintErr != nil {
			detail = fmt.Sprintf("%v | %s", lintErr, detail)
		}
		s.appendTaskLog(qt.ExternalID, fmt.Sprintf("[🛡️ /agent Governance Linter WARN] %s", truncateForLog(detail, 320)))
		_, _ = s.Gatekeeper.AppendImmutableProgressLog(isoMeta.ArtifactDir, suffix, cliCfg.PlannerModel,
			fmt.Sprintf("GATE_WARN S3 (%s): /agent verify_governance phát hiện thiếu sót: %s", qt.ExternalID, truncateForLog(detail, 240)))
	} else {
		_, _ = s.Gatekeeper.AppendImmutableProgressLog(isoMeta.ArtifactDir, suffix, cliCfg.PlannerModel,
			fmt.Sprintf("GATE_PASS S1/S2/DG0/S3 (%s): /agent verify_governance PASSED -> Dừng chờ User APPROVE", qt.ExternalID))
	}
}
s.syncStageToV2Tasks(ctx, qt.ExternalID, queue.StageNeedsYou)
```

---

## 4. Chiến Lược Kiểm Thử & Nghiệm Thu Thật (Không `/tmp` Fallback)

1. **Zero Dead-Code Audit:** Chạy script kiểm tra `non_test_imports > 0` cho 100% gói `internal/app/*` (kỳ vọng 0 gói dead code).
2. **Backend Unit + Race Tests:** `go vet ./...` và `go test -race ./...` (gồm test xác nhận `proposeDraftTasksViaLLM` từ chối fallback regex khi LLM lỗi → trả HTTP `502`, test đồng bộ `task_queue` → `tasks.stage`, test `RunGovernanceLinter` ghi log thật).
3. **Frontend Typecheck + Vitest + Typography Audit:** `npm run typecheck && npm test && npm run build`; grep xác nhận `0` `text-[...]` và `0` `font-mono` trên `.tsx`; xác nhận Top Nav chỉ có `Autopilot`, `Wave 0..N`, `Vibe Studio` và 7 tab trong `Settings`.
4. **Live Browser Verification (KHÔNG rơi vào `/tmp` fallback):** Kiểm tra trực tiếp trên browser thật cả 3 màn hình `Autopilot`, `Wave 0..N`, `Vibe Studio` (hiện đủ 17 Steps & Panes `A..K`) + 7 tab `Settings`, cùng 1 cuộc gọi kiểm chứng đường gọi LLM & `/agent` Gatekeeper thật.

---

## 5. S5 Self-Healing Addendum (Phát Hiện Thực Tế Từ Kiểm Thử Trình Duyệt Ngoài `/tmp`)

- **SH-1 (Tách S1 Intake nhanh khỏi LLM đồng bộ trên `POST /api/tasks`):**
  - `internal/webui/task_inspector.go` tách `generateDeepTaskArtifactsWithLLMOption(..., allowLLM bool)` (`generateDeepTaskArtifacts` mặc định `allowLLM = true` cho `plan`/`autopilot`).
  - `internal/webui/server.go:handleCreateTask` gọi `allowLLM = false` để tạo isolation dir + S1 docs (<200ms), không làm treo modal tạo Task; bổ sung `Async bool` cho `POST /api/tasks/action` để chạy thực thi bất đồng bộ kèm live SSE.
- **SH-2 (Chuẩn hóa JSON slice không-null & ErrorBoundary chống màn hình trắng):**
  - `internal/webui/server.go:normalizeDashboardResponseSlices` đảm bảo mọi slice trong `DashboardResponse` (kể cả `Waves[i].Nodes`, `AutopilotStages[i].Cards`, `AutopilotCycles[i].Rows`, `ActiveStepReports`, `ActiveSubTasks[i].DependsOn`, `AgentPanes[i].Lines`) luôn serialize thành `[]` thay vì `null`.
  - Frontend guard `(arr ?? []).map(...)` trên `AutopilotPipelineSection`, `WaveGraphScreen`, `VibeStudioScreen`, `SettingsView`, `StoryWorkspace` và bọc `<App />` bằng `ErrorBoundary.tsx`.
