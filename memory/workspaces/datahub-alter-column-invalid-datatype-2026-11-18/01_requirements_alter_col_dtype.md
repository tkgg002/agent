---
tier: T2
project: data-hub
component: centralized-data-service
---
# 01 Requirements — cmd-alter-column trả "invalid data_type"

## Triệu chứng (User report 2026-11-18)
- Activity: `cmd-alter-column` | source `scheduler-service.schedule_histories` → shadow `shadow_schedulerservice.schedule_histories` | status `error` | triggered_by `nats_command` | error `invalid data_type`.

## Yêu cầu
- R1: Xác định root cause có `file:line`.
- R2: Mọi data_type mà CMS cho phép lưu / UI cho chọn và worker adapter chấp nhận phải đi qua được handler alter-column (single source of truth whitelist).
- R3: Không nới lỏng bảo mật (data_type vẫn bị whitelist trước khi nội suy vào DDL).

## Technical Constraints (từ lessons)
- L092 (Spec-driven type resolution, multi-source): không hardcode whitelist rời rạc từng tầng.
- G2 Propose-Only: chưa APPROVE thì không sửa source.
