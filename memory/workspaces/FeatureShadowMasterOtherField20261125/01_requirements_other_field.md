---
tier: T2
project: data-hub
suffix: other_field
created_at: 2026-11-25T16:20:00+07:00
status: INTAKE
---

# 01. Requirements — Chức năng `Other Field` trong chế độ tạo Mapping Thủ Công (Shadow -> Master)

## 1. Yêu cầu gốc từ User
> "ở tầng shadow -> master, tao muốn có thêm chức năng other field. những thằng nào ko có đc mapping qua thì nó đc bốc qua. viết ơe trong chế độ tạo mapping thủ công. chế độ tạo là json subset, loại lại value (json) và check là other field."
>
> **Bổ sung / Chỉnh sửa từ User (2026-11-25 16:35):**
> "UI Tạo Mapping Thủ Công (cdc-cms-web) => ko tách khỏi masterpage, a có thêm, other nó có cả 2 cơ chế value(json) và type/presence."

## 2. Phân rã yêu cầu (đã cập nhật theo phản hồi User)
- **Tầng áp dụng:** `shadow -> master` (`mapping_rule_master`, Transmuter, CMS Backend, CMS Web, và kiểm tra tác động lên Recon / Heal / DDL / Restorer).
- **Ngữ cảnh cấu hình UI (`cdc-cms-web` — viết trực tiếp trong `MasterMappingFieldsPage.tsx`, KHÔNG tách component mới):** Trong chế độ tạo mapping thủ công (manual mapping creation) cho tầng Shadow -> Master:
  - **Chế độ tạo:** `JSON Subset`.
  - **Loại Subset:** hỗ trợ **CẢ 2** loại: `Value (JSON)` và `Type/Presence`.
  - **Tùy chọn mới:** checkbox `Other Field` hiển thị cho cả 2 loại Subset:
    - `Value (JSON)` + `Other Field` → `source_field = "@other_fields"` (gom giá trị JSON của tất cả field chưa được mapping).
    - `Type/Presence` + `Other Field` → `source_field = "@type_presence:@other_fields"` (ghi nhận kiểu BSON + presence của tất cả field chưa được mapping).
- **Hành vi dữ liệu mong muốn:** Những trường (fields) ở bản ghi nguồn/shadow **không được mapping qua** bởi các rule mapping khác sẽ được gom (bốc) vào cột đích JSON của rule `other field` này.
- **Phạm vi kiểm tra cần làm rõ ở S2:**
  1. Cách `json_subset` hiện tại đang hoạt động trên cả 3 repo: `cdc-cms-web`, `cdc-cms-service`, `centralized-data-service` (Transform/Transmute, DDL generator, Recon Segment B, Document Restorer, Sensitive/Masking nếu có).
  2. Cách `mapping_rule_master` lưu `json_subset` (cột DB, `source_expr`, `creation_mode`, `subset_mode` hoặc các field hiện hữu).
  3. Cơ chế xác định "những trường không được mapping qua" (nguồn dữ liệu đầu vào ở shadow là `_raw_data` hay cột shadow? Có loại trừ cột hệ thống `_gpay_id`, `_raw_data`, `_cdc_*` hay các trường đang nằm trong các rule khác, kể cả rule trực tiếp, nested path, hay `json_subset` khác không?).
  4. Tương tác giữa `other field` với các engine đích (PG/Mongo/MySQL/ClickHouse), các `TransformType` (`copy_1_to_1`, `flatten`, `multi_shadow`, v.v.), và Recon Segment B / Auto-Heal.

## 3. Ràng buộc Kỹ thuật (Technical Constraints từ Lessons & Review Profile)
- **Từ `L010` (Rule-Flag Driven Metadata Column Detection):** TUYỆT ĐỐI CẤM so sánh cứng bất kỳ chuỗi tên cột đích nào (như `other_fields`, `field_types`...); bắt buộc nhận diện vai trò của cột thông qua cờ/metadata trên `mapping_rule_master` ở cả Transmuter, Restorer lẫn Recon.
- **Từ `L009` & `L095`:** Tôn trọng cấu trúc spec-driven, biểu diễn JSONB/JSON đồng nhất ở tầng sync và xử lý đa nguồn/đa đích nhất quán.
- **Từ `review_profile.md` (`INV-1`..`INV-4`):**
  - `INV-1`: Không phá vỡ hành vi mặc định, không đổi tên/kiểu field struct JSON/GORM hiện hữu; backward-compatible 100% với các mapping rule cũ.
  - `INV-2`: Open-Closed, ưu tiên mở rộng qua registry/helper/strategy; CẤM nhồi `if/else` vi phạm vào các file trong `forbidden_ifelse_files` (`MasterRegistry.tsx`, `transmuter.go`, `transmuter_events_batch.go`, `master_ddl_generator.go`, `recon_tier_b.go`, `recon_execute_heal_segb.go`) và giữ file dưới `god_file_loc = 600`.
  - `INV-4`: Trường mới trong `cdc-cms-web/src/types/index.ts` phải là optional `?`; UI phức tạp tách component ở `src/components/<domain>/`.
  - `B-SEC-02`: Cấm log thô `_raw_data` hoặc payload PII; kiểm tra tương tác masking với `sensitive_fields` nếu áp dụng.
  - `Write-owner`: `cdc-cms-service` sở hữu write bảng `mapping_rule_master`; `centralized-data-service` chỉ read.
- **Propose-Only (Rule #1, #13):** Nghiêm cấm sửa source code trước khi hoàn tất S2 -> DG0 -> S3 (`09_tasks_solution_other_field.md` + Code Demo trên chat) -> DG1/DG2 PASS -> nhận `APPROVE` từ User.
