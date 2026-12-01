---
tier: T2
suffix: forensic_core_ux_20261130
workspace: refactor-ai-orchestrator-2026-11-27
status: AUDIT_PROPOSE_ONLY
head_commit: edf3a59
evidence_id: EV-20261130T132935-9e84
---

# Báo Cáo Pháp Y Trung Thực: Lỗi Phá Core Thực Thi, Mockup Giả Danh AI & Lỗ Hổng Kiểm Định `/agent`

> **Chế độ:** `Propose-Only Forensic Audit` — chưa sửa bất kỳ dòng source code nào, chờ anh chốt hướng xử lý.
> **Biên lai đọc trực tiếp mã nguồn & SQLite live (Read-Only):** `EV-20261130T132935-9e84`.

---

## 1. 6 Lỗi Gốc Đã Xác Minh Bằng Bằng Chứng Vật Lý (`file:line` & `EV-20261130T132935-9e84`)

### F1. Phá lõi thực thi cũ nhưng 5/8 gói lõi mới (`internal/app/*`) là DEAD CODE (`non_test_imports = 0`)
- Commit `e63dcb7` đã xóa toàn bộ `internal/orchestrator/task_runner.go` (`1,978` LOC) và `internal/agent/*` (`coder.go` 1,853 LOC, `pm.go` 1,327 LOC, `qa.go` 510 LOC, `security.go` 136 LOC).
- Kết quả quét biên lai `EV-20261130T132935-9e84`:
  - `internal/app/architect`: `non_test_imports=0`
  - `internal/app/auditor`: `non_test_imports=0`
  - `internal/app/hardgate`: `non_test_imports=0`
  - `internal/app/muscle`: `non_test_imports=0`
  - `internal/app/scheduler`: `non_test_imports=0`
- Hệ quả:
  - `cmd/orchestrator/main.go:162-214`: `orchestrator run` / `orchestrator task` chỉ còn ghi row vào SQLite rồi thoát, không còn chạy agent.
  - `cmd/orchestrator/bootstrap.go:112-123`: không khởi động worker tiêu thụ bảng `execution_jobs` → trong `.orchestrator/queue.db` live (`EV-20261130T132935-9e84`), job `(1, 'story', 2, 'story.intake', 'QUEUED')` treo vĩnh viễn.

### F2. Nút "AI Tự Đề Xuất Draft Tasks" & "Systematize BRD" là Regex giả mạo — ZERO LLM
- `internal/adapters/api/brd_synthesizer.go:14-185` và `internal/adapters/api/handlers_story_exec.go:16-64` chỉ dùng regex `numberedSectionRE` cắt các dòng tiêu đề Markdown, không hề gọi `runner.DefaultRegistry` (`agentapi`/`claude`/`gemini`).
- Dữ liệu thật trong `.orchestrator/queue.db` live của anh (`EV-20261130T132935-9e84`):
  - `(3, 'STORY2-T1', 2, 'DRAFT_PROPOSED', 'RAW', 'User Story / Business Objective')`
  - `(4, 'STORY2-T2', 2, 'DRAFT_PROPOSED', 'RAW', 'Business Rules / Logic')`
  - `(5, 'STORY2-T3', 2, 'DRAFT_PROPOSED', 'RAW', 'Acceptance Criteria')`
  - `model_calls=0` (chưa gọi LLM một lần nào).

### F3. Kiểm thử lượt trước rơi vào nhánh bỏ qua LLM thật (`STATIC_FALLBACK` 1ms) vì chạy trong `/tmp`
- `internal/webui/task_llm_bridge.go:224-295` và `internal/webui/subtask_codegen_muscle.go:168`: điều kiện `!isTestTaskOrTempRoot(s.Root, qt.ExternalID)` trả về `false` khi chạy trong `/tmp/orch_story2_verify`.
- Do đó, cả Brain lẫn Muscle ở bài kiểm thử lượt trước đều bỏ qua LLM thật, rơi vào `synthesizeSymbolGroundedArchitectAnalysis` (`Status: "STATIC_FALLBACK"`, `DurationMs: 1`), làm `Plan (S1–S3)` xong trong ~1 giây như kịch bản giả.

### F4. Split-Brain 2 hệ bảng (`tasks` vs `task_queue`) & trạng thái lệch nhau
- Trong `.orchestrator/queue.db` live (`EV-20261130T132935-9e84`): `tasks=3`, `task_queue=0`, `model_calls=0`, `outbox_events=0`, `execution_jobs=1 (QUEUED)`.
- Khi bấm chạy Task qua `internal/adapters/api/handlers_task_exec.go:125-133`, `task_queue.stage` chuyển sang `PLANNING` / `NEEDS_YOU` nhưng `tasks.stage` ở bảng v2 không được cập nhật ngược, khiến UI luôn hiện kẹt ở chữ `RAW`.

### F5. Phá vỡ & làm rối nùi cả 3 chức năng chính so với bản 3 màn hình cũ (`e896e61~1`)
- Bản gốc trước `e896e61` (`internal/webui/static/index.html:21-29`) có đúng 3 màn hình rõ ràng:
  1. **AUTOPILOT** (Queue + `+ Giao việc mới` + Run/Approve/Stop + HUD + 9-tab Inspector + Co-Architect Chat)
  2. **Wave 0..N** (DAG phụ thuộc của `task_queue` + `subtasks.json` đang chạy)
  3. **Vibe Studio** (17 bước `/agent` nối chéo Panes `A..K`)
- Bản mới phình ra 6 tab chính + 4 tab Settings + 3 tab Dev Drawer + 9 tab Inspector + 8 thẻ Story Step + 8 thẻ Task Step chồng chéo; Wave DAG tách khỏi `task_queue`; Vibe Studio bị gỡ khỏi điều hướng chính, nhét vào Dev Drawer và hiển thị rỗng `Vibe Agent Panes (0)`.

### F6. Tại sao "con `/agent`" không re-check được tính năng? (2 lỗ hổng cụ thể)
1. **Trong `ai-orchestrator`:**
   - Toàn bộ luồng `/api/v1/stories/*` không gọi `Gatekeeper` (`/agent`) lẫn LLM runner.
   - Tại `internal/webui/server.go:1435-1440`, kết quả của `s.Gatekeeper.RunGovernanceLinter(ctx, isoMeta.ArtifactDir, "S3", suffix)` bị **nuốt trắng bằng `_, _, _ =`** — vẫn ghi `GATE_PASS` bất chấp lỗi.
2. **Trong quy trình `/Users/trainguyen/Documents/work/agent` của phiên agent này:**
   - `verify_governance.py` chỉ kiểm tra hình thức tài liệu (đủ file, đủ 6 đề mục, có `EV-...`), không kiểm tra đồ thị caller (`non_test_imports > 0`) và không kiểm tra có gọi LLM thật hay dùng regex/fallback.
   - `laya_gate.py` (Mode A) chỉ kiểm tra câu claim có khớp đoạn code `REF:` hay không — nếu code là regex giả và claim mô tả đúng regex đó, cổng vẫn trả `PASS`.
   - `evidence_run.py` chỉ kiểm tra mã thoát `exit=0`, không phát hiện `fetchMock` hoặc `/tmp` kích hoạt nhánh `STATIC_FALLBACK`.

---

## 2. Phương Án Khôi Phục Duy Nhất Đề Xuất (Chờ Quyết Định Của Anh)

1. **Dọn sạch Split-Brain & Dead Code (`0` gói `non_test_imports=0`, `0` regex giả AI):**
   - Bỏ bộ regex giả danh AI (`brd_synthesizer.go`), chỉ gọi LLM thật qua `runner.DefaultRegistry` (`agentapi`/`claude`/`gemini`, đã kiểm chứng tồn tại trên máy anh), ghi thật vào `model_calls` + `llm_call_ledger.json`, cấm rơi âm thầm vào `STATIC_FALLBACK` (nếu lỗi/hết quota phải báo lỗi đỏ trực tiếp).
   - Hợp nhất về **1 đường thực thi duy nhất + 1 nguồn dữ liệu đồng bộ** (không để `tasks` lệch `task_queue`, không để `execution_jobs` treo `QUEUED` không worker).
   - Sửa `internal/webui/server.go:1439`: xử lý thật kết quả `s.Gatekeeper.RunGovernanceLinter`, khóa luồng và hiện lỗi nếu `/agent` báo FAIL.
2. **Đưa UI về đúng 3 màn hình chính của hệ thống gốc — CHỈ nâng cấp Light-First Bright CMS sạch gọn (1 font, 5 cỡ chữ):**
   - **Tab 1 — `Autopilot`** (gắn Story/BRD gọn gàng vào modal `+ Giao việc mới` & workspace task, không đẻ 8 thẻ step giả).
   - **Tab 2 — `Wave 0..N`** (đọc thẳng `task_queue` + `subtasks` đang chạy, đồng nhất 100%).
   - **Tab 3 — `Vibe Studio`** (khôi phục đúng 17 bước `/agent` + Agent Panes `A..K` lên thanh điều hướng chính).
3. **Nghiệm thu thật ngoài `/tmp`:** chạy thử 1 luồng đầy đủ trên repo đích không kích hoạt `isTestTaskOrTempRoot`, kiểm chứng log `REAL_LLM_OK` từ `agentapi`/`claude`/`gemini`, kiểm chứng `Gatekeeper` chạy thật và kiểm chứng `non_test_imports > 0` cho 100% gói trong `internal/`.

> *Ghi chú rollback nhanh:* Git history vẫn giữ nguyên toàn bộ trạng thái trước khi xóa 3 màn hình cũ (`e896e61~1`) và trước khi xóa `internal/orchestrator` + `internal/agent` (`e63dcb7~1`) nếu anh muốn khôi phục thẳng từ mốc ổn định đó rồi chỉ đổi style CSS/Light-First CMS sạch gọn.
