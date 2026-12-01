# Fintech Security Remediation & Verification Report — `login_flows_cdc`

- **Repo:** `/Users/trainguyen/Documents/work/data-hub` (`cdc-auth-service`, `cdc-cms-service`, `cdc-cms-web`) | **Commit (`head_sha`):** `NO_GIT` (Multi-repo pins khớp 100% `HEAD` hiện tại: `cdc-auth-service=668f1002fa`, `cdc-cms-service=931fe1f5e1`, `cdc-cms-web=5f43024a7f`) | **Ngày:** `2026-11-30` | **Agent:** `Gemini-4-Neon`
- **Chế độ:** Propose-Only (Bám sát 100% danh sách `FINDING-ID` đầu vào `FSEC-001`..`FSEC-004`; KHÔNG chỉnh sửa source code; chờ User `APPROVE` trước khi bàn giao `muscle-execute`)
- **Nguồn đầu vào:** [findings_login_flows_cdc.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/sec-attack-login-flows-20261130/findings_login_flows_cdc.json) | **Handoff Remediation JSON:** [remediation_login_flows_cdc.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/sec-attack-login-flows-20261130/remediation_login_flows_cdc.json)

> [!CAUTION]
> **CẢNH BÁO TƯƠNG THÍCH NGƯỢC & ĐIỀU KIỆN TIÊN QUYẾT TRƯỚC KHI TRIỂN KHAI (`backward_compatible: false`):**
> Cả 4 phương án vá (`FSEC-001`..`FSEC-004`) đều có thay đổi hành vi client hoặc điều kiện khởi động — **đặc biệt phát hiện nghiêm trọng khi đối chiếu manifest triển khai on-premise (`data-hub-workload/data-centralized/data-hub/onpremise-fpt/`):**
> 1. **`FSEC-004` (Pre-deploy bắt buộc):** Manifest hiện hành `cdc-auth-service.yaml:64,77` và `cdc-cms-service.yaml:66,108` đang chạy với `server.mode: dev` và `jwt.secret` bằng đúng chuỗi placeholder mặc định (`change-me-in-production`)! Trước khi rollout bản vá `validateConfig` fail-fast, Ops **BẮT BUỘC** tạo khóa bí mật JWT ngẫu nhiên $\ge 32$ byte lưu vào Kubernetes Secret chung (`AUTH_JWT_SECRET` / `CMS_JWT_SECRET`), cấu hình `ALLOWED_ORIGINS=https://cdc-cms.goopay.vn` và chuyển `server.mode` sang `production` — nếu không cả 2 pod sẽ crash-loop ngay lúc boot.
> 2. **`FSEC-001`:** Bất kỳ công cụ/script thủ công nào đang gửi chuỗi tĩnh `dev-token` tới `cdc-cms-service` sẽ nhận `HTTP 401` (quét toàn bộ mã nguồn 3 repo xác nhận không có frontend hay unit test nào dùng chuỗi này).
> 3. **`FSEC-002`:** Mọi yêu cầu `POST /api/auth/register` không có Bearer access token của `admin` đang hoạt động sẽ nhận `HTTP 401/403` (`cdc-cms-web` không gọi endpoint này; tài khoản admin đầu tiên phải seed qua SQL migration/CLI).
> 4. **`FSEC-003`:** Mọi `refresh_token` cũ phát hành trước khi triển khai bảng `refresh_tokens` (không có claim `jti`) sẽ nhận `HTTP 401` — người dùng đang mở phiên sẽ cần đăng nhập lại 1 lần sau khi rollout.

---

## 1. Bảng Tổng hợp Triage & Kế hoạch Khắc phục (1-to-1 `FINDING-ID`)

| `FINDING-ID` | Severity gốc | Kết luận (`Confirmed` / `False Positive`) | Tầng khắc phục (`fix_layer`) | Tương thích ngược | Rủi ro Deadlock / Latency | Trạng thái |
| :--- | :---: | :---: | :--- | :---: | :--- | :---: |
| `FSEC-001` | `Critical` | `Confirmed` | `middleware` | `false` | Không deadlock / `< 0.05ms` | Chờ `APPROVE` |
| `FSEC-002` | `Critical` | `Confirmed` | `middleware` | `false` | Không deadlock / `+1–3ms` riêng `/register` | Chờ `APPROVE` |
| `FSEC-003` | `High` | `Confirmed` | `service_domain` | `false` | Thấp (atomic single-row `UPDATE`) / `+2–5ms` | Chờ `APPROVE` |
| `FSEC-004` | `Medium` | `Confirmed` | `middleware` | `false` | Không deadlock / `+5ms` silent refresh khi F5 | Chờ `APPROVE` |

- **Tỷ lệ xác thực:** `4/4 Confirmed`, `0 False Positive` (100% parity `FINDING-ID` với `findings_login_flows_cdc.json`; kiểm tra chéo Ingress on-premise xác nhận `middlewares: []` trên cả `cdc-auth.goopay.vn` và `cdc-cms-api.goopay.vn`, không có WAF/gateway auth guard ở biên ngoài).

---

## 2. Chi tiết Thẩm định & Thiết kế Bản vá theo từng `FINDING-ID`

### `FSEC-001` — Backdoor xác thực cứng `'dev-token'` cấp toàn quyền admin trên toàn bộ API `cdc-cms-service` → **`Confirmed`**

- **Kết luận xác thực (`triage`):** `Confirmed`
- **Bằng chứng xác thực chéo (`triage_evidence`):**
  - `REF: cdc-cms-service/internal/middleware/jwt.go:12-45` — `JWTAuth` chấp nhận vô điều kiện chuỗi tĩnh `dev-token` (không kiểm tra `server.mode` hay build tag), gán thẳng `c.Locals("username", "admin")` và `c.Locals("role", "admin")`. Ngoài ra không kiểm tra nghiêm ngặt prefix `Bearer ` và bỏ qua claim `type == "access"` (cho phép dùng `refresh_token` gọi trực tiếp API CMS).
  - `REF: cdc-cms-service/internal/router/router.go:131-132` — Toàn bộ nhóm `/api/*` và `/api/v1/*` chỉ đi qua `middleware.JWTAuth(cfg)`. Đối chiếu manifest triển khai on-premise (`data-hub-workload/data-centralized/data-hub/onpremise-fpt/cdc-cms-service.yaml:117-127`) xác nhận Ingress `cdc-cms-api.goopay.vn` cấu hình `middlewares: []`, chuyển tiếp trực tiếp `/`.
  - `REF: cdc-cms-service/internal/router/router.go:277` — Nhóm `shared` kiểm tra `RequireRole("admin", "operator")` hoàn toàn dựa vào `c.Locals("role")` do `JWTAuth` gán.
  - `REF: cdc-cms-service/internal/router/router.go:376-385` — Nhóm `admin` (approve schema-changes, mapping-rules, master DB connections) hoàn toàn dựa vào `c.Locals("role") == "admin"`.

#### Phương án xử lý (`Confirmed`):
- **Tầng khắc phục gốc rễ (`fix_layer`):** `middleware`
- **Phương án xử lý triệt để (`root_cause_fix`):** Xóa hoàn toàn nhánh bypass `dev-token` khỏi `middleware.JWTAuth`; bắt buộc header `Authorization` có định dạng `Bearer <token>` hợp lệ và bắt buộc `claims["type"] == "access"` (chặn `refresh_token` gọi API CMS). Môi trường phát triển cục bộ sử dụng JWT thật từ `cdc-auth-service` hoặc ký JWT trong unit test.
- **Giảm thiểu tạm thời (`interim_mitigation`):** Không cần chờ do quét toàn bộ mã nguồn 3 repo (`cdc-cms-web`, `cdc-cms-service`, `cdc-auth-service`) cho thấy 0 caller/test phụ thuộc `dev-token`. Trước giờ release binary, có thể chặn tạm header chứa chuỗi bypass ở Traefik Ingress.
- **Bản vá đề xuất tối giản (`minimal_patch` — `diff`):**
  - **Files chạm tới:** `cdc-cms-service/internal/middleware/jwt.go`
  ```diff
  --- a/cdc-cms-service/internal/middleware/jwt.go
  +++ b/cdc-cms-service/internal/middleware/jwt.go
  @@ -16,15 +16,12 @@ func JWTAuth(cfg *config.AppConfig) fiber.Handler {
   			return c.Status(401).JSON(fiber.Map{"error": "missing authorization header"})
   		}

  -		tokenString := strings.TrimPrefix(authHeader, "Bearer ")
  -
  -		// BYPASS for development
  -		if tokenString == "dev-token" {
  -			c.Locals("username", "admin")
  -			c.Locals("role", "admin")
  -			return c.Next()
  +		if !strings.HasPrefix(authHeader, "Bearer ") {
  +			return c.Status(401).JSON(fiber.Map{"error": "invalid authorization format"})
   		}
  +		tokenString := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
  +		if tokenString == "" {
  +			return c.Status(401).JSON(fiber.Map{"error": "missing bearer token"})
  +		}

   		token, err := jwt.Parse(tokenString, func(t *jwt.Token) (interface{}, error) {
  @@ -41,6 +38,11 @@ func JWTAuth(cfg *config.AppConfig) fiber.Handler {
   			return c.Status(401).JSON(fiber.Map{"error": "invalid claims"})
   		}

  +		tokenType, _ := claims["type"].(string)
  +		if tokenType != "access" {
  +			return c.Status(401).JSON(fiber.Map{"error": "invalid token type"})
  +		}
  +
   		c.Locals("username", claims["username"])
   		c.Locals("role", claims["role"])
  ```
- **Đánh giá Tác động phụ (`blast_radius` — đủ 5 trục):**
  - **`backward_compatible`:** `false`
  - **`client_behavior_change`:** Các công cụ gọi thủ công nội bộ (nếu có) đang dùng chuỗi `dev-token` hoặc truyền `refresh_token` lên CMS API sẽ bị từ chối với HTTP 401. Người dùng qua `cdc-cms-web` (dùng access token có `type="access"` từ `cdc-auth-service/internal/service/auth_service.go:158`) không bị ảnh hưởng.
  - **`deadlock_risk`:** Không có — middleware chạy stateless hoàn toàn trong bộ nhớ, không truy cập DB hay lock chia sẻ.
  - **`latency_impact`:** Không đáng kể (`< 0.05ms` cho phép kiểm tra chuỗi prefix và tra cứu `claims["type"]`).
  - **`background_jobs_impact`:** Không ảnh hưởng — các worker nội bộ (`healthCollector`, `alertMgr`, `stuckJobReaper`, NATS consumer) không đi qua HTTP middleware `JWTAuth`.
- **Verification Gate (`verification_gate`):**
  1. `[unit]` **`TestJWTAuth_RejectsDevTokenAndRefreshToken`**: Gửi request tới route bảo vệ bởi `JWTAuth` dùng chuỗi tĩnh `dev-token`, thiếu prefix `Bearer `, hoặc JWT HS256 có `type="refresh"` đều bắt buộc trả HTTP 401; JWT HS256 hợp lệ có `type="access"` và `role="admin"` trả HTTP 200.
  2. `[integration]` **`TestSetupRoutes_AdminEndpointRejectsStaticDevToken`**: Gọi `SetupRoutes` trên Fiber test app, gửi `POST /api/mapping-rules` với chuỗi tĩnh `dev-token` bắt buộc nhận HTTP 401 từ `JWTAuth` trước khi chạm tới `RequireRole` hoặc handler.

---

### `FSEC-002` — Endpoint `POST /api/auth/register` không xác thực và cho phép tự chỉ định `role="admin"` (`cdc-auth-service`) → **`Confirmed`**

- **Kết luận xác thực (`triage`):** `Confirmed`
- **Bằng chứng xác thực chéo (`triage_evidence`):**
  - `REF: cdc-auth-service/internal/server/server.go:55-62` — Route `POST /api/auth/register` mở công khai hoàn toàn, không có auth middleware; `/swagger/*` cũng mở trên mọi môi trường. Đối chiếu manifest on-premise (`data-hub-workload/.../cdc-auth-service.yaml:81-91`) xác nhận Ingress `cdc-auth.goopay.vn` cấu hình `middlewares: []` và chuyển tiếp trực tiếp `/`.
  - `REF: cdc-auth-service/internal/api/auth_handler.go:56-80` — Comment Swagger ghi rõ `(admin only in production)` nhưng không có logic xác thực admin; truyền thẳng `req.Role` xuống service.
  - `REF: cdc-auth-service/internal/service/auth_service.go:78-116` — Chấp nhận `req.Role == "admin"`, đặt `IsActive: true` và ghi ngay vào PostgreSQL. Quét toàn repo `cdc-cms-web` xác nhận frontend không hề gọi `/api/auth/register`.

#### Phương án xử lý (`Confirmed`):
- **Tầng khắc phục gốc rễ (`fix_layer`):** `middleware`
- **Phương án xử lý triệt để (`root_cause_fix`):** Thêm middleware `RequireAdminJWT(cfg, userRepo)` trong `cdc-auth-service/internal/middleware/jwt_auth.go` xác thực chữ ký JWT HS256 (`type == "access"` và `role == "admin"`), đồng thời truy vấn lại `userRepo.GetByID` xác nhận tài khoản admin gọi lệnh vẫn đang `is_active = true` và `role == "admin"` trong DB (chặn trường hợp admin đã bị khóa nhưng vẫn còn access token chưa hết hạn). Gắn middleware lên `POST /api/auth/register` tại `server.go:60`, đồng thời chỉ bật `/swagger/*` khi `server.mode == "local"`. Tài khoản admin đầu tiên phải được tạo qua SQL migration hoặc CLI nội bộ.
- **Giảm thiểu tạm thời (`interim_mitigation`):** Trước khi deploy binary mới, chặn path `/api/auth/register` tại Traefik IngressRoute của `cdc-auth.goopay.vn`.
- **Bản vá đề xuất tối giản (`minimal_patch` — `diff`):**
  - **Files chạm tới:** `cdc-auth-service/internal/middleware/jwt_auth.go`, `cdc-auth-service/internal/server/server.go`, `cdc-auth-service/internal/api/auth_handler.go`
  ```diff
  --- /dev/null
  +++ b/cdc-auth-service/internal/middleware/jwt_auth.go
  @@ -0,0 +1,52 @@
  +package middleware
  +
  +import (
  +	"strings"
  +
  +	"cdc-auth-service/config"
  +	"cdc-auth-service/internal/service"
  +
  +	"github.com/gofiber/fiber/v2"
  +	"github.com/golang-jwt/jwt/v5"
  +)
  +
  +// RequireAdminJWT enforces a valid HS256 access token belonging to an active admin user.
  +func RequireAdminJWT(cfg *config.AppConfig, userRepo service.UserRepository) fiber.Handler {
  +	return func(c *fiber.Ctx) error {
  +		authHeader := c.Get("Authorization")
  +		if !strings.HasPrefix(authHeader, "Bearer ") {
  +			return c.Status(401).JSON(fiber.Map{"error": "missing or invalid authorization header"})
  +		}
  +		tokenStr := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
  +		token, err := jwt.Parse(tokenStr, func(t *jwt.Token) (interface{}, error) {
  +			if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
  +				return nil, fiber.NewError(401, "unexpected signing method")
  +			}
  +			return []byte(cfg.JWT.Secret), nil
  +		})
  +		if err != nil || !token.Valid {
  +			return c.Status(401).JSON(fiber.Map{"error": "invalid token"})
  +		}
  +		claims, ok := token.Claims.(jwt.MapClaims)
  +		if !ok || claims["type"] != "access" {
  +			return c.Status(401).JSON(fiber.Map{"error": "invalid token claims"})
  +		}
  +		role, _ := claims["role"].(string)
  +		if role != "admin" {
  +			return c.Status(403).JSON(fiber.Map{"error": "admin role required"})
  +		}
  +		uidFloat, ok := claims["user_id"].(float64)
  +		if !ok || uidFloat <= 0 {
  +			return c.Status(401).JSON(fiber.Map{"error": "invalid user_id claim"})
  +		}
  +		user, err := userRepo.GetByID(c.Context(), uint(uidFloat))
  +		if err != nil || !user.IsActive || user.Role != "admin" {
  +			return c.Status(403).JSON(fiber.Map{"error": "admin account inactive or revoked"})
  +		}
  +		c.Locals("actor_user_id", user.ID)
  +		c.Locals("actor_role", user.Role)
  +		return c.Next()
  +	}
  +}
  --- a/cdc-auth-service/internal/server/server.go
  +++ b/cdc-auth-service/internal/server/server.go
  @@ -54,10 +54,12 @@ func New(cfg *config.AppConfig, logger *zap.Logger) (*Server, error) {
  -	app.Get("/swagger/*", swagger.HandlerDefault)
  +	if strings.EqualFold(cfg.Server.Mode, "local") {
  +		app.Get("/swagger/*", swagger.HandlerDefault)
  +	}

   	// Public routes
   	app.Get("/health", authHandler.Health)
   	app.Post("/api/auth/login", authHandler.Login)
  -	app.Post("/api/auth/register", authHandler.Register)
  +	app.Post("/api/auth/register", middleware.RequireAdminJWT(cfg, userRepo), authHandler.Register)
   	app.Post("/api/auth/refresh", authHandler.RefreshToken)
  ```
- **Đánh giá Tác động phụ (`blast_radius` — đủ 5 trục):**
  - **`backward_compatible`:** `false`
  - **`client_behavior_change`:** Gọi `POST /api/auth/register` không có access token của `admin` sẽ nhận HTTP 401; dùng token của `operator` hoặc admin đã khóa sẽ nhận HTTP 403. `cdc-cms-web` không gọi endpoint này; các unit test `TestAuthHandler_Register` (test thẳng handler) vẫn pass nguyên vẹn, nhưng các script vận hành cấp tài khoản phải đăng nhập admin lấy JWT trước khi gọi register.
  - **`deadlock_risk`:** Không có — middleware chỉ chạy 1 câu `SELECT` đọc-only theo khóa chính `user_id` trên bảng `users`.
  - **`latency_impact`:** Tăng `~1–3ms` riêng trên endpoint quản trị `POST /api/auth/register`; không tác động tới `/login` hay `/refresh`.
  - **`background_jobs_impact`:** Không ảnh hưởng — `cdc-auth-service` không có background worker; môi trường khởi tạo mới từ trống cần seed tài khoản admin ban đầu bằng SQL migration thay vì gọi HTTP register ẩn danh.
- **Verification Gate (`verification_gate`):**
  1. `[unit]` **`TestRequireAdminJWT_BlocksAnonymousOperatorAndInactiveAdmin`**: Kiểm thử `POST /api/auth/register`: (1) thiếu Authorization → 401; (2) access token `role="operator"` → 403; (3) refresh token `role="admin"` → 401; (4) access token của admin đã đặt `is_active=false` → 403; (5) access token của admin `is_active=true` → 201.
  2. `[integration]` **`TestServerRoutes_RegisterRequiresAdminAndSwaggerDisabledInNonLocal`**: Chạy cấu hình route với `mode="production"` xác nhận `POST /api/auth/register` ẩn danh trả 401 và `GET /swagger/index.html` trả 404.

---

### `FSEC-003` — `RefreshToken` bỏ qua `is_active`, thiếu thu hồi/xoay vòng phiên & `Login` thiếu rate-limiting (`cdc-auth-service`) → **`Confirmed`**

- **Kết luận xác thực (`triage`):** `Confirmed`
- **Bằng chứng xác thực chéo (`triage_evidence`):**
  - `REF: cdc-auth-service/internal/repository/user_repo.go:19-35` — `GetByUsername` lọc `is_active = true` nhưng `GetByID` chỉ truy vấn theo khóa chính `First(&user, id)`.
  - `REF: cdc-auth-service/internal/service/auth_service.go:118-194` — `RefreshToken` không kiểm tra `user.IsActive`; `generateTokens` phát hành refresh JWT hoàn toàn stateless không có `jti` và không lưu trạng thái thu hồi/xoay vòng.
  - `REF: cdc-auth-service/internal/service/auth_service.go:66-76` — `Login` và route `POST /api/auth/login` (`server.go:59`) không có giới hạn tần suất / chống brute-force mật khẩu.
  - `REF: cdc-auth-service/test/internal/service/auth_service_test.go:318-340` — Unit test sẵn có dòng 319 khởi tạo `&model.User{ID: 5, ...}` mà không gán `IsActive: true` (zero-value = `false`), chứng minh rõ hành vi bỏ qua `is_active` đã tồn tại từ đầu.

#### Phương án xử lý (`Confirmed`):
- **Tầng khắc phục gốc rễ (`fix_layer`):** `service_domain`
- **Phương án xử lý triệt để (`root_cause_fix`):** Khắc phục tận gốc không kéo thêm dịch vụ hạ tầng mới (dùng PostgreSQL hiện có + `github.com/google/uuid` và `fiber/middleware/limiter` đã nằm trong `go.mod`):
  1. **Khóa tài khoản tức thì:** Lọc `WHERE id = ? AND is_active = true` trong `UserRepo.GetByID` VÀ kiểm tra phòng thủ kép `if !user.IsActive` ngay trong `AuthService.RefreshToken`.
  2. **Refresh Token Rotation + Reuse Detection:** Tạo bảng `refresh_tokens (jti UUID PRIMARY KEY, user_id BIGINT NOT NULL, family_id UUID NOT NULL, expires_at TIMESTAMPTZ NOT NULL, revoked_at TIMESTAMPTZ, replaced_by UUID)`, gắn `jti` và `family_id` vào refresh JWT. Khi gọi `/api/auth/refresh`, thực hiện cập nhật đơn lần nguyên tử `UPDATE refresh_tokens SET revoked_at = NOW(), replaced_by = $newJTI WHERE jti = $oldJTI AND user_id = $uid AND revoked_at IS NULL AND expires_at > NOW()`. Nếu `rowsAffected == 0` mà `$oldJTI` đã bị thu hồi trước đó → phát hiện tái sử dụng (token theft) → thu hồi toàn bộ `family_id`. Bổ sung `POST /api/auth/logout` thu hồi phiên khi đăng xuất.
  3. **Chống Brute-Force Login:** Gắn `fiber/middleware/limiter` lên `POST /api/auth/login` (5 lần/15 phút/IP, trả HTTP 429 + `Retry-After`) và `POST /api/auth/refresh` (20 lần/phút/IP); thiết kế theo `fiber.Storage` interface để cắm Redis khi tăng `replicasCount > 1`.
- **Giảm thiểu tạm thời (`interim_mitigation`):** Có thể release ngay bước (1) kiểm tra `is_active` và bước (3) rate-limit trước khi thực thi SQL migration tạo bảng `refresh_tokens` ở bước (2).
- **Bản vá đề xuất tối giản (`minimal_patch` — `diff`):**
  - **Files chạm tới:** `cdc-auth-service/internal/repository/user_repo.go`, `cdc-auth-service/internal/repository/refresh_token_repo.go`, `cdc-auth-service/internal/service/auth_service.go`, `cdc-auth-service/internal/server/server.go`, `cdc-auth-service/test/internal/service/auth_service_test.go`
  ```diff
  --- a/cdc-auth-service/internal/repository/user_repo.go
  +++ b/cdc-auth-service/internal/repository/user_repo.go
  @@ -31,7 +31,7 @@ func (r *UserRepo) GetByEmail(ctx context.Context, email string) (*model.User, e
   func (r *UserRepo) GetByID(ctx context.Context, id uint) (*model.User, error) {
   	var user model.User
  -	err := r.db.WithContext(ctx).First(&user, id).Error
  +	err := r.db.WithContext(ctx).Where("id = ? AND is_active = ?", id, true).First(&user).Error
   	return &user, err
   }
  --- a/cdc-auth-service/internal/service/auth_service.go
  +++ b/cdc-auth-service/internal/service/auth_service.go
  @@ -140,8 +140,21 @@ func (s *AuthService) RefreshToken(ctx context.Context, refreshTokenStr string)
   	userIDFloat, _ := claims["user_id"].(float64)
  +	jti, _ := claims["jti"].(string)
  +	if jti == "" {
  +		return nil, errors.New("invalid refresh token: missing jti")
  +	}
   	user, err := s.userRepo.GetByID(ctx, uint(userIDFloat))
  -	if err != nil {
  -		return nil, errors.New("user not found")
  +	if err != nil || !user.IsActive {
  +		return nil, errors.New("user not found or inactive")
   	}
  -	return s.generateTokens(user)
  +	// Atomic single-use rotation in PostgreSQL:
  +	// UPDATE refresh_tokens SET revoked_at = NOW(), replaced_by = $newJTI
  +	//   WHERE jti = $oldJTI AND user_id = $uid AND revoked_at IS NULL AND expires_at > NOW()
  +	// If 0 rows updated and $oldJTI exists with revoked_at IS NOT NULL => reuse detected => revoke family_id.
  +	familyID, newJTI, err := s.tokenRepo.RotateOrRevokeFamily(ctx, jti, user.ID, s.cfg.JWT.RefreshExpiration)
  +	if err != nil {
  +		return nil, errors.New("refresh token revoked or expired")
  +	}
  +	return s.generateTokensWithJTI(user, familyID, newJTI)
   }
  --- a/cdc-auth-service/internal/server/server.go
  +++ b/cdc-auth-service/internal/server/server.go
  @@ -57,6 +57,13 @@ func New(cfg *config.AppConfig, logger *zap.Logger) (*Server, error) {
  +	loginLimiter := limiter.New(limiter.Config{
  +		Max:        5,
  +		Expiration: 15 * time.Minute,
  +		KeyGenerator: func(c *fiber.Ctx) string { return "login:" + c.IP() },
  +		LimitReached: func(c *fiber.Ctx) error {
  +			return c.Status(429).JSON(fiber.Map{"error": "too many login attempts, try again later"})
  +		},
  +	})
   	app.Get("/health", authHandler.Health)
  -	app.Post("/api/auth/login", authHandler.Login)
  +	app.Post("/api/auth/login", loginLimiter, authHandler.Login)
   	app.Post("/api/auth/register", middleware.RequireAdminJWT(cfg, userRepo), authHandler.Register)
   	app.Post("/api/auth/refresh", authHandler.RefreshToken)
  ```
- **Đánh giá Tác động phụ (`blast_radius` — đủ 5 trục):**
  - **`backward_compatible`:** `false`
  - **`client_behavior_change`:** Các `refresh_token` cũ phát hành trước thời điểm triển khai (không có `jti` trong bảng `refresh_tokens`) sẽ trả HTTP 401 — người dùng cần đăng nhập lại một lần. Tài khoản `is_active=false` hoặc gửi lại `refresh_token` đã dùng sẽ nhận HTTP 401 (và toàn bộ chuỗi phiên `family_id` bị thu hồi khi phát hiện tái sử dụng). Vượt quá 5 lần thử `/login` trong 15 phút nhận HTTP 429. Unit test cũ `cdc-auth-service/test/internal/service/auth_service_test.go:319` cần bổ sung `IsActive: true` vào fixture.
  - **`deadlock_risk`:** Thấp — xoay vòng token sử dụng khóa đơn dòng nguyên tử (`UPDATE ... WHERE jti = $old AND revoked_at IS NULL`) theo đúng một chiều (`UPDATE` bản ghi cũ → `INSERT` bản ghi mới) trong 1 transaction ngắn, không khóa chéo nhiều user nên không tạo chu trình deadlock.
  - **`latency_impact`:** Tăng `~2–5ms` riêng cho `/api/auth/login` và `/api/auth/refresh` (ghi/cập nhật 1 dòng theo PK `jti` và index `(user_id, revoked_at)`). Không ảnh hưởng độ trễ API trên `cdc-cms-service`.
  - **`background_jobs_impact`:** Cần thêm 1 lịch dọn dẹp nhẹ định kỳ mỗi 24h (`DELETE FROM refresh_tokens WHERE expires_at < NOW() - INTERVAL '7 days'`) để bảng không phình theo thời gian. Khi mở rộng `replicasCount > 1`, cần gắn Redis Storage vào Fiber limiter để dùng chung bộ đếm giữa các pod.
- **Verification Gate (`verification_gate`):**
  1. `[unit]` **`TestAuthService_RefreshToken_RejectsInactiveUserAndReusedToken`**: (1) User có `is_active=false` gọi `RefreshToken` bắt buộc lỗi 401; (2) Refresh token hợp lệ dùng lần 1 thành công và cấp `jti` mới; (3) Gửi lại refresh token cũ lần 2 trả lỗi 401 và vô hiệu hóa toàn bộ `family_id` (làm token mới nhất cùng family cũng bị từ chối).
  2. `[integration]` **`TestLoginRoute_EnforcesRateLimit429`**: Gửi liên tiếp 6 yêu cầu `POST /api/auth/login` từ cùng IP trong cửa sổ 15 phút → 5 yêu cầu đầu đi vào handler, yêu cầu thứ 6 bị chặn tại middleware với HTTP 429 mà không chạy bcrypt.

---

### `FSEC-004` — Phòng thủ chiều sâu yếu: CORS wildcard `'*'`, JWT trong `localStorage` và guard JWT secret chỉ chặn `mode == "production"` → **`Confirmed`**

- **Kết luận xác thực (`triage`):** `Confirmed`
- **Bằng chứng xác thực chéo (`triage_evidence`):**
  - `REF: cdc-auth-service/internal/server/server.go:47-52` — `AllowOrigins: "*"` cứng trên `cdc-auth-service`.
  - `REF: cdc-cms-service/internal/server/server.go:377-382` — `AllowOrigins: "*"` cứng trên `cdc-cms-service`.
  - `REF: cdc-auth-service/config/config.go:140-146` — `validateConfig` chỉ chặn `defaultJWTPlaceholder` khi `server.mode` bằng đúng `"production"`. Đối chiếu manifest on-premise (`data-hub-workload/data-centralized/data-hub/onpremise-fpt/cdc-auth-service.yaml:64,77` và `cdc-cms-service.yaml:66,108`) xác nhận **cả 2 dịch vụ hiện đang triển khai với `server.mode: dev` và `jwt.secret: change-me-in-production`!**
  - `REF: cdc-cms-service/config/config.go:215-221` — Lặp lại đúng điều kiện kiểm tra hẹp trên ở `cdc-cms-service`.
  - `REF: cdc-cms-web/src/pages/Login.tsx:18-22` — Lưu thẳng `access_token` và `refresh_token` vào `localStorage`.
  - `REF: cdc-cms-web/src/services/api.ts:7-44` — `authApi` chưa bật `withCredentials`; `cmsApi` đọc `access_token` từ `localStorage`.

#### Phương án xử lý (`Confirmed`):
- **Tầng khắc phục gốc rễ (`fix_layer`):** `middleware`
- **Phương án xử lý triệt để (`root_cause_fix`):**
  1. **Chặn fail-fast JWT secret theo mô hình Allowlist (`cdc-auth-service/config/config.go` & `cdc-cms-service/config/config.go`):** Đảo ngược điều kiện — CHỈ cho phép `defaultJWTPlaceholder` và secret `< 32` byte khi `strings.EqualFold(cfg.Server.Mode, "local")`. Mọi mode khác (`production`, `staging`, `dev`, rỗng) bắt buộc fail-fast khi khởi động.
  2. **CORS Allowlist rõ ràng:** Thêm `server.allowedOrigins` (`AUTH_CORS_ALLOWED_ORIGINS` / `CMS_CORS_ALLOWED_ORIGINS`, ví dụ `https://cdc-cms.goopay.vn` trên prod, `https://testing-cdc-cms.goopay.vn` trên testing), cấm chứa `*` ngoài mode `local` và bật `AllowCredentials: true`.
  3. **Bảo vệ phiên khỏi XSS (`cdc-auth-service` + `cdc-cms-web`):** Trả `refresh_token` trong cookie `HttpOnly; Secure; SameSite=Lax; Domain=.goopay.vn; Path=/api/auth` (bật `withCredentials: true` trên `authApi`), giữ `access_token` trong bộ nhớ (in-memory) trên `cdc-cms-web` và thực hiện silent refresh khi tải lại trang hoặc nhận 401 — chấm dứt hoàn toàn việc ghi `refresh_token` vào `localStorage`.
- **Giảm thiểu tạm thời (`interim_mitigation`):** **BẮT BUỘC TRƯỚC KHI DEPLOY** — Ops tạo khóa bí mật JWT ngẫu nhiên $\ge 32$ byte lưu vào Kubernetes Secret dùng chung cho cả `cdc-auth-service` (`AUTH_JWT_SECRET`) và `cdc-cms-service` (`CMS_JWT_SECRET`), khai báo `ALLOWED_ORIGINS=https://cdc-cms.goopay.vn` và chuyển `server.mode` sang `production` trước khi rollout image mới.
- **Bản vá đề xuất tối giản (`minimal_patch` — `diff`):**
  - **Files chạm tới:** `cdc-auth-service/config/config.go`, `cdc-auth-service/internal/server/server.go`, `cdc-auth-service/internal/api/auth_handler.go`, `cdc-cms-service/config/config.go`, `cdc-cms-service/internal/server/server.go`, `cdc-cms-web/src/pages/Login.tsx`, `cdc-cms-web/src/services/api.ts`
  ```diff
  --- a/cdc-auth-service/config/config.go
  +++ b/cdc-auth-service/config/config.go
  @@ -29,9 +29,10 @@ type OtelConfig struct {
   type ServerConfig struct {
  -	Name string `mapstructure:"name"`
  -	Port string `mapstructure:"port"`
  -	Mode string `mapstructure:"mode"`
  +	Name           string `mapstructure:"name"`
  +	Port           string `mapstructure:"port"`
  +	Mode           string `mapstructure:"mode"`
  +	AllowedOrigins string `mapstructure:"allowedOrigins"`
   }
  @@ -140,8 +141,14 @@ func validateConfig(cfg *AppConfig) error {
   	if cfg.JWT.Secret == "" {
   		return errors.New("jwt.secret required (set in YAML or AUTH_JWT_SECRET)")
   	}
  -	if strings.EqualFold(cfg.Server.Mode, "production") && cfg.JWT.Secret == defaultJWTPlaceholder {
  -		return errors.New("jwt.secret must not use default placeholder in production mode")
  +	if !strings.EqualFold(cfg.Server.Mode, "local") {
  +		if cfg.JWT.Secret == defaultJWTPlaceholder || len(cfg.JWT.Secret) < 32 {
  +			return errors.New("jwt.secret must be >= 32 bytes and must not use default placeholder outside local mode")
  +		}
  +		if strings.TrimSpace(cfg.Server.AllowedOrigins) == "" || strings.Contains(cfg.Server.AllowedOrigins, "*") {
  +			return errors.New("server.allowedOrigins must be an explicit origin allowlist outside local mode")
  +		}
   	}
   	return nil
   }
  --- a/cdc-auth-service/internal/server/server.go
  +++ b/cdc-auth-service/internal/server/server.go
  @@ -47,8 +47,9 @@ func New(cfg *config.AppConfig, logger *zap.Logger) (*Server, error) {
   	app.Use(cors.New(cors.Config{
  -		AllowOrigins:  "*",
  +		AllowOrigins:     cfg.Server.AllowedOrigins,
  +		AllowCredentials: true,
   		AllowMethods:  "GET,POST,HEAD,PUT,DELETE,PATCH,OPTIONS",
  --- a/cdc-cms-web/src/services/api.ts
  +++ b/cdc-cms-web/src/services/api.ts
  @@ -7,17 +7,20 @@ const WORKER_API = import.meta.env.VITE_WORKER_API_URL || '__VITE_WORKER_API_URL
   // Auth API (sends HttpOnly refresh cookie)
  -export const authApi = axios.create({ baseURL: AUTH_API });
  +export const authApi = axios.create({ baseURL: AUTH_API, withCredentials: true });
  +
  +let inMemoryAccessToken: string | null = null;
  +export const setAccessToken = (token: string | null) => { inMemoryAccessToken = token; };

   // CMS API (JWT required)
   export const cmsApi = axios.create({ baseURL: CMS_API });

   cmsApi.interceptors.request.use((config) => {
  -  const token = localStorage.getItem('access_token');
  -  if (token) {
  -    config.headers.Authorization = `Bearer ${token}`;
  +  if (inMemoryAccessToken) {
  +    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
     }
  ```
- **Đánh giá Tác động phụ (`blast_radius` — đủ 5 trục):**
  - **`backward_compatible`:** `false`
  - **`client_behavior_change`:** (1) Rollout khi chưa thay k8s Secret và `ALLOWED_ORIGINS` trên môi trường `dev`/on-premise sẽ làm pod fail-fast khi khởi động; (2) Thay `JWT_SECRET` mới làm hết hạn toàn bộ phiên hiện tại, người dùng cần đăng nhập lại 1 lần; (3) Trình duyệt từ domain ngoài allowlist bị chặn CORS; (4) `refresh_token` chuyển sang cookie `HttpOnly` trên domain `.goopay.vn` và `access_token` nằm trong memory; (5) Unit test cũ `cdc-auth-service/test/config/config_test.go` (`dev with placeholder is allowed` và fixture `jwtSec: "real-secret"` 11 byte) cần cập nhật tương ứng.
  - **`deadlock_risk`:** Không có — chỉ thay đổi cấu hình startup, header CORS và cookie trình duyệt.
  - **`latency_impact`:** Không đáng kể (`~5ms` cho 1 lượt silent refresh khi người dùng bấm F5 tải lại trang).
  - **`background_jobs_impact`:** Không ảnh hưởng tới worker/NATS/reconciliation; healthcheck nội bộ không gửi header `Origin` nên không bị CORS cản trở.
- **Verification Gate (`verification_gate`):**
  1. `[unit]` **`TestNewConfig_RejectsPlaceholderAndShortSecretOutsideLocal`**: Các mode `production`, `staging`, `dev`, rỗng với placeholder hoặc secret `< 32` byte (hoặc `allowedOrigins="*"`) đều bị từ chối lúc khởi động; chỉ `mode="local"` mới cho phép.
  2. `[integration]` **`TestCORSAndHttpOnlyRefreshCookie`**: Request có `Origin: https://evil.example` không nhận header `Access-Control-Allow-Origin` khớp; `Origin: https://cdc-cms.goopay.vn` nhận đúng origin + `Access-Control-Allow-Credentials: true`; `POST /api/auth/login` gắn cookie `HttpOnly; Secure; SameSite=Lax` cho `refresh_token` và frontend không lưu `refresh_token` vào `localStorage`.

---

## 3. Kiểm định Handoff & Decision Gate (R4 & R5)

- **Handoff Parity Check (`handoff_check.py validate-review`):** `EV-20261130T165128-4d66` (`exit=0`, `pass: true`, `finding_count: 4`, `remediation_count: 4`, `errors: []` — 100% parity `FSEC-001`..`FSEC-004`, toàn bộ `triage_evidence[].ref` tồn tại trên đĩa dưới `/Users/trainguyen/Documents/work/data-hub`, zero commit drift trên cả 3 repo: `cdc-auth-service=668f1002fa`, `cdc-cms-service=931fe1f5e1`, `cdc-cms-web=5f43024a7f`).
- **Decision Gate (`laya_gate.py run --stage dg12` + `resolve`):** `06_laya_summary_dg1_20261130T165243.json` & `06_laya_summary_dg2_20261130T165243.json` (`gate=PASS`, `trusted_rounds=['r2']`, `claims=8` kèm `2 control_false + 1 control_true`; `GATE_FALLBACK` Vega `:8222` → Laya `:8200`; các claim `FLAG` đã giải trình bằng `REF:` tuyệt đối trong `04_decisions_sec-attack-login-flows-20261130.md`).

---

## 4. Chờ Lệnh `APPROVE`

Toàn bộ 4 bản vá (`FSEC-001`..`FSEC-004`) hiện ở trạng thái **Propose-Only** (chưa sửa bất kỳ file nào trong `/Users/trainguyen/Documents/work/data-hub/`). Vì cả 4 bản vá đều có `backward_compatible: false` — đặc biệt điều kiện tiên quyết phải xoay vòng `JWT_SECRET` và khai báo `ALLOWED_ORIGINS` trên manifest k8s on-premise trước khi deploy `FSEC-004` — hệ thống **DỪNG TẠI ĐÂY ĐỂ CHỜ USER `APPROVE`** trước khi bàn giao sang `muscle-execute` (`S4`) và chạy đầy đủ các kịch bản trong **Verification Gate**.
