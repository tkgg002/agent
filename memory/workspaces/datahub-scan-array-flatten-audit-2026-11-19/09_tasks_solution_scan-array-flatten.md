# 09 Tasks Solution — Khắc phục lỗi Scan Array Flatten trên Live (Timeout, Chạy ngầm & Quét thiếu ~90%)

## 1. Bảng Ánh Xạ 1-1 Phát Hiện Audit (`F1..F3`) → Giải Pháp Duy Nhất Tối Ưu

| Mã | Phát hiện Gốc rễ (`VERIFIED` `file:line`) | Giải pháp Khắc phục Triệt để |
| :--- | :--- | :--- |
| **F1** | **Quét thiếu ~90% dữ liệu (Regression từ commit `9d41783`):**<br>1. `centralized-data-service/internal/service/source/scan_service.go:296-311`: Đổi `limitClause = ""` thành `LIMIT 5000` không có `ORDER BY` và không loại trừ JSON rỗng `'{}'` / `'[]'`. Trên Live, Postgres đọc 5.000 dòng cũ nhất ở đầu heap page và bị các dòng `[]`/`{}` chiếm hết hạn ngạch, bỏ sót ~90% biến thể field.<br>2. `scan_service.go:526-557`: `explodePathToPGPath` báo lỗi nếu nhập nhiều cấp `[*]` (trái ngược hướng dẫn trên UI `MasterMappingFieldsPage.tsx:1252-1256`). | 1. **Lọc cứng bản ghi rỗng ngay trong SQL:** Loại trừ `'null'::jsonb`, `'{}'::jsonb`, `'[]'::jsonb`, `'""'::jsonb` (và chuỗi `'{}'`/`'[]'` nếu stringified JSON) trước khi tính limit.<br>2. **Stratified PK Window Scan theo `_gpay_id`:** Với bảng nhỏ (`<= 50.000` dòng) quét 100% dòng non-empty như bản gốc; với bảng Live lớn chia dải `[MIN(_gpay_id)..MAX(_gpay_id)]` thành 16 phân tầng lịch sử + cửa sổ mới nhất (`ORDER BY _gpay_id DESC`), mỗi tầng lấy dòng non-empty thật, bao phủ toàn bộ vòng đời dữ liệu.<br>3. **Hỗ trợ path nhiều cấp `[*]`:** Tách prefix tĩnh trước `[*]` đầu tiên để lấy node từ Postgres, phần đuôi sau `[*]` để Go flatten đệ quy. |
| **F2** | **Phản hồi quá lâu do 3–4 lượt Full Table Scan + De-TOAST `_raw_data`:**<br>1. `scan_service.go:234-239`: `SELECT EXISTS(SELECT 1 FROM <table> WHERE _raw_data ? 'after')` gây **Full Sequential Scan 100% bảng** khi bảng không bọc `'after'` (như MongoDB).<br>2. `scan_array_target_resolver.go:254-268`: `shadowTableHasRawKey` quét toàn bảng đầu tiên nếu key nằm ở bảng thứ hai.<br>3. `scan_service.go:269-277, 303-311`: Quét lặp lại `_raw_data` TOAST nhiều lần và không tận dụng cột JSONB vật lý đã materialize trên bảng Shadow. | 1. Thay câu kiểm tra `hasAfter` bằng đọc tối đa 5 bản ghi mới nhất theo PK `_gpay_id DESC LIMIT 5` (**< 1ms**, O(1) index scan, không bao giờ Full Scan).<br>2. Giới hạn `shadowTableHasRawKey` trong cửa sổ `ORDER BY _gpay_id DESC LIMIT 500`.<br>3. Ưu tiên đọc từ cột JSONB vật lý đã materialize trên bảng Shadow (`COALESCE(col_expr, _raw_data_expr)`) để giảm tải giải nén TOAST, và gộp bước xác định `pathType` vào luồng đọc mẫu. |
| **F3** | **UI báo lỗi nhưng Worker vẫn chạy ngầm ghi DB:**<br>1. `cdc-cms-service/internal/api/system/introspection_handler.go:417-422`: Hardcode timeout NATS RPC `15*time.Second`, hết 15s trả HTTP `503` và unsubscribe.<br>2. `centralized-data-service/internal/handler/scan/scan_handler.go:206, 228-253`: Dùng `context.Background()` không deadline; sau 15s Worker vẫn quét tiếp và mở transaction `INSERT` vào `cdc_system.mapping_rule_master` (`scan_service.go:430-464`). | 1. Đồng bộ ngân sách thời gian CMS ↔ Worker: nâng RPC timeout `ScanArray` lên `60*time.Second` và truyền `"timeout_ms": 55000` trong payload.<br>2. Tại `HandleScanArrayFields`, gắn `context.WithTimeout(ctx, timeout)` (mặc định `55s`).<br>3. Trong `ScanArrayFields`, dùng **Soft Deadline** (`timeout - 5s`) cho vòng quét SQL (chạm ngưỡng mà đã có field thì chốt kết quả trả HTTP 200 đúng hạn), và kiểm tra `ctx.Err() != nil` trước khi mở transaction ghi DB để **tuyệt đối không ghi ngầm mồ côi** sau khi request đã hủy. |

---

## 2. Code Demo Minh Họa Thay Đổi (Propose-Only — Chờ `APPROVE`)

### 2.1. Đồng bộ Deadline CMS ↔ Worker (`introspection_handler.go` & `scan_handler.go`)

```go
// File: cdc-cms-service/internal/api/system/introspection_handler.go
const (
	scanArrayRPCTimeout      = 60 * time.Second
	scanArrayWorkerTimeoutMs = 55000
)

func (h *IntrospectionHandler) ScanArray(c *fiber.Ctx) error {
	// ... validate targetTable & body.ExplodePath ...
	correlationID := fmt.Sprintf("scan-array-%s-%d", targetTable, time.Now().UnixNano())
	replySubj := "cdc.evt.scan-array." + correlationID
	payload, _ := json.Marshal(map[string]any{
		"target_table":      targetTable,
		"explode_path":      body.ExplodePath,
		"master_binding_id": body.MasterBindingID,
		"reply_to":          replySubj,
		"mode":              "full",
		"timeout_ms":        scanArrayWorkerTimeoutMs,
	})

	msgData, err := h.rpc.Request(c.UserContext(), "cdc.cmd.scan-array", replySubj, payload, scanArrayRPCTimeout)
	if err != nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{
			"error": "Worker timeout or request error: " + err.Error(),
		})
	}
	// ... unmarshal & return JSON ...
}
```

```go
// File: centralized-data-service/internal/handler/scan/scan_handler.go
func (h *ScanHandler) HandleScanArrayFields(msg *nats.Msg) {
	var payload struct {
		TargetTable     string `json:"target_table"`
		ExplodePath     string `json:"explode_path"`
		MasterBindingID *int64 `json:"master_binding_id"`
		ReplyTo         string `json:"reply_to"`
		Mode            string `json:"mode"`
		TimeoutMs       int    `json:"timeout_ms"`
	}
	// ... unmarshal & replySubject resolution ...

	workerTimeout := 55 * time.Second
	if payload.TimeoutMs > 0 && payload.TimeoutMs <= 120000 {
		workerTimeout = time.Duration(payload.TimeoutMs) * time.Millisecond
	}
	ctx, cancel := context.WithTimeout(ctx, workerTimeout)
	defer cancel()

	res, err := h.scanSvc.ScanArrayFields(ctx, payload.TargetTable, payload.ExplodePath, payload.MasterBindingID, payload.Mode)
	if err != nil {
		resErr, _ := json.Marshal(map[string]interface{}{"status": "error", "error": err.Error()})
		h.NatsPublish(msg, replySubject, resErr)
		return
	}
	// ... publish success result ...
}
```

### 2.2. Triệt tiêu Full Scan `hasAfter`, Lọc Rỗng `[]`/`{}` & Quét Phân Tầng Theo PK (`scan_service.go`)

```go
// File: centralized-data-service/internal/service/source/scan_service.go

// 1) Kiểm tra envelope 'after' O(1) qua PK index (thay thế SELECT EXISTS toàn bảng):
var hasAfter bool
_ = execDB.WithContext(ctx).Raw(fmt.Sprintf(
	`SELECT COALESCE(bool_or(_raw_data ? 'after'), false)
	   FROM (SELECT _raw_data FROM %s WHERE _raw_data IS NOT NULL ORDER BY _gpay_id DESC LIMIT 5) s`,
	quotedTable,
)).Scan(&hasAfter).Error

// 2) Tách điều kiện non-empty JSON (loại bỏ triệt để null, {}, [], "") & đọc phân tầng theo _gpay_id:
// Biểu thức valExpr ưu tiên cột JSONB vật lý đã materialize trên bảng Shadow (nếu tồn tại), fallback _raw_data #> pgPath:
//   valExpr = COALESCE("info" #> subPath, _raw_data #> pgPath)  (hoặc _raw_data #> pgPath)
// Điều kiện non-empty:
//   valExpr IS NOT NULL
//   AND valExpr NOT IN ('null'::jsonb, '{}'::jsonb, '[]'::jsonb, '""'::jsonb)
//   AND NOT (jsonb_typeof(valExpr) = 'string' AND (valExpr #>> '{}') IN ('', '{}', '[]', 'null'))

// 3) Stratified PK Scan có Soft-Deadline bảo vệ:
// - Lấy minID, maxID, approxRows từ B-Tree PK & pg_class.reltuples (O(1)).
// - Nếu approxRows <= 50_000 (bảng vừa/nhỏ): quét 100% bản ghi non-empty.
// - Nếu approxRows > 50_000 (bảng Live lớn):
//     + Quét cửa sổ mới nhất: ORDER BY _gpay_id DESC LIMIT 4000 (chỉ tính dòng non-empty thật).
//     + Chia [minID..maxID] thành 16 phân tầng (strata), mỗi tầng quét theo PK index lấy tối đa 1500 dòng non-empty.
//     + Trước mỗi phân tầng kiểm tra softDeadline (deadline - 5s): nếu chạm ngưỡng và đã có discoveredFields > 0 thì dừng êm.

// 4) Chặn tuyệt đối ghi ngầm mồ côi khi context đã hủy/timeout:
if err := ctx.Err(); err != nil {
	return nil, fmt.Errorf("scan_canceled_or_timed_out: %w", err)
}
errTx := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
	// ... insert pending rules into mapping_rule_master ...
})
```
