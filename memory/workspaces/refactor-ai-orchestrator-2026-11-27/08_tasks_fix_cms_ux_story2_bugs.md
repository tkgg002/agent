# 08. Tasks Breakdown — `fix_cms_ux_story2_bugs` (Propose-Only Chờ User `APPROVE`)

## Trạng thái: `PROPOSE-ONLY` (Chờ `APPROVE` sau khi trình `09_tasks_solution_fix_cms_ux_story2_bugs.md`)

- **T1 — Vá Backend Story Lifecycle & `/brd_review` Findings + AI Auto-Break Draft Tasks:**
  - `internal/adapters/brdreview/bridge.go`: mở rộng `LintResult` đọc đầy đủ `findings` từ file `lint_<suffix>.json` (`LintFinding{ID, Severity, Key, Ref, Quote, Why, RootCause, Confidence}`).
  - `internal/app/story/story_repo.go`: `CreateStory` ghi đồng thời `step_runs` `DONE` cho `story.intake` (kèm artifact path `brd_source_<key>.md`).
  - `internal/adapters/api/handlers_brd_jira.go` & `handlers_story_exec.go` (mới, `<= 350 LOC`):
    - `GET /api/v1/stories/{id}` trả kèm `latest_lint` (đọc từ `lint_<suffix>.json` nếu tồn tại để F5 không mất kết quả `/brd_review`).
    - `POST /api/v1/stories/{id}/steps/{step_id}/run` (và nối vào `/api/v1/workflows/story/{id}/steps/{step_id}/rerun`): thực thi **trực tiếp từng bước Story** (không bỏ rơi vào `execution_jobs` rỗng!): `story.intake` (ghi BRD artifact `DONE`), `story.brd_lint` (chạy `lint.py` trả findings), `story.brd_review` (systematize BRD + trích FR/NFR/AC), `story.human_brd_gate` (duyệt BRD), `story.break_tasks` (tự sinh Draft Tasks từ BRD khóa `DRAFT_PROPOSED`), `story.task_approval_gate` / `story.dispatch_tasks` / `story.rollup_verify`.
    - `POST /api/v1/stories/{id}/tasks/auto-propose`: sinh Draft Tasks tự động từ BRD (qua LLM runner nếu khả dụng, fallback deterministic parser theo mục BRD khi offline — luôn khóa `DRAFT_PROPOSED`).
- **T2 — Cầu Nối Thực Thi Task + Progress Realtime + Hợp Nhất `tasks` ↔ `task_queue`:**
  - `internal/adapters/api/handlers_task_exec.go` (mới, `<= 350 LOC`) & `internal/adapters/webui/adapter.go`:
    - `POST /api/v1/tasks/{id}/run` (action: `autopilot` | `plan` | `approve_and_run` | `implement` | `qa` | `subtask_*`): tự đồng bộ bản ghi Task `APPROVED` từ bảng `tasks` sang `QueueStore` (`task_queue`) nếu chưa có (diệt lỗi `"no tasks in queue"`), kích chạy nền không block HTTP (`go srv.RunTaskActionAsync(...)`) và gắn hook đẩy `task.progress` (`LiveStepProgress` %, step, message) + `task.log` ra `SSEBroker` (`/api/v1/stream`) theo thời gian thực!
    - `POST /api/v1/tasks/{id}/stop`: gọi `srv.StopTaskExecution(...)` dừng ngay tiến trình đang chạy và phát sự kiện `task.stopped`.
    - `GET /api/v1/tasks/{id}/live`: trả đầy đủ `live_step_progress`, `live_execution` (4 thẻ HUD + Per-Repo Progress), `active_step_reports` (`TRACE`, `S1`, `S2`, `DG0`, `S3`, `SUBTASKS`, `S4`, `S5`, `STUDIO`), `active_task_logs`, `active_task_chat`, `active_isolation`, `active_model_call_ledger`.
    - `DELETE /api/v1/tasks/{id}`: xóa sạch Task (cả bảng `tasks` lẫn `task_queue` + tombstone).
- **T3 — Chuẩn Hóa Hệ Chữ (Typography Scale 5 Bậc, 1 Font Sans) Trên `cms-tokens.css` & Toàn Bộ `web/src/`:**
  - Khóa duy nhất `--cms-font-sans` (`Inter`, system-ui) và `--cms-font-mono` (CHỈ dùng trong `.cms-code-block` / code diff / terminal log).
  - Xóa 100% arbitrary sizes (`text-[11px]`, `text-[11.5px]`, `text-[12.5px]`, `text-[13.5px]`, `text-[14.5px]`), thay bằng 5 lớp chuẩn thống nhất (`--fs-xs: 12px`, `--fs-sm: 13px`, `--fs-base: 14px`, `--fs-lg: 16px`, `--fs-xl: 20px`).
- **T4 — Khôi Phục 100% UX Vận Hành Cũ Trên Bright CMS (`web/src/`):**
  - **Global Running Banner** trên đầu ứng dụng khi có bất kỳ Task nào đang chạy (`%`, step hiện tại, nút **`⏹ Dừng Tiến Trình`**).
  - **Story Workspace (`StoryWorkspace.tsx`):** Hiện bảng chi tiết toàn bộ `findings` của `/brd_review` (`S0/S1/S2/S3`, `quote`, `why`, `ref`), nút **`⚡ AI Tự Đề Xuất Draft Tasks từ BRD`** chạy thật, nút **`✓ Duyệt BRD`** (`story.human_brd_gate`), và mọi nút `Chạy / Re-run` trên 8 bước đều thực thi thật không báo `409` vô lý!
  - **Task Execution Console (`TaskDetailPanel.tsx` + `TaskLiveHUD.tsx` + `TaskInspectorTabs.tsx`):**
    - Thanh hành động chính giống UX cũ: **`▶ Chạy Autopilot`**, **`📋 Plan (S1–S3)`**, **`✓ APPROVE S3 & Chạy S4–S5`**, **`🔧 Implement (S4)`**, **`🛡️ QA (S5)`**, **`⏹ Dừng`**, **`🗑 Xóa Task`**.
    - **4-card Live Execution Progress HUD** (What / Who / Where / How + thanh tiến độ `%` + Per-Repo Progress) cập nhật realtime qua SSE `/api/v1/stream`.
    - **9-Tab Step Report Inspector (`TRACE`, `S1`, `S2`, `DG0`, `S3`, `SUBTASKS`, `S4`, `S5`, `STUDIO`)** + **Co-Architect Planning Chat** (`/api/tasks/chat` đối thoại & sửa giải pháp `09_tasks_solution.md` trực tiếp).
  - **Settings & Integrations (`SettingsView.tsx` + `DeveloperDrawer.tsx`):** Khôi phục đầy đủ cấu hình **CLI/Model theo từng Role** (`/api/settings/cli`), **Telegram Settings + nút Gửi Menu `/task` + Test S3** (`/api/settings/telegram`), **Tracker Connections Jira/Linear/GitHub** (`/api/trackers`), và lưới **Vibe Agent Panes A..K**.
- **T5 — Verify Trên Chính `story2` Thật (Bản Copy Test + Live Browser Click-Through Mọi Nút):**
  - Rebuild `dist/` + `./bin/orchestrator`; bấm kiểm chứng từng nút trên `story2` (tạo, lưu, `/brd_review` hiện đủ 4 findings, bấm `Re-run` từng bước 0 lỗi `409`, bấm `AI Tự Đề Xuất Draft Tasks`, bấm `Approve`, bấm **`▶ Chạy Task`** thấy **Progress % & Logs nhảy realtime**, bấm **`⏹ Dừng`**), chụp ảnh trình duyệt xác minh typography đồng nhất & chạy `DG3` + `verify_governance.py`.
