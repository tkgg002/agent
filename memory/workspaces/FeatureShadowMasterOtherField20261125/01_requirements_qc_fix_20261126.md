---
tier: T2
project: data-hub
suffix: qc_fix_20261126
parent_suffix: other_field
status: APPROVED
created_at: 2026-11-26T09:23:30+07:00
---

# 01. Requirements — Khắc phục QC Audit (`QC-F1` – `QC-F9`) cho `Other Field`

## 1. Yêu cầu được User `APPROVE` (2026-11-26)
- Triển khai khắc phục đầy đủ 9 phát hiện mã nguồn từ `audit_report_qc_other_field_20261126.md` (`QC-F1`..`QC-F9`) trên 3 repo (`centralized-data-service`, `cdc-cms-service`, `cdc-cms-web`) theo quy trình Red→Green.
- Tuyệt đối giữ nguyên ràng buộc của User: giữ Modal tạo mapping thủ công inline trong `cdc-cms-web/src/pages/MasterMappingFieldsPage.tsx` (không tách file mới) và giữ đầy đủ cả 2 cơ chế Other Field (`Value (JSON)` = `@other_fields` & `Type/Presence` = `@type_presence:@other_fields`).

## 2. Ràng buộc Kỹ thuật từ Bài học (Technical Constraints — Boot S0)
- **`L001`:** Không gửi ngược cột hiển thị JOIN (`v2.target_column`) trong `handleToggleActive` cho rule liên kết `mapping_v2_id > 0`; bảo vệ SQL `UPDATE` ở `master_mapping_rule_repo_gorm.go` và bắt buộc viết bài test SQLite thực thi trực tiếp qua `masterRuleRepoGorm.Save` (không dùng stub che SQL chưa chạy).
- **`L088`:** Cô lập toàn diện cột `@other_fields` và `@type_presence:@other_fields` qua 2 cờ riêng biệt ở mọi vòng lặp trong MongoDB BSON Restorer (`collectNestedObjectMetadata`, `hasNestedBSONObject`, `extractTypePresenceMetadata`, `extractValueSubsetMetadata`, `StaleMongoKeysToPrune`); tuyệt đối không bơm trường `null` ảo lên root MongoDB; đồng bộ unwrap ExtJSON trong Recon Segment B.
- **`L010`:** 0% hardcode tên cột đích; nhận diện 100% qua directive token & cờ `colTypes`.
- **`INV-1` / `INV-2` (`review_profile.md`):** Bảo toàn chữ ký hàm hiện hữu (mở rộng qua tham số variadic), giữ nguyên đường chạy cũ.
