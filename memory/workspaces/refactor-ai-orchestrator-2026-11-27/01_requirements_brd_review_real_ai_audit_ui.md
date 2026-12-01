---
tier: T2
suffix: brd_review_real_ai_audit_ui
workspace: refactor-ai-orchestrator-2026-11-27
status: S1_INTAKE
---

# 01 · Requirements — `brd_review_real_ai_audit_ui`

## 1. Yêu cầu trực tiếp từ User
> *"tao bấm chạy /brd_review, kết quả của tao đâu. chạy cái model ai nào, review chỗ nào, log dung AI đâu"*

## 2. Triệu chứng & Bằng chứng thực tế (S2 Investigated)
- **Live SQLite (`ai-orchestrator/.orchestrator/queue.db`, read-only lúc 17:32):**
  - `story2` (`test2`) có `raw_brd_md` = 9,291 bytes, `systematized_brd_md` = **0 bytes**.
  - `step_runs` chỉ có `story.brd_lint` (`lint_story2.json`), **0** bản ghi `story.brd_review`.
  - `model_calls` = **0 dòng** (hoàn toàn không gọi AI).
- **Root Cause (file:line):**
  1. `web/src/components/StoryWorkspace.tsx:112-124` + `web/src/api/client.ts:157-162`: Nút `Chạy /brd_review` gọi `POST /api/v1/stories/{id}/brd-review`.
  2. `internal/adapters/api/handlers_brd_jira.go:115-148`: `handleStoryBRDReview` **CHỈ gọi `rt.executeStoryLint` (Python `lint.py` 0-token)**, hoàn toàn KHÔNG gọi `rt.systematizeStoryViaLLM` (trong khi logic gọi LLM thật lại nằm tách riêng ở `handlers_story_exec.go:145-171`).
  3. `internal/adapters/api/brd_synthesizer.go:29-33, 155-202`: `storySystematizeSystemPrompt` và `systematizeStoryViaLLM` chưa sinh cấu trúc **AI Review Findings** (`verdict`, `summary`, `findings[]` với `severity`, `category`, `location`, `issue`, `recommendation`) và chưa lưu báo cáo AI review ra đĩa (`ai_review_<suffix>.json`) để nạp lại trong `GET /api/v1/stories/{id}`.
  4. `web/src/components/StoryLintPanel.tsx` & `StoryWorkspace.tsx`: Chưa hiển thị rõ báo cáo **AI BRD Review** (Model AI nào đã chạy, thời lượng, tóm tắt review, danh sách nhận xét lỗ hổng nghiệp vụ/kỹ thuật của AI, bảng FR/NFR/AC/Open Questions đã trích xuất) và chưa báo tiến trình đang gọi AI khi bấm `Chạy /brd_review`.

## 3. Ràng buộc Kỹ thuật (Technical Constraints từ Lessons)
- **Zero Mockup / Zero Fallback giả (`L059`, `L060`, `L068`):** `POST /api/v1/stories/{id}/brd-review` BẮT BUỘC gọi thật LLM qua `runnerName`/`modelName` đọc từ `.orchestrator/cli_settings.json` (`ResolveAgentAPIModelArg`); nếu LLM lỗi trả HTTP `502` + ghi `LLM_ERROR` vào SQLite `model_calls`, tuyệt đối không bịa kết quả review.
- **Minh bạch tuyệt đối (`L039`, `L070`):** Ghi đầy đủ bản ghi vào SQLite `model_calls` (`entity_type='story'`, `entity_id`, `entity_key`, `step_id='story.brd_review'`, `runner`, `model`, `prompt_summary`, `response_preview`, `duration_ms`, `status`), mask secret qua `scout.RedactAuditText` (`LS-GLOBAL-038`), và trả kèm `ai_review` + `model_calls` trong `GET /api/v1/stories/{id}`.
- **Tương thích test & phân tách trách nhiệm (`L058`):** Mọi file mới/sửa `<= 400 LOC`, single sans font, không phá `api_stories_tasks_test.go` (hỗ trợ chế độ chạy đầy đủ Lint + AI Review mặc định; test cũ có thể dùng stub runner hoặc cờ `lint_only: true` nếu chỉ kiểm thử Python linter).
- **Propose-Only (`L055`):** Chờ User `APPROVE` trước khi sửa source code.
