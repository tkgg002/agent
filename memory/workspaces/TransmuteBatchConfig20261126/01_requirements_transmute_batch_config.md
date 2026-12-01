---
tier: T2
project: data-hub
suffix: transmute_batch_config
status: INTAKE
created_at: 2026-11-26T09:30:30+07:00
---

# 01. Requirements — Kiểm tra kích thước lô (batch) Transmute hiện tại & Bổ sung vào Config

## 1. Yêu cầu từ User (2026-11-26)
- Nguyên văn: `"kiểm tra lại hiện tại đang chạy transmute với path nhiêu record, bố sung vào config cho anh"`
- Phân tích ngữ nghĩa (cần kiểm chứng S2/DG0):
  1. Kiểm tra toàn bộ luồng `transmute` trong `centralized-data-service` (realtime debounce / event-batch / full/incremental backfill / multi-shadow catchup / target writers Postgres, MongoDB, MySQL, ClickHouse) xem hiện tại mỗi lượt xử lý bao nhiêu record (`batch` / `chunk` / `limit` — lưu ý từ `"path"` trong câu hỏi nhiều khả năng là gõ nhầm / voice-to-text của `"batch"`, sẽ kiểm chứng cả hai khía cạnh batch size lẫn path nếu có).
  2. Xác định rõ thông số nào đang **hardcode trong source code**, thông số nào đã có trong `config.WorkerConfig` / YAML / ENV nhưng chưa được nối dây (hoặc nối lệch), và các thông số nào chưa có trong config.
  3. Đề xuất **1 phương án tối ưu duy nhất** để bổ sung đầy đủ cấu hình transmute batch size vào `config/config.go` (`WorkerConfig` + `envBinds` + default/validation), các file YAML (`config-sample.yml`, `config-local.yml`, `config-local_dev.yml`, `config-production.yml`), và nối dây (wiring) vào tầng `server` → `handler` → `service` (`TransmuteHandler`, `TableDebouncer`, `MasterTransmuter`), giữ nguyên giá trị mặc định an toàn (backward-compatible) khi config bỏ trống hoặc `<= 0`.

## 2. Ràng buộc Kỹ thuật từ Bài học (Technical Constraints — Boot S0)
- **`L094` (JetStream FIFO, AckWait vs InProgress & Poison Pill Guard):** Khi cho cấu hình kích thước lô của `TableDebouncer` / `TransmuteHandler`, phải kiểm chứng giới hạn bảo vệ tránh batch quá lớn gây vượt `AckWait` của NATS JetStream, backlog channel hoặc OOM; đảm bảo fallback default an toàn khi config `<= 0`.
- **`L095` (End-to-End Watermark & Verify-Before-Commit):** Việc chia lô đọc/ghi Transmute không được phá vỡ tính nguyên vẹn thứ tự sự kiện, watermark hoặc khả năng split poison-pill.
- **`L098` (Spec-Driven & Multi-Source Routing):** Bảo đảm đồng nhất hành vi trên toàn bộ các target engines (Postgres, MongoDB, MySQL, ClickHouse) và cả luồng single-shadow lẫn multi-shadow.
- **`ADR-07` & Project DNA (`centralized-data-service/.agent-project.json`):** Tuân thủ phân tầng `server → handler → service → repository → model`; giữ file đơn trách nhiệm (`god_file_loc: 600`); không phá chữ ký cũ ngoài mức cần thiết; không hardcode giá trị môi trường dev vào production config; không để lộ secret/PII khi đọc/ghi tài liệu memory (Rule #20).
- **Chế độ Propose-Only (Rule #1, #13):** Nghiêm cấm chỉnh sửa mã nguồn trước khi hoàn thành `S2`, `DG0`, `S3` (`09_tasks_solution_transmute_batch_config.md` + Code Demo), `DG1/DG2` (`PASS`) và nhận `APPROVE` từ User.
