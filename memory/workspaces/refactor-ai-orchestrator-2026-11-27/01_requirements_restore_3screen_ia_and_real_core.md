---
tier: T2
suffix: restore_3screen_ia_and_real_core
workspace: refactor-ai-orchestrator-2026-11-27
status: S1_INTAKE
---

# 01 · Requirements — Khôi Phục Đúng 3 Màn Hình Làm Task + Gom Config Vào Settings + Chạy Core/LLM/`/agent` Thật

## 1. Bối cảnh & Yêu cầu trực tiếp của Anh
- **Phản hồi thực tế:**
  1. Thanh điều hướng trên cùng bị trộn lẫn màn hình làm Task với 4 mục cấu hình/quản trị (`Lifecycles`, `Wave-Extents`, `Agents & Cost`, `Settings`) không đồng cấp, không cùng chức năng.
  2. Yêu cầu dứt khoát: **chỉ giữ các màn hình thuộc luồng làm Task trên thanh điều hướng chính** (`Autopilot`, `Wave 0..N`, `Vibe Studio` — giữ nguyên luồng vận hành cũ của anh, gắn Story/BRD gọn vào luồng làm việc); **gom toàn bộ config** (`Runtime`, `CLI & Models`, `Telegram`, `Trackers`, `Lifecycles`, `Wave-Extents`, `Agents & Cost`) vào đúng **1 nút `⚙ Settings`** với các tab bên trong.
  3. **Sửa triệt để lõi thực thi thật (0 mockup / 0 regex giả danh AI / 0 dead code):**
     - Xóa hoàn toàn bộ regex cắt heading Markdown giả danh "AI Tự Đề Xuất Draft Tasks" (`brd_synthesizer.go`), thay bằng cuộc gọi LLM thật qua `runner.DefaultRegistry` (`agentapi`/`claude`/`gemini`). Nếu model lỗi/hết quota phải báo lỗi đỏ trung thực.
     - Xóa 5 gói mã chết chưa nối dây (`internal/app/{architect,auditor,hardgate,muscle,scheduler}`, `non_test_imports = 0`).
     - Đồng bộ 1 nguồn sự thật 2 chiều giữa `task_queue` (đang thực thi) và `tasks` (v2 Story-linked) để trạng thái không bao giờ bị kẹt chữ `RAW` và không còn job treo `QUEUED` trong `execution_jobs`.
     - Sửa `internal/webui/server.go:1439` để không nuốt kết quả `s.Gatekeeper.RunGovernanceLinter` bằng `_, _, _ =` — ghi rõ kết quả kiểm định `/agent` vào log & step report.

## 2. Ràng buộc Kỹ thuật (Technical Constraints từ `GEMINI.md` & `lessons/INDEX.md`)
- **`L105` / `L106`:** Bảo toàn 100% luồng vận hành 3 màn hình gốc (`Autopilot`, `Wave 0..N`, `Vibe Studio`), chỉ nâng cấp style Light-First Bright CMS sạch đẹp với 1 font sans duy nhất và đúng 5 bậc cỡ chữ (`12/13/14/16/20px`).
- **Lesson `[2026-11-30]` (Anti-Mockup & Real Execution):**
  - 100% gói trong `internal/` phải có caller thật ngoài test (`non_test_imports > 0`), không để lại mã chết.
  - Cấm dùng regex/template đóng giả tác vụ AI; mọi thao tác AI bắt buộc gọi `runner.DefaultRegistry` thật và ghi `model_calls` / `llm_call_ledger.json`.
  - Nghiệm thu thực tế phải chạy ngoài `/tmp` (không kích hoạt `isTestTaskOrTempRoot`) để xác minh cuộc gọi LLM thật + `/agent` Gatekeeper thật.
- **`L076` / `L108`:** Unlock `s.mu` trước khi publish SSE; không gọi full refresh trên các frame `task.progress`/`task.log`.
- **Rule #12 / #15 / #20:** Mỗi file `<= 400 LOC`, 0 `*Fn` mock fields trên production structs, không leak secret/PII, không `git push`.

## 3. Tiêu chí Nghiệm thu (Definition of Done)
1. **Top Navigation Bar:** Chỉ có đúng **3 tab làm Task** (`Autopilot`, `Wave 0..N`, `Vibe Studio`) + góc phải gọn `SSE`, `Light/Dark`, `⚙ Settings` (không còn `Lifecycles`, `Wave-Extents`, `Agents & Cost` trên thanh chính).
2. **Settings Panel (7 tabs cấu hình):** Chứa đầy đủ `Runtime`, `CLI & Models`, `Telegram`, `Trackers`, `Lifecycles`, `Wave-Extents`, `Agents & Cost`.
3. **Luồng làm Task cũ giữ nguyên 100% + tích hợp Story/BRD gọn:**
   - `Autopilot`: Sidebar Task Queue (`Tất cả / Chạy / Duyệt / Xong`) + Story BRD gắn gọn + `+ Giao việc mới` (chọn Target Repo, upload/nhập BRD, Jira/Tracker) + Action bar (`Chạy Autopilot / Plan / Approve S3 & S4–S5 / Implement / QA / Dừng / Sửa / Xóa`) + Global Running Banner + 4-Card Live HUD + 9-Tab Step Inspector + Co-Architect Chat + Autopilot Cycles/Rounds.
   - `Wave 0..N`: đọc trực tiếp `Waves` + `Edges` thật từ `GET /api/dashboard`, click node mở thẳng Task trong `Autopilot`.
   - `Vibe Studio`: hiển thị đủ 17 bước `/agent` (`workflow_steps`) + 11 Agent Panes `A..K` (`agent_panes`) + Slot C Closed Presets ngay trên màn hình chính.
4. **Core thật 100%:** `0` gói `internal/app/*` dead code; `0` regex giả danh AI; `task_queue` ↔ `tasks` đồng bộ stage; `RunGovernanceLinter` không nuốt lỗi; nghiệm thu thật ngoài `/tmp` có bằng chứng `EV-...` và kiểm thử browser thật.
