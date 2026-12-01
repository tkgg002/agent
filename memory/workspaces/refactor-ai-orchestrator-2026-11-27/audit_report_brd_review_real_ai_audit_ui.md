---
tier: T2
suffix: brd_review_real_ai_audit_ui
workspace: refactor-ai-orchestrator-2026-11-27
status: DONE
commits:
  - 7b7251c
  - 07f23cb
dg3_summary: 06_laya_summary_dg3_20261130T193714.json
---

# Audit & Consolidated Report — `brd_review_real_ai_audit_ui`

## 1. Line-by-Line Diff & Architecture Audit (`108eabd..07f23cb`, 33 files, +1136/-572 — `EV-20261130T193533-80cd`)

### 1.1 T1 + T2 — `/brd_review` Real AI Review & Report UI
- `internal/adapters/api/story_ai_review.go` (213 LOC): Tách đơn trách nhiệm cho `StoryAIReviewFinding`, `StoryAIReviewReport`, `storyFullBRDReviewSystemPrompt`, `reviewAndSystematizeStoryViaLLM`, `loadLatestStoryAIReview`, và `runFullStoryBRDReview`. Gọi thật `rt.invokeStoryLLM` (đọc đúng `default_runner` + `planner_model` từ `.orchestrator/cli_settings.json` qua `ResolveAgentAPIModelArg`), mask secret qua `scout.RedactAuditText`, lưu nguyên tử `.orchestrator/stories/<suffix>/ai_review_<suffix>.json`, cập nhật `FRs`/`NFRs`/`ACs`/`OpenQuestions`/`Excluded`/`SystematizedBRDMD` + `State = "BRD_REVIEWED"`, ghi `step_runs` cho cả `story.brd_lint` và `story.brd_review`, và ghi đầy đủ vào SQLite `model_calls`. Nếu LLM lỗi → trả HTTP `502` + ghi `LLM_ERROR`, không fallback giả.
- `internal/adapters/api/handlers_brd_jira.go` (275 LOC) & `handlers_story_exec.go` (305 LOC): Cả `POST /api/v1/stories/{id}/brd-review` lẫn `POST /api/v1/stories/{id}/steps/story.brd_review/run` đều dùng chung `rt.runFullStoryBRDReview(ctx, st)` (chỉ chạy riêng 0-token lint khi request tường minh `"lint_only": true` trong test offline).
- `internal/adapters/api/read_queries.go` & `handlers_stories.go`: Bổ sung `LatestAIReview *StoryAIReviewReport` vào `StoryDetailDTO` (`json:"latest_ai_review,omitempty"`) để hiển thị bền vững sau reload trang.
- `web/src/components/StoryAIReviewPanel.tsx` (189 LOC), `StoryWorkspace.tsx` (392 LOC), `StoryLintPanel.tsx`, `web/src/api/types.ts`, `client.ts` (390 LOC): Single sans font, 0 `font-mono` / `text-[...]`, hiển thị đầy đủ Model AI & Runner đã chạy, thời lượng `ms`, Verdict AI, tóm tắt review, bảng chi tiết nhận xét (`Mức độ`, `Vị trí / Hạng mục`, `Vấn đề AI phát hiện`, `Đề xuất sửa`), khối `FR / NFR / AC / Câu hỏi mở`, nút loading `"Đang gọi AI /brd_review..."`, giữ nguyên `lastAIReview` qua các đợt `onRefresh()`, và đổi nhãn bảng linter thành `B1 · BRD Lint 0-token`.

### 1.2 T3 — Toàn bộ Bảng Kiểm Toán Hành Động AI (Full AI Action Audit Matrix)
| Nhóm / Hành động | Endpoint / Function (`file:line`) | Engine / Model Thực Thi | Ghi SQLite `model_calls` | Biên lai kiểm chứng |
| :--- | :--- | :--- | :---: | :---: |
| Story `Chạy /brd_review` & step `story.brd_review` | `handlers_brd_jira.go:116-176`, `story_ai_review.go:180-213` | B1 `lint.py` (0-token) + B2/B3 Real LLM (`planner_model`) | Có (`entity_type=story`) | `EV-20261130T193609-3ef8` |
| Story `AI Tự Đề Xuất Draft Tasks` (`auto-propose` / `story.break_tasks`) | `handlers_story_exec.go:165-210`, `brd_synthesizer.go:80-145` | Real LLM (`planner_model`) | Có (`entity_type=story`) | `EV-20261130T193609-3ef8` |
| Task `Plan (S1–S3)` & `Re-Plan S3` (`replan_s3`) | `server.go:1405-1465`, `task_llm_bridge.go` | Real LLM BRAIN (`planner_model`) | Có (`entity_type=task`) | `EV-20261130T193609-3ef8` |
| Task Co-Architect Chat (`discuss`, `revise_solution`, `update_subtasks`) | `task_chat.go`, `task_llm_bridge.go` | Real LLM BRAIN (`planner_model`) | Có (`entity_type=task`) | `EV-20261130T193609-3ef8` |
| Task & Sub-Task `Implement (S4)` | `server.go:1720-1810`, `subtask_wave_engine.go:240-275` | Real LLM MUSCLE (`coder_high_model` / `coder_std_model`) | Có (`entity_type=task`) | `EV-20261130T193609-3ef8` |
| Task & Sub-Task `QA & Audit (S5)` & `subtask_autopilot` | `server.go:2008-2016`, `subtask_wave_engine.go:324-335,400-410`, `subtask_edit_service.go:282-358` | Real LLM QA (`qa_auditor_model`, luôn chạy kể cả khi blocking) + Real LLM Security (`security_model`, `S5_SECURITY_AUDIT`) | Có (`S5_QA_AUDIT`, `S5_SECURITY_AUDIT`) | `EV-20261130T193609-3ef8` |
| Sub-Task `subtask_plan` & `subtask_replan_s3` | `subtask_wave_engine.go:178-198` | Real LLM BRAIN (`planner_model`) | Có (`entity_type=task`) | `EV-20261130T193609-3ef8` |
| Vibe Studio Agent Slots (`A/D/G`, `B/E`, `F/H/K`, `I/S`, `J`) | `server.go:2431-2462` (`handleAgentMessage`) | Real LLM theo vai trò Slot (`planner_model`, `coder_high_model`, `coder_std_model`, `qa_auditor_model`, `security_model`, hoặc `req.Model`); riêng Slot `C` là Preset Safe Shell | Có (`VIBE_SLOT_<slot>`) | `EV-20261130T193609-3ef8` |
| Decision Gate (`DG0–DG3`, Slot `H`) | `model_policy.go:40-64`, `kernel_bridge.go:680-728` | Local Neural VegaML (`NandhaKishorM/vegaml · vegaml-0.8b · local :8222`, 0 LLM token; tự fallback `:8200` nếu `:8222` timeout) | Local 0-token neural | `EV-20261130T193902-a1f8` |

### 1.3 T4 — Chuyển Decision Gate Model sang VegaML (`:8222`)
- `internal/runner/model_policy.go`: `DefaultDecisionGateModel = "NandhaKishorM/vegaml (vegaml-0.8b · local :8222)"`, `ExtractModelFamily` ánh xạ `vegaml` / `:8222` → `"vegaml-local-8222"`, `parseDisplayModelSelection` xử lý đúng chuỗi `vegaml` có dấu `·` trong ngoặc (`registry_test.go` xác nhận `{Runner: "vegaml", Model: "NandhaKishorM/vegaml"}`, `EV-20261130T193609-3ef8`).
- `internal/webui/task_inspector.go:359-368` & `internal/adapters/api/handlers_ops.go:186-193`: Tự động nâng cấp cấu hình cũ chứa `convaiinnovations/laya` hoặc `:8200` sang `NandhaKishorM/vegaml (vegaml-0.8b · local :8222)`.
- `internal/agentgate/kernel_bridge.go`: Ưu tiên `CheckNeuralEndpointReachable(DefaultVegaBaseURL + "/health")` (`:8222`) trước khi fallback `:8200`.
- `web/src/components/SettingsCLIForm.tsx`, `server.go`, `subtask_wave_engine.go`, `task_inspector.go`, `seed_data.go`, `task_chat.go`, `unified_doc_format.go`: Đồng bộ toàn bộ nhãn hiển thị sang `VegaML (:8222)`.

## 2. Concurrency, Race & Edge-Case Review (Anti-Smoke-Test Gate)
- **Race Detector (`EV-20261130T193609-3ef8`):** Toàn bộ 4 package chịu tác động (`internal/runner`, `internal/agentgate`, `internal/adapters/api`, `internal/webui`) chạy `go test -race -count=1` không phát sinh data race.
- **Persistence & Reload Continuity:** Báo cáo AI BRD Review được ghi nguyên tử bằng `writeAtomicTextFile` (temp + rename) tại `.orchestrator/stories/<suffix>/ai_review_<suffix>.json`, đọc lại qua `loadLatestStoryAIReview` khi `GET /api/v1/stories/{id}`. Trên Frontend, `StoryWorkspace.tsx` tách riêng `useEffect([story.id])` (chỉ reset khi đổi Story) và `useEffect([story.id, story.active_revision_id, latestLint, latestAIReview])` (chỉ ghi đè khi server trả về non-null), ngăn mất kết quả review khi SSE/refresh chạy nền.
- **Error Semantics (Zero Silent Fallback):** Nếu `agentapi` hoặc LLM trả lỗi/không đúng JSON ở `reviewAndSystematizeStoryViaLLM`, hệ thống ghi bản ghi `LLM_ERROR` vào SQLite `model_calls`, ghi `StepStatusFailed` vào `step_runs`, và trả HTTP `502` về UI; tuyệt đối không sinh dữ liệu review giả.
- **Local Neural Gate Resilience (`EV-20261130T193902-a1f8`):** Kiểm tra live `http://127.0.0.1:8222/health` trả `{"status":"ok","engine":"NandhaKishorM/vegaml","model":"vegaml-0.8b","port":8222,"device":"mps"}`. Nếu `:8222/v1/predict` chậm vượt timeout ngắn của client, `laya_gate.py` tự động giữ cơ chế fallback sang `:8200` mà không làm treo pipeline.

## 3. Physical Validation Evidence (Post-Final-Commit `07f23cb`)

| Kiểm tra | Lệnh thực thi | Kết quả | Biên lai (`EV-...`) |
| :--- | :--- | :--- | :--- |
| Diff Stat (`108eabd..07f23cb`) | `git diff --stat 108eabd..HEAD` | `exit=0` (33 files, +1136/-572) | `EV-20261130T193533-80cd` |
| Go Static Check | `go vet ./...` | `exit=0` | `EV-20261130T193533-9e96` |
| TypeScript Typecheck | `npm run typecheck` (`web/`) | `exit=0` | `EV-20261130T193534-f675` |
| Frontend Vitest Suite | `npm test` (`web/`) | `exit=0` (4 passed) | `EV-20261130T193537-4983` |
| Runtime Daemon Check | `go run ./cmd/orchestrator daemon --once` | `exit=0` | `EV-20261130T193540-ef80` |
| Binary Rebuild | `go build -o ./bin/orchestrator ./cmd/orchestrator` | `exit=0` | `EV-20261130T193543-26de` |
| Full Go Unit Test Suite | `go test -count=1 ./...` | `exit=0` (all packages) | `EV-20261130T193545-a670` |
| Go Race Detector Suite | `go test -race -count=1 ./internal/runner/... ./internal/agentgate/... ./internal/adapters/api/... ./internal/webui/...` | `exit=0` | `EV-20261130T193609-3ef8` |
| Live VegaML `:8222` Health | `curl -fsS http://127.0.0.1:8222/health` | `exit=0` (`vegaml-0.8b`, `mps`) | `EV-20261130T193902-a1f8` |

### Live Browser + Real `agentapi` Runtime Evidence (Host-Verified `http://127.0.0.1:18098`)
- Chạy trình duyệt thật trên sandbox sạch ngoài `/tmp` (`http://127.0.0.1:18098`, subagent `485c88a2-cd39-458c-ab48-4072e190fb65`, screenshot `final_step_31.png`, đã dọn dẹp sandbox sau test):
  - `Settings -> CLI & Models` hiển thị `Decision Gate Model (VegaML · Local :8222)` = `NandhaKishorM/vegaml (vegaml-0.8b · local :8222)`.
  - Chọn `Planner Model` = `gemini-3.8-flash-low`, tạo Story `BRD-AI-1`, bấm **`Chạy /brd_review`** → gọi **`agentapi` thật** (`HTTP 200`, `26429ms`, `782 in / 2577 out`).
  - UI hiển thị đồng thời: **"Kết quả AI Review BRD (5 nhận xét)"** (`antigravity / gemini-3.8-flash-low`, `REQUEST_CHANGES`, `26429ms`, tóm tắt lỗ hổng HMAC & Idempotency, 5 dòng nhận xét + đề xuất sửa, `FRs (4)`, `NFRs (3)`, `Acceptance Criteria (4)`, `Câu hỏi mở (4)`, `Systematized BRD` 2,140 ký tự), **"B1 · BRD Lint 0-token (3 phát hiện)"**, và **"Nhật ký gọi AI & Tóm tắt phiên (Story)"** (`1 phiên gọi AI`, trạng thái thành công trong bảng `model_calls`, mở rộng xem Prompt Summary & Session Summary).
  - Reload trang (`page.reload()`) → báo cáo **"Kết quả AI Review BRD (5 nhận xét)"** vẫn hiển thị nguyên vẹn từ `ai_review_BRD-AI-1.json`. Xóa Story `BRD-AI-1` thành công, `0` console error, `0` horizontal overflow.

## 4. Kiểm tra suy diễn & báo cáo láo (Anti-Hallucination & Security Gate — `/security-agent`, Rule #15, Rule #20)
- **Không suy diễn từ smoke/mock:** Không dựa vào unit test in-memory để kết luận luồng `/brd_review` hay VegaML hoạt động; đã kiểm chứng thực tế trên trình duyệt thật gọi `agentapi` `gemini-3.8-flash-low` (`26429ms`, HTTP 200, 5 nhận xét AI, giữ nguyên sau `page.reload()`) và đo live `http://127.0.0.1:8222/health` (`EV-20261130T193902-a1f8`).
- **Đối chiếu từng con số với biên lai vật lý:** Toàn bộ 9 lệnh kiểm chứng (`go vet`, `go test`, `go test -race`, `tsc --noEmit`, `vitest`, `daemon --once`, `go build`, `git diff --stat`, `curl :8222/health`) đều có biên lai `EV-...` sinh sau commit cuối `07f23cb`.
- **Quét bảo mật (Security Gate):** Regex secret/PII trên toàn bộ diff `108eabd..07f23cb`: **`SECURITY_DIFF_SCAN_CLEAN`** (0 secret/token/private key/URI mật khẩu). Mọi nội dung AI review và audit log đi qua `scout.RedactAuditText`.
- **Rule #15 tuân thủ tuyệt đối:** Chỉ commit local (`7b7251c`, `07f23cb`), **KHÔNG chạy `git push`**.

## 5. Decision Gate DG3 (`laya_gate.py` Post-Final-Commit `07f23cb`)
- Tóm tắt tại `06_laya_summary_dg3_20261130T193714.json` (`trusted_rounds: ["r3"]`): 5 claims `ACCEPT` (`V-BRD-1`, `V-BRD-2`, `V-AI-3`, `V-VEGA-5`, `V-UI-6`) + 1 claim `V-AI-4` được resolve bằng bằng chứng mã nguồn vật lý `REF: /Users/trainguyen/Documents/work/ai-orchestrator/internal/webui/server.go:2431-2462` → cổng ghi nhận `"gate": "PASS"` (đối chiếu biên lai `EV-20261130T193609-3ef8`).

## 6. Self-Improvement Loop & S5 Self-Healing Findings
Trong quá trình kiểm thử trình duyệt thật và rà soát phản biện từng dòng `git diff` tại S5, đã phát hiện và tự sửa dứt điểm 3 lỗi trước khi đóng task:
1. **`parseDisplayModelSelection` cắt nhầm dấu `·` trong tên VegaML (`internal/runner/model_policy.go`):** Chuỗi `NandhaKishorM/vegaml (vegaml-0.8b · local :8222)` ban đầu bị cắt thành `local :8222)` do `strings.LastIndex(raw, "·")`. Đã xử lý nhánh `vegaml` ưu tiên trả `{Runner: "vegaml", Model: "NandhaKishorM/vegaml"}` + thêm regression test trong `internal/runner/registry_test.go` (`EV-20261130T193609-3ef8`).
2. **`StoryWorkspace.tsx` mất state `lastAIReview` khi refresh nền:** Đã tách `useEffect([story.id])` khỏi `useEffect` đồng bộ `latestAIReview` và xác nhận qua live `page.reload()`.
3. **S5 Self-Healing (commit `07f23cb`):** Rà soát diff phát hiện `subtask_wave_engine.go`, `task_inspector.go`, `seed_data.go`, `task_chat.go`, `unified_doc_format.go` vẫn còn nhãn cũ `Laya (:8200)`, `subtask_qa` / `subtask_autopilot` chưa gọi `invokeSecurityAuditorLLM`, `subtask_replan_s3` chưa gọi `invokeArchitectLLM`, và `handleAgentMessage` chưa ánh xạ Slot `I` (`Security`), `F/H` (`QA`), `D/G` (`Planner`), `J` (`CoderStd`). Đã vá dứt điểm toàn bộ trong `07f23cb`, chạy lại toàn bộ 9 biên lai `EV-...` (`EV-20261130T193533-80cd` .. `EV-20261130T193902-a1f8`) và chạy lại `DG3` (`06_laya_summary_dg3_20261130T193714.json`).
