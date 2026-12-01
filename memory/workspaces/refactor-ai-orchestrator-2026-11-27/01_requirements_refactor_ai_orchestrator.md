---
tier: T2
project: ai-orchestrator
repo_path: /Users/trainguyen/Documents/work/ai-orchestrator
mode: propose-only
created_at: 2026-11-27T14:22:00+07:00
---

# 01. Requirements — Phương án Refactor Tổng thể `ai-orchestrator` (Core · Vận hành · UX/UI Glassmorphism Dashboard)

## 1. Mục tiêu (User Request)
- Đọc toàn diện repository `/Users/trainguyen/Documents/work/ai-orchestrator` và lập **phương án refactor tổng thể** bao phủ đủ 3 trụ cột:
  1. **Core (Kiến trúc & Mã nguồn Go/Sidecar):** Chấm dứt kiến trúc phân mảnh 2 bộ máy điều phối (`internal/orchestrator` vs `internal/webui`), tách God-files (`>600 LOC`), chuẩn hóa phân lớp Hexagonal/Ports-Adapters, sửa bug data-race/contract vỡ và loại bỏ rẽ nhánh cứng model/runner.
  2. **Vận hành (Operations, Security & Runtime Lifecycle):** Graceful shutdown (`SIGINT`/`SIGTERM`), cô lập quyền thực thi shell & mã hóa credentials, xóa toàn bộ đường dẫn cứng `/Users/...`, khép vòng replay cho VegaML outbox, xử lý working tree/backup rác, tự động hóa CI/Makefile và rebuild binary nhúng static assets.
  3. **UX/UI (`Glassmorphism-Dashboard-UI-Design`):** Lột xác toàn bộ Web Studio từ 9,705 dòng Vanilla HTML/CSS/JS chắp vá sang hệ thống **Glassmorphism Dashboard UI Design** hiện đại, tách tầng API/SSE delta chống giật lag, hỗ trợ Dark/Light Glass + Responsive, vẫn giữ nguyên đặc tính **Single Static Go Binary (`go:embed`)**.
- **Phạm vi lượt này:** **Propose-Only (`S0 → S3 + DG0 + DG1/DG2`)** — chỉ khảo sát read-only có bằng chứng `file:line`, phản biện ngược `DG0`, thiết kế **1 phương án tối ưu duy nhất** chia pha `P0 → P5` kèm Code Demo và dừng chờ User `APPROVE`. Tuyệt đối chưa chỉnh sửa bất kỳ dòng mã nguồn nào trong `/Users/trainguyen/Documents/work/ai-orchestrator`.

## 2. Ràng buộc Thực thi (Technical Constraints từ GEMINI.md & Lessons `L007..L072`)
1. **Propose-Only Discipline (`L054`, Rule #13):** Tuyệt đối không sửa source code repo đích trước khi User gửi `APPROVE`.
2. **Pre-Plan Adversarial Critique (`L060`, Rule #9 S2.5):** Phản biện mọi giả định từ prompt đối chiếu thực tế máy & code (`ai-ochestrator` -> `ai-orchestrator`, kiểm chứng toolchain thật `go 1.26.1`, `node v22.18.0`, `npm 10.9.3`, `golangci-lint` chưa cài, và định nghĩa rõ ràng tiêu chuẩn Selective Glassmorphism vì không có file Figma/mockup cục bộ).
3. **Pure Agnostic & Single-Responsibility Module Split (`L007`, `L026`, `L055`, `L057`, Rule #3/#12):**
   - Không để package transport (`internal/webui`) chứa domain engine, Telegram bot hay git worktree orchestration.
   - Mọi file production Go/TS mới hoặc sau tách phải tuân thủ đơn trách nhiệm (mục tiêu `<= 400–500 LOC`, không God-file `> 600 LOC`).
   - Không hardcode đường dẫn máy cá nhân (`/Users/...`), username bot cá nhân, hay tên model cố định rải rác trong core.
4. **Workspace Isolation, Model Pinning & Zero-Mockup (`L056`, `L058`, `L059`, `L067`):**
   - Bảo toàn cơ chế cô lập 4 lớp cho mỗi task (`branch`, `git worktree`, `artifact dir`, `restore_points.json`).
   - Định tuyến model qua Registry/Policy thống nhất, đảm bảo Cross-Model Diversity (Brain/Muscle/QA không trùng family khi cấu hình bật).
   - Cấm gắn closure mock (`*Fn`) hoặc `sqlmock` vào struct production; kiểm chứng runtime thật qua `go test -race`, `unittest` sidecar, và `orchestrator daemon --once`.
5. **Embedded Asset Binary Rebuild (`L038`):** Mọi thay đổi frontend (`web/` -> `internal/webui/dist`) bắt buộc đi qua bước build và biên dịch lại `./bin/orchestrator` để không bị lệch giữa source và binary đang chạy.
6. **Working-Tree Baseline Protection (Rule #19):** Hiện `ai-orchestrator` đang có 3 file sửa dở (`vega_sidecar.go`, `vega_human_gate.go`, `vega_human_gate_test.go`), 3 script Python mới trong `sidecar/vegaml/`, và 6 file `.bak_*`. Pha 0 bắt buộc tạo restore-point/commit cục bộ (KHÔNG `git push`, Rule #15) và dọn file rác trước khi chạm vào kiến trúc.
7. **Secret Hygiene (`Rule #20`, `L072`):** Không ghi raw secret/token/PII vào memory hay plaintext config; mã hóa/ưu tiên OS Keychain hoặc ENV cho Telegram/Tracker token.
8. **Executive Traceability & 1-to-1 Code Demo Parity (`L028`, `L047`, `L053`, `L071`):** Trình bày Direct Summary đầu tiên, bảng tổng hợp vấn đề `F1..F12` gắn `file:line`, sơ đồ kiến trúc trước/sau và Code Demo chính xác chữ ký hàm/type sẽ triển khai.

## 3. Tiêu chí Hoàn thành của Pha Kế hoạch (Planning DoD)
- Khảo sát định lượng 100% repo `ai-orchestrator` (LOC, dependency graph, HTTP routes, goroutines, hardcoded paths, baseline `go vet`/`go test`/`unittest`, static UI metrics).
- Chạy và đạt `PASS` cổng **DG0** (`laya_gate.py run --stage dg0`) kiểm chứng thực tế vật lý & phản biện giả định.
- Xây dựng tài liệu `09_tasks_solution_refactor_ai_orchestrator.md` ánh xạ 1-1 cho đủ 12 phát hiện (`F1..F12`) trên 3 trụ cột **Core · Vận hành · UX/UI Glassmorphism Dashboard**, kèm lộ trình chia pha an toàn `P0 → P5`, sơ đồ cây thư mục mục tiêu, và Code Demo chuẩn (Go Core/Lifecycle/Security + Glassmorphism Design System & Modular UI Shell).
- Chạy và đạt `PASS` cổng **DG1 + DG2** (`laya_gate.py run --stage dg12` hoặc `dg1` + `dg2`), ghi log đầy đủ vào `05_progress_refactor_ai_orchestrator.md` và dừng chờ User `APPROVE`.

## 4. Bổ sung Yêu cầu Cốt lõi từ User (2026-11-27T15:20)
1. **Làm rõ & thiết kế lại Lõi Vận hành AI + Queue-Run-Wave Engine:** Tách bạch `Workflow Lifecycle` với `Parallel Execution Wave 0..N`; thay vòng lặp tuần tự `executeAllSubTasksWaveByWave` & gọi cứng `runTracedAntigravityComplete` / whole-file JSON 60s bằng Persistent Queue + Lease/Heartbeat + Worker-Free Human Gate + Patch-First Codegen + Bounded Parallel Wave Execution + 3-Way Merge Barrier.
2. **Phân cấp 3 Tầng `Story → Task → SubTask (Optional)` — Bỏ hẳn `Epic`:**
   - **Story:** Tạo tay hoặc dán link Jira (tự động fetch GET-only qua `brd_review/fetch_jira.py` điền đủ thông tin Story, trọng tâm là BRD); tích hợp `/brd_review` (`B0→B5`, cấm ghi ngược Jira); User chỉnh sửa được 100% mọi trường của Story; hỗ trợ AI tự phân rã tạo Tasks ở trạng thái `DRAFT_PROPOSED` (KHÔNG tự approve, bắt buộc User duyệt) hoặc User tự tạo Task khi đã break sẵn.
   - **Task:** Kế thừa & bổ sung được `BRD Description` (hoặc User tự nhập); hỗ trợ AI tự phân rã tạo SubTasks ở trạng thái `DRAFT_PROPOSED` (KHÔNG tự approve, bắt buộc User duyệt) hoặc User tự tạo SubTask sẵn; **SubTask KHÔNG bắt buộc** (`execution_mode = "direct" | "subtasks"` do User quyết định).
   - **SubTask:** Đơn vị thực thi vi mô tùy chọn, chạy song song trong Wave theo `FileOverlapGuard` & `DependsOn`.
3. **Vòng đời (Workflow/Waves) Riêng & Tùy biến cho từng cấp (`Story` / `Task` / `SubTask`):** Cho phép thêm, bớt, đổi thứ tự, bật/tắt bước và gọi riêng lẻ từng Step/Wave tùy biến qua `StepRegistry` + `WorkflowDefinition` lưu trong DB/YAML thay vì hardcode 1 vòng đời chung.
4. **Mô hình `Wave-Extent`:** Biến toàn bộ các kênh giao tiếp & tích hợp ngoài (**Web Bright CMS**, **Telegram**, **VegaML Flywheel**, **Jira Reader**, **Audit Receipt**) thành các `WaveExtent` plugin gắn linh hoạt vào điểm neo vòng đời (`on_step_enter`, `on_human_gate_wait`, `on_human_gate_decision`, `on_step_complete`, `on_wave_barrier`, `on_circuit_escalated`).
5. **Hướng UX/UI Extension:** Chuyển từ dark-mode kiểu terminal sang **Bright User-Centric CMS** (sáng, thoáng, trực quan, Soft Frosted Glass nhẹ nhàng, đẩy công cụ kỹ thuật/terminal vào tab Developer/Drawer).
