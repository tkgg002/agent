# 01. Requirements — Audit Case C7 (`mobile-service.genOtp` / `landing-page-gateway`)

- **tier:** T2
- **mode:** audit-propose-only
- **suffix:** `c7_genotp`
- **Ngày khởi tạo:** 2026-11-26T23:35:00+07:00
- **Phạm vi:** Read-Only Investigation & Propose-Only Architectural Audit (CẤM sửa source code cho đến khi có `APPROVE` tường minh từ User).

## 1. Yêu cầu của User
- **R1 — Giải thích luồng gọi:** Xác định chính xác case C7 (`mobile-service.genOtp` với `{"phone":"000****001","action":"mobile-signin"}`, số không phải khách hàng, không cần đăng nhập) chạy trong những ngữ cảnh nghiệp vụ nào và nguyên nhân kỹ thuật khiến request đi lọt & trả `Successful`.
- **R2 — Phương án chặn triệt để:** Đề xuất kiến trúc chặn hiệu quả cho trường hợp attacker/script gọi thẳng API `genOtp` qua `landing-page-gateway` (và các cổng công khai tương tự như `mobile-auth-gateway`).

## 2. Ràng buộc Thực thi (Technical Constraints từ Lessons)
- **L054 (Propose-Only Discipline):** Chỉ đọc mã nguồn & lập hồ sơ phân tích/giải pháp, tuyệt đối không chỉnh sửa bất kỳ file source code nào khi chưa có `APPROVE`.
- **L069 (End-to-End Callchain Tracing):** Truy vết đầy đủ toàn bộ chuỗi gọi từ Gateway (`mobile-auth-gateway`, `merchant-portal-gateway`, cấu hình `landing-page-gateway`) → `mobile-service.genOtp` → `otp.logic.ts` → `notification-service.sendOtpSms` và helper `goopay-library/helpers`.
- **L071 (Direct-Answer Summary First):** Báo cáo và phản hồi phải có tóm tắt trực diện ngay đầu.
- **L072 (Zero Speculation):** Mọi kết luận phải gắn `file:line` vật lý; nêu rõ giới hạn khi repo source `landing-page-gateway` chưa được clone trên máy cục bộ.
