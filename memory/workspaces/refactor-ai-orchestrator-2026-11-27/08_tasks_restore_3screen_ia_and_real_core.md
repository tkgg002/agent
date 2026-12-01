---
tier: T2
suffix: restore_3screen_ia_and_real_core
workspace: refactor-ai-orchestrator-2026-11-27
---

# 08 · Task Breakdown (`restore_3screen_ia_and_real_core`)

- [ ] **T1 — Dọn mã chết & đồng bộ 1 nguồn sự thật Core Backend**
  - *Context:* Xóa 5 gói dead code (`internal/app/{architect,auditor,hardgate,muscle,scheduler}` — `non_test_imports=0`), thay regex giả danh AI trong `internal/adapters/api/brd_synthesizer.go` + `handlers_story_exec.go` bằng gọi LLM thật qua `runner.DefaultRegistry` (trả HTTP 502 rõ lỗi nếu runner/quota lỗi, tuyệt đối không tạo task rác từ tiêu đề Markdown), đồng bộ 2 chiều `task_queue.stage` ↔ `tasks.stage` trong `internal/webui/live_bridge.go` & `server.go`, và xử lý thật kết quả `s.Gatekeeper.RunGovernanceLinter` tại `internal/webui/server.go:1439` (không nuốt bằng `_, _, _ =`).
  - *DoD:* `grep` xác nhận 0 gói `internal/app/*` có `non_test_imports=0`; `go vet ./... && go test -race ./...` PASS; gọi tách Draft Task trên Story có BRD chạy thật qua `runner.DefaultRegistry` (và trả lỗi tường minh khi LLM fail).

- [ ] **T2 — Tái cấu trúc Thanh Điều Hướng & Gom Toàn Bộ Config Vào Settings Tabs**
  - *Context:* `web/src/components/AppHeader.tsx`, `web/src/components/SettingsView.tsx`, `web/src/App.tsx`.
  - *Chi tiết:* Thanh nav chính chỉ còn đúng **3 tab làm Task** (`Autopilot`, `Wave 0..N`, `Vibe Studio`) + góc phải `SSE`, `Theme`, `⚙ Settings` (bỏ `Dev Drawer` rời thừa thãi vì Slot C & Panes A..K đã nằm ngay trong `Vibe Studio`!). Trong `SettingsView.tsx` tổ chức thành 7 tab cấu hình rõ ràng (`Runtime`, `CLI & Models`, `Telegram`, `Trackers`, `Lifecycles`, `Wave-Extents`, `Agents & Cost`).
  - *DoD:* Không còn `Lifecycles`, `Wave-Extents`, `Agents & Cost` trên thanh điều hướng chính; 7 tab config hoạt động đủ trong Settings; 1 font sans + 5 cỡ chữ chuẩn (`12/13/14/16/20px`).

- [ ] **T3 — Khôi Phục Trọn Vẹn 3 Màn Hình Làm Task Gốc Trên Style Bright CMS Sạch Đẹp**
  - *Context:* `web/src/components/AutopilotView.tsx` (new), `web/src/components/WaveGraphScreen.tsx` (new), `web/src/components/VibeStudioScreen.tsx` (new), `web/src/components/DispatchTaskModal.tsx` (new), `web/src/api/dashboardTypes.ts` (new), `web/src/hooks/useDashboardState.ts` (new).
  - *Chi tiết:*
    1. **Screen 1 (`Autopilot`):** Đọc trực tiếp `GET /api/dashboard` + SSE `/api/stream` & `/api/v1/stream`. Giữ trọn vẹn Sidebar Task Queue (lọc `Tất cả / ⚡ Chạy / ⏸ Duyệt / ✓ Xong`, nút `+ Giao việc mới`, `🧹 Dọn DONE`, `✈️ /task` Telegram) + tab phụ gọn `Stories / BRD` trong Sidebar để import Jira / chạy `/brd_review` / gọi LLM tách Task; khu vực chính hiển thị Action Bar (`▶ Chạy Autopilot`, `📋 Plan`, `✓ Approve S3 & S4–S5`, `🔧 Implement`, `🛡️ QA`, `⏹ Dừng`, `✏️ Sửa`, `🗑 Xóa`), 4-Card Live Execution HUD, 9-Tab Step Inspector (`TRACE..STUDIO`), Co-Architect Chat, Sub-Tasks Wave List và Autopilot Cycles/Rounds Ledger.
    2. **Screen 2 (`Wave 0..N`):** Hiển thị trực tiếp `dashboard.waves` + `dashboard.edges` của luồng Task đang chạy thật (Done/Total từng Wave, highlight dependencies, click card nhảy sang `Autopilot` chọn đúng Task đó).
    3. **Screen 3 (`Vibe Studio`):** Hiển thị đầy đủ 3 cột gốc theo style Bright CMS sáng thoáng: (1) Projects & Live `/agent` Gate Badges, (2) 17 Steps `/agent` (`dashboard.workflow_steps` S0→S6), (3) Agent Panes `A..K` (`dashboard.agent_panes` + chạy trực tiếp Slot C Closed Presets).
  - *DoD:* Mọi file `.tsx` `<= 400 LOC`; `npm run typecheck && npm test && npm run build` PASS; 0 `text-[...]` và 0 `font-mono` trên UI chrome.

- [ ] **T4 — Rebuild `./bin/orchestrator` & Nghiệm Thu Thực Tế (Browser + Real Non-`/tmp` Check + S5/S6)**
  - *Context:* Build binary mới, chạy kiểm thử trên bản copy DB đặt **NGOÀI `/tmp`** (VD: `.orchestrator/verify_sandbox/` dọn sạch sau test) hoặc đối chiếu trực tiếp nhánh gọi LLM thật + `/agent` Gatekeeper thật, kiểm thử click đủ cả 3 màn hình `Autopilot`, `Wave 0..N`, `Vibe Studio` và 7 tab trong `Settings`, hoàn tất `DG3`, `audit_report`, `05_progress`, `verify_governance.py`.
  - *DoD:* 0 console/HTTP errors, 0 dead-code packages, 0 fake regex AI, `verify_governance.py PASSED 🟢`, commit local (KHÔNG `git push`).
- [x] **T5 (S5 Self-Healing từ Live Browser Verification ngoài `/tmp`):**
  - *Root cause 1:* `POST /api/tasks` gọi `generateDeepTaskArtifacts(..., allowLLM=true)` đồng bộ làm treo modal >60s khi chạy ngoài `/tmp` → tách `generateDeepTaskArtifactsWithLLMOption(..., false)` cho bước Intake S1 trả về nhanh (<200ms); LLM thật chỉ chạy khi bấm `Plan`/`Autopilot` bất đồng bộ (`async: true`).
  - *Root cause 2:* Go `encoding/json` xuất `null` cho slice nil (`autopilot_stages[].cards`, `autopilot_cycles[].rows`, `active_step_reports`, ...) gây `TypeError: Cannot read properties of null (reading 'map')` trắng màn hình khi vừa tạo Task → thêm `normalizeDashboardResponseSlices` ở Go + guard `(arr ?? [])` + `ErrorBoundary` ở React + regression test null-slice trong `App.test.tsx`.
