# 09 Solution — System Health Network Error (testing)

## Findings
- **F1 (VERIFIED runtime):** Edge testing (`server: GooPay`) chặn mọi path kết thúc bằng `/health` → trả `HTTP/2 204` body rỗng, KHÔNG có `access-control-allow-origin` (kể cả `/xyz/health` vốn không tồn tại ở backend, và cả OPTIONS preflight). Browser chặn CORS → axios báo `Network Error`.
  - Đối chứng: `/api/system/health/` (thêm `/`) và `/ready` → 200 + đủ CORS + JSON thật từ Fiber.
- **F2:** FE gọi đúng path bị chặn: `cdc-cms-web/src/hooks/useSystemHealth.ts:44` (`/api/system/health`).
- **F3 (hệ quả ẩn):** `cdc-cms-web/src/pages/Dashboard.tsx:36` gọi `/api/sync/health` cũng bị chặn, nhưng `.catch(() => null)` nuốt lỗi → Dashboard thiếu sync health mà không báo.
- Backend KHÔNG lỗi: handler `cdc-cms-service/internal/api/system/system_health_handler.go:52-94`, CORS `internal/server/server.go:376-381` đăng ký trước routes (`router.go:122-124`). Local chạy được vì không đi qua edge.

## Phương án (duy nhất)
Thêm alias route không kết thúc bằng `/health` ở BE (giữ route cũ cho tương thích), FE chuyển sang alias. Song song báo infra thu hẹp rule edge về exact `= /health`.

### Code Demo
`cdc-cms-service/internal/router/router.go` (sau dòng 124):
```go
app.Get("/api/v1/system/health/snapshot", h.System.SystemHealth.Health) // edge testing chặn */health
```
và cạnh route sync health (`router.go:285`):
```go
dual("GET", shared, "/sync/health/summary", h.Source.Registry.SyncHealth)
```
`cdc-cms-web/src/hooks/useSystemHealth.ts:44`:
```ts
const { data } = await cmsApi.get<SystemHealthSnapshot>('/api/v1/system/health/snapshot');
```
`cdc-cms-web/src/pages/Dashboard.tsx:36`:
```ts
cmsApi.get('/api/v1/sync/health/summary').catch(() => ({ data: null })),
```

## Verify sau deploy
`curl -sD - -H "Origin: https://testing-cdc-cms.goopay.vn" https://testing-cdc-cms-api.goopay.vn/api/v1/system/health/snapshot` → 200 + `access-control-allow-origin: *`.
