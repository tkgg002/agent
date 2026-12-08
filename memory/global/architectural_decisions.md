# Architectural Decision Records

> **Last Updated**: 2026-12-07
> **Maintained by**: /context-manager

## [ADR-01] Loại bỏ đồng bộ `CLAUDE.md` khỏi Hiến pháp lõi
- **Status**: Accepted
- **Context**: Duy trì đồng thời `GEMINI.md` và `CLAUDE.md` tạo drift luật và phình chi phí bảo trì; Claude Code được hỗ trợ qua lớp adapter thực thi chung 1 lõi hook.
- **Decision**: Gỡ Rule #8 (đồng bộ `CLAUDE.md`) nhưng giữ nguyên số hiệu mục `#8` để bảo toàn tham chiếu chéo `Rule #9–#22`; Claude Code dùng `hooks/claude/claude_hook_adapter.py` gọi trực tiếp `hooks/agy/agy_guard.py`.
- **Consequences**: Giảm drift văn bản Hiến pháp; mọi nâng cấp hook chỉ cần bảo trì tập trung tại `hooks/agy/agy_guard.py` và kiểm tra contract ánh xạ tại `claude_hook_adapter.py`.
- **References**: `GEMINI.md` (Rule #8), `.claude/settings.json`, `hooks/claude/claude_hook_adapter.py`.

---

## [ADR-03] Phân tầng Quy mô Tài liệu Workspace (`T0–T3`)
- **Status**: Accepted
- **Context**: Yêu cầu bộ tài liệu đầy đủ `00–14` cho mọi task gây quá tải thủ tục với hotfix nhỏ, trong khi bỏ hẳn hồ sơ lại gây "shadow analysis" mất truy vết.
- **Decision**: Chuẩn hóa 4 cấp `T0` (không tạo workspace), `T1` (`01/05/08`), `T2` (`T1` + `09_tasks_solution` + `audit_report` hợp nhất validation/report/6 phần audit), và `T3` (full doc set `00..14` + `audit_report`).
- **Consequences**: Cân bằng tốc độ và khả năng kiểm toán; cưỡng chế tự động bởi `tooling/verify_governance.py`.
- **References**: `GEMINI.md` (Rule #4), `tooling/verify_governance.py` (`TIER_RULES`), `skills/workspace-docs/SKILL.md`.

---

## [ADR-04] Neural Decision Gate Local Có Đối Chứng (`laya_gate.py` Mode A & Mode B)
- **Status**: Accepted
- **Context**: Tự đánh giá bằng cùng LLM sinh giải pháp dễ mắc thiên kiến xác nhận (rubber-stamping) và tốn LLM token.
- **Decision**: Chạy Neural Decision Engine local (0 LLM token: primary VegaML `:8222` + fallback System-2 Laya `:8200`) tại `DG0–DG3` với bắt buộc kiểm định `REF: path:start-end` khớp từng dòng đĩa và mẫu đối chứng (`>=2 control_false`, `>=1 control_true`, hoặc `corrupted_diff` ở Mode B).
- **Consequences**: Chặn trích dẫn bịa và phát hiện vòng chấm không đáng tin (`UNVALIDATED`); cần dịch vụ local `:8222`/`:8200` sẵn sàng.
- **References**: `GEMINI.md` (Rule #10), `tooling/laya_gate.py`, `tooling/laya_gate_lib/`.

---

## [ADR-07] Project-Agnostic Agent Core (`.agent-project.json`)
- **Status**: Accepted
- **Context**: `/agent` phục vụ đồng thời nhiều kho mã nguồn khác nhau (Go, TypeScript, Python, Fintech, CDC); hardcode tên service/port/lệnh vào core sẽ làm hỏng khả năng tái sử dụng.
- **Decision**: Cấm hardcode tên dự án, service, port hay lệnh build/test đặc thù vào core `agent/`; mọi cấu hình đặc thù dự án (`components`, `checks`, `test`, `runtime_check`, `review`, `brd`, `security`, `allowed_pentest_targets`) khai báo tại `<project-root>/.agent-project.json`.
- **Consequences**: Core dùng chung sạch cho mọi repo; bắt buộc từng repo đích duy trì `.agent-project.json` đầy đủ để H6/H7 không có điểm mù.
- **References**: `GEMINI.md` (Rule #3), `.agent-project.json`, `tooling/diff_review/scope.py`, `tooling/security_audit/surface_scan.py`.

---

## [ADR-08] Anti-Fake-Evidence, HTTP-Only Verdicts & Ground-Truth Enforcement
- **Status**: Accepted
- **Context**: Agent có thể tự viết verdict giả hoặc lấy kết quả lint/unit test suy diễn thành runtime thật.
- **Decision**: Mọi verdict Decision Gate chỉ sinh từ phản hồi HTTP thật (cấm hardcode verdict); mọi khẳng định `PASS`/`OK`/`runtime` trong báo cáo kiểm chứng phải trích biên lai `EV-*` do `tooling/evidence_run.py` tạo (kèm `src_fingerprint` SHA-256) và bị kiểm bởi Hook `H4c` + `H7`; `FLAG` chỉ được resolve qua `laya_gate.py resolve` kèm `REF:` ghi vào `04_decisions_*`.
- **Consequences**: Ngăn chặn triệt để báo cáo ảo; tăng yêu cầu kỷ luật thu thập biên lai thật trước khi viết `audit_report_*.md`.
- **References**: `tooling/evidence_run.py`, `tooling/laya_gate.py`, `hooks/agy/agy_guard.py` (`claim_issues`).

---

## Deprecated ADRs
<!-- Di chuyển các ADR không còn hiệu lực xuống đây thay vì xóa -->
