# Technical Solution: Quản lý Transmute Pause/Resume tại `/schedules` & Sửa UI cột `Sync` trên `/masters`

- **Workspace:** `feature-schedules-pause-and-masters-sync-ui-2026-11-26` (Tier `T2`, Propose-Only)
- **Ngày thiết kế:** `2026-11-26`
- **Decision Gate `DG0`:** `PASS` (`06_laya_summary_dg0_20261126T111146.json`, `trusted_rounds: ["r3"]`, 4 `ACCEPT` + 1 `FLAG -> RESOLVED` kèm `REF:`).

---

## 1. Phân Tích Phát Hiện Thực Tế (`F1`..`F5`)

| ID | Vị trí (`file:line`) | Hiện trạng xác minh (`VERIFIED`) |
| :--- | :--- | :--- |
| **`F1`** | `cdc-cms-web/src/pages/MasterRegistry.tsx:904-905`, `MasterGroupedCollapse.tsx:384` | `MasterGroupedCollapse.tsx:384` giữ `scroll={{ x: 1100 }}` nhỏ hơn tổng độ rộng các cột (`~1440px`, dù cột `Sync` tại `MasterRegistry.tsx:905` hiện là `width: 240`), khiến AntD Table nén tỷ lệ các cột trên màn hình hẹp. |
| **`F2`** | `cdc-cms-web/src/components/master/TransmuteJobStatus.tsx:262-290`, `323-350`, `355-375` | `TransmuteJobStatus` đặt chuỗi `rowsLabel` (`12,345 / 100,000 rows`) **cùng 1 hàng flex ngang** với 2 nút `Pause`/`Cancel` (hoặc `Resume`/`Cancel`), làm chữ số bị ép gãy nhiều dòng không đọc được (`L106`). Trạng thái `COMPLETED` hiển thị lặp `Synced (N / N)` khi `rows === total`. |
| **`F3`** | `cdc-cms-service/internal/infra/persistence/scheduler/transmute_schedule_read_repo_gorm.go:28-60`, `list_transmute_schedules.go:14-35` | `GET /api/v1/schedules` chưa `LEFT JOIN LATERAL` bảng `cdc_system.transmute_jobs` → trang `/schedules` không có dữ liệu `job_id`, `status` (`USER_PAUSED`/`RUNNING`/...), `rows_affected`, `total_rows`, `pause_requested`, `paused_by`, `paused_at`. |
| **`F4`** | `cdc-cms-web/src/pages/TransmuteSchedules.tsx:300-348`, `450-458` | Cột `Progress` hardcode `<Progress percent={0} status="active" />` và cột `Rows Processed` chỉ hiện `"Processing..."` khi `last_status === 'running'`; chưa tích hợp `TransmuteJobStatus` (Pause / Resume / Cancel); bảng chưa có `scroll={{ x }}`; cột `Last run` vẫn hiện `processing` + `running` khi job thực tế đang `USER_PAUSED`. |
| **`F5`** | `cdc-cms-web/src/pages/TransmuteSchedules.tsx:183-205`, `389-414` | Nút `Run now` chưa disable khi binding đang `USER_PAUSED` hoặc đang chạy (`RUNNING`/`PENDING`/`PAUSED`), và `runNowMut.onSuccess` chưa ghi `job_id` vào `activeTransmuteJobs` để tự động poll live ngay sau khi dispatch. |

---

## 2. Phương Án Thiết Kế Duy Nhất Tối Ưu Nhất & Code Demo

### 2.1. Backend `cdc-cms-service` — Mở rộng `GET /api/v1/schedules` (Ánh xạ `F3`)

1. **`cdc-cms-service/internal/app/queries/scheduler/list_transmute_schedules.go`** (additive fields với `omitempty`, đồng bộ tên trường 1-1 với `MasterListItem`):
```go
type TransmuteScheduleRow struct {
	// ... giữ nguyên 20 trường hiện tại ...
	LastTransmuteJobID          *string    `json:"last_transmute_job_id,omitempty"`
	LastTransmuteStatus         *string    `json:"last_transmute_status,omitempty"`
	LastTransmuteRows           *int64     `json:"last_transmute_rows,omitempty"`
	LastTransmuteTotalRows      *int64     `json:"last_transmute_total_rows,omitempty"`
	LastTransmuteTraceID        *string    `json:"last_transmute_trace_id,omitempty"`
	LastTransmuteError          *string    `json:"last_transmute_error,omitempty"`
	LastTransmutePauseRequested *bool      `json:"last_transmute_pause_requested,omitempty"`
	LastTransmutePausedAt       *time.Time `json:"last_transmute_paused_at,omitempty"`
	LastTransmutePausedBy       *string    `json:"last_transmute_paused_by,omitempty"`
}
```

2. **`cdc-cms-service/internal/infra/persistence/scheduler/transmute_schedule_read_repo_gorm.go`** (dùng `LEFT JOIN LATERAL` chuẩn Project DNA giống `master_read_repo_gorm.go:94-107` + sanitize tag nội bộ `[run_type=full]`, `[cursor_init=1]` qua `persistence.StripJobCheckpointTags`):
```go
// Trong SELECT bổ sung:
			tj.job_id          AS last_transmute_job_id,
			tj.status          AS last_transmute_status,
			tj.rows_affected   AS last_transmute_rows,
			tj.total_rows      AS last_transmute_total_rows,
			tj.trace_id        AS last_transmute_trace_id,
			tj.error_message   AS last_transmute_error,
			tj.pause_requested AS last_transmute_pause_requested,
			tj.paused_at       AS last_transmute_paused_at,
			tj.paused_by       AS last_transmute_paused_by
// ...
		LEFT JOIN LATERAL (
			SELECT job_id, status, rows_affected, total_rows, trace_id, error_message, pause_requested, paused_at, paused_by
			FROM cdc_system.transmute_jobs tj
			WHERE tj.master_binding_id = ts.master_binding_id
			   OR (tj.master_binding_id IS NULL AND mb.master_table IS NOT NULL AND (
			       tj.master_table = (COALESCE(NULLIF(mb.master_schema, ''), 'public') || '.' || mb.master_table)
			       OR (mb.master_schema IS NOT NULL AND mb.master_schema <> '' AND tj.master_table = (mb.master_schema || '.' || mb.master_table))
			       OR tj.master_table = mb.master_table
			   ))
			ORDER BY tj.created_at DESC
			LIMIT 1
		) tj ON true

// Sau Scan(&rows): sanitize sạch tag nội bộ khỏi last_transmute_error trước khi trả UI:
	for i := range rows {
		if rows[i].LastTransmuteError != nil && rows[i].LastTransmuteStatus != nil {
			cleaned := persistence.StripJobCheckpointTags(*rows[i].LastTransmuteStatus, *rows[i].LastTransmuteError)
			if cleaned == "" {
				rows[i].LastTransmuteError = nil
			} else {
				rows[i].LastTransmuteError = &cleaned
			}
		}
	}
```

---

### 2.2. Frontend `cdc-cms-web` — Sửa UI cột `Sync` trên `/masters` & bố cục `TransmuteJobStatus.tsx` (Ánh xạ `F1`, `F2`)

1. **`cdc-cms-web/src/components/master/TransmuteJobStatus.tsx`** — Tách dòng số lượng record ra dòng riêng full-width (`tabular-nums`, `whiteSpace: 'nowrap'`, `fontSize: 12`) nằm **trên** dòng nút `Pause/Resume/Cancel` để không bao giờ bị bóp nhỏ:
```tsx
  const rowsDisplay =
    effectiveTotal > 0
      ? `${effectiveRows.toLocaleString()} / ${effectiveTotal.toLocaleString()} rows`
      : `${effectiveRows.toLocaleString()} rows`;

  // Trong cả nhánh Active (RUNNING/PENDING/PAUSED) và nhánh USER_PAUSED:
  return (
    <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 4, width: '100%', minWidth: 190 }}>
      {/* Hàng 1: Trạng thái + % + nút copy Trace ID */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <Space size={4}>
          <LoadingOutlined style={{ color: statusColor, fontSize: 12 }} />
          <Text style={{ fontSize: 12, color: statusColor, fontWeight: 600, whiteSpace: 'nowrap' }}>{statusText}</Text>
        </Space>
        {copyBtn}
      </div>
      {/* Hàng 2: Thanh Progress full width */}
      <Progress percent={effectivePercent} status="active" size="small" showInfo={false} style={{ margin: 0 }} />
      {/* Hàng 3: Số lượng record full-width, tabular-nums, không bị bóp */}
      <Text style={{ fontSize: 12, color: '#262626', fontWeight: 500, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
        {rowsDisplay}
      </Text>
      {/* Hàng 4: Nút điều khiển riêng biệt */}
      <Space size={12} style={{ paddingTop: 1 }}>
        <Button size="small" type="link" icon={<PauseCircleOutlined />} ...>Pause</Button>
        <Button size="small" danger type="link" icon={<StopOutlined />} ...>Cancel</Button>
      </Space>
    </div>
  );

  // Trong nhánh COMPLETED / CANCELLED: hiển thị 2 dòng gọn (Badge + copyBtn ở trên, số lượng record rõ ràng ở dưới, không lặp N / N khi rows === total)
  const doneRowsDisplay =
    effectiveTotal > 0 && effectiveRows !== effectiveTotal
      ? `${effectiveRows.toLocaleString()} / ${effectiveTotal.toLocaleString()} rows`
      : `${effectiveRows.toLocaleString()} rows`;
```

2. **`cdc-cms-web/src/pages/MasterRegistry.tsx` & `MasterGroupedCollapse.tsx`:**
   - Giữ độ rộng cột `Sync` ở **`width: 240`** (tại `MasterRegistry.tsx:905`); cân đối nhẹ các cột còn lại (`Source: 220`, `Shadow: 205`, `Table / Collection: 210`, `Transform type: 135`, `Reviewed: 150`, `Status: 120`, `Actions: 115`, `Sync: 240` → tổng `1395px`).
   - Gộp Switch `Active/Inactive` và nút `Sync` lên cùng 1 hàng trên đầu ô `Sync` (`display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%'`) để tiết kiệm chiều cao và chừa toàn bộ phần thân dưới rộng thoáng cho `TransmuteJobStatus`.
   - Cập nhật `MasterGroupedCollapse.tsx:384`: `scroll={{ x: 1100 }}` → **`scroll={{ x: 1400 }}`** để AntD giữ đúng `width: 240` cho cột `Sync` không bị nén.

---

### 2.3. Frontend `cdc-cms-web` — Quản lý Transmute Pause / Resume / Cancel tại `/schedules` (Ánh xạ `F3`, `F4`, `F5`)

- **`cdc-cms-web/src/pages/TransmuteSchedules.tsx`:**
  1. Bổ sung 9 trường `last_transmute_*` vào interface `ScheduleRow` và state `activeTransmuteJobs: Record<number, string>` (key theo `master_binding_id`).
  2. Thay cột `Progress` (`width: 120`, hardcode `percent={0}`) thành cột **`Job / Điều khiển`** (`width: 245`):
     - Tái sử dụng `<TransmuteJobStatus />` (cùng 1 component chuẩn đã sửa layout) cho `immediate` & `cron` (và hiển thị thêm cho `post_ingest` nếu binding đó đang có batch job `RUNNING`/`PENDING`/`PAUSED`/`USER_PAUSED`; ngược lại trên `post_ingest` hiện tag `Realtime (bật/tắt bằng Enabled)` để tách biệt rõ batch vs realtime `L087`/`L090`).
     - Callback `onJobResumed` / `onJobPaused` / `onJobFinished` cập nhật `activeTransmuteJobs` và invalidate cả `['transmute-schedules']` lẫn `['master-registry']`.
  3. Cập nhật cột **`Last run`** & **`Rows Processed`**:
     - Khi `r.last_transmute_status === 'USER_PAUSED'`: hiển thị tag cam `user paused` thay vì `processing` + `running`.
     - Khi có `last_transmute_rows` đang active/`USER_PAUSED`: cột `Rows Processed` hiển thị đúng số lượng record thực (`tabular-nums`) thay vì `"Processing..."`.
  4. Cập nhật cột **`Actions`** & **`runNowMut`**:
     - Disable nút `Run now` khi `isUserPaused` hoặc `isJobActive` (có `<Tooltip>` tiếng Việt giải thích rõ, `L106`).
     - `runNowMut.onSuccess`: lưu `resData?.job_id` vào `activeTransmuteJobs[bindingId]` để poll live ngay lập tức.
     - `runNowMut.onError`: khi gặp HTTP `409` tự động invalidate `['transmute-schedules']`.
  5. Thêm badge đếm số lịch có job đang `USER_PAUSED` trên header (nếu `> 0`) và thêm `scroll={{ x: 1480 }}` vào `<Table>` của `/schedules`.

---

## 3. Kế Hoạch Kiểm Thử & Nghiệm Thu (Sau `APPROVE`)

1. **`cdc-cms-service`:**
   - Tạo `transmute_schedule_read_repo_gorm_test.go` chạy trực tiếp trên Postgres local rollback-tx kiểm chứng `ListSchedules` trả đủ 9 trường `last_transmute_*` và sanitize sạch `[run_type=full]` + `[cursor_init=1]`.
   - `go build ./...`, `go vet ./...`, `go test -v -count=1 ./internal/infra/persistence/scheduler ./internal/app/queries/scheduler ./internal/api/scheduler` qua `evidence_run.py`.
2. **`cdc-cms-web`:**
   - `npx tsc -b --noEmit`, `npx eslint src/components/master/TransmuteJobStatus.tsx src/pages/TransmuteSchedules.tsx src/pages/MasterRegistry.tsx src/components/master/MasterGroupedCollapse.tsx`, `npm run build` qua `evidence_run.py`.
3. **S5 Adversarial Audit & `DG3`:** Rà soát `git diff` từng dòng sau lần sửa cuối, chạy `laya_gate.py --stage dg3`, lưu `audit_report_schedules_pause_masters_sync_ui.md`, chạy `verify_governance.py` đạt `PASSED 🟢`.

---

## 4. Kết Quả Decision Gate `DG1 + DG2` (`laya_gate.py --stage dg1`)

- **Biên lai:** `06_laya_summary_dg1_20261126T111520.json` & `06_laya_summary_dg2_20261126T111520.json` (`trusted_rounds: ["r3"]`, **4/4 `ACCEPT`**, `gate: PASS`)
  - `S-RC1` (`ACCEPT`, `r3=0.8748`), `S-FIX1` (`ACCEPT`, `r3=0.7546`), `D-BEHAV1` (`ACCEPT`, `r3=0.8196`), `D-API1` (`ACCEPT`, `r3=0.9578`).

**Trạng thái hiện tại:** `DG0 = PASS`, `DG1 = PASS`, `DG2 = PASS`. **DỪNG CHỜ LỆNH `APPROVE` CỦA USER TRƯỚC KHI BẮT ĐẦU `S4 EXECUTE`.**
