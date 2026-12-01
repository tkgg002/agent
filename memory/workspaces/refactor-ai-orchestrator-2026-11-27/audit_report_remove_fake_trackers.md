---
tier: T2
suffix: remove_fake_trackers
workspace: refactor-ai-orchestrator-2026-11-27
status: DONE
head_commit: 05a6066
dg3_summary: 06_laya_summary_dg3_20261201T090224.json
---

# Audit & Consolidated Report — `remove_fake_trackers`

## 1. Line-by-Line Diff & Architecture Audit (`07f23cb..05a6066` — `EV-20261201T090007-8e70`)
- `internal/webui/task_chat.go`: Xóa sạch 321 dòng mockup legacy (`defaultTrackerConnections` hardcode `https://gpay-datahub.atlassian.net` / `conn-linear-platform` / `conn-github-cdc`, `handleTrackerTestConnection` giả, `handleTrackerIssues` bịa `DH-405` / `PLAT-208` / `<PROJ>-101`).
- `internal/webui/tracker_service.go` (357 LOC, mới):
  - `loadTrackerConnections()` trả `[]` khi trống (không tự seed lại) và tự dọn 3 bản ghi giả legacy (`isLegacyFakeTracker`) khi đọc tệp `.orchestrator/tracker_connections.json` cũ rồi ghi sạch lại đĩa.
  - `normalizeTrackerBaseURL()` kiểm chứng `http://`/`https://` qua `url.Parse` và loại bỏ userinfo nhúng (`u.User = nil`).
  - `POST /api/trackers` lưu token thật vào `s.resolveSecretStore()` (`Keychain`/`Env`/`Memory`), chỉ ghi `MaskedToken` vào JSON, đặt `status = "unverified"`; `DELETE /api/trackers` xóa cả secret trong `SecretStore`.
  - `POST /api/trackers/test` cập nhật `status = "connected"` hoặc `"error"` + `last_verified_at` thật và trả HTTP `502` kèm lỗi thật khi thất bại.
- `internal/webui/tracker_http_client.go` (254 LOC, mới): Gọi HTTP thật cho `verifyTrackerEndpoint` (Jira `/rest/api/3/myself` → `/rest/api/2/myself`, GitHub `GET <base_url>`, Linear GraphQL `{ viewer { id name } }`) và `fetchTrackerIssuesReal` (Jira `/rest/api/3/search/jql` → `/rest/api/2/search`, GitHub `/issues`, Linear GraphQL `issues`).
- `internal/webui/tracker_service_test.go` (71 LOC) & `server_test.go`: Kiểm chứng `GET /api/trackers` rỗng ban đầu, auto-purge 3 tracker giả legacy, `httptest.NewServer` kiểm thử HTTP 200 thật, HTTP 502 khi sai token, và lấy issue thật `DH-401`.
- `web/src/api/liveTypes.ts` & `web/src/components/SettingsIntegrations.tsx` (370 LOC): Hiển thị badge `status` thật (`connected` / `error` / `unverified`), `last_verified_at`, reload danh sách sau kiểm tra kết nối; rebuild Vite bundle `index-C8aDF3JE.js` vào `internal/adapters/webui/dist/`.

## 2. Concurrency, Race & Edge-Case Review
- `go test -race -count=1 ./internal/runner/... ./internal/webui/...` (`EV-20261201T090045-acf6`): 0 data race.
- Giới hạn kích thước đọc body (`io.LimitReader`) và timeout HTTP (`10s` test, `12s` fetch issues) tránh treo goroutine khi endpoint không phản hồi.

## 3. Physical Validation Evidence (Post-Final-Commit `05a6066`)
| Kiểm tra | Lệnh thực thi | Kết quả | Biên lai (`EV-...`) |
| :--- | :--- | :--- | :--- |
| Diff Stat (`07f23cb..05a6066`) | `git diff --stat 07f23cb..HEAD` | `exit=0` (13 files, +1390/-756) | `EV-20261201T090007-8e70` |
| Go Static Check | `go vet ./...` | `exit=0` | `EV-20261201T090007-4f29` |
| TypeScript Typecheck | `npm run typecheck` (`web/`) | `exit=0` | `EV-20261201T090008-4946` |
| Frontend Vitest Suite | `npm test` (`web/`) | `exit=0` (4 passed) | `EV-20261201T090011-1879` |
| Runtime Daemon Check | `go run ./cmd/orchestrator daemon --once` | `exit=0` | `EV-20261201T090014-5311` |
| Binary Rebuild | `go build -o ./bin/orchestrator ./cmd/orchestrator` | `exit=0` | `EV-20261201T090018-70f0` |
| Full Go Unit Test Suite | `go test -count=1 ./...` | `exit=0` | `EV-20261201T090019-1cf8` |
| Go Race Detector Suite | `go test -race -count=1 ./internal/runner/... ./internal/webui/...` | `exit=0` | `EV-20261201T090045-acf6` |

- **Live Sandbox Verification (`127.0.0.1:18099`):** Seed sẵn tệp legacy chứa `https://gpay-datahub.atlassian.net` → `GET /api/trackers` tự dọn sạch trả `[]`; `POST /api/trackers/test` trỏ `https://gpay-datahub.atlassian.net` trả thật `HTTP 502` (`http_status: 404`, `"status": "error"`, đối chiếu `EV-20261201T090045-acf6`).

## 4. Mục 4: Kiểm tra suy diễn & báo cáo láo (Anti-Hallucination & Security Gate)
- **Không suy diễn / Không còn bất kỳ fake tracker seed nào:** Quét toàn bộ mã nguồn sản xuất chỉ còn chuỗi nhận diện trong `isLegacyFakeTracker` (`tracker_service.go:24-26`) để dọn file cũ; `POST /api/trackers/test` đã được chứng minh gọi HTTP thật tới `gpay-datahub.atlassian.net` và trả đúng lỗi `HTTP 502` / `404`.
- **Đối chiếu biên lai vật lý:** Toàn bộ 8 lệnh kiểm chứng đều có biên lai `EV-20261201T090007-8e70` .. `EV-20261201T090045-acf6` sinh sau commit cuối `05a6066`.
- **Security Gate:** `SECURITY_DIFF_SCAN_CLEAN`, token lưu an toàn qua `SecretStore` (không lưu raw token vào JSON, Rule #20), chỉ commit local `05a6066` (KHÔNG `git push`, Rule #15).

## 5. Decision Gate DG3 (`laya_gate.py` Post-Final-Commit `05a6066`)
- `06_laya_summary_dg3_20261201T090224.json` — `"gate": "PASS"` (`trusted_rounds: ["r1", "r2", "r3"]`, 5 claims `ACCEPT`: `V-LS-1`, `V-LS-2`, `V-LS-3`, `V-TRK-4`, `V-TRK-5`; đối chiếu `EV-20261201T090045-acf6`).

## 6. Self-Improvement Loop
- Tại bước S5, phát hiện `tracker_service.go` ban đầu dài `552 LOC` vượt chuẩn đơn trách nhiệm → đã tự tách ngay thành `tracker_service.go` (357 LOC) + `tracker_http_client.go` (254 LOC) và bổ sung đầy đủ Linear GraphQL issues fetch trước khi commit `05a6066`.
