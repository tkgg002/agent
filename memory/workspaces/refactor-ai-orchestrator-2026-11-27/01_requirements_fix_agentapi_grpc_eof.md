---
tier: T2
suffix: fix_agentapi_grpc_eof
workspace: refactor-ai-orchestrator-2026-11-27
status: S1_INTAKE
---

# 01 · Requirements — `fix_agentapi_grpc_eof`

## 1. Triệu chứng thực tế User gặp phải (2026-12-01)
Khi User chạy `./bin/orchestrator ui --addr 127.0.0.1:8090` từ cửa sổ terminal độc lập (`s055`) và bấm `Chạy /brd_review` trên `story2`, hệ thống báo lỗi:
> `LLM (antigravity/gemini-4-argon-high) trả lỗi (không fallback regex giả): antigravity native error: exit status 1 ({ "response": {}, "error": "failed to fetch available models: rpc error: code = Unavailable desc = connection error: desc = \"error reading server preface: EOF\"" })`

## 2. Nguyên nhân gốc đã kiểm chứng vật lý (S2 VERIFIED — `file:line` + Runtime)
1. **Live SQLite (`ai-orchestrator/.orchestrator/queue.db`, bảng `model_calls` dòng 1–3):** Cả 3 lần gọi `story.brd_review` trên `story2` bằng `antigravity / gemini-4-argon-high` đều sập trong `113–420ms` với đúng chuỗi lỗi gRPC `error reading server preface: EOF`.
2. **Vì sao bài test trình duyệt hôm qua pass còn terminal thật của anh lại lỗi:**
   - Bên trong shell của Agent có sẵn `ANTIGRAVITY_LS_ADDRESS=localhost:59577` và `ANTIGRAVITY_CSRF_TOKEN=<set>` nên `resolveAntigravityLSConnection()` (`internal/runner/antigravity_agentapi_hidden.go:85-88`) trả sớm nhánh `os.Getenv`, **chưa từng chạy qua nhánh fallback `ps` + `lsof` (dòng 91–141)**!
   - Khi anh chạy `./bin/orchestrator` ở terminal sạch (`s055`, không có 2 biến môi trường này), hàm rơi vào `antigravity_agentapi_hidden.go:129-140`: chạy `lsof -nP -a -p 69460 -iTCP -sTCP:LISTEN` và **chọn mù dòng `127.0.0.1:` ĐẦU TIÊN** là cổng **`59576` (`httpsPort` — TLS!)** thay vì cổng **`59577` (`httpPort` — plaintext HTTP/2 h2c gRPC!)**.
   - Đối chứng trực tiếp bằng `lsof` + `~/.gemini/antigravity/daemon/hub_59577.json` + HTTP probe + `agentapi`:
     - Cổng `59576` (`httpsPort`): `HTTP/1.0 400 Bad Request — Client sent an HTTP request to an HTTPS server.` Khi trỏ `ANTIGRAVITY_LS_ADDRESS=localhost:59576` → `agentapi` tái hiện 100% lỗi `error reading server preface: EOF`.
     - Cổng `59577` (`httpPort`): `POST http://127.0.0.1:59577/exa.language_server_pb.LanguageServerService/Heartbeat` trả **`HTTP/1.1 200 OK`**, và `agentapi new-conversation --model=gemini-4-argon-high` trên `localhost:59577` trả **`RC=0`** kèm `conversationId` hợp lệ!
3. **Lỗi ẩn thứ 2 tại `antigravity_agentapi_hidden.go:119-125`:** Khi `ps` liệt kê nhiều tiến trình `language_server` (cả IDE PID `3183`/`10103` và Hub PID `69460`), điều kiện `if csrfToken == ""` giữ lại token của tiến trình đầu tiên (IDE) trong khi `targetPID` bị ghi đè sang tiến trình `--subclient_type hub` → lệch cặp PID/token!

## 3. Ràng buộc Kỹ thuật (Technical Constraints từ Lessons)
- **Clean-Env Discovery & Protocol Probe (`L126`, `L068`):** (1) Ưu tiên đọc metadata chính thức `~/.gemini/{antigravity,antigravity-ide}/daemon/{hub,ls}_*.json` lấy `httpPort` + `csrfToken`, xác minh sống bằng `Heartbeat` HTTP `200`; (2) Fallback `ps` + `lsof` bắt buộc ghép chặt `(hubPID, hubToken)` cùng 1 tiến trình và thăm dò từng cổng TCP tìm đúng cổng trả `Heartbeat` HTTP `200`; (3) Test bắt buộc xóa sạch `ANTIGRAVITY_LS_ADDRESS` & `ANTIGRAVITY_CSRF_TOKEN` (`env -u` / `t.Setenv(..., "")`).
- **Zero Secrets in Memory (`Rule #20`):** Tuyệt đối không lưu raw `csrfToken` vào tài liệu/log.
- **Propose-Only (`L055`):** Chạy đủ `DG0` + `DG1/DG2` và chờ User `APPROVE` trước khi sửa mã nguồn.
