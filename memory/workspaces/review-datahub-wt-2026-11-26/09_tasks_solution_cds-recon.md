---
tier: Audit
suffix: cds-recon
parent_suffix: review_datahub_wt
mode: propose-only
---
# Đề xuất xử lý — slice `cds-recon` (Propose-Only, CHƯA được APPROVE, không sửa code)

> Mỗi finding (F) ở `lens_cds-recon.json` / `audit_report_cds-recon.md` có 1 hướng sửa (1-1). Hướng sửa chỉ để dev tham khảo; chưa qua DG1/DG2 và không được thực thi khi chưa có APPROVE.

| F | Hướng sửa duy nhất | Ràng buộc |
|---|---|---|
| B-LOG-01 | Đổi khoá `sourceIndexCacheKey`/`sourceOidPKCacheKey` để giữ host mà không chứa secret: `extractHost(SourceURL)` hoặc sha256(SourceURL) | INV-2: chỉ đổi khoá cache, không đổi chữ ký hàm |
| B-LOG-03 | `ExtendManualLease` → claim kiểu CAS (`next_retry_at IS NULL OR <= now`), kiểm `RowsAffected`; không claim được thì trả "busy" cho CMS. Thêm `AND status <> 'resolved'` vào `MarkRetryFailure` | Giữ nguyên contract NATS reply `{status,resolved_by}` |
| B-LOG-02 | Với PG: probe báo không có index thì vẫn thử `CountInWindow` với timeout ngắn (giữ hành vi base); không cache lỗi tạm thời thành "không có index"; probe dùng deadline riêng | INV-1: không đổi hành vi mặc định của luồng cũ |
| B-LOG-04 | Thêm biến thể lock trả về `(acquired, err, unlock)`; có err thì ghi error report, chỉ contention thật mới là `skipped` | Giữ `withTableLock` cho Tier A/B |
| B-CON-01 | Dùng chung một hàm label (`QualifiedTarget`) và một bảng `statusCode` cho `recon_smoke.go` và `recon_engine_run.go`; cập nhật dashboard SigNoz | Contract metrics |
| B-DES-01 | Tách ra `masterAgentResolver` dùng chung (map + gen + singleflight + factory theo engineType) cho cả 2 engine | Cần test với master MySQL để xác nhận |

## Code demo (B-LOG-01, chỉ minh hoạ)
```go
func sourceOidPKCacheKey(entry source.TableRegistry) string {
	return fmt.Sprintf("oidpk|%s|%s|%s", extractHost(entry.SourceURL), entry.SourceDB, entry.SourceTable)
}
```
