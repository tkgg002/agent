# Audit Report — Lỗi Scan Array Flatten trên Live (Phản Hồi Lâu, Báo Lỗi Vẫn Chạy Ngầm & Quét Thiếu ~90%)

> **Workspace:** `datahub-scan-array-flatten-audit-2026-11-19`
> **Tier / Mode:** `T2` · `Audit (Propose-Only — Chưa sửa bất kỳ file source code nào)`
> **Dự án:** `data-hub` (`cdc-cms-web`, `cdc-cms-service`, `centralized-data-service`)
> **Biên lai Kiểm chứng:** `EV-20261119T170014-3b84` (Git Regression Trace), `EV-20261119T170158-59c7` (Decision Gates)

---

## 1. Tóm Tắt Điều Tra & Thủ Phạm Git Commit (`S2 Investigate — VERIFIED`)

Qua truy vết toàn luồng End-to-End từ giao diện `MasterMappingFieldsPage.tsx` → API `IntrospectionHandler.ScanArray` (`cdc-cms-service`) → NATS `cdc.cmd.scan-array` → `ScanHandler.HandleScanArrayFields` & `ScanService.ScanArrayFields` (`centralized-data-service`) kết hợp lịch sử `git log -p` (`EV-20261119T170014-3b84`), em xác định toàn bộ bằng chứng vật lý (`VERIFIED` `file:line`) cho cả 3 hiện tượng trên Live và chỉ đích danh commit đã làm hỏng hành vi gốc:

### 1.1. Thủ phạm Regression làm "Quét thiếu gần như ~90%" (`F1` — VERIFIED)
- **Commit gây lỗi:** Commit **`9d41783c649a0a373ca3fd21252a6e438943d7b5`** (`2026-11-09 10:55:03 +0700`, message: `"fix core"`, biên lai `EV-20261119T170014-3b84`) trong repo `centralized-data-service`.
- **Bằng chứng tại `centralized-data-service/internal/service/source/scan_service.go:296-311`:**
  - **Trước commit `9d41783`:** Khi gọi từ UI (`mode = "full"` tại `cdc-cms-service/internal/api/system/introspection_handler.go:414`), biến `limitClause = ""` → Worker stream toàn bộ các bản ghi khác `null` xuyên suốt bảng Shadow, thu thập đầy đủ các trường con đa hình (polymorphic JSON keys) xuất hiện ở mọi giai đoạn thời gian và mọi loại giao dịch.
  - **Sau commit `9d41783`:** Bị gán cứng `limitClause := "LIMIT 5000"` trong câu truy vấn:
    ```sql
    SELECT (_raw_data #> ?::text[])::text AS node_data
    FROM <schema>.<table>
    WHERE _raw_data #> ?::text[] IS NOT NULL 
      AND jsonb_typeof(_raw_data #> ?::text[]) != 'null'
    LIMIT 5000
    ```
  - **Hai cơ chế cộng hưởng làm mất ~90% field trên Live:**
    1. **Thiên lệch đầu Heap Page (Oldest-Data Bias):** Không có `ORDER BY _gpay_id DESC` và không phân tầng mẫu, PostgreSQL Sequential Scan chỉ đọc đúng **5.000 dòng vật lý đầu tiên từ `page 0` (tức 5.000 bản ghi CŨ NHẤT lúc mới khởi tạo bảng hoặc thuộc 1 lô giao dịch đầu tiên)** rồi dừng! Toàn bộ các field mới / biến thể nghiệp vụ sinh ra ở phần dữ liệu mới hơn phía sau bị bỏ qua.
    2. **Bản ghi rỗng `'[]'` / `'{}'` nuốt sạch hạn ngạch `LIMIT 5000` (Empty Container Starvation):** Trong PostgreSQL, `jsonb_typeof('[]'::jsonb)` là `'array'` (`!= 'null'`) và `jsonb_typeof('{}'::jsonb)` là `'object'` (`!= 'null'`). Trên Live, các trường mảng/object tùy chọn thường mang giá trị mặc định `[]` hoặc `{}` ở đa số bản ghi. Do câu SQL không lọc `NOT IN ('[]'::jsonb, '{}'::jsonb)`, truy vấn bốc 5.000 dòng đầu thì phần lớn là `[]` hoặc `{}` rỗng (lên Go không sinh được key nào), chỉ còn một nhúm nhỏ bản ghi thực sự có phần tử → **hụt gần như 90% số lượng field thực tế**.
  - **Điểm phụ cộng thêm:**
    - Trong cùng commit `9d41783`, dòng `scan_service.go:258-260` thêm `|| transformType == "multi_shadow"` vào nhánh gán `isArrayExplode = false`, khiến `flattenJSONWithTypes(..., allowArrayRecurse = false)` (`scan_service.go:337, 340, 632-637`) dừng đệ quy trước mọi mảng con lồng bên trong JSON object (chỉ gom thành 1 cột `JSONB`).
    - UI `MasterMappingFieldsPage.tsx:1252,1256` hướng dẫn nhập path nhiều cấp `[*]` (`after.orders[*].lines[*]`, `params.items[*].sub[*]`), nhưng `explodePathToPGPath` (`scan_service.go:542-545`) lại trả lỗi `multi-level array explode unsupported: [*] only allowed on last segment`.

### 1.2. Thủ phạm làm "Phản hồi quá lâu" trên Live (`F2` — VERIFIED)
Trên bảng Shadow Live hàng triệu / chục triệu dòng (chỉ đánh index trên `_gpay_id` PK và `_source_id` tại `schema_manager.go:167,201`, cột `_raw_data JSONB` nặng bị đẩy sang bảng `pg_toast` và **không có GIN/expression index**), mỗi lần bấm Scan kích hoạt liên tiếp **3–4 lượt quét tuần tự + giải nén TOAST**:
1. **Lượt quét mù số 1 (`scan_service.go:234-239`):**
   ```sql
   SELECT EXISTS(SELECT 1 FROM <schema>.<table> WHERE _raw_data ? 'after')
   ```
   Với các bảng nguồn không bọc envelope `'after'` (như nguồn MongoDB document gốc), điều kiện `_raw_data ? 'after'` trả về `false` trên **mọi dòng** → PostgreSQL buộc phải **Full Sequential Scan + De-TOAST toàn bộ 100% hàng triệu dòng của bảng Live** từ đầu tới cuối mới trả về `hasAfter = false`!
2. **Lượt quét mù số 2 (mới thêm ở commit `9d41783` — `scan_array_target_resolver.go:254-268`):**
   Hàm `shadowTableHasRawKey` chạy `SELECT EXISTS(SELECT 1 FROM <table> WHERE jsonb_extract_path(_raw_data, ?) IS NOT NULL OR jsonb_extract_path(_raw_data, 'after', ?) IS NOT NULL LIMIT 1)`. Với binding `multi_shadow`, nếu trường chưa có trong `mapping_rule_v2` và nằm ở bảng candidate thứ 2, Postgres phải **Full Scan 100% bảng candidate thứ 1** mới kết luận được `false`.
3. **Lượt quét số 3 & số 4 (`scan_service.go:269-273` và `303-311`):**
   - Lượt 3 chạy `SELECT jsonb_typeof(_raw_data #> ?::text[]) ... LIMIT 1` (tính `_raw_data #> pgPath` 3 lần/dòng; nếu field thưa/sparse thì quét hàng trăm nghìn dòng).
   - Lượt 4 chạy lại từ đầu `SELECT (_raw_data #> ?::text[])::text ... LIMIT 5000`: nếu cả bảng Live 20 triệu dòng chỉ có `< 5.000` dòng chứa field đó khác null, `LIMIT 5000` không bao giờ chạm trần sớm → **Full Sequential Scan + De-TOAST toàn bộ 20 triệu dòng lần nữa**! Hơn nữa, dù field JSON gốc đã được materialize thành cột JSONB riêng nhỏ gọn trên bảng Shadow (`masterScanArray.ts:37`), hàm vẫn luôn lôi nguyên cục `_raw_data` nặng nề ra giải nén.

### 1.3. Thủ phạm làm "Thông báo lỗi trên UI nhưng thực chất vẫn chạy ngầm" (`F3` — VERIFIED)
- **Tầng CMS API (`cdc-cms-service/internal/api/system/introspection_handler.go:417-422` & `nats_publisher.go:43-66`):**
  - `h.rpc.Request(c.UserContext(), "cdc.cmd.scan-array", replySubj, payload, 15*time.Second)` đặt **timeout cứng 15 giây**.
  - Đúng giây thứ 15, `sub.NextMsg(15 * time.Second)` hết hạn (`nats: timeout`), `defer sub.Unsubscribe()` hủy lắng nghe kênh phản hồi và API trả ngay **HTTP `503 Service Unavailable`** (`"Worker timeout or request error: nats: timeout"`) về cho trình duyệt → `MasterMappingFieldsPage.tsx:431-433` bật thông báo lỗi đỏ trên UI!
- **Tầng Worker (`centralized-data-service/internal/handler/scan/scan_handler.go:206, 228-253`):**
  - `HandleScanArrayFields` tạo context độc lập `ctx := observability.ExtractNATSHeader(context.Background(), msg.Header)` **không có `context.WithTimeout` hay deadline kế thừa từ CMS**.
  - Do đó sau giây thứ 15 (khi UI đã báo lỗi), Worker vẫn tiếp tục chạy ngầm câu SQL nặng trên `shadowDB`. Khi quét xong (ở giây 30–120+), Worker **vẫn mở DB Transaction chèn các dòng `pending` (bị thiếu ~90% do F1) vào `cdc_system.mapping_rule_master`** (`scan_service.go:430-464`), gửi NATS reply vào kênh đã bị CMS hủy, và ghi log `"scan-array-recursive completed"`!

---

## 2. Kiểm Định Trạng Thái Codebase & Ràng Buộc Audit (6 Hạng Mục Kiểm Toán)

- **(a) Phản biện từng dòng `git diff` (Line-by-Line) & Bảo toàn Propose-Only:**
  - Chưa chỉnh sửa bất kỳ file source code nào trên cả 3 repository (`centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`).
  - Đã đối chiếu line-by-line `git diff` của commit `9d41783` (`EV-20261119T170014-3b84`) tại `scan_service.go:258-260, 296-311` và `scan_array_target_resolver.go:254-268`.
- **(b) Phản biện Chống Suy diễn từ `sqlmock` / Smoke Test (Anti-Smoke-Test Speculation):** Unit test `scan_handler_test.go:194-205` dùng `sqlmock` trả kết quả giả lập tức thì cho `SELECT EXISTS(... WHERE _raw_data ? 'after')` nên đã che khuất hoàn toàn chi phí Full Sequential Scan + TOAST decompression trên bảng PostgreSQL Live nhiều triệu dòng và che khuất hiện tượng `[]`/`{}` chiếm sạch `LIMIT 5000`.
- **(c) Truy vết Bằng chứng Vật lý (`file:line` & Biên lai):**
  - Commit gây regression: `9d41783c649a0a373ca3fd21252a6e438943d7b5` (`EV-20261119T170014-3b84`).
  - Các vị trí code gốc rễ: `scan_service.go:234-239, 258-260, 269-277, 296-311, 430-464, 526-557`, `scan_array_target_resolver.go:254-268`, `scan_handler.go:206-253`, `introspection_handler.go:407-422`, `MasterMappingFieldsPage.tsx:395-436, 1247-1257`.
- **(d) Đánh giá Concurrency / Multi-Worker / Context Lifecycle:**
  - `cdc.cmd.scan-array` dùng `QueueSubscribe(..., "cdc-worker-group", ...)` (`server_setup.go:272`). Khi UI báo lỗi sau 15s và người dùng bấm quét lại nhiều lần, các lần bấm trước vẫn đang chạy ngầm trên các worker pod, gây chồng chất tải I/O đọc TOAST lên `shadowDB`. Giải pháp trong `09_tasks_solution_scan-array-flatten.md` gắn `context.WithTimeout` + Soft Deadline + kiểm tra `ctx.Err()` trước Transaction sẽ triệt tiêu hoàn toàn goroutine/SQL chạy mồ côi.
- **(e) Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop / Lessons):**
  - Đã áp dụng nghiêm ngặt các bài học từ `lessons/INDEX.md`: `G1` (No Overwrite memory files), `G2` (Propose-Only Audit — không chạm code khi chưa `APPROVE`), `G3` (`laya_gate.py` đủ 4 cổng), `L020` (Detached context vs Cursor/PK bounds), `L032` (Target-route resolver). Không vi phạm bài học nào trong suốt phiên.
- **(f) Xác thực Decision Gates (`laya_gate` — `DG0`, `DG1/DG2`, `DG3`) & Trạng thái Phê duyệt:**
  - Toàn bộ 4 cổng `dg0`, `dg1`, `dg2`, `dg3` đạt `"gate": "PASS"` theo biên lai `EV-20261119T170158-59c7` (`06_laya_summary_dg0_20261119T165539.json`, `06_laya_summary_dg1_20261119T165948.json`, `06_laya_summary_dg2_20261119T165948.json`, `06_laya_summary_dg3_20261119T170116.json`).
  - Trạng thái hiện tại: **PROPOSE-ONLY — CHỜ USER `APPROVE`** để chuyển sang `S4 EXECUTE`.
