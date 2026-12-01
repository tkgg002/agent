---
tier: T2
suffix: fix_agentapi_grpc_eof
workspace: refactor-ai-orchestrator-2026-11-27
status: S5_AUDIT
---

# 08 · Tasks — `fix_agentapi_grpc_eof`

- [x] **T1 — Sửa triệt để `resolveAntigravityLSConnection()` chọn đúng `httpPort` và đúng cặp `(PID, csrfToken)` (`internal/runner/antigravity_agentapi_hidden.go`)**
  - *Context:* `internal/runner/antigravity_agentapi_hidden.go:84-143`.
  - *Mô tả:* Cài đặt cơ chế khám phá 3 tầng an toàn:
    1. Nếu `ANTIGRAVITY_LS_ADDRESS` + `ANTIGRAVITY_CSRF_TOKEN` đều có sẵn trong env → trả về ngay.
    2. Quét tệp daemon metadata chính thức `~/.gemini/{antigravity,antigravity-ide}/daemon/{hub,ls}_*.json` (ưu tiên `antigravity` trước `antigravity-ide`, ưu tiên `hub_*.json` trước `ls_*.json`, sắp xếp theo `ModTime` mới nhất), đọc `httpPort` + `csrfToken` và thăm dò sống bằng `probeAntigravityHTTPPort(ctx, port, token)` (`POST http://127.0.0.1:<port>/exa.language_server_pb.LanguageServerService/Heartbeat` trả HTTP `200`, timeout `500ms`) → bỏ qua mọi tệp daemon cũ đã chết và tuyệt đối không bao giờ chọn `httpsPort` TLS.
    3. Fallback `ps` + `lsof`: tách biến riêng `(hubPID, hubToken)` và `(fallbackPID, fallbackToken)` để PID và CSRF token luôn thuộc cùng 1 tiến trình; gom mọi cổng `127.0.0.1:<port>` từ `lsof` và thăm dò bằng `probeAntigravityHTTPPort` để chọn đúng cổng plaintext HTTP/2 gRPC trả HTTP `200`.
  - *DoD:* Khi chạy không có `ANTIGRAVITY_LS_ADDRESS` & `ANTIGRAVITY_CSRF_TOKEN`, `resolveAntigravityLSConnection()` trả về đúng `localhost:<httpPort>` (`59577`), không bao giờ chọn `httpsPort` (`59576`).

- [x] **T2 — Bổ sung Unit Test + Clean-Env Integration Test & Kiểm Chứng Runtime Thực Tế (`internal/runner/`)**
  - *Context:* `internal/runner/antigravity_hidden_unit_test.go`, `internal/runner/antigravity_agentapi_hidden_test.go`.
  - *Mô tả:*
    1. Viết unit test mock đồng thời 2 listener thật (1 cổng trả HTTP 400 TLS-mismatch giả lập `httpsPort`, 1 cổng trả HTTP 200 `/Heartbeat` giả lập `httpPort`) + 2 file `hub_stale.json` (chết) và `hub_live.json` (sống) để xác nhận Tier 2 chọn đúng `httpPort` sống và bỏ qua file chết/cổng TLS.
    2. Viết unit test cho parser `ps` nhiều dòng (`ide` trước `hub`) chứng minh không bị lệch cặp `(hubPID, hubToken)`.
    3. Rebuild `./bin/orchestrator`, khởi chạy kiểm chứng trực tiếp bằng **`env -u ANTIGRAVITY_LS_ADDRESS -u ANTIGRAVITY_CSRF_TOKEN`** gọi thật `POST /api/v1/stories/{id}/brd-review` với `gemini-4-argon-high` (bắt buộc không kế thừa env của Agent!) → xác nhận HTTP `200` + SQLite `model_calls` trạng thái `REAL_LLM_OK`.
  - *DoD:* `go test -race -count=1 ./internal/runner/...`, `go test -count=1 ./...`, live clean-env `env -u` smoke PASS, `DG3 PASS`, `verify_governance.py PASSED 🟢`.
