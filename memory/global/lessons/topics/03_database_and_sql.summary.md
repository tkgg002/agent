# T3 SUMMARY: Database, PostgreSQL, MongoDB & SQL
> **26** bài học, mỗi dòng 1 bài. Đọc file này TRƯỚC; chỉ mở bài đầy đủ khi cần:
> `grep -A12 'ID: L0xx' memory/global/lessons/topics/03_database_and_sql.md`

| ID | Bài học | Khi nào trúng (Global Pattern) | Tags |
| :--- | :--- | :--- | :--- |
| `L008` | Forbid Direct F-String SQL Interpolation | Khi truy vấn cơ sở dữ liệu [A] trong Python [B], nếu Tác nhân dùng f-string ghép biến trực tiếp vào .execute(… | #security #postgresql #sql-injection #forbid-tr… |
| `L017` | Strict Blind Two-Pass Isolation Between Old-Finding Recheck… | Khi thiết kế luồng rà soát mã nguồn nhiều vòng tự động [A] trên hệ thống điều phối đa tác tử [B], nếu ở vòng… | #governance #diff-review #anti-confirmation-bia… |
| `L027` | Never Round-Trip JOIN-Aliased Fields On Toggle & Never Mask… | Khi vá nhanh thao tác bật/tắt bản ghi trên giao diện [A] gọi chung điểm cuối lưu tổng hợp của tầng kho lưu tr… | #governance #anti-speculation #honesty #join-al… |
| `L038` | Zero Table-Specific Hardcoding In Generic Sync Engine & Str… | Khi đánh giá mức độ đáp ứng hoặc thiết kế giải pháp mở rộng cho nền tảng đồng bộ dữ liệu dùng chung [A] phục… | #governance #pipeline-cdc #zero-table-hardcodin… |
| `L041` | Live Schema Verification, Stale-Timestamp Preservation & Ro… | Khi triển khai cơ chế yêu cầu hủy tác vụ chạy nền, dọn tác vụ treo và kiểm thử tích hợp cơ sở dữ liệu [A] trê… | #governance #sql-schema-check #stale-timestamp-… |
| `L074` | No SQL Keywords or Chained Commands in Gate CLI Args | Khi gọi công cụ CLI kiểm định nội bộ [A] trong môi trường IDE có bộ lọc sandbox [B], nếu Agent nối nhiều lệnh… | #governance #no-db-cheat #cli-sandbox-safety #c… |
| `L075` | Re-Calibrate Swapped Decision Engines & Isolate Live Learni… | Khi bổ sung/thay engine quyết định [A] vào cổng kiểm định hoặc vòng học trực tuyến [B], nếu Agent (1) tự định… | #governance #audit-phase #engine-swap-calibrati… |
| `L077` | Subprocess-Parser SRP Split & Unbounded Batch Tripwire Guard | Khi xây dựng tầng cầu nối Kernel [A] cho hệ thống điều phối [B], nếu gộp chung bộ gọi subprocess với bộ giải… | #governance #audit-phase #single-responsibility… |
| `L098` | Detached Context In Singleflight, Cross-Service Timeout Par… | Khi mở rộng dịch vụ backend phân tán [A] có bộ nhớ đệm khám phá cấu trúc cụm qua singleflight và điều phối lệ… | #golang #concurrency #singleflight #context-wit… |
| `L109` | Auto-Discover Multi-Cluster Database Topology Via System Ca… | Khi thiết kế bộ sinh DDL cho nền tảng dữ liệu đa kết nối [A] phục vụ nhiều cụm cơ sở dữ liệu phân tán [B] (nh… | #database #clickhouse #multi-cluster #runtime-i… |
| `L110` | Zero DB CLI Or Container Exec When DB Access Forbidden | Khi User [A] đã ra chỉ thị "không can thiệp DB / không cheat DB" trên hệ thống [B], nếu Agent vẫn tự ý gọi do… | #postgres #sql #no-cheat-db #zero-db-cli #no-do… |
| `L111` | No Write-Shaped SQL Even Via EXPLAIN Or Rollback | Khi User [A] đã ra nguyên tắc "không can thiệp DB / không cheat DB" trên hệ thống [B], nếu Agent tự biện minh… | #postgres #sql #no-cheat-db #read-only #user-pr… |
| `L112` | Zero Runtime DDL & No Full-Table Scans on Large Databases | Trên cơ sở dữ liệu PostgreSQL / MongoDB quy mô lớn (hàng trăm bảng, hàng trăm triệu bản ghi) [A], nếu Agent:… | #postgres #postgresql #mongodb #sql #sqlstate #… |
| `L113` | Full Multi-Tenant Identity Tuple & 1-N-M Lineage SQL Resolu… | Trong cơ sở dữ liệu đa nguồn và đa đích (1 Source | #postgres #postgresql #mongodb #sql #sqlstate #… |
| `L114` | Schema Verification & ANSI SQL Type Normalization | Khi viết câu lệnh SQL thô hoặc kiểm tra cấu trúc bảng trên PostgreSQL [A], nếu Agent: (1) tự suy diễn tên cột… | #postgres #postgresql #sql #sqlstate #schema #m… |
| `L115` | Transaction Aborted Isolation & GORM SQL Quirks | Khi thao tác cơ sở dữ liệu với PostgreSQL và GORM [A] trong luồng xử lý dữ liệu [B], nếu: (1) bọc cả lệnh ghi… | #postgres #postgresql #sql #sqlstate #transacti… |
| `L116` | Immutable Raw Data, BSON Coercion & UTC Timezone | Trong cơ sở dữ liệu PostgreSQL và MongoDB [A] lưu trữ và biến đổi dữ liệu BSON / Extended JSON [B], nếu: (1)… | #postgres #postgresql #mongodb #mongo #bson #sq… |
| `L117` | MongoDB OCC Pipeline Update & SQL Lateral Join | Khi ghi dữ liệu theo lô vào MongoDB đích hoặc truy vấn SQL kết nối nhiều bảng quan hệ $1:N$ trên PostgreSQL [… | #postgres #postgresql #mongodb #mongo #bson #sq… |
| `L118` | Never Retain Deferred Testing-Only Columns In Production Sy… | Khi cập nhật kịch bản đồng bộ hoặc trigger cơ sở dữ liệu [A] theo biên bản chốt triển khai lên môi trường sản… | #cdc #pipeline #postgres #trigger #production-s… |
| `L121` | Isolate Synthetic JSON Columns & Type Metadata Across Every… | Khi bổ sung một loại cột JSON tổng hợp tự động [A] (gom phần dư giá trị hoặc siêu dữ liệu kiểu/hiện diện của… | #cdc #nosql #bson #document-restorer #metadata-… |
| `L143` | One-Way Database Migration Flag Grounding In Code Review | Khi rà soát nhánh tính năng mới [A] trên hệ thống đã chuyển đổi cơ sở dữ liệu một chiều từ kho lưu trữ cũ san… | #database #postgresql #mongodb #migration-cutov… |
| `L144` | Audit Hardcoded Batch Sizes That Shadow Env Config & Multip… | Khi rà soát hoặc thiết kế luồng xử lý phân trang kết hợp truy vấn phụ theo khóa chính [A] trên khung nền tảng… | #database #postgresql #mongodb #batch-size #env… |
| `L145` | Preserve Small-Chunk Streaming Over Capped Sync Pre-Filters | Khi rà soát hoặc thiết kế tiến trình xuất tệp chạy nền bất đồng bộ có khung đọc phân trang cỡ lô nhỏ kết hợp… | #database #postgresql #mongodb #streaming-expor… |
| `L146` | Audit Out-Of-Scope Shared Legacy Handler Edits & Disk-Spill… | Khi rà soát nhánh tính năng mới [A] trên hệ thống đã chuyển đổi một chiều sang cơ sở dữ liệu quan hệ mới [B],… | #database #mongodb #postgresql #code-review #sh… |
| `L149` | Orthogonal ISP Interfaces, Full-Corpus Structural Audit & C… | Khi thiết kế kiến trúc mở rộng đa nguồn, đa đích và đa cơ chế thu thập [A] cho hệ thống điều phối tách biệt t… | #architecture #isp #orthogonal-axes #control-pl… |
| `L151` | Preserve Loop Timeout Budgets, Guard Alert Auto-Resolve On… | Khi triển khai và kiểm định sau bàn giao trên hệ thống đa tầng [A] có luồng sơ tán lô bản tin, trình thu thập… | #governance #qc #context-timeout #alert-flappin… |
