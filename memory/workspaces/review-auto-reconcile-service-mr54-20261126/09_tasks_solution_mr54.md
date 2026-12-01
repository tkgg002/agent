# 09 Tasks Solution (Propose-Only Remediation Roadmap) — MR !54

> **Mode:** Propose-Only Diff Review (`tier: Audit`). Không sửa bất kỳ file source code nào của `auto-reconcile-service`.

## Phương án khắc phục duy nhất trước khi merge MR !54 (`BLOCK` → `APPROVE`)

1. **Khôi phục build (`S0` — `EV-20261126T153855-f0b0`):** Chạy `go get github.com/xuri/excelize/v2 && go mod tidy` để cập nhật `go.mod`/`go.sum`.
2. **Bảo toàn tiền tệ & hợp đồng DTO (`S0` — `F-LOG-01`/`F-CON-01`):** Chuyển các trường tiền của `ReconcilePeriod`/`ReconcilePeriodRow`/`PeriodView`/`PeriodRowView` từ `float64` (`entities.Amount` / `InexactFloat64()`) sang `decimal.Decimal` thống nhất với `settlementconfig.PreviewOutput`, bổ sung `currency`.
3. **Idempotency & đồng bộ khoá (`S0` — `B-LOG-14`/`B-LOG-09`):**
   - Truyền idempotency key (`periodCode`) vào `approval-service.createApproval` và thêm compensation `cancelApproval` khi `submitApproval`/`periods.Save` thất bại.
   - Đồng bộ khoá theo `reconcile_date` giữa Dashboard (`Reload`/`UpdateMerchant`/`Job`) và `CreatePeriod` để đóng cửa sổ TOCTOU.
4. **Đóng lỗ hổng bảo mật (`S0` — `B-SEC-02`/`B-SEC-10`, `S1` — `F-SEC-05`/`F-SEC-02`/`B-SEC-04`/`B-SEC-07`):**
   - Strip `*url.Error.URL` (presigned S3 URL) và tắt redirect trên `storage/client.go`.
   - Gắn auth middleware cho `/v1/settlement/periods*`, dùng `actorFromContext(ctx)` trên Moleculer, verify `approvalNo` qua `getApprovalDetail` trong callback, che lỗi 500 ở 8 action Moleculer, thêm `BodyLimit` và max length.
5. **Khắc phục lỗi nghiệp vụ & vận hành (`S1`):**
   - Đồng bộ tập `MATCHED + SETTLED` cho `SettlementAmount` (`F-LOG-09`).
   - Đổi số migration sang `020`/`021` tránh trùng `018`/`019` trên staging (`B-DES-16`).
   - Chốt và hoàn thiện gửi duyệt 06RS cho `RecreatePeriod` (`F-LOG-05`).
   - Sửa `settlementconfig/resolve.go` không nuốt lỗi DB thành 422 (`B-LOG-03`).
   - Thêm `select` `ctx.Done()` ở 3 Moleculer clients, check `lease.Done()` trước side-effect, gắn timeout ở 8 Moleculer actions, normalize `vnZone` ở `recreateLocked`/`export/xlsx.go`.
   - Tách God-file `reconcileperiod/service.go` (1,316 LOC) và `moleculer/broker.go` (+171 LOC).
   - Xác nhận contract liên-repo (`storage-gateway.getPresignedUploadUrlS3`, `admin-portal-*` xử lý `IN_PERIOD`).
