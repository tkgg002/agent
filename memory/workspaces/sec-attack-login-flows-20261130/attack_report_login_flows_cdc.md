# Fintech Security Attack Audit Report — `login_flows_cdc` (Data-Hub / CDC)

- **Repo:** `/Users/trainguyen/Documents/work/data-hub` (Multi-Repo Scope: Data-Hub / CDC — 3 repositories)
- **Commit (`head_sha`):** `NO_GIT` *(Root multi-repo `data-hub/`; commit thực tế từng repo được chốt trong bảng dưới và `findings_login_flows_cdc.json#repo_head_shas`)*
- **Ngày:** `2026-11-30` | **Agent:** `Gemini-4-Neon`
- **Chế độ:** Read-Only, Report-Only (Cấm sửa repo; cấm sinh mã khai thác thực thi, payload tấn công hay script chạy thử)
- **Handoff JSON:** `findings_login_flows_cdc.json` | **Surface Scan (A0):** `surface_login_flows_cdc.json` (chi tiết 3 repo tại `surfaces/surface_cdc-*.json`)

### Commit Pin từng Repository (A0 Surface Scan)
| Hệ sinh thái | Repository | `head_sha` (rút gọn) | Surface Scan (A0) |
| :--- | :--- | :---: | :--- |
| Data-Hub | `cdc-auth-service` | `668f1002fa` | `surfaces/surface_cdc-auth-service.json` |
| Data-Hub | `cdc-cms-service` | `931fe1f5e1` | `surfaces/surface_cdc-cms-service.json` |
| Data-Hub | `cdc-cms-web` | `5f43024a7f` | `surfaces/surface_cdc-cms-web.json` |

---

## 1. Tóm tắt Rủi ro & Phân bổ Severity
| Critical | High | Medium | Low | Tổng `FINDING-ID` |
| :---: | :---: | :---: | :---: | :---: |
| `2` | `1` | `1` | `0` | `4` |

> Cuộc kiểm toán đối kháng trên luồng đăng nhập **Data-Hub / CDC** (`cdc-cms-web` → `cdc-auth-service` → `cdc-cms-service`) phát hiện **2 lỗ hổng `Critical`**, **1 lỗ hổng `High`** và **1 lỗ hổng `Medium`** (100% `VERIFIED` trực tiếp trên mã nguồn). Nghiêm trọng nhất là: (1) tồn tại **backdoor xác thực cứng `"dev-token"`** không ràng buộc môi trường ngay trong middleware `JWTAuth` của `cdc-cms-service` cấp thẳng quyền `admin` (`FSEC-001`); (2) route công khai **`POST /api/auth/register`** trên `cdc-auth-service` không có xác thực và cho phép client tự chỉ định `role: "admin"` (`FSEC-002`); và (3) **`RefreshToken`** không kiểm tra `is_active = true` khiến tài khoản đã bị vô hiệu hóa vẫn gia hạn phiên vĩnh viễn (`FSEC-003`). Phần hệ sinh thái Ví / GooPay được tách riêng tại `attack_report_login_flows.md` và `findings_login_flows.json`.

---

## 2. Bản đồ Bề mặt & Chuỗi Kịch bản Tấn công (Attack Paths & Chaining)
| Attack Path | Điểm vào (Entrypoint) | Ranh giới tin cậy | Chuỗi `FINDING-ID` | Tài sản Fintech mục tiêu | Tác động tối đa |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `AP-CDC-01` | Toàn bộ `/api/*`, `/api/v1/*` (`cdc-cms-service`) | Unauthenticated Network → CDC CMS Governance | `FSEC-001` | Master DB Connections, Mapping Rules, Schema Approvals, DB Indexes, NATS Streams | Chiếm quyền `admin` CDC hoàn toàn không cần tài khoản hợp lệ |
| `AP-CDC-02` | `POST /api/auth/register` → `POST /api/auth/login` (`cdc-auth-service`) | Unauthenticated External → CDC Auth & CMS | `FSEC-002` → `FSEC-003` | Tài khoản quản trị `admin` bền vững trong PostgreSQL + JWT HS256 hợp lệ | Tự tạo tài khoản `admin` và duy trì truy cập vĩnh viễn kể cả sau khi vô hiệu hóa tài khoản |
| `AP-CDC-03` | `localStorage` (`cdc-cms-web`) + `POST /api/auth/refresh` (`cdc-auth-service`) | Client XSS / CORS → CDC Session Lifecycle | `FSEC-004` → `FSEC-003` | `access_token` & `refresh_token` của nhân sự vận hành/admin | Đánh cắp `refresh_token` không thể thu hồi, duy trì phiên dài hạn |

---

## 3. Chi tiết Lỗ hổng & Kịch bản Tấn công theo `FINDING-ID`

### [`Critical`] `FSEC-001` — Backdoor xác thực cứng `"dev-token"` không ràng buộc môi trường cấp toàn quyền `admin` trên `cdc-cms-service` (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `authn_authz_boundary` | **Rules:** `FSEC-AUTH-03`, `FSEC-DATA-01`
- **Vị trí (`REF`):** `cdc-cms-service/internal/middleware/jwt.go:12-26`, `cdc-cms-service/internal/router/router.go:131-132`, `cdc-cms-service/internal/router/router.go:277`, `cdc-cms-service/internal/router/router.go:376-385`
- **Luồng gọi hàm (`call_flow`):** `cdc-cms-service/internal/router/router.go:131-132` (`/api/*`) → `internal/middleware/jwt.go:20-26` (`JWTAuth` bypass `dev-token` → `role = "admin"`) → `router.go:277, 307-385` (`shared` & `admin` groups)
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** Unauthenticated Attacker (bất kỳ ai tiếp cận được HTTP endpoint của `cdc-cms-service`).
  - **Điểm vào:** Toàn bộ các route `/api/*` và `/api/v1/*` của `cdc-cms-service`.
  - **Điều kiện tiên quyết:**
    - Kẻ tấn công gửi request tới `cdc-cms-service` với header `Authorization` mang chuỗi token tĩnh phát triển.
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Kẻ tấn công gửi yêu cầu trực tiếp tới các API quản trị/vận hành trên `cdc-cms-service` kèm giá trị Bearer token tĩnh được hardcode sẵn.
    2. **Bước 2 (Điểm gãy trong code — `cdc-cms-service/internal/middleware/jwt.go:20-26`):** `JWTAuth` đối chiếu trực tiếp chuỗi tĩnh `"dev-token"` không kèm bất kỳ kiểm tra môi trường nào (`server.mode`) và lập tức gán `username = "admin"`, `role = "admin"`.
    3. **Bước 3 (Khai thác trạng thái — `cdc-cms-service/internal/router/router.go:277-385`):** Yêu cầu vượt qua cả `JWTAuth` lẫn `RequireRole("admin")` (và cả `RequireOpsAdmin()` nếu biến môi trường `ADMIN_USERS` chứa `admin` theo `rbac.go:90-98`), cho phép tạo/xóa kết nối DB master, duyệt schema change, sửa mapping rule, xóa index DB và đọc luồng tin NATS.
    4. **Bước 4 (Kết quả mục tiêu):** Toàn quyền quản trị nền tảng Data-Hub CMS không cần xác thực.
  - **Chốt chặn bị thiếu/gãy:** Cửa hậu phát triển hardcode không điều kiện ngay trong middleware xác thực production.
  - **Khả năng chuỗi hóa (`blast_chain`):** Cho phép tắt/sửa quy tắc masking dữ liệu nhạy cảm trên pipeline đồng bộ hoặc trỏ đích ghi dữ liệu ra ngoài.
- **Tác động:**
  - **Tài chính:** Thao túng cấu hình đồng bộ dữ liệu giao dịch và báo cáo đối soát trung tâm.
  - **Vận hành / Tuân thủ:** Lộ dữ liệu thô qua các endpoint introspection/scan MongoDB/PostgreSQL và nguy cơ phá hủy index/dữ liệu vận hành.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```go
  // cdc-cms-service/internal/middleware/jwt.go:20-26
  // BYPASS for development
  if tokenString == "dev-token" {
      c.Locals("username", "admin")
      c.Locals("role", "admin")
      return c.Next()
  }
  ```

---

### [`Critical`] `FSEC-002` — Endpoint đăng ký công khai `POST /api/auth/register` trên `cdc-auth-service` không xác thực và cho phép tự chỉ định `role: "admin"` (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `authn_authz_boundary` | **Rules:** `FSEC-AUTH-03`, `FSEC-AUTH-04`
- **Vị trí (`REF`):** `cdc-auth-service/internal/server/server.go:58-61`, `cdc-auth-service/internal/api/auth_handler.go:56-80`, `cdc-auth-service/internal/service/auth_service.go:94-109`
- **Luồng gọi hàm (`call_flow`):** `cdc-auth-service/internal/server/server.go:60` (`POST /api/auth/register`) → `auth_handler.go:65-80` → `auth_service.go:78-116` (`Role: req.Role`, `IsActive: true`) → `POST /api/auth/login` (`auth_service.go:66-76`)
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** Unauthenticated Attacker.
  - **Điểm vào:** `POST /api/auth/register` (`cdc-auth-service/internal/server/server.go:60`).
  - **Điều kiện tiên quyết:**
    - `cdc-auth-service` mở route đăng ký công khai và dùng chung `JWT.Secret` với `cdc-cms-service`.
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Kẻ tấn công gọi endpoint công khai `POST /api/auth/register` với thân yêu cầu JSON tự đặt `role = "admin"`.
    2. **Bước 2 (Điểm gãy trong code — `server.go:60` & `auth_service.go:94-109`):** Dù tài liệu Swagger ghi rõ chỉ dành cho admin trên production, endpoint không gắn middleware xác thực/RBAC và `AuthService.Register` chấp nhận thẳng `req.Role == "admin"` rồi kích hoạt ngay `IsActive: true`.
    3. **Bước 3 (Khai thác trạng thái):** Kẻ tấn công đăng nhập qua `POST /api/auth/login` để nhận JWT HS256 hợp lệ mang claim `role = "admin"`.
    4. **Bước 4 (Kết quả mục tiêu):** Truy cập hợp pháp toàn bộ API quản trị `cdc-cms-service` bằng tài khoản bền vững ngay cả sau khi gỡ `dev-token` (`FSEC-001`).
  - **Chốt chặn bị thiếu/gãy:** Thiếu xác thực & phân quyền Admin cho route tạo tài khoản; lỗi mass-assignment cho phép client tự chọn đặc quyền.
  - **Khả năng chuỗi hóa (`blast_chain`):** Tạo cửa hậu tài khoản quản trị tồn tại song song với `FSEC-001` và bền vững nhờ `FSEC-003`.
- **Tác động:**
  - **Tài chính:** Chiếm quyền quản trị nền tảng Data-Hub, thao túng quy tắc đồng bộ bảng tài chính và đối soát.
  - **Vận hành / Tuân thủ:** Mất hoàn toàn kiểm soát quản trị danh tính người dùng CDC CMS.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```go
  // cdc-auth-service/internal/service/auth_service.go:94-109
  role := req.Role
  if role == "" {
      role = "operator"
  }
  if role != "admin" && role != "operator" {
      return nil, errors.New("invalid role: must be admin or operator")
  }
  user := &model.User{ ..., Role: role, IsActive: true }
  ```

---

### [`High`] `FSEC-003` — `RefreshToken` của `cdc-auth-service` không kiểm tra `is_active` và thiếu thu hồi phiên / giới hạn thử sai đăng nhập (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `authn_authz_boundary` | **Rules:** `FSEC-AUTH-04`, `FSEC-AUTH-06`
- **Vị trí (`REF`):** `cdc-auth-service/internal/repository/user_repo.go:19-35`, `cdc-auth-service/internal/service/auth_service.go:66-76`, `cdc-auth-service/internal/service/auth_service.go:118-147`
- **Luồng gọi hàm (`call_flow`):** `cdc-auth-service/internal/server/server.go:61` (`POST /api/auth/refresh`) → `auth_handler.go:93-110` → `auth_service.go:118-147` → `user_repo.go:31-35` (`GetByID` không lọc `is_active`)
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** Offboarded/Deactivated User hoặc Attacker giữ `refresh_token` bị đánh cắp.
  - **Điểm vào:** `POST /api/auth/refresh` và `POST /api/auth/login` (`cdc-auth-service/internal/server/server.go:59-61`).
  - **Điều kiện tiên quyết:**
    - Tài khoản đã bị vô hiệu hóa (`is_active = false`) nhưng còn giữ `refresh_token` còn hạn trước đó.
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Tài khoản đã bị khóa gửi `refresh_token` cũ tới `POST /api/auth/refresh`.
    2. **Bước 2 (Điểm gãy trong code — `user_repo.go:31-35` & `auth_service.go:140-146`):** Khác với `GetByUsername` có lọc `is_active = true`, `GetByID` không kiểm tra `is_active`; `RefreshToken` cũng không kiểm tra `user.IsActive` và không có cơ chế lưu/thu hồi refresh token. Song song đó, `Login` không có giới hạn tần suất/khóa tài khoản.
    3. **Bước 3 (Khai thác trạng thái):** Hệ thống liên tục cấp cặp `access_token` + `refresh_token` mới, gia hạn phiên sống vô thời hạn.
    4. **Bước 4 (Kết quả mục tiêu):** Người dùng đã bị thu hồi tài khoản vẫn duy trì quyền truy cập `cdc-cms-service` vĩnh viễn.
  - **Chốt chặn bị thiếu/gãy:** Thiếu kiểm tra `is_active` khi làm mới token, thiếu cơ chế thu hồi/xoay vòng phiên phía server và thiếu rate-limiting đăng nhập.
  - **Khả năng chuỗi hóa (`blast_chain`):** Kết hợp `FSEC-004` (`localStorage` token storage trên `cdc-cms-web`) khiến phiên bị đánh cắp không thể bị cắt đứt bằng cách vô hiệu hóa tài khoản.
- **Tác động:**
  - **Tài chính:** Tài khoản nghỉ việc hoặc bị xâm nhập tiếp tục can thiệp cấu hình đồng bộ dữ liệu tài chính/đối soát.
  - **Vận hành / Tuân thủ:** Phá vỡ khả năng ứng phó sự cố và quy trình offboarding tài khoản nội bộ.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```go
  // cdc-auth-service/internal/repository/user_repo.go:31-35
  func (r *UserRepo) GetByID(ctx context.Context, id uint) (*model.User, error) {
      var user model.User
      err := r.db.WithContext(ctx).First(&user, id).Error
      return &user, err
  }
  ```

---

### [`Medium`] `FSEC-004` — Phòng thủ chiều sâu yếu trên Data-Hub: CORS wildcard `*`, lưu JWT trong `localStorage` và kiểm tra default JWT secret chỉ chặn `mode == "production"` (`VERIFIED`)
- **Nhóm rủi ro Fintech:** `sensitive_data_secrets` | **Rules:** `FSEC-DATA-05`, `FSEC-AUTH-06`
- **Vị trí (`REF`):** `cdc-auth-service/internal/server/server.go:46-52`, `cdc-auth-service/config/config.go:143-145`, `cdc-cms-web/src/pages/Login.tsx:19-21`, `cdc-cms-web/src/services/api.ts:17-21`
- **Luồng gọi hàm (`call_flow`):** `cdc-cms-web/src/pages/Login.tsx:18-21` → `cdc-cms-web/src/services/api.ts:17-21` → `cdc-auth-service/internal/server/server.go:46-52` & `config/config.go:143-145`
- **Kịch bản tấn công (Attack Scenario — Mức luồng kiến trúc/nghiệp vụ):**
  - **Đối tượng tấn công:** External Web Attacker (thông qua XSS trên `cdc-cms-web` hoặc cấu hình môi trường sai lệch).
  - **Điểm vào:** Kho `localStorage` tại `cdc-cms-web`, cấu hình CORS và cấu hình `jwt.secret` tại `cdc-auth-service`.
  - **Điều kiện tiên quyết:**
    - Phát sinh XSS trên giao diện `cdc-cms-web` hoặc triển khai `cdc-auth-service` với `server.mode` khác chính xác chuỗi `"production"` (như `"prod"`, `"live"` hoặc rỗng) nhưng vẫn giữ `defaultJWTPlaceholder`.
  - **Chuỗi bước tấn công:**
    1. **Bước 1 (Tiếp cận bề mặt):** Kẻ tấn công lợi dụng XSS đọc trực tiếp `access_token` và `refresh_token` từ `localStorage`, hoặc tận dụng việc kiểm tra `defaultJWTPlaceholder` bỏ sót các tên mode non-local khác chuỗi `"production"`.
    2. **Bước 2 (Điểm gãy trong code — `Login.tsx:19-21`, `server.go:46-52`, `config.go:143-145`):** Token lưu trên `localStorage` không có bảo vệ `HttpOnly`; CORS cho phép `AllowOrigins: "*"`; guard cấm secret mặc định chỉ khớp hẹp `mode == "production"`.
    3. **Bước 3 (Khai thác trạng thái):** Phiên bị đánh cắp có thể tái sử dụng tự do từ bất kỳ nguồn gốc nào mà không bị ràng buộc origin hay cookie bảo vệ.
    4. **Bước 4 (Kết quả mục tiêu):** Mở rộng bán kính tác động khi phát sinh lỗi tầng frontend hoặc sai cấu hình triển khai.
  - **Chốt chặn bị thiếu/gãy:** Thiếu allowlist CORS origin, không dùng HttpOnly cookie cho refresh token và điều kiện kiểm tra secret mặc định theo mode quá hẹp.
  - **Khả năng chuỗi hóa (`blast_chain`):** Khuếch đại `FSEC-003` khi `refresh_token` bị đánh cắp từ `localStorage`.
- **Tác động:**
  - **Tài chính:** Tăng nguy cơ chiếm đoạt phiên vận hành Data-Hub khi phát sinh XSS hoặc sai lệch cấu hình môi trường.
  - **Vận hành / Tuân thủ:** Chưa đạt chuẩn hardening tối thiểu cho hạ tầng quản trị dữ liệu tập trung.
- **Trích dẫn bằng chứng mã nguồn (Read-Only, đã mask secret/PII):**
  ```go
  // cdc-auth-service/config/config.go:143-145
  if strings.EqualFold(cfg.Server.Mode, "production") && cfg.JWT.Secret == defaultJWTPlaceholder {
      return errors.New("jwt.secret must not use default placeholder in production mode")
  }
  ```

---

## 4. Kiểm định Handoff & Decision Gate (A4 & A5)
- **Handoff Schema Check (`handoff_check.py validate-attack`):** `EV-20261130T163919-6d78` (`exit=0`, `pass: true`, `finding_count: 4`, `errors: []`, kiểm tra H0–H5 trên toàn bộ 3 repo Data-Hub/CDC).
- **Decision Gate (`laya_gate.py run --stage dg3`):** `06_laya_summary_dg3_20261130T155827.json` (`gate=PASS`, engine fallback `GATE_FALLBACK` Vega `:8222` → Laya `:8200`; ánh xạ 3 finding Critical/High của Data-Hub/CDC: `FSEC-001` ↔ `A-FSEC-007` resolved, `FSEC-002` ↔ `A-FSEC-008` resolved, `FSEC-003` ↔ `A-FSEC-012` ACCEPT).
- **Dropped (bị loại do thiếu REF / `BLOCK`):** `none`.

## 5. Bề mặt đã kiểm tra & Không phát hiện lỗ hổng (Coverage)
- `cdc-auth-service/internal/repository/user_repo.go:19-29`: Nhánh `Login` qua `GetByUsername` đã lọc `is_active = true` và so sánh mật khẩu bằng `bcrypt.CompareHashAndPassword` (`auth_service.go:71, 89`).
- `cdc-auth-service/internal/service/auth_service.go:135-138`: `RefreshToken` đã kiểm tra `claims["type"] == "refresh"` và từ chối `access_token` mang đi làm mới.
- `cdc-cms-service/internal/middleware/jwt.go:28-33`: Khi không rơi vào nhánh bypass `dev-token`, hàm `jwt.Parse` đã kiểm tra `t.Method.(*jwt.SigningMethodHMAC)` chống hạ cấp thuật toán ký.

## 6. Bàn giao sang `/review_security`
Chuyển tệp `findings_login_flows_cdc.json` (kèm bảng `repo_head_shas` chốt commit cho 3 repo Data-Hub) cùng báo cáo này làm đầu vào trực tiếp cho skill `/review_security` để thẩm định False Positive, thiết kế bản vá gốc rễ theo lớp, đánh giá Blast Radius 5 trục và xây dựng Verification Gate tests.
