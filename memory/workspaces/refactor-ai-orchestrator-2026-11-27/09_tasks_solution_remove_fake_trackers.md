---
tier: T2
suffix: remove_fake_trackers
workspace: refactor-ai-orchestrator-2026-11-27
status: S3_PROPOSED
---

# 09 · Solution & Code Demo — `remove_fake_trackers`

## 1. Phân tích Nguyên nhân Gốc (Ánh xạ 1-1 `F1..F4` với `file:line`)

| ID | Phát hiện thực tế (`file:line`) | Giải pháp tối ưu duy nhất |
| :--- | :--- | :--- |
| **F1** | `internal/webui/task_chat.go:1266-1328`: `defaultTrackerConnections()` hardcode 3 kết nối giả (`https://gpay-datahub.atlassian.net`, `api.linear.app`, `org/workspace`, `Verified Ready`) và `loadTrackerConnections()` tự tạo lại cả 3 khi file trống/xóa hết. | Xóa hoàn toàn `defaultTrackerConnections()`. Trả `[]TrackerConnectionDTO{}` khi trống; khi đọc `.orchestrator/tracker_connections.json`, tự lọc xóa 3 bản ghi seed giả legacy (`isLegacyFakeTracker`) và ghi sạch lại đĩa. |
| **F2** | `internal/webui/task_chat.go:1379-1448`: `POST /api/trackers` bỏ mất API token thật, tự chế URL `https://<proj>.atlassian.net` nếu trống và gán cứng `Status: "connected"`. | Bắt buộc `base_url` hợp lệ (`http://` / `https://`, trả `400` nếu thiếu), lưu token thật vào `s.resolveSecretStore().Set(ctx, trackerSecretKey(id), token)` (chỉ ghi `MaskedToken` vào JSON), đặt `Status: "unverified"` cho tới khi test HTTP thật qua. |
| **F3** | `internal/webui/task_chat.go:1456-1475`: `handleTrackerTestConnection` không gọi HTTP, luôn trả `ok: true, status: "connected"` giả. | Gọi HTTP thật với timeout `10s` theo provider (Jira `/rest/api/3/myself` → `/rest/api/2/myself`, GitHub `GET <base_url>` / `/user`, Linear GraphQL `{ viewer { id name } }`), cập nhật trạng thái `connected`/`error` vào đĩa và trả HTTP `502` với thông điệp lỗi thật nếu thất bại. |
| **F4** | `internal/webui/task_chat.go:1479-1585`: `handleTrackerIssues` trả cứng `DH-405`, `PLAT-208` và bịa `<PROJ>-101`. | Xóa sạch danh mục giả; gọi API thật của Jira/GitHub/Linear theo connection đã chọn; trả `[]` khi chưa có tracker hoặc HTTP `502` kèm lỗi thật khi API thất bại. |

---

## 2. Code Demo (Tách gọn sang `internal/webui/tracker_service.go`, chờ User APPROVE)

```go
func isLegacyFakeTracker(c TrackerConnectionDTO) bool {
	if c.ID == "conn-jira-datahub" || c.ID == "conn-linear-platform" || c.ID == "conn-github-cdc" {
		if strings.Contains(c.BaseURL, "gpay-datahub.atlassian.net") ||
			strings.Contains(c.AccountEmail, "@datahub.local") ||
			c.LastVerifiedAt == "Verified Ready" {
			return true
		}
	}
	return false
}

func (s *Server) loadTrackerConnections() []TrackerConnectionDTO {
	raw, err := os.ReadFile(s.trackerConnectionsPath())
	if err != nil || len(raw) == 0 {
		return []TrackerConnectionDTO{}
	}
	var list []TrackerConnectionDTO
	if err := json.Unmarshal(raw, &list); err != nil {
		return []TrackerConnectionDTO{}
	}
	cleaned := make([]TrackerConnectionDTO, 0, len(list))
	removedFake := false
	for _, c := range list {
		if isLegacyFakeTracker(c) {
			removedFake = true
			continue
		}
		c.MaskedToken = maskTrackerToken(c.MaskedToken)
		cleaned = append(cleaned, c)
	}
	if removedFake {
		_ = s.saveTrackerConnections(cleaned)
	}
	return cleaned
}

func (s *Server) verifyTrackerEndpoint(ctx context.Context, conn TrackerConnectionDTO, token string) (int, string, error) {
	base := strings.TrimRight(strings.TrimSpace(conn.BaseURL), "/")
	if base == "" || (!strings.HasPrefix(base, "http://") && !strings.HasPrefix(base, "https://")) {
		return 0, "", fmt.Errorf("base_url không hợp lệ: %q (phải bắt đầu bằng http:// hoặc https://)", conn.BaseURL)
	}
	client := &http.Client{Timeout: 10 * time.Second}
	switch strings.ToLower(strings.TrimSpace(conn.Provider)) {
	case "github":
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, base, nil)
		if err != nil {
			return 0, "", err
		}
		req.Header.Set("Accept", "application/vnd.github+json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		resp, err := client.Do(req)
		if err != nil {
			return 0, "", err
		}
		defer resp.Body.Close()
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return resp.StatusCode, "", fmt.Errorf("GitHub HTTP %d tại %s", resp.StatusCode, base)
		}
		return resp.StatusCode, fmt.Sprintf("Kết nối GitHub thật thành công (HTTP %d).", resp.StatusCode), nil

	case "linear":
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, base, strings.NewReader(`{"query":"{ viewer { id name } }"}`))
		if err != nil {
			return 0, "", err
		}
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", token)
		}
		resp, err := client.Do(req)
		if err != nil {
			return 0, "", err
		}
		defer resp.Body.Close()
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return resp.StatusCode, "", fmt.Errorf("Linear HTTP %d tại %s", resp.StatusCode, base)
		}
		return resp.StatusCode, fmt.Sprintf("Kết nối Linear thật thành công (HTTP %d).", resp.StatusCode), nil

	default: // jira
		for _, suffix := range []string{"/rest/api/3/myself", "/rest/api/2/myself"} {
			endpoint := base + suffix
			req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
			if err != nil {
				return 0, "", err
			}
			req.Header.Set("Accept", "application/json")
			if token != "" && strings.TrimSpace(conn.AccountEmail) != "" {
				req.SetBasicAuth(strings.TrimSpace(conn.AccountEmail), token)
			} else if token != "" {
				req.Header.Set("Authorization", "Bearer "+token)
			}
			resp, err := client.Do(req)
			if err != nil {
				return 0, "", err
			}
			_ = resp.Body.Close()
			if resp.StatusCode >= 200 && resp.StatusCode < 300 {
				return resp.StatusCode, fmt.Sprintf("Xác thực Jira thật thành công (HTTP %d tại %s).", resp.StatusCode, suffix), nil
			}
			if resp.StatusCode != http.StatusNotFound {
				return resp.StatusCode, "", fmt.Errorf("Jira HTTP %d tại %s", resp.StatusCode, endpoint)
			}
		}
		return http.StatusNotFound, "", fmt.Errorf("Jira không phản hồi 2xx tại %s/rest/api/{3,2}/myself", base)
	}
}
```
