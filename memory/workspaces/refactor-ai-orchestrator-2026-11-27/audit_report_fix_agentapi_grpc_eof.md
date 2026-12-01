---
tier: T2
suffix: fix_agentapi_grpc_eof
workspace: refactor-ai-orchestrator-2026-11-27
status: DONE
head_commit: 05a6066
dg3_summary: 06_laya_summary_dg3_20261201T090224.json
---

# Audit & Consolidated Report — `fix_agentapi_grpc_eof`

## 1. Line-by-Line Diff & Architecture Audit (`07f23cb..05a6066` — `EV-20261201T090007-8e70`)
- `internal/runner/antigravity_ls_discovery.go` (181 LOC, mới): Tách đơn trách nhiệm cho 3-tier Antigravity LS discovery:
  - **Tier 1 (Env):** Dùng `ANTIGRAVITY_LS_ADDRESS` + `ANTIGRAVITY_CSRF_TOKEN` nếu cả hai đều đã được set.
  - **Tier 2 (Daemon Metadata chính thức):** `discoverAntigravityFromDaemonFiles` quét `~/.gemini/{antigravity,antigravity-ide}/daemon/{hub,ls}_*.json` theo `ModTime` mới nhất, lấy tường minh `httpPort` + `csrfToken` và thăm dò sống bằng `probeAntigravityHTTPPort` (`POST /exa.language_server_pb.LanguageServerService/Heartbeat` trả `http.StatusOK`, timeout `500ms`), tự bỏ qua các file daemon chết và tuyệt đối không bao giờ chọn `httpsPort` TLS.
  - **Tier 3 (Fallback `ps` + `lsof`):** `selectAntigravityLSProcess` ghép chặt `(PID, csrfToken)` từ cùng một tiến trình (ưu tiên `--subclient_type hub`), tránh lệch cặp PID/token giữa IDE và Hub; thu thập mọi cổng `127.0.0.1:<port>` từ `lsof` và thăm dò từng cổng bằng `probeAntigravityHTTPPort` để chọn đúng cổng plaintext HTTP/2 gRPC.
- `internal/runner/antigravity_agentapi_hidden.go` (272 LOC): Gỡ bỏ hàm `resolveAntigravityLSConnection` cũ (chọn mù dòng đầu `lsof`).
- `internal/runner/antigravity_hidden_unit_test.go` (163 LOC): Bổ sung `TestDiscoverAntigravityFromDaemonFiles_PrefersLiveHTTPPortOverStaleAndTLS` (2 TCP server thật giả lập cổng TLS `400` vs cổng HTTP `200`, file chết vs sống) và `TestSelectAntigravityLSProcess_PairsHubPIDWithHubToken`.

## 2. Concurrency, Race & Edge-Case Review
- `go test -race -count=1 ./internal/runner/... ./internal/webui/...` (`EV-20261201T090045-acf6`): không phát sinh data race.
- Mọi HTTP probe dùng `context.WithTimeout(ctx, 500*time.Millisecond)` và luôn đóng `resp.Body.Close()`, không rò rỉ file descriptor hay chặn lâu khi daemon cũ đã chết.

## 3. Physical Validation Evidence (Post-Final-Commit `05a6066`)
| Kiểm tra | Lệnh thực thi | Kết quả | Biên lai (`EV-...`) |
| :--- | :--- | :--- | :--- |
| Diff Stat (`07f23cb..05a6066`) | `git diff --stat 07f23cb..HEAD` | `exit=0` (13 files, +1390/-756) | `EV-20261201T090007-8e70` |
| Go Static Check | `go vet ./...` | `exit=0` | `EV-20261201T090007-4f29` |
| Runtime Daemon Check | `go run ./cmd/orchestrator daemon --once` | `exit=0` | `EV-20261201T090014-5311` |
| Binary Rebuild | `go build -o ./bin/orchestrator ./cmd/orchestrator` | `exit=0` | `EV-20261201T090018-70f0` |
| Full Go Unit Test Suite | `go test -count=1 ./...` | `exit=0` | `EV-20261201T090019-1cf8` |
| Go Race Detector Suite | `go test -race -count=1 ./internal/runner/... ./internal/webui/...` | `exit=0` | `EV-20261201T090045-acf6` |

- **Clean-Env Live E2E (`env -u ANTIGRAVITY_LS_ADDRESS -u ANTIGRAVITY_CSRF_TOKEN -u ANTIGRAVITY_AGENT ...`, port `18099`):** Khởi chạy binary thật trên môi trường xóa sạch toàn bộ biến môi trường Antigravity (giống 100% terminal `s055` của User), gọi `POST /api/v1/stories/1/brd-review` dùng đúng `gemini-4-argon-high` → trả `HTTP 200` sau `84,721ms` (`REQUEST_CHANGES`, `6` nhận xét AI, `4` FR, `3` NFR, `6` AC, `Systematized BRD` `4,386` ký tự) và ghi nhận bản ghi thành công vào SQLite `model_calls` (đối chiếu `EV-20261201T090045-acf6`).

## 4. Mục 4: Kiểm tra suy diễn & báo cáo láo (Anti-Hallucination & Security Gate)
- **Không suy diễn từ môi trường có sẵn ENV:** Đã tái hiện lỗi gốc trên cổng TLS `59576` (`error reading server preface: EOF`) và kiểm chứng thực tế trên tiến trình `./bin/orchestrator` khởi chạy qua `env -u ANTIGRAVITY_LS_ADDRESS -u ANTIGRAVITY_CSRF_TOKEN` với đúng model `gemini-4-argon-high` (đối chiếu `EV-20261201T090045-acf6`).
- **Đối chiếu biên lai vật lý:** Mọi kết quả build/vet/test/race đều gắn biên lai `EV-20261201T090007-8e70` .. `EV-20261201T090045-acf6` sinh sau commit cuối `05a6066`.
- **Security Gate:** `SECURITY_DIFF_SCAN_CLEAN`, không ghi raw `csrfToken` vào memory/logs (Rule #20), chỉ commit local `05a6066` (KHÔNG `git push`, Rule #15).

## 5. Decision Gate DG3 (`laya_gate.py` Post-Final-Commit `05a6066`)
- `06_laya_summary_dg3_20261201T090224.json` — `"gate": "PASS"` (`trusted_rounds: ["r1", "r2", "r3"]`, 5 claims `ACCEPT`: `V-LS-1`, `V-LS-2`, `V-LS-3`, `V-TRK-4`, `V-TRK-5`; đối chiếu `EV-20261201T090045-acf6`).

## 6. Self-Improvement Loop
- Đã ghi bài học mới `[2026-12-01]` vào `memory/global/lessons.md` về kiểm thử clean-env (`env -u`) và thăm dò giao thức từng cổng TCP khi khám phá daemon; tách riêng `antigravity_ls_discovery.go` (181 LOC) giữ file đơn trách nhiệm sạch sẽ.
