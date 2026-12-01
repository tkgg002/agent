---
tier: T2
suffix: fix_agentapi_grpc_eof
workspace: refactor-ai-orchestrator-2026-11-27
status: S3_PROPOSED
---

# 09 · Solution & Code Demo — `fix_agentapi_grpc_eof`

## 1. Phân tích Nguyên nhân Gốc (Ánh xạ 1-1 `F1..F3` với `file:line` & Runtime)

| ID | Phát hiện thực tế (`file:line` + Runtime Proof) | Giải pháp tối ưu duy nhất |
| :--- | :--- | :--- |
| **F1** | `internal/runner/antigravity_agentapi_hidden.go:128-141`: Khi chạy `./bin/orchestrator` ở terminal độc lập (`ANTIGRAVITY_LS_ADDRESS` chưa set), `resolveAntigravityLSConnection()` chạy `lsof -nP -a -p 69460 -iTCP -sTCP:LISTEN` và **`break` ngay dòng `127.0.0.1:` đầu tiên** → trúng cổng **`59576` (`httpsPort` — TLS)** thay vì **`59577` (`httpPort` — HTTP/2 h2c gRPC)**. Tái hiện trực tiếp trên `localhost:59576` trả đúng 100% lỗi `failed to fetch available models: rpc error: code = Unavailable desc = connection error: desc = "error reading server preface: EOF"`; trong khi `localhost:59577` trả `Heartbeat HTTP 200 OK` và `agentapi --model=gemini-4-argon-high` trả `RC=0` + `conversationId` thật. | Chuyển `resolveAntigravityLSConnection()` sang **khám phá 3 tầng có thăm dò giao thức sống (`probeAntigravityHTTPPort`)**: (1) Env `ANTIGRAVITY_LS_ADDRESS` + `ANTIGRAVITY_CSRF_TOKEN`; (2) Đọc tệp metadata daemon chính thức `~/.gemini/{antigravity,antigravity-ide}/daemon/{hub,ls}_*.json` lấy tường minh `httpPort` + `csrfToken`, xác minh sống qua `POST /exa.language_server_pb.LanguageServerService/Heartbeat` == HTTP `200`; (3) Fallback `ps` + `lsof` thu thập mọi cổng `127.0.0.1:<port>` và thăm dò từng cổng tới khi tìm thấy cổng plaintext HTTP/2 trả HTTP `200`. |
| **F2** | `internal/runner/antigravity_agentapi_hidden.go:98-126`: Vòng lặp quét `ps` ghi đè `targetPID = pidCandidate` ở mọi dòng `language_server`, nhưng lại chặn `if csrfToken == ""` → nếu tiến trình IDE (`language_server_macos_arm`, PID `3183`/`10103`) xuất hiện trước Hub (`--subclient_type hub`, PID `69460`) thì `targetPID` thuộc Hub nhưng `csrfToken` lại thuộc IDE! | Tách hàm thuần `selectAntigravityLSProcess(psOutput string)` giữ riêng cặp `(hubPID, hubToken)` và `(fallbackPID, fallbackToken)` → đảm bảo `targetPID` và `csrfToken` **luôn thuộc cùng một tiến trình** và ưu tiên `--subclient_type hub`. |
| **F3** | `internal/runner/antigravity_agentapi_hidden_test.go:17-37` & phiên test trình duyệt trước chạy trong shell của Agent (vốn có sẵn `ANTIGRAVITY_LS_ADDRESS=localhost:59577` trong `os.Environ()`), không hề phủ nhánh discovery sạch của terminal người dùng. | Bổ sung unit tests trong `antigravity_hidden_unit_test.go` (giả lập đồng thời cổng HTTPS 400 + cổng HTTP 200 `/Heartbeat`, file `hub_stale.json` chết vs `hub_live.json` sống, và `ps` đa tiến trình `ide` trước `hub`) + chạy kiểm chứng thực tế bằng `env -u ANTIGRAVITY_LS_ADDRESS -u ANTIGRAVITY_CSRF_TOKEN` gọi thật `gemini-4-argon-high` qua `/brd_review`. |

---

## 2. Code Demo (Chờ User APPROVE trước khi sửa source code)

### Code Demo 1 — 3-Tier Discovery + Live HTTP Heartbeat Probe (`internal/runner/antigravity_agentapi_hidden.go`)
```go
type antigravityDaemonMeta struct {
	PID       int    `json:"pid"`
	HTTPSPort int    `json:"httpsPort"`
	HTTPPort  int    `json:"httpPort"`
	CSRFToken string `json:"csrfToken"`
}

func probeAntigravityHTTPPort(ctx context.Context, addr, csrfToken string) bool {
	addr = strings.TrimSpace(strings.TrimPrefix(strings.TrimPrefix(addr, "http://"), "https://"))
	if addr == "" || strings.TrimSpace(csrfToken) == "" {
		return false
	}
	probeCtx, cancel := context.WithTimeout(ctx, 500*time.Millisecond)
	defer cancel()
	endpoint := fmt.Sprintf("http://%s/exa.language_server_pb.LanguageServerService/Heartbeat", addr)
	req, err := http.NewRequestWithContext(probeCtx, http.MethodPost, endpoint, bytes.NewReader([]byte(`{}`)))
	if err != nil {
		return false
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-codeium-csrf-token", csrfToken)
	resp, err := http.DefaultClient.Do(req)
	if err != nil || resp == nil {
		return false
	}
	_ = resp.Body.Close()
	return resp.StatusCode == http.StatusOK
}

func discoverAntigravityFromDaemonFiles(ctx context.Context, homeDir string) (lsAddr, csrfToken string) {
	if strings.TrimSpace(homeDir) == "" {
		return "", ""
	}
	patterns := []string{
		filepath.Join(homeDir, ".gemini", "antigravity", "daemon", "hub_*.json"),
		filepath.Join(homeDir, ".gemini", "antigravity", "daemon", "ls_*.json"),
		filepath.Join(homeDir, ".gemini", "antigravity-ide", "daemon", "hub_*.json"),
		filepath.Join(homeDir, ".gemini", "antigravity-ide", "daemon", "ls_*.json"),
	}
	for _, pat := range patterns {
		matches, _ := filepath.Glob(pat)
		sort.Slice(matches, func(i, j int) bool {
			fi, _ := os.Stat(matches[i])
			fj, _ := os.Stat(matches[j])
			if fi == nil || fj == nil {
				return matches[i] > matches[j]
			}
			return fi.ModTime().After(fj.ModTime())
		})
		for _, path := range matches {
			raw, err := os.ReadFile(path)
			if err != nil || len(raw) == 0 {
				continue
			}
			var meta antigravityDaemonMeta
			if err := json.Unmarshal(raw, &meta); err != nil {
				continue
			}
			tok := strings.TrimSpace(meta.CSRFToken)
			if meta.HTTPPort <= 0 || tok == "" {
				continue
			}
			addr := fmt.Sprintf("localhost:%d", meta.HTTPPort)
			if probeAntigravityHTTPPort(ctx, addr, tok) {
				return addr, tok
			}
		}
	}
	return "", ""
}

func selectAntigravityLSProcess(psOut string) (pid, token string) {
	var fallbackPID, fallbackToken string
	for _, line := range strings.Split(psOut, "\n") {
		trimmed := strings.TrimSpace(line)
		if !strings.Contains(trimmed, "language_server") || !strings.Contains(trimmed, "--csrf_token") {
			continue
		}
		fields := strings.Fields(trimmed)
		if len(fields) < 2 {
			continue
		}
		pidCandidate := fields[0]
		var tokenCandidate string
		for i := 1; i < len(fields); i++ {
			if fields[i] == "--csrf_token" && i+1 < len(fields) {
				tokenCandidate = fields[i+1]
				break
			}
		}
		if tokenCandidate == "" {
			continue
		}
		if strings.Contains(trimmed, "--subclient_type hub") {
			return pidCandidate, tokenCandidate
		}
		if fallbackPID == "" {
			fallbackPID, fallbackToken = pidCandidate, tokenCandidate
		}
	}
	return fallbackPID, fallbackToken
}

func resolveAntigravityLSConnection() (lsAddr, csrfToken string) {
	lsAddr = strings.TrimSpace(os.Getenv("ANTIGRAVITY_LS_ADDRESS"))
	csrfToken = strings.TrimSpace(os.Getenv("ANTIGRAVITY_CSRF_TOKEN"))
	if lsAddr != "" && csrfToken != "" {
		return lsAddr, csrfToken
	}

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	// Tier 2: Official daemon metadata (~/.gemini/antigravity/daemon/hub_*.json) verified live via Heartbeat HTTP 200
	if lsAddr == "" {
		if dAddr, dTok := discoverAntigravityFromDaemonFiles(ctx, os.Getenv("HOME")); dAddr != "" {
			if csrfToken == "" {
				csrfToken = dTok
			}
			return dAddr, csrfToken
		}
	}

	// Tier 3: ps + lsof fallback with paired (PID, csrfToken) and per-port Heartbeat HTTP 200 probing
	psOut, err := executil.CommandContext(ctx, "ps", "-ax", "-o", "pid=,command=").Output()
	if err != nil {
		return lsAddr, csrfToken
	}
	targetPID, procToken := selectAntigravityLSProcess(string(psOut))
	if csrfToken == "" {
		csrfToken = procToken
	}
	if lsAddr == "" && targetPID != "" {
		lsofOut, lsofErr := executil.CommandContext(ctx, "lsof", "-nP", "-a", "-p", targetPID, "-iTCP", "-sTCP:LISTEN").Output()
		if lsofErr == nil {
			seen := make(map[string]bool)
			var candidates []string
			for _, line := range strings.Split(string(lsofOut), "\n") {
				if idx := strings.LastIndex(line, "127.0.0.1:"); idx >= 0 {
					portPart := strings.Fields(line[idx+len("127.0.0.1:"):])
					if len(portPart) > 0 && portPart[0] != "" && !seen[portPart[0]] {
						seen[portPart[0]] = true
						candidates = append(candidates, "localhost:"+portPart[0])
					}
				}
			}
			for _, cand := range candidates {
				if probeAntigravityHTTPPort(ctx, cand, csrfToken) {
					return cand, csrfToken
				}
			}
		}
	}
	return lsAddr, csrfToken
}
```

### Code Demo 2 — Unit Tests cho Clean-Env Daemon Discovery & Multi-Process Pairing (`internal/runner/antigravity_hidden_unit_test.go`)
```go
func TestDiscoverAntigravityFromDaemonFiles_PrefersLiveHTTPPortOverStaleAndTLS(t *testing.T) {
	// Listener 1: mô phỏng httpsPort trả HTTP 400 (TLS mismatch)
	// Listener 2: mô phỏng httpPort trả HTTP 200 trên /Heartbeat khi đúng x-codeium-csrf-token
	// Ghi 2 tệp hub_stale.json (port đóng) và hub_live.json (httpsPort=port1, httpPort=port2)
	// Xác nhận discoverAntigravityFromDaemonFiles trả về chính xác localhost:<port2> & token sống
}

func TestSelectAntigravityLSProcess_PairsHubPIDWithHubToken(t *testing.T) {
	ps := "3183 /.../language_server_macos_arm --csrf_token tok-ide --subclient_type ide\n" +
		"69460 /.../language_server --csrf_token tok-hub --subclient_type hub\n"
	pid, tok := selectAntigravityLSProcess(ps)
	// Xác nhận pid == "69460" && tok == "tok-hub" (không bị lấy nhầm tok-ide)
}
```

## 3. Kế hoạch Kiểm Chứng Sau Khi Anh APPROVE (Bắt buộc xóa sạch ENV của Agent)
1. `go test -race -count=1 ./internal/runner/...` (kiểm chứng cả unit test lẫn clean-env discovery).
2. Rebuild `./bin/orchestrator`.
3. Chạy kiểm thử thực tế với **`env -u ANTIGRAVITY_LS_ADDRESS -u ANTIGRAVITY_CSRF_TOKEN`** (mô phỏng chính xác 100% cửa sổ terminal `s055` của anh!) gọi thật `POST /api/v1/stories/{id}/brd-review` dùng đúng `gemini-4-argon-high` → xác nhận HTTP `200`, báo cáo `ai_review` đầy đủ và dòng `REAL_LLM_OK` trong SQLite `model_calls`.
