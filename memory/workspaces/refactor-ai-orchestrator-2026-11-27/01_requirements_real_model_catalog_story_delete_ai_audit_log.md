---
tier: T2
suffix: real_model_catalog_story_delete_ai_audit_log
workspace: refactor-ai-orchestrator-2026-11-27
status: S1_INTAKE
---

# 01 · Requirements — Truyền Đúng Model ID Antigravity + Danh Mục Model Thật + Xóa Story + Nhật Ký & Tóm Tắt Phiên Gọi AI Minh Bạch

## 1. Yêu cầu trực tiếp của Anh (2026-11-30)
1. **Kiểm chứng & sửa triệt để để mọi Action gọi ĐÚNG model AI đã cấu hình:**
   - Sửa `internal/runner/antigravity_agentapi_hidden.go:214-230` (hiện đang vứt bỏ model ID của User và ép cứng `--model=pro|flash|flash_lite`) để truyền **đúng `model_id` thật** cho `agentapi new-conversation --model=<model_id>` (hỗ trợ chuẩn hóa hậu tố `(antigravity)` và alias cũ `gemini-4-argon` -> `gemini-4-argon-high`), đồng thời ghi nhận chính xác `requested_model` & `cli_model_flag` vào trace.
   - Sửa lỗ hổng `synthesizeIsolatedRemediationDiffIfApproved` (`subtask_codegen_muscle.go:356`) không âm thầm bỏ qua gọi MUSCLE LLM ở S4 chỉ vì thiếu file `.audit-remediation-ready` khi User đã duyệt `.user-approved`.
2. **Liệt kê đầy đủ toàn bộ danh sách Model Antigravity đang có:**
   - Cập nhật `DiscoverAvailableModelRunners()` (`internal/runner/antigravity.go`) & thêm endpoint `GET /api/v1/models` (kèm payload trong `GET /api/dashboard` & `GET /api/settings/cli`) trả đầy đủ **27 model Antigravity thật** hiện có trên tài khoản (`claude-opus-5-5-{high,medium,low}`, `claude-sonnet-5-5-{high,medium,low}`, `gemini-4-neon-{xhigh,high,medium,low}`, `gemini-4-hydrogen-{xhigh,high,medium,low}`, `gemini-4-argon-{high,medium,low}`, `gemini-4-carbon-{high,medium,low}`, `gemini-3.8-flash-{high,medium,low}`, `gemini-pro-orchestrator{,-argon,-neon}`, `gpt-oss-120b-medium`) kèm 3 tier alias (`pro`, `flash`, `flash_lite`), model của `claude` CLI và `gemini` CLI, cộng thêm cho phép nhập/mở rộng qua `ORCH_ANTIGRAVITY_MODELS` hoặc tùy chọn custom.
   - Nâng cấp `Settings -> CLI & Models` (`SettingsIntegrations.tsx`) và modal `+ Giao việc mới` (`DispatchTaskModal.tsx`) dùng dropdown chọn trực tiếp từ danh mục model thật (hiển thị tên rõ ràng + model ID), không còn ô gõ tay mù mờ.
3. **Thêm chức năng Xóa Story (`DELETE /api/v1/stories/{id}` + nút Xóa trên UI):**
   - Backend: `story.Service.DeleteStory(ctx, storyID)` xóa nguyên tử trong 1 transaction `BEGIN IMMEDIATE` (xóa `story_revisions`, `step_runs` của Story, `model_calls` của Story, xóa/gỡ `sub_tasks` & `tasks` thuộc Story kèm dọn `task_queue` qua `execBridge.DeleteSingleTask`, xóa `stories` row), phát SSE `story.deleted`.
   - Frontend: nút `Xóa Story` trên header `StoryWorkspace.tsx` (có xác nhận rõ ràng), cập nhật danh sách Stories & Task Queue tức thì.
4. **Thêm Log đã gọi AI nào & Tóm tắt nội dung phiên gọi (AI Audit Trail — chống báo cáo láo):**
   - Hợp nhất ghi sổ gọi AI: MỌI cuộc gọi AI từ **cả** `webui.Server` (`runTracedAntigravityComplete` — Plan, SubTask, Muscle S4, QA S5, Co-Architect Chat) **lẫn** `api.Router` (`invokeStoryLLM` — Story Systematize, Story Break Tasks) đều ghi đầy đủ vào SQLite `model_calls` (kèm `role`, `runner`, `model`, `session_id`, `duration_ms`, `input_tokens`, `output_tokens`, `cost_usd`, `status`, `prompt_sha`, **`prompt_summary`**, **`response_preview`** — trích tóm tắt thực tế nội dung đã gửi & đã nhận, mask secret).
   - Mở rộng `GET /api/v1/model-calls` (lọc theo `entity_type`, `entity_id`, `task_key`, `limit`), gắn `model_calls` vào cả `StoryDetailDTO` (`GET /api/v1/stories/{id}`) và `TaskDetailDTO` / `DashboardResponse`, hiển thị bảng **Nhật ký Gọi AI & Tóm tắt Phiên** (bấm mở xem chi tiết Prompt gửi đi + Tóm tắt/Output thật trả về + Session ID + Model ID thật đã gửi cho CLI) ngay trên:
     1. Màn hình **Autopilot** (tab `TRACE` + panel trực quan dưới Story & Task),
     2. Tab **Settings -> Agents & Cost** (nhật ký tổng hợp toàn hệ thống).

## 2. Ràng buộc Kỹ thuật (Technical Constraints từ `GEMINI.md` & `lessons/INDEX.md`)
- **`L125` (Anti-Mockup & Real Execution):** Tuyệt đối không sinh dòng log gọi AI giả; nếu một hành động không gọi LLM (như 0-token `/brd_review`), bảng phải hiện trung thực `0 phiên gọi AI`. Không probe RPC nội bộ chưa công bố của Antigravity — chỉ dùng CLI `agentapi` hợp lệ & danh mục model đã xác minh.
- **`L076` / `L077`:** Không giữ mutex khi gọi CLI/I/O; mở khóa trước khi publish SSE.
- **`L082` / Rule #20:** Mask toàn bộ secret/token trong `prompt_summary` và `response_preview` trước khi lưu SQLite/JSON.
- **Rule #12 / #15:** Mọi file mới/sửa `<= 400 LOC`, 0 `*Fn` mock fields, không `git push`, single sans font & 5-step typography scale.

## 3. Tiêu chí Nghiệm thu (Definition of Done)
1. `antigravity_agentapi_hidden.go` truyền chính xác `--model=<model_id>` khi cấu hình bất kỳ model Antigravity nào (có unit test kiểm chứng cờ `--model=claude-opus-5-5-high`, `--model=gemini-4-neon-xhigh`, `--model=gemini-4-argon-high`, `--model=flash`).
2. `GET /api/v1/models` & UI `Settings -> CLI & Models` liệt kê đầy đủ 27 model Antigravity thật + Claude/Gemini CLI models, cho chọn trực tiếp và lưu vào `cli_settings.json`.
3. `DELETE /api/v1/stories/{id}` hoạt động đầy đủ end-to-end (xóa sạch DB + đồng bộ `task_queue` + SSE + nút UI).
4. Bảng **Nhật ký Gọi AI & Tóm tắt Phiên** hiển thị dữ liệu thật từ SQLite `model_calls` + `llm_call_ledger.json` trên cả Story, Task (Autopilot), và `Settings -> Agents & Cost`, thấy rõ: thời gian, bước/action, vai trò, runner, **model ID thật**, trạng thái (`REAL_LLM_OK`/`LLM_ERROR`), thời lượng, session ID và **tóm tắt nội dung phiên gọi** (prompt + phản hồi thật).
5. `go vet ./...`, `go test -race ./...`, `npm run typecheck && npm test && npm run build`, `daemon --once`, live browser verification ngoài `/tmp`, `DG3 PASS`, `verify_governance.py PASSED 🟢`.
