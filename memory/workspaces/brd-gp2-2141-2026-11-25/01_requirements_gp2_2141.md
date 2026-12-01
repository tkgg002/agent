---
tier: T2
mode: brd-jira-review
suffix: gp2_2141
epic: GP2-2141
created_at: 2026-11-25T09:56:45+07:00
agent: Gemini 4 Carbon (Medium)
---

# 01. Requirements — `/brd-jira-review --epic GP2-2141`

## 1. Yêu cầu gốc của User
- Lệnh: `/brd-jira-review --epic GP2-2141`
- Chế độ mặc định (khi không chỉ định sub-mode): **FULL** (`B0 → B6` — thực hiện đầy đủ Review, Cross-Ticket Audit và Systematize BRD chuẩn kèm Traceability Matrix).

## 2. Ràng buộc Thực thi (Technical Constraints từ GEMINI.md & Lessons)
- **Rule #1A & L052 (Propose-Only):** Chỉ đọc Jira (`GET`), tuyệt đối không ghi ngược (comment, transition, edit, tạo issue) lên Jira khi chưa có `APPROVE` tường minh từ User.
- **Rule #17 & L004 (Memory File Protection):** Không ghi đè file đã có trong `agent/memory/`; kiểm tra tồn tại trước khi tạo mới; `05_progress_gp2_2141.md` chỉ append.
- **Rule #20 (Secret/PII Hygiene):** Tuyệt đối không đọc/lưu/in thô `JIRA_API_TOKEN`, `JIRA_PAT`, email thật vào lệnh, log, snapshot hay báo cáo; chỉ nạp từ biến môi trường của tiến trình hoặc nhận file export qua `--from-json`.
- **ADR-07 & L053 (Agnostic Core):** Không hardcode custom field hay từ khoá nghiệp vụ vào core script; sử dụng cấu hình từ `--ac-field` hoặc `.agent-project.json` (khoá `brd`) nếu có.
- **L006 & L070 (Halt on Missing Auth, Zero Speculation):** Khi thiếu biến môi trường xác thực Jira (`JIRA_URL` + `JIRA_EMAIL`/`JIRA_API_TOKEN` hoặc `JIRA_PAT`) và chưa có nguồn `--from-json` / MCP Jira, dừng ngay tại B0, báo rõ `JIRA_URL_MISSING` / `JIRA_AUTH_MISSING` kèm hướng dẫn cung cấp hợp lệ; không đoán URL hay nội dung ticket.

## 3. Definition of Done (DoD)
1. **B0 INTAKE:** Sinh `snapshot_gp2_2141.json` + `brd_source_gp2_2141.md` (đã mask PII/secret).
2. **B1 LINT:** Chạy `lint.py` (0 LLM token) sinh `lint_gp2_2141.json`.
3. **B2 AUDIT CHÉO:** Đối chiếu chéo các ticket trong Epic `GP2-2141` qua 3 lens (`COMPLETENESS`, `CONSISTENCY`, `TESTABILITY`), kiểm chứng `comments` & `changelog` so với `description`.
4. **B3 SYSTEMATIZE & B4 TRACE:** Sinh `brd_systematized_gp2_2141.md` theo template chuẩn và pass `trace_check.py` (exit = 0) có biên lai `EV-...`.
5. **B5 DECISION GATE:** Pass `laya_gate.py` (`review` Mode B + `run --stage dg3` Mode A với controls chuẩn).
6. **B6 REPORT & S6 CLOSE:** Xuất `review_report_gp2_2141.md` kèm danh sách `Open Questions`, append `DONE` vào `05_progress_gp2_2141.md`, và pass `verify_governance.py`.
