---
tier: T2
project: ai-orchestrator
repo_path: /Users/trainguyen/Documents/work/ai-orchestrator
suffix: fix_cms_ux_story2_bugs
status: PROPOSE-ONLY (Awaiting User APPROVE)
created_at: 2026-11-28T02:11:00+07:00
---

# 09. Single Optimal Solution & Code Demo — Khôi Phục 100% UX Vận Hành Cũ + Vá Dứt Điểm `story2` & Chuẩn Hóa Typography (`fix_cms_ux_story2_bugs`)

> **Trạng thái:** `PROPOSE-ONLY` — **CHƯA SỬA BẤT KỲ FILE SOURCE CODE NÀO.** Chờ User kiểm duyệt giải pháp & Code Demo bên dưới rồi gửi **`APPROVE`** trước khi triển khai.

---

## 1. Bảng Chẩn Đoán Nguyên Nhân Gốc Đã Xác Minh Trên Dữ Liệu Thật (`F1..F6`)

| Mã | Lỗi thực tế anh gặp | Bằng chứng vật lý (`file:line` & `.orchestrator/queue.db`) |
| :-: | :--- | :--- |
| **F1** | **Phá sạch UX vận hành cũ, mất nút chạy Task & Progress Realtime** | `d072799:internal/webui/static/index.html` có đủ Autopilot/Plan/Approve S3/Implement/QA/Stop/Delete, Global Running Banner + 4-card Live Execution HUD (`LiveStepProgress` % + `LiveExecution`), 9-tab Step Report Inspector (`TRACE/S1/S2/DG0/S3/SUBTASKS/S4/S5/STUDIO`), Co-Architect Chat (`/api/tasks/chat`), CLI/Telegram/Tracker settings, Panes A..K. Toàn bộ backend API này vẫn sống tại `internal/webui/server.go:751-772`, nhưng `web/src/` chưa nối bất kỳ endpoint nào trong số đó. |
| **F2** | **Trên `story2`, bấm `Re-run` nút nào trong 8 bước cũng báo lỗi `409` hoặc không chạy** | Live `.orchestrator/queue.db`: `story2` (`id=2`, `raw_brd_md` 9.291 ký tự) có **`0` dòng `step_runs`**, và `execution_jobs` có 1 dòng kẹt vĩnh viễn: `{"id":1,"entity_type":"story","entity_id":2,"step_id":"story.intake","status":"QUEUED"}`. Nguyên nhân: (a) `CreateStory` (`internal/app/story/story_repo.go:27-79`) không ghi `step_runs` `DONE` cho `story.intake`; (b) `handleReRunSingleStep` (`internal/adapters/api/handlers_workflows.go:192-215`) đòi bước liền trước `DONE` + `artifact_path != ""` nên 7/8 nút (`#2..#8`) nổ `409 Conflict`, còn `#1` chỉ đẩy vào `execution_jobs` mà không có worker nào gọi `ClaimNextJob`. |
| **F3** | **Bấm `Chạy /brd_review` xong ẩn sạch lỗi chi tiết, chưa tự động break Draft Tasks** | `.orchestrator/stories/story1/lint_story1.json` chứa đủ **4 findings chi tiết** (`B-BRD-01`, `B-BRD-04`, `B-BRD-06`, `B-BRD-12` kèm `severity`, `quote`, `why`, `ref`), nhưng `brdreview.LintResult` (`internal/adapters/brdreview/bridge.go:57-62`) không parse mảng `findings` và `StoryWorkspace.tsx` không tải lại `lint_*.json` sau reload. Nút `Đề xuất Draft Task` (`StoryTasksSection.tsx`) là form gõ tay, chưa đọc BRD để AI/parser tự sinh Draft Tasks khóa `DRAFT_PROPOSED`. |
| **F4** | **Split-Brain 2 bảng `tasks` (mới) vs `task_queue` (cũ) khiến Task tạo từ Story không chạy được** | `.orchestrator/queue.db`: bảng `tasks` có 2 dòng (`TASK-1`, `TASK-LIVE-AUDIT-8090`), bảng `task_queue` có **`0` rows**. `ProposeTasksForStory` / `CreateManualTaskForStory` (`internal/app/story/task_repo.go:79`) chỉ ghi vào bảng `tasks`, trong khi `findQueuedTask` & `handleTaskAction` (`internal/webui/server.go:1120-1129`) lại đọc `QueueStore.ListAll` từ `task_queue` → gọi chạy sẽ báo `"no tasks in queue"`. |
| **F5** | **11 cỡ chữ loạn xạ & trộn lẫn `font-mono` trên nút/nhãn thường** | `web/src/` dùng lẫn lộn `11px`, `11.5px`, `12px`, `12.5px`, `13px`, `13.5px`, `14px`, `14.5px`, `16px`, `18px`, `24px`, và gắn `font-mono` lên button, badge, nhãn bảng chung dòng với `Inter`. |
| **F6** | **Mất luồng Progress Realtime SSE khi chạy Task** | `internal/webui/server.go:2447` đẩy `broadcast(...)` ra `/api/stream` (cũ) còn `web/src/hooks/useSSEStream.ts` nghe `/api/v1/stream` (`SSEBroker`), chưa có cầu nối đồng bộ `LiveStepProgress` & `ActiveTaskLogs` từ `webui.Server` sang `SSEBroker`! |

---

## 2. Phương Án Tối Ưu Duy Nhất (Ánh Xạ 1-1 `F1..F6`, Bảo Toàn Kiến Trúc Hexagonal + CQRS)

Không quay lui về dark-mode monolith cũ và không viết lại engine lần hai. Giữ nguyên nền **Hexagonal + CQRS + Light-First Bright CMS**, thực hiện **4 trụ cột vá tận gốc**:

### Trụ cột 1 — Story Execution Engine Thực Thi Thật Cho Từng Bước (Vá `F2` + `F3`)
1. **`CreateStory` (`internal/app/story/story_repo.go`) + Auto-Backfill cho `story1`/`story2`:** Ngay khi tạo Story, ghi luôn file `brd_source_<key>.md` và bản ghi `step_runs` `DONE` cho `story.intake` (và tự khởi tạo `story.intake = DONE` nếu chưa có khi chạy step tiếp theo trên Story đã tồn tại như `story2`).
2. **Đọc đầy đủ `Findings` từ `lint_<suffix>.json` (`internal/adapters/brdreview/bridge.go` & `read_queries.go`):** Thêm struct `LintFinding` vào `LintResult` và tự load `latest_lint` trong `GET /api/v1/stories/{id}` để UI luôn hiển thị bảng chi tiết từng lỗi (`S0/S1/S2/S3`, `quote`, `why`, `ref`) kể cả sau khi F5.
3. **Thực thi trực tiếp 8 bước Story trong `internal/adapters/api/handlers_story_exec.go` (`POST /api/v1/workflows/story/{id}/steps/{step_id}/rerun` & `POST /api/v1/stories/{id}/tasks/auto-propose`):**
   - `story.intake`: ghi/cập nhật `brd_source_<key>.md` + `step_runs = DONE`.
   - `story.brd_lint`: gọi `rt.bridge.Lint(...)` → ghi `step_runs = DONE` + trả ngay danh sách `findings`.
   - `story.brd_review`: systematize `raw_brd_md` (trích FR/NFR/AC/OpenQuestions/Excluded + lưu `systematized_brd_md` + `step_runs = DONE`).
   - `story.human_brd_gate`: ghi `approvals` (`APPROVED` bởi user) + `step_runs = DONE` (không báo `409` vô lý!).
   - `story.break_tasks` & `POST /api/v1/stories/{id}/tasks/auto-propose`: đọc `raw_brd_md`/`systematized_brd_md` (phân rã mục BRD thành các Draft Tasks có `external_id`, `title`, `brd_description`, `linked_fr_ids` — dùng LLM runner nếu sẵn sàng hoặc deterministic section splitter nếu offline), lưu **khóa cứng `DRAFT_PROPOSED`** (không bao giờ auto-approve!) + `step_runs = DONE`.
   - `story.task_approval_gate` / `story.dispatch_tasks` / `story.rollup_verify`: kiểm tra điều kiện thật (có Task đã `APPROVED` chưa), đồng bộ Task đã duyệt sang hàng đợi thực thi, ghi `step_runs = DONE` rõ ràng (nếu thiếu điều kiện thì trả thông báo tiếng Việt dễ hiểu kèm hướng dẫn bấm nút nào kế tiếp).

### Trụ cột 2 — Hợp Nhất Execution Bridge `tasks` ↔ `task_queue` + Live Progress SSE Realtime (Vá `F1` + `F4` + `F6`)
1. **Cầu nối `webui.Server` ↔ `apiv1.Router` trong `internal/adapters/webui/adapter.go`:**
   - Gắn callback `srv.OnLiveProgress` / `srv.OnBroadcast` phát ngay sự kiện `task.progress` (`task_key`, `step_num`, `total_steps`, `percent`, `step_label`, `active`, `can_stop`) và `task.log` ra `apiV1.SSEBroker()` (`/api/v1/stream`).
2. **4 endpoint mới trên `internal/adapters/api/handlers_task_exec.go` (`<= 300 LOC`):**
   - `POST /api/v1/tasks/{id}/run` (`{ action: "autopilot"|"plan"|"approve_and_run"|"implement"|"qa"|"subtask_*", sub_task_id?, runner? }`):
     1. Kiểm tra `task.ApprovalStatus == APPROVED` (khóa cứng `DRAFT_PROPOSED` Guard — nếu chưa duyệt trả `409` nhắc anh bấm `Approve` trước!).
     2. **Tự động đảm bảo Task có mặt trong `QueueStore` (`task_queue`)** (diệt triệt để lỗi `"no tasks in queue"` khi chạy Task tạo từ Story hay Task backfill!).
     3. Kích chạy nền bất đồng bộ trên `srv.RunTaskActionBackground(...)` (trả ngay `202 Accepted` để UI không bị đơ request, tiến độ `%`, bước đang chạy và log đổ realtime từng giây qua `/api/v1/stream`!).
   - `POST /api/v1/tasks/{id}/stop`: gọi `srv.StopTaskExecution(...)`, hủy context đang chạy tức thì, phát `task.progress` (`active: false`).
   - `GET /api/v1/tasks/{id}/live`: trả `LiveStepProgress`, `LiveExecution` (4 thẻ HUD What/Who/Where/How + Per-Repo Progress), `ActiveStepReports` (9 tab `TRACE/S1/S2/DG0/S3/SUBTASKS/S4/S5/STUDIO`), `ActiveTaskLogs`, `ActiveTaskChat`, `ActiveModelCallLedger`, `ActiveIsolation`.
   - `DELETE /api/v1/tasks/{id}`: xóa đồng bộ cả `tasks` lẫn `task_queue` (+ tombstone).

### Trụ cột 3 — Khóa Hệ Chữ Thống Nhất 5 Bậc & 1 Họ Phông Chính (`F5`)
Trong `web/src/styles/cms-tokens.css`:
- **2 họ phông rạch ròi:** `--cms-font-sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;` cho **100% UI** (tiêu đề, nút bấm, badge, bảng, form, sidebar) và `--cms-font-mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;` **CHỈ dùng cho khối code/diff/log/JSON** (`.cms-code-block`).
- **Đúng 5 bậc cỡ chữ chuẩn (`--fs-*`):**
  - `--fs-xs: 12px` (metadata phụ, badge trạng thái)
  - `--fs-sm: 13px` (nút bấm, nhãn form, nội dung phụ, bảng dữ liệu)
  - `--fs-base: 14px` (văn bản chính, input, thẻ nội dung)
  - `--fs-lg: 16px` (tiêu đề section / card)
  - `--fs-xl: 20px` (tiêu đề trang / Story / Task chính)
- Xóa sạch **100%** các cỡ chữ tùy tiện `text-[11px]`, `text-[11.5px]`, `text-[12.5px]`, `text-[13.5px]`, `text-[14.5px]`, `text-2xl` rải rác trong toàn bộ `web/src/`.

### Trụ cột 4 — Khôi Phục 100% UX Vận Hành Cũ Trên Bright CMS (`F1`)

| Tính năng UX cũ (`d072799:static/*`) | Vị trí trên Bright CMS sau khi khôi phục |
| :--- | :--- |
| Global Running Banner + nút `⏹ Dừng Tiến Trình` | `GlobalRunningBanner.tsx` cố định ngay dưới `AppHeader` khi bất kỳ Task nào đang chạy (`%`, tên step, thời gian, nút `⏹ Dừng`). |
| 4-Card Live Execution HUD (What/Who/Where/How + Per-Repo Progress + Progress Bar %) | `TaskLiveHUD.tsx` trên cùng của `TaskDetailPanel.tsx`, cập nhật realtime từ `/api/v1/stream` (`task.progress`) + `GET /api/v1/tasks/{id}/live`. |
| Thanh nút chạy: `▶ Chạy Autopilot`, `📋 Plan (S1–S3)`, `✓ APPROVE S3 & S4–S5`, `🔧 Implement`, `🛡️ QA`, `⏹ Dừng`, `🗑 Xóa` | Gắn ngay trên header của `TaskDetailPanel.tsx` (kèm trạng thái disable khi đang chạy & hiện nút `⏹ Dừng` đỏ nổi bật). |
| 9-Tab Step Report Inspector (`TRACE`, `S1`, `S2`, `DG0`, `S3`, `SUBTASKS`, `S4`, `S5`, `STUDIO`) | `TaskInspectorTabs.tsx` bên dưới Live HUD — xem nguyên văn Markdown/Code Demo/Git Diff/Audit Report/Live Logs/Model Call Trace. |
| Co-Architect Planning Chat (`/api/tasks/chat` đối thoại & sửa thẳng `09_tasks_solution.md`) | Tích hợp trong tab `STUDIO` của `TaskInspectorTabs.tsx` (gồm quick steering prompts, nút Gửi đối thoại & nút Ghi sửa giải pháp S3). |
| Story `/brd_review` findings + `⚡ AI Tự Đề Xuất Draft Tasks` + `✓ Duyệt BRD` | Trên `StoryWorkspace.tsx`: bảng findings chi tiết (`S0..S3`, `quote`, `why`, `ref`), nút sinh Draft Tasks tự động từ BRD (luôn khóa `DRAFT_PROPOSED`), 8 nút bước chạy thật 0 lỗi `409`. |
| CLI/Model Settings, Telegram Settings + Gửi `/task`, Tracker Connections Jira/GitHub/Linear, Vibe Agent Panes A..K | Đầy đủ trong `SettingsView.tsx` (tab `Runtime`, `CLI & Models`, `Telegram`, `Trackers`) và `DeveloperDrawer.tsx` (tab `Slot C Presets`, `Agent Panes A..K`, `Live SSE`). |

---

## 3. Code Demo (Đối Chiếu Trước Khi `APPROVE`)

### Code Demo 1 — Đọc Đầy Đủ `Findings` Trong `internal/adapters/brdreview/bridge.go`
```go
type LintFinding struct {
	ID         string `json:"id"`
	Severity   string `json:"severity"`
	Key        string `json:"key"`
	Ref        string `json:"ref"`
	Quote      string `json:"quote"`
	Why        string `json:"why"`
	RootCause  string `json:"root_cause"`
	Confidence string `json:"confidence"`
}

type LintResult struct {
	Verdict  string         `json:"verdict"`
	Counts   map[string]int `json:"counts"`
	Out      string         `json:"out"`
	Findings []LintFinding  `json:"findings"`
	Raw      map[string]any `json:"raw,omitempty"`
}

// Sau khi lint.py thoát 0, đọc trực tiếp file res.Out (lint_<suffix>.json) nạp res.Findings.
func hydrateLintFindings(res *LintResult) {
	if res == nil || strings.TrimSpace(res.Out) == "" {
		return
	}
	data, err := os.ReadFile(res.Out)
	if err != nil {
		return
	}
	var report struct {
		Findings []LintFinding `json:"findings"`
	}
	if json.Unmarshal(data, &report) == nil && report.Findings != nil {
		res.Findings = report.Findings
	}
}
```

### Code Demo 2 — Thực Thi Trực Tiếp Bước Story & Auto-Sync `tasks` ↔ `task_queue` + Live Progress SSE
```go
// File: internal/adapters/api/handlers_task_exec.go
// POST /api/v1/tasks/{id}/run — tự đồng bộ tasks -> task_queue, chạy bất đồng bộ & phát task.progress qua /api/v1/stream
func (rt *Router) handleRunTask(w http.ResponseWriter, r *http.Request) {
	id, err := parsePathInt64(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", err.Error())
		return
	}
	detail, err := rt.readModel.GetTaskDetail(r.Context(), id)
	if err != nil {
		mapStoreError(w, err)
		return
	}
	if detail.Task.ApprovalStatus != domain.ApprovalApproved {
		writeError(w, http.StatusConflict, "not_approved", "Task đang ở trạng thái DRAFT_PROPOSED — hãy bấm Approve trước khi chạy.")
		return
	}
	// Đồng bộ idempotent sang task_queue để legacy execution engine tìm thấy (vá F4)
	if err := rt.runnerBridge.EnsureQueuedTask(r.Context(), detail.Task); err != nil {
		writeError(w, http.StatusInternalServerError, "sync_queue_failed", err.Error())
		return
	}
	// Kích chạy nền với context tách khỏi HTTP request (L023); mọi cập nhật LiveStepProgress đẩy thẳng vào rt.sse
	rt.runnerBridge.StartTaskActionAsync(detail.Task.ExternalID, req.Action, req.SubTaskID, req.Runner)
	writeJSON(w, http.StatusAccepted, map[string]any{
		"task_id":  detail.Task.ID,
		"task_key": detail.Task.ExternalID,
		"action":   req.Action,
		"status":   "RUNNING",
	})
}
```

### Code Demo 3 — Hệ Chữ Chuẩn 5 Bậc Duy Nhất Trong `web/src/styles/cms-tokens.css`
```css
:root {
  --cms-font-sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --cms-font-mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;

  /* Strict 5-step typographic scale (zero arbitrary font sizes in TSX) */
  --fs-xs: 12px;   /* badges, secondary metadata */
  --fs-sm: 13px;   /* buttons, form labels, tables */
  --fs-base: 14px; /* body copy, inputs, cards */
  --fs-lg: 16px;   /* section headings */
  --fs-xl: 20px;   /* page / Story / Task title */
}

.cms-title-xl { font-size: var(--fs-xl); font-weight: 700; line-height: 1.3; }
.cms-title-lg { font-size: var(--fs-lg); font-weight: 600; line-height: 1.35; }
.cms-body     { font-size: var(--fs-base); line-height: 1.5; }
.cms-label    { font-size: var(--fs-sm); font-weight: 600; line-height: 1.4; }
.cms-meta     { font-size: var(--fs-xs); line-height: 1.4; color: var(--cms-text-muted); }
```
