# 08. Tasks — Khắc phục Smoke Check Segment A Drop & 3s COLLSCAN (`seg_a_fix`)

- [x] **T1 — Scoped Advisory Lock (`withScopedTableLock`):**
  - Context: `internal/service/recon/recon_tier_a.go:35-73`, `internal/service/recon/recon_smoke.go:169,462`.
  - Action: Tách `withScopedTableLock(ctx, scope, table)` giữ nguyên `withTableLock(ctx, table)` (`scope="recon"`) cho Tier A/Deep Check; đổi Smoke A sang `withScopedTableLock(ctx, "smokeA", entry.QualifiedTarget())` và Smoke B sang `withScopedTableLock(ctx, "smokeB", ref.runName())` để giữ sạch label `ReconLockContention`.
  - DoD: Unit test chứng minh lock `smokeA` không đụng key `recon` của cùng bảng và metric label giữ nguyên tên bảng sạch.

- [x] **T2 — Detached Persistence (`context.WithoutCancel`), `smokeSkippedReportA` & Tách `semA`/`semB`:**
  - Context: `internal/service/recon/recon_smoke.go:169-179, 846-1026, 1095-1118` + file mới `internal/service/recon/recon_smoke_skip.go`.
  - Action: Bọc `context.WithoutCancel(ctx)` + timeout `2s` trong `persistSmokeResultDetached`; thêm `smokeSkippedReportA` (không `.Set(3)` lên `ReconSmokeStatus` / `PipelineTableStatus`); bổ sung `TraceID` + `ref` cho `smokeErrorReportA`; tách `semA` và `semB` trong `CheckAllUnified` và ghi `skipped` khi `ctx.Done()` huỷ lúc xếp hàng chờ `semA`/`connSem`.
  - DoD: Unit test huỷ sẵn `ctx` (`cancel()`) vẫn ghi thành công bản ghi `skipped`/`error` vào `cdc_recon_smoke_result` với đủ `TraceID` và không ghi đè gauge sức khoẻ.

- [x] **T3 — Source Index/ObjectID Probe có Negative Cache & `isMongoSource` tường minh:**
  - Context: `internal/service/recon/recon_source_agent.go:25-35`, `internal/service/recon/recon_smoke_guard.go:124, 243-283` + file mới `internal/service/recon/recon_source_index_probe.go`.
  - Action: Thêm `idxCache`, `oidPKCache` (`sync.Map`) trên `ReconSourceAgent`; cài đặt `isMongoSource(entry)`, `HasSourceFieldIndexCached` (hỗ trợ PG `pg_indexes` + Mongo `listIndexes` với negative cache 30m khi `Unauthorized`/lỗi), `HasMongoObjectIDPKCached` (probe 1 doc bằng `FindOne` projection `_id`), và `CountObjectIDWindow`; cập nhật `adjustSourceCountAtFreezeCutoff` và `verifySegmentAAtFreezeCutoff` để chặn 100% COLLSCAN/SeqScan 3s lẫn lỗi `0 == 0` nuốt drift trên bảng Mongo `_id` kiểu `string`/`UUID`.
  - DoD: Toàn bộ test cũ + bộ test mới `recon_smoke_v2_fix_test.go` pass 100% (`go build ./...`, `go vet ./...`, `go test ./internal/service/recon/... -count=1`).

- [x] **T4 — Khắc phục `G-1` (Bảo vệ Biểu đồ Hội tụ & Hiển thị Tooltip `BỎ QUA` trên `ReconPipelineGrid.tsx`):**
  - Context: `cdc-cms-web/src/components/ReconPipelineGrid.tsx:510-551, 637-641`.
  - Action: Thêm `isPlottableSmokeRow` chỉ giữ `status === 'ok' || status === 'drift'` trong `chartData` và `yDomain`; hiển thị Tag `default` (`BỎ QUA`) kèm `Tooltip` `r.error_message` cho `status === 'skipped'`.
  - DoD: `npx tsc -b --noEmit`, `npm run lint`, `npm run build` pass 100%.

- [x] **T5 — Khắc phục `G-2` & `G-3` (Detached `CycleSummary` & `RunTotalOnlyB`, key `schema.table` cho `tableCtxs`/`PipelineTableStatus`, trả `ref = nil` cho Segment A):**
  - Context: `internal/service/recon/recon_smoke_skip.go`, `internal/service/recon/recon_smoke.go:460-464, 526, 554, 669, 784-835, 931-1042, 1085-1093`.
  - Action: Thêm `persistCycleSummaryDetached` và `smokeSkippedReportB`; đồng bộ `persistSmokeResultDetached` cho `RunTotalOnlyB`; dùng `QualifiedTarget()` / `ShadowRel()` cho `tableCtxs` và `PipelineTableStatus`; trả `ref` của Segment A trong `CheckAllUnified` về `nil`.
  - DoD: Unit test kiểm chứng `persistCycleSummaryDetached` với `canceledCtx`, `smokeSkippedReportB`, và `ref = nil` trên Segment A.

- [x] **T6 — Khắc phục `G-4` (Chặn đầu độc Negative Cache 30m khi `ctx.Canceled` / lỗi mạng tạm thời & bọc `queryWithRetry` cho `CountObjectIDWindow`):**
  - Context: `internal/service/recon/recon_source_index_probe.go:21-25, 90-175, 194-273`.
  - Action: Không ghi negative cache khi `ctx.Err() != nil` / `context.Canceled`; tách TTL `1m` cho lỗi mạng tạm thời và giữ TTL `30m` cho thiếu index thật / `Unauthorized`; bọc `sa.queryWithRetry` cho `CountObjectIDWindow`.
  - DoD: Unit test kiểm chứng `canceledCtx` không ghi cache âm và lỗi tạm thời dùng TTL ngắn `1m` trong khi `permission denied` dùng TTL `30m`.
