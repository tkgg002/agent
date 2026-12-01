---
tier: T2
suffix: remove_fake_trackers
workspace: refactor-ai-orchestrator-2026-11-27
status: S5_AUDIT
---

# 08 · Tasks — `remove_fake_trackers`

- [x] **T1 — Xóa sạch 3 Tracker giả & tách `internal/webui/tracker_service.go` gọi HTTP thật + lưu token qua `SecretStore`**
  - *Context:* `internal/webui/task_chat.go:1266-1585`, `internal/webui/server.go:305-311, 762-764`, `internal/secretstore/store.go`.
  - *Mô tả:*
    1. Xóa hoàn toàn `defaultTrackerConnections()`, các seed giả (`conn-jira-datahub` / `gpay-datahub.atlassian.net` / `conn-linear-platform` / `conn-github-cdc`), và các ticket bịa (`DH-405`, `PLAT-208`, `<PROJ>-101`).
    2. `loadTrackerConnections()` trả `[]` khi rỗng (không tự seed), tự dọn sạch 3 bản ghi seed giả legacy còn tồn trong `.orchestrator/tracker_connections.json` khi khởi động/đọc.
    3. `POST /api/trackers` validate `base_url` (`http://` hoặc `https://`, trả `400` nếu thiếu — cấm tự chế URL), lưu token thật vào `s.resolveSecretStore().Set(ctx, "tracker_token_"+id, token)`, đặt trạng thái `unverified` (chưa đánh dấu `connected` khi chưa verify thật). `DELETE /api/trackers` xóa cả secret trong `SecretStore`.
    4. `POST /api/trackers/test` gọi HTTP thật tới Jira (`/rest/api/3/myself` → fallback `/rest/api/2/myself`), GitHub (`GET <base_url>` hoặc `/user`), hoặc Linear (`POST <base_url>` GraphQL `{ viewer { id name } }`), cập nhật trạng thái `connected` hoặc `error` xuống đĩa và trả HTTP `502` với thông điệp lỗi thật nếu kết nối thất bại.
    5. `GET /api/trackers/issues` gọi API thật của Jira/GitHub/Linear theo tracker đã chọn; trả `[]` nếu chưa cấu hình tracker, hoặc HTTP `502` kèm lỗi thật nếu API báo lỗi.
  - *DoD:* `go test -race -count=1 ./internal/webui/...` với `httptest.NewServer` kiểm chứng đầy đủ nhánh thật (200 thật + 401/404/500 thật + 0 seed giả khi trống).

- [x] **T2 — Cập nhật UI `SettingsIntegrations.tsx` hiển thị trạng thái thật & lỗi kết nối thật + rebuild UI/binary**
  - *Context:* `web/src/components/SettingsIntegrations.tsx:210-360`, `web/src/api/legacyClient.ts:102-122`, `internal/webui/server_test.go:896-942`.
  - *Mô tả:* Hiển thị badge `tr.status` (`connected` / `unverified` / `error`) và `tr.last_verified_at` thật trên từng thẻ Tracker, reload danh sách ngay sau `"Kiểm tra kết nối"`, cập nhật `server_test.go:896-942` dùng `httptest.NewServer` thật thay vì `enterprise-datahub.atlassian.net`, rebuild `web/` dist + `./bin/orchestrator`.
  - *DoD:* `npm run typecheck && npm test && npm run build`, `go test -count=1 ./...`, live verify `GET /api/trackers` trả `[]` sạch bóng `gpay-datahub.atlassian.net`, `POST /api/trackers/test` báo lỗi thật khi trỏ URL chết và `200 OK` khi trỏ server thật.
