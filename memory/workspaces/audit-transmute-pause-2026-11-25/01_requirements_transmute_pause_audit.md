# Requirements: Kiểm tra chức năng Pause cho Transmute đang chạy

tier: T1
mode: read-only-audit
workspace: audit-transmute-pause-2026-11-25
suffix: transmute_pause_audit
created_at: 2026-11-25T17:06:00+07:00

## 1. Yêu cầu của User
- Câu hỏi nguyên văn: `"đang chạy transmute, có chức năng pause chưa"`
- Mục tiêu:
  - **R1:** Xác minh trong toàn bộ 3 repo (`cdc-cms-service`, `centralized-data-service`, `cdc-cms-web`) đã có chức năng Pause/Resume chủ động từ phía người dùng cho Transmute hay chưa.
  - **R2:** Làm rõ bản chất trạng thái `PAUSED` đang tồn tại trong `cdc_system.transmute_jobs` (do cơ chế nào ghi, có bị tự động resume hay không).
  - **R3:** Xác minh cơ chế dừng an toàn hiện có (`Cancel`, lưu checkpoint `last_gpay_id`, và bật/tắt schedule `is_enabled`) kèm bằng chứng `file:line`.

## 2. Ràng buộc Thực thi (Technical Constraints từ S0 Boot)
- **Propose-Only / Read-Only:** Chỉ đọc code và lập báo cáo vật lý; **cấm sửa source code** dưới mọi hình thức.
- **Zero-Speculation:** Mọi khẳng định phải đính kèm đường dẫn tuyệt đối + số dòng (`file:line`) từ code thật.
- **L087 (`transmute_realtime_gate`):** Khi đánh giá tác động của tắt schedule (`is_enabled=false`), phải kiểm chứng cổng lọc realtime tại `transmute_realtime_gate.go` để phân biệt rõ luồng post-ingest với batch job đang chạy dở.
- **No Shadow Files (Rule #4/#9) & Decision Gate DG3 (Rule #10):** Lưu hồ sơ điều tra đầy đủ vào workspace và kiểm chứng phát hiện qua `laya_gate.py --stage dg3`.
