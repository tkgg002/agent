# Requirements: Luồng Transform khi Thêm 1 Field Mapping mới ở Master

tier: T1
mode: read-only-audit
workspace: audit-master-add-field-transform-2026-11-25
suffix: master_add_field_transform
created_at: 2026-11-25T17:21:30+07:00

## 1. Yêu cầu của User
- Câu hỏi nguyên văn: `"khi tao mapping thêm 1 field ở master -> thì tao muốn traform vào master thì sao"`
- Mục tiêu xác minh:
  - **R1:** Xác minh luồng thêm và duyệt 1 mapping rule mới trên Master (`cdc-cms-web` → `cdc-cms-service` → `centralized-data-service`), bao gồm điều kiện tiên quyết ở Shadow, cơ chế tạo cột DDL (`ALTER TABLE ADD COLUMN`) và xóa cache rule (`InvalidateRuleCache`).
  - **R2:** Xác minh điều gì xảy ra với **dữ liệu mới** (realtime `post_ingest`) vs **dữ liệu cũ đã có trong Master** (incremental `run_type=""` vs full resync `run_type="full"`).
  - **R3:** Xác minh cơ chế OCC (`_source_ts`) trên cả 4 DB đích (PostgreSQL, MongoDB, MySQL, ClickHouse) khi chạy `"Chạy ngay (toàn bộ)"` (`isFullSync=true`) và các lưu ý vận hành (đổi `target_column`/`data_type`, đổi `transform_fn` chờ `cacheTTL=60s`, giới hạn chưa có backfill 1 cột trên UI).

## 2. Ràng buộc Thực thi (Technical Constraints)
- **Propose-Only / Read-Only:** Chỉ đọc code và lập báo cáo vật lý; **cấm sửa source code** trong `data-hub`.
- **Zero-Speculation:** Mọi bước thao tác và hành vi nội bộ phải gắn `file:line` chính xác.
- **No Shadow Files (Rule #4/#9) & Decision Gate DG3 (Rule #10):** Lưu hồ sơ vào `audit-master-add-field-transform-2026-11-25`, kiểm chứng qua `laya_gate.py --stage dg3` và chạy `verify_governance.py`.
