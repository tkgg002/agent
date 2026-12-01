---
tier: T2
suffix: remove_fake_trackers
workspace: refactor-ai-orchestrator-2026-11-27
status: S1_INTAKE
---

# 01 · Requirements — `remove_fake_trackers`

## 1. Yêu cầu trực tiếp từ User (2026-12-01)
User truy cập URL `https://gpay-datahub.atlassian.net/` hiển thị trong `Settings -> Jira / Trackers` và gặp lỗi `Page unavailable — Your Atlassian Cloud site is currently unavailable`, phản ánh đây là cấu hình mockup giả láo.

## 2. Phát hiện gốc đã kiểm chứng vật lý (S2 VERIFIED — `file:line`)
1. `internal/webui/task_chat.go:1266-1308` (`defaultTrackerConnections`): Hardcode sẵn **3 kết nối Tracker giả** (`conn-jira-datahub` → `https://gpay-datahub.atlassian.net`, `conn-linear-platform` → `https://api.linear.app/graphql`, `conn-github-cdc` → `https://api.github.com/repos/org/workspace`) với token giả (`ata***9x`, `lin***4k`, `ghp***7m`), email giả (`*@datahub.local`), và trạng thái giả `"status": "connected"`, `"last_verified_at": "Verified Ready"`.
2. `internal/webui/task_chat.go:1310-1328` (`loadTrackerConnections`): Tự ghi đè 3 bản ghi giả này xuống `.orchestrator/tracker_connections.json` cả khi tệp không tồn tại lẫn khi người dùng đã xóa hết (`len(list) == 0`).
3. `internal/webui/task_chat.go:1456-1475` (`handleTrackerTestConnection`): **100% Mockup** — không gửi bất kỳ HTTP request nào, luôn trả `{"ok": true, "status": "connected"}` bất kể URL hay token sai/rỗng.
4. `internal/webui/task_chat.go:1479-1585` (`handleTrackerIssues`): **100% Mockup** — trả cứng 2 ticket bịa (`DH-405`, `PLAT-208`) và tự chế thêm ticket `<PROJ>-101` nếu không khớp.
5. `internal/webui/task_chat.go:1379-1448` (`POST /api/trackers`): Không lưu API token thật vào `SecretStore`, tự chế `https://<proj>.atlassian.net` nếu thiếu `base_url`, và gán cứng `Status: "connected"` không qua xác thực.

## 3. Ràng buộc Kỹ thuật (Technical Constraints)
- **Zero Mockup / Zero Fake Seed (`L125`, `L068`):** Xóa hoàn toàn `defaultTrackerConnections()`, tự lọc bỏ 3 bản ghi giả legacy khi đọc `.orchestrator/tracker_connections.json`, không bao giờ tự seed lại khi rỗng.
- **Real HTTP Verification & Real Secret Storage (`Rule #20`):** Lưu API token thật vào `s.resolveSecretStore()` (`Keychain` / `Env` / `Memory` khi test), chỉ lưu `MaskedToken` trên đĩa JSON; `POST /api/trackers/test` và `GET /api/trackers/issues` gọi HTTP thật tới Jira/GitHub/Linear, báo lỗi HTTP `502` thật khi thất bại.
- **Single-Responsibility Module (`L058`):** Tách logic Tracker khỏi `task_chat.go` (1585 LOC) sang `internal/webui/tracker_service.go` (`<= 300 LOC`).
- **Propose-Only (`L055`):** Chờ User `APPROVE` trước khi sửa source code.
