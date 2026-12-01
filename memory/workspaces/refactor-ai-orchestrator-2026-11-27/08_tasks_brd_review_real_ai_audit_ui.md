---
tier: T2
suffix: brd_review_real_ai_audit_ui
workspace: refactor-ai-orchestrator-2026-11-27
status: S5_AUDIT
---

# 08 · Tasks — `brd_review_real_ai_audit_ui`

- [x] **T1 — Hợp nhất luồng `POST /api/v1/stories/{id}/brd-review` chạy ĐỦ B1 Lint 0-token + B2/B3 AI Review & Systematize thật (`internal/adapters/api/`)**
  - *Context:* `internal/adapters/api/handlers_brd_jira.go:113-148`, `internal/adapters/api/handlers_story_exec.go:145-171`, `internal/adapters/api/brd_synthesizer.go:29-34, 155-202`, `internal/adapters/api/read_queries.go:40-90`, `internal/adapters/api/handlers_stories.go:110-127`.
  - *Mô tả:* Định nghĩa `StoryAIReviewReport` (`verdict`, `summary`, `runner`, `model`, `duration_ms`, `reviewed_at`, `findings[]` với `severity`, `category`, `section`, `issue`, `recommendation`), nâng cấp `storySystematizeSystemPrompt` & `reviewAndSystematizeStoryViaLLM` sinh đầy đủ cả `ai_review` lẫn `FRs/NFRs/ACs/OpenQuestions/Excluded/SystematizedBRDMD`, lưu file `.orchestrator/stories/<suffix>/ai_review_<suffix>.json` (atomic + mask secret), ghi đầy đủ `model_calls` (`step_id='story.brd_review'`, `entity_key`, `runner`, `model`, `prompt_summary`, `response_preview`), ghi `step_runs` cho cả `story.brd_lint` và `story.brd_review`, nạp `latest_ai_review` trong `GET /api/v1/stories/{id}`. Gom chung helper `runFullStoryBRDReview(ctx, st)` cho cả `POST /api/v1/stories/{id}/brd-review` lẫn `POST /api/v1/stories/{id}/steps/story.brd_review/run`.
  - *DoD:* `go test -race ./internal/adapters/api/...` PASS (xác nhận `POST /api/v1/stories/{id}/brd-review` gọi thật LLM, lưu `ai_review_<suffix>.json`, cập nhật `systematized_brd_md` + `FRs/ACs`, ghi bản ghi vào SQLite `model_calls`, và trả HTTP 502 nếu LLM lỗi).

- [x] **T2 — Nâng cấp UI hiển thị rõ ràng Kết quả AI BRD Review + Model AI đã dùng + Systematized FR/NFR/AC & Log AI ngay trên Story (`web/src/`)**
  - *Context:* `web/src/api/types.ts`, `web/src/api/client.ts`, `web/src/components/StoryLintPanel.tsx`, `web/src/components/StoryAIReviewPanel.tsx` (mới, `<= 220 LOC`), `web/src/components/StoryWorkspace.tsx`, `web/src/App.test.tsx`.
  - *Mô tả:* Tạo `StoryAIReviewPanel.tsx` hiển thị rõ: **Model AI & Runner vừa review** (ví dụ `antigravity / gemini-4-argon-high`, thời lượng `ms`, Verdict AI), **Tóm tắt nhận xét tổng thể của AI**, **Bảng chi tiết các chỗ AI review** (`Mức độ`, `Hạng mục`, `Vị trí/Phần BRD`, `Vấn đề AI phát hiện`, `Đề xuất sửa`), và **Khối FR / NFR / AC / Open Questions AI đã hệ thống hóa**; đặt ngay dưới header Story cùng `StoryLintPanel` (ghi rõ nhãn `B1 · BRD Lint 0-token`) và `AICallLogPanel` (ghi rõ log & tóm tắt phiên gọi AI); thêm trạng thái loading rõ ràng `"Đang chạy AI /brd_review..."` khi bấm nút.
  - *DoD:* `npm run typecheck && npm test && npm run build`, mọi file `<= 400 LOC`, single sans font, kiểm thử live browser thật gọi `agentapi` trên `/brd_review` (`POST /api/v1/stories/1/brd-review`), `DG3 PASS`, `verify_governance.py PASSED 🟢`.

- [x] **T3 — Audit & Gắn gọi AI Model thật cho TOÀN BỘ các Action còn thiếu (`internal/webui/`)**
  - *Context:* `internal/webui/server.go:1392-1422, 2005-2025, 2403-2440`, `internal/webui/subtask_edit_service.go:282-310`, `internal/webui/task_llm_bridge.go:215-225`.
  - *Mô tả:* (a) `POST /api/agents/message` (Vibe Studio Slot A, B, D..K ngoài Slot C shell preset): gọi thật `runTracedAntigravityComplete` theo đúng model vai trò của Slot (A→`planner_model`, B/D/E→`coder_high_model`, K→`qa_auditor_model`, S→`security_model`, hoặc `req.Model`) khi không chạy `.test`, ghi đầy đủ vào SQLite `model_calls`; (b) `case "qa"`: luôn gọi `invokeQAAuditorLLM` (cả khi `blocking > 0`) và bổ sung `invokeSecurityAuditorLLM` dùng `cliCfg.SecurityModel` (ghi log `S5_SECURITY_AUDIT`, role `SECURITY` vào SQLite `model_calls`), gắn cả 2 đánh giá vào `audit_report_*.md`; (c) `case "replan_s3"`: gọi lại `generateDeepTaskArtifacts` (BRAIN LLM thật) trước khi khóa về `NEEDS_YOU`.
  - *DoD:* Mọi action AI (Story `/brd_review`, Story `auto-propose`, Task `plan`/`replan_s3`/`implement`/`qa`/Chat, SubTask `plan`/`implement`/`qa`/`autopilot`, Vibe Studio Agent Slots) đều đi qua LLM thật với đúng Model ID và ghi audit log vào SQLite `model_calls`.

- [x] **T4 — Chuyển Decision Gate Model sang VegaML (`NandhaKishorM/vegaml · vegaml-0.8b · local :8222`) toàn hệ thống**
  - *Context:* `internal/runner/model_policy.go`, `internal/agentgate/kernel_bridge.go:680-728`, `internal/webui/task_inspector.go:355-370`, `internal/webui/server.go`, `internal/webui/subtask_wave_engine.go`, `web/src/components/SettingsCLIForm.tsx`.
  - *Mô tả:* Cập nhật default `LayaGateModel` thành `NandhaKishorM/vegaml (vegaml-0.8b · local :8222)`, `ExtractModelFamily` ánh xạ `vegaml` → `vegaml-local-8222`, `loadCLISettings()` tự nâng cấp giá trị cũ `convaiinnovations/laya (local :8200)` sang `NandhaKishorM/vegaml (vegaml-0.8b · local :8222)`, `kernel_bridge.go` ưu tiên `CheckNeuralEndpointReachable(DefaultVegaHealthURL)` (`:8222`) trước khi fallback `:8200` và cập nhật nhãn UI/log sang VegaML `:8222`.
  - *DoD:* `GET /api/settings/cli` & `GET /api/v1/agents` & `Settings -> CLI & Models` đều hiển thị `NandhaKishorM/vegaml (vegaml-0.8b · local :8222)`, toàn bộ unit tests & live browser verify PASS.
