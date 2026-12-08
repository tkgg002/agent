# L3 Review Profile — `qr-service` (Moleculer Microservice — ADR-07 Data Profile)

> Hồ sơ kiến trúc & hạ tầng thực địa (≤ 4KB) phục vụ `/diff_review` cho repo `qr-service`. Mọi thông tin dưới đây là sự thật vận hành đã kiểm chứng; không hardcode vào core `/agent` hay `ai-orchestrator`.

## 1. Kiến trúc & Layer
- **Runtime:** Node.js + TypeScript + Moleculer microservice (`moleculer-main` host wrapper, MongoDB qua `MongoFuncHelper` từ `@goopay/goopay-library`).
- **Tầng thư mục chính:**
  - `publish/`: Moleculer actions / REST route adapters (giao tiếp nội bộ).
  - `logics/`: điều phối luồng QR và handler factory.
  - `domain/handlers/`: CQRS command/query handlers & domain services/repositories (vd `domain/handlers/payment-code/`).
  - `models/`: MongoDB model wrappers bọc `MongoFuncHelper`.
  - `defined/`: constants (`app-setting.ts`), response codes (`response.code.json`), log masking (`log-ignore-fields.json`).
  - `middlewares/`: Moleculer tracking & logging middlewares.

## 2. Bất biến Hạ tầng & Runtime (Tránh False Positive S1)
1. **Nạp cấu hình ConfigMap trước `constructor`:**
   - Trong hệ sinh thái `moleculer-main`, `broker.middleware.ts` tự động nạp biến môi trường dịch vụ vào `broker.envServices[serviceName]` trước khi khởi tạo service (`constructor`).
   - Do đó gọi `SVC_ENV.setEnvironmentsFromEnv(...)` trong `constructor` (hoặc `loadEnvAndInitService()` trên `<base>`) **đọc được đầy đủ ConfigMap đã nạp**. Không kết luận thiếu ConfigMap/Vault chỉ vì không thấy lệnh đọc Vault trực tiếp trong `start.ts`.
2. **Kubernetes Health / Readiness Probes:**
   - Workload deployment (`workload-sre-*`) cấu hình K8s readiness/liveness probe trỏ vào **port `1122` (`/nodes/readiness`, `/nodes/liveness`)** của `moleculer-main`, **KHÔNG** gọi endpoint `/health` trên `INTERNAL_HTTP_PORT` phụ.
   - Endpoint `/health` trên cổng HTTP nội bộ (opt-in qua `INTERNAL_HTTP_PORT`) chỉ phục vụ kiểm tra nội bộ/diagnostic; không suy diễn thành lỗi K8s readiness timeout S1.
3. **Biên Mạng & Xác thực Nội bộ (ClusterIP Boundary):**
   - Cổng HTTP nội bộ chạy sau ClusterIP (`ingress_nginx.enabled: false`), chỉ nhận traffic từ các internal microservice trong cùng cluster (theo chuẩn nội bộ `authentication: false` của nhóm tích hợp CPQR).
   - **CẤM** đề xuất thêm `X-Internal-Api-Key` tùy ý phá vỡ hợp đồng gọi không header của caller nội bộ đang hoạt động; nếu cần hardening thì ghi mức `S2` kiến nghị đồng bộ hai phía (network policy / mTLS / service mesh).
4. **Hợp đồng Thư viện `@goopay/goopay-library/pkg`:**
   - `AsyncResult<T, E>` (mặc định `E = Error | ResponseCode`) thiết kế có chủ đích cho phép kênh `err(...)` trả về `RESPONSE_CODES.BUSSINESS.*` (lỗi nghiệp vụ tường minh) song song với `Error` (lỗi hệ thống/DB) để adapter ở `publish/` map thẳng sang `ResponseHelper.resFailed`. Không đánh lỗi trộn kiểu `S1` cho pattern chuẩn này.
   - `MongoFuncHelper` (`models/qr-code.model.ts`) là wrapper chuẩn của nền tảng; các test offline trong `test/**/offline/*.case.ts` chạy độc lập không yêu cầu MongoDB live (tương tự `INV-5`).

## 3. Rủi ro Thật Cần Giữ Chặt (S0 / S1)
- **Bảo mật dữ liệu thanh toán (`B-SEC-02` S0):** Mọi field mang bearer token/mã QR thanh toán (`paymentCode`, `qrCode`, `code`, `data.code`, `data.qrCode`) PHẢI có trong `defined/log-ignore-fields.json` để không rò rỉ ra tracking logs.
- **Toàn vẹn giao dịch một lần (Single-Use / Atomic Consume — `B-LOG-09` / `B-LOG-02` S1):** Các thao tác đọc-rồi-ghi (`findByCode` → `markFirstRead` / `consumeIfAllowed`) cần kiểm soát TOCTOU/race; lỗi production có đường thực thi thật giữ đúng `S1`.
- **Cách ly loại QR (`PAYMENT_CODE_TYPE`):** Mọi luồng đọc/tạo QR cũ phải cách ly sạch CPQR (`type: {$ne: PAYMENT_CODE_TYPE}` hoặc collection riêng).
