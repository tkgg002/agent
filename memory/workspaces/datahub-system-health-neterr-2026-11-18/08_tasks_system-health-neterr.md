# 08 Tasks
- [x] T-1 Điều tra root cause (curl testing, đọc router/handler/hook) — DoD: có bằng chứng runtime.
- [x] T-2 (DONE sau APPROVE) BE thêm route alias `/api/system/health/snapshot`, `/api/v1/system/health/snapshot` và `/sync/health/summary`; FE gọi route mới (`useSystemHealth.ts`, `Dashboard.tsx`) — đã kiểm chứng HTTP 200 kèm `Access-Control-Allow-Origin: *` (`EV-20261118T154133-4134`).
- [ ] T-3 (Khuyến nghị vận hành cho team Infra) Thu hẹp rule chặn `*/health` ở edge `server: GooPay` về exact `= /health`.
