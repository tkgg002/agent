---
tier: T2
project: ai-orchestrator
repo_path: /Users/trainguyen/Documents/work/ai-orchestrator
suffix: fix_cms_ux_story2_bugs
created_at: 2026-11-28T02:10:00+07:00
---

# 01. Requirements — Khôi Phục 100% UX Vận Hành Cũ + Vá Toàn Bộ Lỗi `story2` & Chuẩn Hóa Typography Trên Bright CMS

## 1. Mục tiêu từ Phản hồi Trực tiếp của User
1. **Bảo toàn 100% UX vận hành cũ (chỉ nâng cấp style sang Bright CMS sáng + thêm tầng Story, KHÔNG được phá UX cũ):**
   - Khôi phục đầy đủ luồng chạy thật trên Task: **Chạy Autopilot / Plan (S1–S3) / Approve S3 & Chạy S4–S5 / Implement / QA / Dừng tiến trình (`Stop`) / Sửa Task / Xóa Task / Dọn DONE**.
   - Khôi phục **Global Running Banner + 4-card Live Execution Progress Realtime HUD** (`LiveStepProgress` % + step hiện tại + What/Who/Where/How + Per-Repo Progress + `ActiveTaskLogs` stream realtime không cần reload).
   - Khôi phục **Step Report Inspector 9 tab (`TRACE`, `S1`, `S2`, `DG0`, `S3`, `SUBTASKS`, `S4`, `S5`, `STUDIO`)** + **Co-Architect Planning Chat** (`/api/tasks/chat` đối thoại & sửa thẳng `09_tasks_solution.md`).
   - Khôi phục **CLI/Model Settings** (`/api/settings/cli`), **Telegram Settings + Gửi Menu `/task` + Test S3** (`/api/settings/telegram`), **Tracker Connections Jira/Linear/GitHub** (`/api/trackers`), và **Vibe Agent Panes A..K** trong Bright CMS.
2. **Vá dứt điểm mọi lỗi trên `story2` & toàn bộ nút hành động Story/Task (0 nút chết, 0 lỗi `409` vô lý):**
   - Ghi nhận `step_runs` `DONE` cho `story.intake` khi tạo Story (và tự backfill cho `story1`/`story2` hiện có).
   - Chạy thực thi thật khi bấm từng nút trên Story/Task thay vì ném `execution_jobs` vào hố đen hoặc báo `409`:
     - `story.intake`: xác nhận dữ liệu BRD & ghi artifact `brd_source_<key>.md` `DONE`.
     - `story.brd_lint` / `Chạy /brd_review`: chạy `lint.py` **và đọc/trả đầy đủ mảng `findings` (`id`, `severity`, `quote`, `why`, `ref`) để hiển thị trực quan từng lỗi trên UI** (kèm tự tải lại `lint_<key>.json` mỗi khi mở lại Story).
     - `story.brd_review`: systematize BRD (tách FR/NFR/AC/OpenQuestions/Excluded từ BRD bằng LLM runner thật hoặc parser cấu trúc có kiểm chứng, cập nhật `systematized_brd_md`).
     - `story.break_tasks` / `AI Tự Đề Xuất Draft Tasks`: đọc `raw_brd_md`/`systematized_brd_md` (qua LLM runner hoặc deterministic BRD section extractor khi LLM offline) để **tự động sinh danh sách Draft Tasks** khóa cứng `DRAFT_PROPOSED` cho anh xem & duyệt (song song giữ nút tạo Task thủ công khi đã break sẵn).
     - `story.human_brd_gate` & `story.task_approval_gate`: ghi nhận `approvals` & `step_runs` `DONE` khi anh bấm duyệt BRD / duyệt Tasks.
     - Hợp nhất bảng `tasks` ↔ `task_queue` khi bấm chạy Task (`POST /api/v1/tasks/{id}/run`) và bơm realtime `task.progress` + `task.log` vào `/api/v1/stream`!
3. **Chuẩn hóa Hệ Chữ (Typography Scale) tuyệt đối nhất quán:**
   - Duy nhất 1 họ chữ giao diện (`--cms-font-sans`) và 1 họ monospace (`--cms-font-mono`, CHỈ dùng cho code/diff/log/JSON block — KHÔNG trộn `font-mono` lên nút bấm hay chữ văn bản thường).
   - Đúng **5 bậc cỡ chữ cố định** qua CSS tokens trong `cms-tokens.css`: `--fs-xs: 12px`, `--fs-sm: 13px`, `--fs-base: 14px`, `--fs-lg: 16px`, `--fs-xl: 20px` (xóa sạch 100% arbitrary `text-[11px]`, `text-[11.5px]`, `text-[12.5px]`, `text-[13.5px]`, `text-[14.5px]`).

## 2. Ràng Buộc Kỹ Thuật (Từ Global Lessons)
- **L028 & L105 & New Lesson [2026-11-28]:** Bảo toàn 100% UX cũ, Live Progress HUD, bảng màu ngữ nghĩa, thang chữ 5 bậc, và bắt buộc click-test từng nút trên `story2` thật trước khi bàn giao.
- **L037 & L068:** Không dùng mockup che lỗi; mọi nút bấm phải kiểm chứng gọi đúng endpoint thật và nhận dữ liệu thật từ `.orchestrator/queue.db`.
- **L038:** Rebuild `dist/` + `./bin/orchestrator` trước khi verify.
- **L106–L109:** Strict TypeScript (`tsc --noEmit`), full-height flex scroll container (`h-dvh overflow-hidden`, `min-h-0 overflow-y-auto`), in-flight SSE guard, full CRUD không cắt cụt.
- **Rule #13:** Giữ Propose-Only tuyệt đối — trình giải pháp + Code Demo và chờ User `APPROVE` trước khi chạm 1 dòng source code nào.
