MR !66 | feature/GP2-5733-recaptcha (ứng viên; API UNAVAILABLE) → develop (target_source=user, base_assumed=false) | state=UNAVAILABLE | nguồn=git-only | head=739d4cec

# Review Report — `mr66`

- **Repo:** `/Users/trainguyen/Documents/work/merchant-portal-gateway` | **Range:** `develop..origin/mr/66` (`0e9ca548..739d4cec`)
- **Ngày:** `2026-11-30` | **Agent:** `Gemini 4 Neon` | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4) (`B-SEC`, `B-LOG`, `B-DES`, `B-CON`) | L2 packs: `fintech.md` | L3 profile: `none` (repo chưa có `.agent-project.json`)
- **MR metadata (`mr_mr66.json`):** `source=git-only`, `unavailable=[title, description, state, source_branch, target_branch]`; nhánh đích `develop` do User xác nhận (`target_source=user`, `base_assumed=false`); commit head: `#patch [GP2-5733] Add reCAPTCHA Enterprise check on Merchant Portal public routes`. (Cách khôi phục API: `glab auth login --hostname gitlab.goopay.vn` hoặc export `GITLAB_TOKEN` scope `read_api`.)
- **Scope file:** `scope_mr66.json` (R0, 0 token)
- **Trạng thái head:** `fetch lúc 2026-11-30T16:19:19+07:00`, xác minh lại lúc `2026-11-30T16:37:29+07:00` | head `739d4cec2c4d60f93420a5e3b2531b726f0dd5db` | **còn mới** (`NOT_MERGED` vào `origin/develop`, nhánh `origin/feature/GP2-5733-recaptcha` vẫn còn nguyên)

---

## 0. Design Verdict (R3.0, đứng đầu, bắt buộc)
**`ON-PATTERN`** — khuôn: `request-secure.middleware.ts` @ `e94d533e` (trên `base 0e9ca548`) & `helper/trans-his.router.ts` @ `0e9ca548` (tìm bằng: `git log --oneline -n 20 0e9ca548 -- middlewares/index.ts middlewares/ interceptors/routing.interceptor.ts helper/ defined/app-setting.ts`)

| Lớp | Khuôn dùng (trên `base 0e9ca548`) | Diff dùng (trên `head 739d4cec`) | Lệch? | REF khuôn / REF diff |
| :--- | :--- | :--- | :---: | :--- |
| Nguồn dữ liệu / Config | Hằng số ở `defined/app-setting.ts`, mã lỗi ở `defined/response.code.json`, env ở `svc-env.ts`, đọc config qua `${SVC_ENV.get().CONFIG_SERVICE}.getKeyByKeyType` | Hằng số `RECAPTCHA` ở `defined/app-setting.ts`, mã `1120` ở `defined/response.code.json`, 3 env optional ở `svc-env.ts`, gọi `getKeyByKeyType` | ✔ | `bookingTicket.getListCancelTicket.ts:26-30`, `svc-env.ts:95` / `defined/app-setting.ts:14-41`, `defined/response.code.json:168-175`, `svc-env.ts:116-118`, `middlewares/recaptcha.middleware.ts:45-49` |
| Truy vấn / External client | Tách client/helper gọi ngoài ra 1 file trong `helper/` (`helper/trans-his.router.ts`, 139 LOC; `helper/partner-service.helper.ts`, 62 LOC) | Tách client Google reCAPTCHA Enterprise ra `helper/recaptcha.ts` (71 LOC) | ✔ | `helper/trans-his.router.ts:1-139` / `helper/recaptcha.ts:1-71` |
| Làm giàu / Middleware | `middlewares/request-secure.middleware.ts` (104 LOC): 1 file middleware đơn trách nhiệm, đọc `ctx`, log `ctx.broker.logger.warn`, throw `Errors.MoleculerError` | `middlewares/recaptcha.middleware.ts` (160 LOC): 1 file middleware đơn trách nhiệm, đọc `(ctx.action as any)?.recaptcha?.action`, log `info`/`warn`, throw `Errors.MoleculerError` | ✔ | `middlewares/request-secure.middleware.ts:1-104` / `middlewares/recaptcha.middleware.ts:1-160` |
| Validate / Khai báo route | Bật/tắt middleware theo action qua `IAction.setting` (`authenticate`, `authorization`, `encrypted`) | Gắn `recaptcha: { action: RECAPTCHA.ACTION.* }` vào `IAction.setting` của 7 public action | ✔ | `middlewares/authenticate.middleware.ts:9`, `middlewares/encryption.request.middleware.ts:10` / `integrate-services/v1/auth/auth.signin.ts:14` (+ 6 action khác) |
| Ghi / Xuất lỗi | `interceptors/routing.interceptor.ts` (`onErrorBase`) phân nhánh theo `err.type` (`"ERR_AUTH"`, mặc định) | Thêm nhánh `else if (err.type === RECAPTCHA.ERROR_TYPE)` trả HTTP 403 + `{ code, message, type }` | ✔ | `interceptors/routing.interceptor.ts:69-92` (base) / `interceptors/routing.interceptor.ts:72-79` (head) |
| Đăng ký / Wiring | Export tại `middlewares/index.ts` và thêm vào `hooks.before["*"]` của `integrate-services/v1/start.ts` | Export `recaptchaMiddleware` tại `middlewares/index.ts` và chèn vào `hooks.before["*"]` trước `decryptRequestMiddleware` | ✔ | `e94d533e`: `middlewares/index.ts`, `integrate-services/v1/start.ts:153` / `middlewares/index.ts:12,26`, `integrate-services/v1/start.ts:13,153` |
| Test | `tests/middlewares/request-secure.middleware.test.ts` (90 LOC), dùng Node `assert` chạy qua `ts-node` | `tests/middlewares/recaptcha.middleware.test.ts` (259 LOC), dùng Node `assert` chạy qua `ts-node` | ✔ | `tests/middlewares/request-secure.middleware.test.ts:1-90` / `tests/middlewares/recaptcha.middleware.test.ts:1-259` |

- **Số đo 0-token:**
  - File mới theo lớp: `middlewares/` `1 / khuôn 1` (`160 / 104 LOC`, `1.54×`); `helper/` `1 / khuôn 1` (`71 / 139 LOC`, `0.51×`); `tests/middlewares/` `1 / khuôn 1` (`259 / 90 LOC`, `2.88×` do 24 test case phủ máy trạng thái OFF/MONITOR/ENFORCE + cache + Google HTTP + interceptor). Tổng production mới: `231 LOC` (`middlewares + helper`) so với tổ hợp `request-secure.middleware.ts + trans-his.router.ts` (`243 LOC`, `0.95×`).
  - Điểm mở rộng có sẵn bị bỏ qua: `none` (đã tái dùng đúng `IAction.setting`, `middlewares/index.ts`, `hooks.before["*"]`, `RoutingInterceptor.onErrorBase`, `defined/response.code.json`, `config-service.getKeyByKeyType`).
- **Kết luận R3.0:** **`ON-PATTERN`** (không dựng stack song song, đặt đúng tầng, wiring khớp chuẩn repo). Lưu ý: vì repo không có `.agent-project.json` (`review_profile`), mọi nhận xét ranh giới layer chuẩn hoá ở mức L1 (không có `layer_violations` theo profile).

---

## 1. Verdict
**`REQUEST_CHANGES`** — S0: `0` | S1: `4` (`3 VERIFIED` + `1 HYPOTHESIS`) | S2: `3` | S3: `1`

> Dù kiến trúc và wiring đi đúng khuôn `ON-PATTERN`, bản dựng `tsc --noEmit` (`EV-20261130T163006-19e5`) và 24/24 unit test (`EV-20261130T163022-21f4`) pass, thực thi runtime trên Moleculer broker thật (`EV-20261130T163343-0838`, `EV-20261130T163427-b807`) phát hiện **3 lỗi logic/độ tin cậy mức S1 đã chứng minh thực tế** trong `middlewares/recaptcha.middleware.ts` và `helper/recaptcha.ts`: (1) thiếu `RECAPTCHA_SITE_KEY` hoặc thứ tự kiểm tra `isRecaptchaConfigured()` gây fail-closed HTTP 403/1120 khoá toàn bộ user ở mode `ENFORCE`; (2) lỗi tạm thời từ `config-service` bị negative-cache `null` suốt 30s khiến mode rơi âm thầm từ `ENFORCE` xuống `OFF`; (3) ép kiểu lỏng lẻo `Number(...)` ở `getMinScore()` và `createRecaptchaAssessment()` gây bypass `minScore=0` hoặc false-reject 403. Ngoài ra có 1 phát hiện S1 `HYPOTHESIS` về 4 route công khai nhóm `auth` (`validateSigninOTP`, `verifyResetPasswordToken`, `resetPassword`, `checkEmailApproved`) chưa được bảo vệ (cần xác nhận phạm vi GP2-5733 vì MR `description=UNAVAILABLE`).

---

## 2. Scope (từ `scope_mr66.json`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `16 / 3 / 0` |
| LOC +/- | `+566 / -4` |
| Layers touched | `none` (không có `.agent-project.json`; thủ công: `defined`, `helper`, `middlewares`, `interceptors`, `integrate-services/v1`, `svc-env`, `tests`) |
| `chokepoints_touched` | `none` |
| `god_files` (> `600` LOC) | `none` (file lớn nhất chạm vào: `integrate-services/v1/start.ts` 379 LOC) |
| `money_path` files | `0` |
| `layer_violations` | `0` |

---

## 3. Findings (xếp theo severity, mỗi `root_cause` = 1 finding)

### [S1] `B-LOG-05` / `B-CON-16` — Thiếu `RECAPTCHA_SITE_KEY` hoặc server chưa cấu hình env gây fail-closed HTTP 403/1120 (lockout 100% user khi `ENFORCE`)
- **root_cause:** `fail_closed_on_missing_server_recaptcha_config`
- **Trạng thái:** `VERIFIED`
- **REF:**
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/middlewares/recaptcha.middleware.ts:94-109` (repo: `middlewares/recaptcha.middleware.ts:94-109`)
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/helper/recaptcha.ts:22-34` (repo: `helper/recaptcha.ts:22-34`)
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/svc-env.ts:115-118` (repo: `svc-env.ts:115-118`)
- **Quote:**
  ```ts
  // helper/recaptcha.ts:22-25
  export function isRecaptchaConfigured(): boolean {
  	const env = SVC_ENV.get();
  	return !!env.RECAPTCHA_PROJECT_ID && !!env.RECAPTCHA_API_KEY;
  }

  // middlewares/recaptcha.middleware.ts:94-109
  async function evaluate(ctx: Context<any, any>, expectedAction: string): Promise<IRecaptchaResult> {
  	const platform = getHeader(ctx, RECAPTCHA.PLATFORM_HEADER).toLowerCase();
  	const token = getHeader(ctx, RECAPTCHA.TOKEN_HEADER);
  	if (!token) {
  		return { outcome: RecaptchaOutcome.REJECTED, reason: "MISSING_TOKEN", platform };
  	}
  	if (!PLATFORMS.includes(platform)) {
  		return { outcome: RecaptchaOutcome.REJECTED, reason: "INVALID_PLATFORM", platform: "" };
  	}
  	if (!isRecaptchaConfigured()) {
  		return { outcome: RecaptchaOutcome.UNAVAILABLE, reason: "NOT_CONFIGURED", platform };
  	}
  	const siteKey = getRecaptchaSiteKey(platform);
  	if (!siteKey) {
  		return { outcome: RecaptchaOutcome.REJECTED, reason: "PLATFORM_NOT_SUPPORTED", platform };
  	}
  ```
- **Vì sao:** Hai lỗ hổng cùng gốc thiếu/trễ kiểm tra cấu hình server: (1) Merchant Portal chỉ hỗ trợ duy nhất 1 nền tảng `PLATFORMS = ["web"]` (đã chặn mọi giá trị khác ở dòng 100), nên dòng 107 (`if (!siteKey)`) **chỉ xảy ra khi thiếu biến môi trường `RECAPTCHA_SITE_KEY` trên server** (cả 3 biến `RECAPTCHA_*` đều optional, không nằm trong `REQUIRED_KEYS` tại `svc-env.ts:4-56`). Thay vì trả `UNAVAILABLE (NOT_CONFIGURED)` để fail-open, dòng 108 trả `REJECTED (PLATFORM_NOT_SUPPORTED)` → HTTP `403 / 1120`, khoá 100% người dùng (đăng nhập, quên mật khẩu, đăng ký/kích hoạt merchant) ngay khi bật `ENFORCE`. (2) `isRecaptchaConfigured()` (dòng 103) chạy *sau* `if (!token)` và `if (!PLATFORMS.includes(platform))` (dòng 97–102), trái ngược cam kết tại `svc-env.ts:115` (*"Thiếu PROJECT_ID/API_KEY thì middleware cho qua (NOT_CONFIGURED)"*): nếu server chưa nạp env mà FE chưa gửi token, request vẫn bị chặn 403.
- **Blast-radius:** Toàn bộ 7 public route gắn `recaptcha` trong `integrate-services/v1/start.ts:153,163,168,243,244,246-249` (đặc biệt `POST /auth/signin`, `POST /userAuth/forgotPassword`, `POST /merchantRegistration/active`).
- **Gợi ý sửa:** Kiểm tra `!!env.RECAPTCHA_PROJECT_ID && !!env.RECAPTCHA_API_KEY && !!env.RECAPTCHA_SITE_KEY` trong `isRecaptchaConfigured()` và chuyển kiểm tra `!isRecaptchaConfigured()` lên **đầu** `evaluate()` (trước `MISSING_TOKEN`/`INVALID_PLATFORM`), hoặc trả `RecaptchaOutcome.UNAVAILABLE` (`NOT_CONFIGURED`) khi `!siteKey`. Cập nhật lại test case `tests/middlewares/recaptcha.middleware.test.ts:149-152`.
- **Gate:** `laya dg3 (DG3-F1) = ACCEPT` | `laya Mode B (middlewares/recaptcha.middleware.ts) = BLOCK (REJECT_LOGIC)` | `EV-20261130T163343-0838` (`probe2_missing_site_key_lockout`: `rejected=true, code=403, bizCode=1120`)

---

### [S1] `B-LOG-06` — Lỗi tạm thời của `config-service` bị negative-cache `null` suốt 30s, âm thầm hạ `MERCHANT_MODE` từ `ENFORCE` xuống `OFF`
- **root_cause:** `negative_caching_transient_config_error_30s`
- **Trạng thái:** `VERIFIED`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/middlewares/recaptcha.middleware.ts:37-66` (repo: `middlewares/recaptcha.middleware.ts:37-66`)
- **Quote:**
  ```ts
  async function fetchConfigValue(ctx: Context<any, any>, key: string): Promise<any> {
  	try {
  		const response: any = await ctx.call(
  			`${SVC_ENV.get().CONFIG_SERVICE}.getKeyByKeyType`,
  			{ key, keyType: RECAPTCHA.CONFIG_KEY_TYPE },
  			{ meta: ctx.meta, timeout: RECAPTCHA.CONFIG_TIMEOUT_MS },
  		);
  		return response?.data?.value ?? null;
  	} catch (e) {
  		ctx.broker.logger.warn(`recaptcha|config error|key=${key}|error=${e?.message}`);
  		return null;
  	}
  }

  function readConfigValue(ctx: Context<any, any>, key: string): Promise<any> {
  	const now = Date.now();
  	const cached = configCache.get(key);
  	if (cached && cached.expiresAt > now) {
  		return cached.value;
  	}
  	const value = fetchConfigValue(ctx, key);
  	configCache.set(key, { expiresAt: now + RECAPTCHA.CONFIG_CACHE_TTL_MS, value });
  	return value;
  }
  ```
- **Vì sao:** `readConfigValue()` lưu Promise của `fetchConfigValue()` vào `configCache` với hạn `CONFIG_CACHE_TTL_MS = 30000ms` và **không hề xoá cache khi gọi `config-service` bị lỗi** (cũng không fallback về giá trị hợp lệ gần nhất). Chỉ cần một lỗi/timeout NATS 2s thoáng qua đúng thời điểm hết hạn cache, `fetchConfigValue()` trả `null` và kết quả `null` đó được ghim trong `configCache` trọn **30 giây** ngay cả khi `config-service` hồi phục sau vài mili-giây: mọi request tiếp theo rơi thẳng vào nhánh `if (mode === RecaptchaMode.OFF) return ctx;` (dòng 137–139) mà **không hề kiểm tra reCAPTCHA và không ghi bất kỳ log cảnh báo nào**. Ngoài ra, dòng 50 không kiểm tra `response?.code === RESPONSE_CODES.SUCCESS.CODE`, nên nếu `config-service` trả response lỗi nghiệp vụ (`code !== 1`, không throw) cũng bị nuốt thành `null` (OFF) mà không log.
- **Blast-radius:** Toàn bộ 7 public route được bảo vệ bởi `recaptchaMiddleware` (`integrate-services/v1/start.ts:153`); khi tải cao hoặc có jitter NATS, lớp bảo vệ reCAPTCHA có thể bị tắt âm thầm theo từng cửa sổ 30s.
- **Gợi ý sửa:** Khi `fetchConfigValue()` gặp exception hoặc `response?.code !== RESPONSE_CODES.SUCCESS.CODE`, trả về giá trị hợp lệ đã cache trước đó (last-known-good) trong khoảng grace ngắn hoặc không cache kết quả lỗi quá 2–3s / xoá entry lỗi khỏi `configCache`.
- **Gate:** `laya dg3 (DG3-F2) = ACCEPT` | `EV-20261130T163343-0838` (`probe3_negative_cache_30s_off`: request #2 sau khi `config-service` hồi phục vẫn bypass với `configCallsTotal=1, downstreamCalled=2`)

---

### [S1] `B-LOG-05` — Ép kiểu số lỏng lẻo `Number(...)` ở `getMinScore()` và `createRecaptchaAssessment()` gây bypass `minScore=0` hoặc false-reject `403`
- **root_cause:** `loose_numeric_coercion_on_mixed_config_and_score`
- **Trạng thái:** `VERIFIED`
- **REF:**
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/middlewares/recaptcha.middleware.ts:77-87` (repo: `middlewares/recaptcha.middleware.ts:77-87`)
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/helper/recaptcha.ts:58-70` (repo: `helper/recaptcha.ts:58-70`)
  - Đối chiếu schema phía producer: `/Users/trainguyen/Documents/work/config-service/models/system-config.model.ts:30` (`value: { type: Schema.Types.Mixed, required: true }`)
- **Quote:**
  ```ts
  // middlewares/recaptcha.middleware.ts:77-87
  async function getMinScore(ctx: Context<any, any>): Promise<number> {
  	const value = await readConfigValue(ctx, RECAPTCHA.CONFIG_KEY_MIN_SCORE);
  	if (value === null || value === "") {
  		return RECAPTCHA.DEFAULT_MIN_SCORE;
  	}
  	const minScore = Number(value);
  	if (!Number.isFinite(minScore) || minScore < 0 || minScore > 1) {
  		return RECAPTCHA.DEFAULT_MIN_SCORE;
  	}
  	return minScore;
  }

  // helper/recaptcha.ts:63-70
  	const score = Number(body?.riskAnalysis?.score);
  	return {
  		valid: tokenProperties.valid,
  		invalidReason: tokenProperties.invalidReason || "",
  		action: tokenProperties.action || "",
  		score: Number.isFinite(score) ? score : 0,
  		hostname: tokenProperties.hostname || "",
  	};
  ```
- **Vì sao:** Cùng nguyên nhân ép kiểu `Number(...)` không kiểm kiểu chặt: (1) Vì `config-service` lưu `value` dạng `Schema.Types.Mixed`, nếu cấu hình `MERCHANT_MIN_SCORE` chứa chuỗi khoảng trắng `"   "` (admin xoá nhầm còn dấu cách) hoặc `false`, `value === null || value === ""` đều là `false`, và `Number("   ") === 0` / `Number(false) === 0` vượt qua guard `[0, 1]` → **`minScore = 0`**, cho phép bot có `score = 0.0` đi qua ở mode `ENFORCE`! Ngược lại `true` ép thành `1` → chặn cả người dùng thật có `score = 0.9` với HTTP `403 / 1120`. (2) Tại `helper/recaptcha.ts:63-68`, khi Google trả `200` với `tokenProperties.valid === true` nhưng thiếu `riskAnalysis.score` (hoặc `score: null`), `Number(undefined)` ra `NaN` rồi bị fallback thành `score: 0` → middleware đánh `REJECTED (LOW_SCORE)` trả `403` thay vì throw `RECAPTCHA_INVALID_RESPONSE` (`UNAVAILABLE`, fail-open) như đặc tả ở dòng 36.
- **Blast-radius:** Mọi request đi qua `evaluate()` ở chế độ `ENFORCE`/`MONITOR` (`middlewares/recaptcha.middleware.ts:110-127`).
- **Gợi ý sửa:** Trong `getMinScore()`, chỉ chấp nhận `typeof value === "number"` hoặc `typeof value === "string"` sau khi `.trim()` khác rỗng (trả `DEFAULT_MIN_SCORE` với mọi kiểu khác). Trong `createRecaptchaAssessment()`, nếu `tokenProperties.valid === true` mà `typeof body?.riskAnalysis?.score !== "number" || !Number.isFinite(body.riskAnalysis.score)`, throw `new Error("RECAPTCHA_INVALID_RESPONSE")`.
- **Gate:** `laya dg3 (DG3-F3a = ACCEPT, DG3-F3b = FLAG -> RESOLVED)` | `EV-20261130T163427-b807` (`caseA1_whitespace_minScore_botScore0_passed=true`, `caseA2_boolTrue_minScore_humanScore09_rejected=true`, `caseB_missing_riskAnalysis_rejected_403=true`)

---

### [S1] `B-SEC-16` (`HYPOTHESIS` phạm vi GP2-5733) — 4 route công khai nhạy cảm trong nhóm `auth` chưa gắn `recaptcha`
- **root_cause:** `unprotected_public_auth_endpoints`
- **Trạng thái:** `HYPOTHESIS` (cấu hình `authenticate: false` không có `recaptcha` là `VERIFIED` trong code; việc có cố ý loại trừ khỏi phạm vi GP2-5733 hay bỏ sót là `HYPOTHESIS` do MR `description=UNAVAILABLE`)
- **REF:**
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/integrate-services/v1/auth/2fa/auth.validateSigninOTP.ts:5-10` (repo: `integrate-services/v1/auth/2fa/auth.validateSigninOTP.ts:5-10`)
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/integrate-services/v1/auth/auth.verifyResetPasswordToken.ts:5-10`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/integrate-services/v1/auth/auth.resetPassword.ts:5-10`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/integrate-services/v1/auth/auth.checkEmailApproved.ts:9-13`
  - Wiring route: `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/integrate-services/v1/start.ts:163-170,251`
- **Quote:**
  ```ts
  // integrate-services/v1/auth/2fa/auth.validateSigninOTP.ts:5-10
  export class ValidateSigninOTP implements IAction {
  	public readonly setting: object = {
  		authenticate: false,
  		authorization: false,
  		encrypted: true,
  	};
  ```
- **Vì sao:** MR đặt mục tiêu *"Add reCAPTCHA Enterprise check on Merchant Portal public routes"* và đã bảo vệ cặp `POST /merchantRegistration/verifyActiveToken` + `POST /merchantRegistration/active` (xác thực token + đặt mật khẩu kích hoạt), cũng như `POST /auth/signin` và `POST /userAuth/forgotPassword`. Tuy nhiên, 4 route `authenticate: false` ngay trong cùng module `auth` vẫn bỏ trống `recaptcha`: (1) `POST /auth/validateSigninOTP` (xác thực OTP đăng nhập 2FA); (2) `POST /userAuth/verifyResetPasswordToken` và `PUT /userAuth/resetPassword` (cặp đối xứng hoàn toàn với `verifyActiveToken`/`active`); (3) `GET /checkEmailApproved` (oracle dò email merchant đã duyệt). *(Ngoài ra `POST /tracking/onboarding` tại `tracking-step-register.ts:55-61` cũng `authenticate: false` và có sẵn `TODO: ADD LOGIC CHECKING FOR AVOID SPAM REQUEST`, và `POST /merchantRelink/confirmRequest` cũng công khai.)*
- **Blast-radius:** Kẻ tấn công vẫn có thể tự động hoá brute-force OTP đăng nhập 2FA, dò token reset mật khẩu, hoặc quét danh sách email merchant đã đăng ký mà không bị reCAPTCHA cản trở.
- **Gợi ý sửa:** Xác nhận phạm vi ticket GP2-5733 cùng FE `1-merchant-portal`: bổ sung `recaptcha: { action }` cho các endpoint auth công khai trên (nếu FE hỗ trợ) hoặc ghi rõ trong MR description lý do loại trừ cùng cơ chế rate-limit/khóa thử sai thay thế ở downstream.
- **Gate:** `laya dg3 (DG3-F4) = FLAG -> RESOLVED`

---

### [S2] `B-SEC-07` — Log forging qua header `x-recaptcha-platform` chưa validate ở nhánh `MISSING_TOKEN`
- **root_cause:** `unvalidated_platform_header_in_missing_token_log`
- **Trạng thái:** `VERIFIED`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/middlewares/recaptcha.middleware.ts:95-102,141-147` (repo: `middlewares/recaptcha.middleware.ts:95-102,141-147`)
- **Quote:**
  ```ts
  	const platform = getHeader(ctx, RECAPTCHA.PLATFORM_HEADER).toLowerCase();
  	const token = getHeader(ctx, RECAPTCHA.TOKEN_HEADER);
  	if (!token) {
  		return { outcome: RecaptchaOutcome.REJECTED, reason: "MISSING_TOKEN", platform };
  	}
  	if (!PLATFORMS.includes(platform)) {
  		return { outcome: RecaptchaOutcome.REJECTED, reason: "INVALID_PLATFORM", platform: "" };
  	}
  ```
- **Vì sao:** Nhánh `INVALID_PLATFORM` (dòng 101) đã chủ đích xoá `platform: ""` để không đưa header client rác vào chuỗi log phân cách bởi `|` (`recaptcha|mode=...|platform=...|outcome=...`). Tuy nhiên nhánh `MISSING_TOKEN` (dòng 98) lại trả thẳng biến `platform` chưa kiểm tra `PLATFORMS.includes(platform)`, cho phép client gửi `x-recaptcha-platform: web|outcome=PASSED|score=1.0` tiêm trường giả vào log hệ thống (làm sai lệch cảnh báo/dashboard phân tích log theo `|`).
- **Blast-radius:** Hệ thống thu thập/cảnh báo log (ELK/Loki/SigNoz) phân tích dòng `recaptcha|...` trong giai đoạn `MONITOR` và `ENFORCE`.
- **Gợi ý sửa:** Dùng `const safePlatform = PLATFORMS.includes(platform) ? platform : "";` và trả `platform: safePlatform` ở nhánh `MISSING_TOKEN`.
- **Gate:** `laya dg3 (DG3-F5) = FLAG -> RESOLVED` | `EV-20261130T163343-0838` (`probe5_log_forging_missing_token`: ghi log `platform=web|outcome=passed|score=1.0|injected=yes|outcome=REJECTED|reason=MISSING_TOKEN`)

---

### [S2] `B-LOG-05` — `getRecaptchaSiteKey(platform)` tra cứu trực tiếp trên plain object có `Object.prototype`
- **root_cause:** `prototype_property_lookup_in_site_key_map`
- **Trạng thái:** `VERIFIED`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/helper/recaptcha.ts:28-34` (repo: `helper/recaptcha.ts:28-34`)
- **Quote:**
  ```ts
  export function getRecaptchaSiteKey(platform: string): string {
  	const env = SVC_ENV.get();
  	const siteKeys = {
  		web: env.RECAPTCHA_SITE_KEY,
  	};
  	return siteKeys[platform] || "";
  }
  ```
- **Vì sao:** `siteKeys[platform]` trên object literal kế thừa `Object.prototype`: gọi `getRecaptchaSiteKey("toString")` hoặc `getRecaptchaSiteKey("constructor")` trả về `Function` (truthy) thay vì `""`. Hiện `evaluate()` đã lọc `PLATFORMS.includes(platform)` trước khi gọi nên chưa khai thác được trực tiếp qua middleware, nhưng `getRecaptchaSiteKey` là hàm exported trong `helper/recaptcha.ts`.
- **Blast-radius:** Mọi caller tương lai gọi trực tiếp `getRecaptchaSiteKey(platform)` mà không qua `PLATFORMS.includes()`.
- **Gợi ý sửa:** Dùng `Object.prototype.hasOwnProperty.call(siteKeys, platform) ? siteKeys[platform] || "" : ""` hoặc `platform === "web" ? env.RECAPTCHA_SITE_KEY || "" : ""`.
- **Gate:** `laya dg3 (DG3-F6) = ACCEPT` | `EV-20261130T163343-0838` (`probe4_prototype_lookup`: `typeOfResult="function", isTruthy=true`)

---

### [S2] `B-CON-18` (`HYPOTHESIS`) — Chưa đối chiếu được hợp đồng 7 `RECAPTCHA.ACTION.*` & 2 header với repo FE `1-merchant-portal`
- **root_cause:** `unverified_cross_repo_fe_action_contract`
- **Trạng thái:** `HYPOTHESIS: cần kiểm repo 1-merchant-portal`
- **REF:**
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/defined/app-setting.ts:23-40` (repo: `defined/app-setting.ts:23-40`)
  - Đối chiếu bản local cũ `/Users/trainguyen/Documents/work/merchant-portal/src/services/user/api.ts:69,79,98,111,131` (không có nhánh `GP2-5733`/recaptcha và gọi `/merchant/forgotPassword` trong khi gateway khai báo `/userAuth/forgotPassword` ở `integrate-services/v1/start.ts:168`)
- **Quote:**
  ```ts
  	TOKEN_HEADER: "x-recaptcha-token",
  	PLATFORM_HEADER: "x-recaptcha-platform",
  	ERROR_TYPE: "ERR_RECAPTCHA",
  	/** Action reCAPTCHA của từng route (`setting.recaptcha.action`) — phải trùng action FE truyền vào
  	 * `grecaptcha.enterprise.execute` (1-merchant-portal `RECAPTCHA_ACTION`), lệch là ACTION_MISMATCH.
  ```
- **Vì sao:** `defined/app-setting.ts:26-27` chỉ rõ 7 giá trị action (`login`, `forgot_password`, `register`, `register_kyc`, `update_registration`, `verify_active_token`, `activate_registration`) phải khớp 1-1 với hằng số `RECAPTCHA_ACTION` của `1-merchant-portal`, nếu lệch sẽ bị từ chối `ACTION_MISMATCH` (HTTP 403 / 1120). Repo `1-merchant-portal` không tồn tại trên máy local để xác minh 2 đầu theo `B-CON-18`.
- **Blast-radius:** Nếu bất kỳ tên action hoặc tên header nào ở `1-merchant-portal` lệch với gateway, luồng tương ứng sẽ lỗi 403 toàn bộ khi bật `MERCHANT_MODE=ENFORCE`.
- **Gợi ý sửa:** Kiểm tra chéo 2 đầu với PR phía `1-merchant-portal` và chạy quan sát ở chế độ `MONITOR` đủ chu kỳ để xác nhận không có `ACTION_MISMATCH` / `MISSING_TOKEN` trước khi chuyển sang `ENFORCE`.
- **Gate:** `HYPOTHESIS` (thiếu repo FE `1-merchant-portal` trên máy)

---

### [S3] `B-DES-14` — Vi phạm ESLint `max-len` tại dòng comment mới trong `svc-env.ts`
- **root_cause:** `eslint_max_len_violation_svc_env`
- **Trạng thái:** `VERIFIED`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-merchant-portal-gateway-mr66-2026-11-30/snapshots/head/svc-env.ts:115-118` (repo: `svc-env.ts:115-118`)
- **Quote:**
  ```ts
  	/** reCAPTCHA Enterprise (GP2-5733); RECAPTCHA_API_KEY là secret (Vault / Kubernetes secret). Thiếu PROJECT_ID/API_KEY thì middleware cho qua (NOT_CONFIGURED). */
  ```
- **Vì sao:** Dòng 115 dài 166 ký tự, vượt giới hạn `max-len: 160` của `.eslintrc.js` (xác nhận bởi ESLint `EV-20261130T163244-e7e7`).
- **Blast-radius:** Không ảnh hưởng runtime; chỉ báo lỗi lint trên `svc-env.ts`.
- **Gợi ý sửa:** Ngắt dòng comment thành 2 dòng `<= 160` ký tự.
- **Gate:** `EV-20261130T163244-e7e7`

---

## 4. Blast-radius tổng hợp
| Chokepoint / Contract | Thay đổi trong diff | Callers/Consumers phải kiểm | Trạng thái |
| :--- | :--- | :--- | :---: |
| `hooks.before["*"]` (`integrate-services/v1/start.ts:153`) | Chèn `recaptchaMiddleware` trước `decryptRequestMiddleware` | Toàn bộ ~120 action v1 (action không có `setting.recaptcha` return `ctx` ngay tại dòng 133, 0 call config-service); 7 public action có `setting.recaptcha` | **RISK** (F1, F2, F3) |
| `RoutingInterceptor.onErrorBase` (`interceptors/routing.interceptor.ts:72-79`) | Thêm nhánh `err.type === "ERR_RECAPTCHA"` → HTTP 403 `{ code: 1120, message, type }` | `start.ts:69,113` (gateway `onError`), FE `merchant-portal/src/utils/http.service.ts:54-56,392-394` (`handleError` xử lý 403 plaintext trước `decryptData`) | **OK** (`EV-20261130T163343-0838`) |
| `config-service.getKeyByKeyType` (`middlewares/recaptcha.middleware.ts:45-50`) | Gọi `{ key: "MERCHANT_MODE"\|"MERCHANT_MIN_SCORE", keyType: "RECAPTCHA_CONFIG" }`, đọc `response?.data?.value` | `/Users/trainguyen/Documents/work/config-service/start.ts:395-401`, `logics/system-config.logic.ts:348-366`, `models/system-config.model.ts:30` (`value: Mixed`) | **RISK** (F2 negative cache, F3 `Mixed` coercion) |
| Google reCAPTCHA Enterprise REST API (`helper/recaptcha.ts:37-71`) | `POST /v1/projects/{id}/assessments` với header `X-goog-api-key`, timeout 3000ms | `middlewares/recaptcha.middleware.ts:113-128` | **RISK** (F3 missing `riskAnalysis.score`) |
| FE `1-merchant-portal` (`RECAPTCHA_ACTION`, headers `x-recaptcha-token`/`x-recaptcha-platform`, code `1120`) | 7 action names + 2 header names + mã lỗi `1120` | `1-merchant-portal` (không có bản local) | **HYPOTHESIS** (F7) |

---

## 5. Gate (R5)
> Ghi chú hạ tầng: VegaML primary `:8222` timeout predict sau 3.0s (`GATE_FALLBACK`) nên `laya_gate.py` tự động fallback sang Laya `:8200` đúng Rule #10.
- **Mode B `laya_gate.py review`:** `06_laya_summary_dg3review_20261130T163626.json` → `gate=BLOCK`, rounds `2/3` (`middlewares/recaptcha.middleware.ts` bị đánh `BLOCK` với `round_1=REJECT_LOGIC`, củng cố trực tiếp kết luận `REQUEST_CHANGES` tập trung vào `middlewares/recaptcha.middleware.ts`; 15 file còn lại `ACCEPT`).
- **Mode A `laya_gate.py run --stage dg3`:** `06_laya_summary_dg3_20261130T163634.json` → `gate=PASS` (sau khi resolve 4 claim `FLAG`: `DG3-F3b`, `DG3-F4`, `DG3-F5`, `DG3-DES` kèm physical `REF:` + `EV-...` vào `04_decisions_mr66.md`; 4 claim `DG3-F1`, `DG3-F2`, `DG3-F3a`, `DG3-F6` đạt `ACCEPT` trực tiếp; `trusted_rounds=["r3"]`); controls: `true=2` (`DG3-CTRL-T1`, `DG3-CTRL-T2`), `false=2` (`DG3-CTRL-F1`, `DG3-CTRL-F2`).
- **Dropped (BLOCK ở R5 Mode A):** `none`.

---

## 6. Evidence
| EV | Kind | Lệnh | exit | Kết quả chính |
| :--- | :--- | :--- | :---: | :--- |
| `EV-20261130T163006-19e5` | unit | `./node_modules/.bin/tsc --noEmit` (trên bản trích xuất `origin/mr/66` tại `scratch/mr66_tree`) | 0 | Biên dịch TypeScript sạch, 0 lỗi |
| `EV-20261130T163022-21f4` | unit | `./node_modules/.bin/ts-node tests/middlewares/recaptcha.middleware.test.ts` | 0 | `24/24` unit test pass |
| `EV-20261130T163244-e7e7` | unit | `./node_modules/.bin/eslint <15 changed .ts files>` | 1 | Phát hiện `svc-env.ts:115` vượt `max-len` (166 > 160); 2 lỗi khác ở `start.ts:334,339` là dòng pre-existing |
| `EV-20261130T163343-0838` | runtime | `./node_modules/.bin/ts-node _probe.ts` (Moleculer `ServiceBroker` thật + `before["*"]` hook + `RoutingInterceptor` + `axios.post` không mock) | 0 | Chứng minh: (1) hook abort trước `decryptRequestMiddleware` & handler, trả `403 / 1120`; (2) thiếu `RECAPTCHA_SITE_KEY` trả `403 / 1120` (F1); (3) negative-cache 30s giữ `OFF` sau khi `config-service` hồi phục (F2); (4) `getRecaptchaSiteKey("toString")` trả `Function` (F6); (5) log forging trên `MISSING_TOKEN` (F5); (6) `axios.post` lỗi thật (`RECAPTCHA_HTTP_403`) fail-open `UNAVAILABLE`, không lộ `RECAPTCHA_API_KEY` / token |
| `EV-20261130T163427-b807` | unit | `./node_modules/.bin/ts-node _probe_edges.ts` | 0 | Chứng minh: `MERCHANT_MIN_SCORE="   "` cho bot `score=0.0` pass; `MERCHANT_MIN_SCORE=true` chặn user `score=0.9`; thiếu `riskAnalysis.score` khi `valid=true` trả `score=0` → `403 / 1120` (F3) |

---

## 7. Không-finding đáng ghi (đã kiểm, OK)
- **`B-SEC-01` / `B-SEC-02` (Secret & Token leak):** Đã quét 0-token diff và chạy đường lỗi thật `axios.post` (`EV-20261130T163343-0838`, `probe6`): `RECAPTCHA_API_KEY` truyền qua header `X-goog-api-key` (không qua URL query), không bị in trong log `recaptcha|...` hay `e.message`; `LoggerHelper.getFormatLogGwAC` (`goopay-library/helpers/logger.helper.js:12-13`) không log `req.headers` nên `x-recaptcha-token` không lọt ra access log.
- **`B-SEC-13` (CORS `allowedHeaders`):** Đã kiểm `start.ts:30-37` — CORS đã cấu hình `allowedHeaders: "*"`, nên browser preflight gửi `x-recaptcha-token` và `x-recaptcha-platform` không bị chặn CORS.
- **`B-CON-13` / `B-CON-14` (HTTP error envelope & encrypted route `auth.signin`):** Đã kiểm `integrate-services/v1/start.ts:153`, `interceptors/routing.interceptor.ts:68-79`, và `merchant-portal/src/utils/http.service.ts:54-56,392-394`: khi `recaptchaMiddleware` throw ở `before["*"]` trên `auth.signin` (`encrypted: true`), `decryptRequestMiddleware` và `encryptResponseMiddleware` đều bị bỏ qua (`EV-20261130T163343-0838`), `onErrorBase` trả `Content-Type: application/json; charset=utf-8`, HTTP 403 `{ code: 1120, message, type: "ERR_RECAPTCHA" }`, khớp với `postSecurity` của FE kiểm tra `response.status !== 200` trước khi giải mã. Mã `1120` không trùng mã nào trong `defined/` (`git grep 1120`).
- **`B-LOG-08` (Timeout & Language fallback):** `RECAPTCHA.CONFIG_TIMEOUT_MS = 2000ms` và `RECAPTCHA.TIMEOUT_MS = 3000ms` đều có giới hạn rõ; `RequestHelper.getLangCode(ctx)` (`goopay-library/helpers/request.helper.js:51-57`) mặc định trả `"vi"` khi thiếu `Accept-Language`, cắt 2 ký tự đầu (`vi-VN` → `VI`, `en-US` → `EN`, ngôn ngữ khác fallback `EN`) đúng thiết kế.
- **`B-CON-16` (Vault env loading):** Đã kiểm `security/vault.security.ts:14-16` và `svc-env.ts:142-155` — `VaultSecurity.overWriteVaultEnv()` và `SVC_ENV.setEnvironmentsFromEnv()` nạp động toàn bộ key từ Vault/env nên `RECAPTCHA_*` được nạp bình thường mà không bắt buộc thêm vào `REQUIRED_KEYS` (đảm bảo zero-downtime rollout).
- **Lưu ý vận hành (không phải bug code):** (1) `middlewares/recaptcha.middleware.ts:118` chỉ log `assessment.hostname` mà không check allow-list phía server — cần đảm bảo bật **Domain Verification** cho Web Site Key trên GCP reCAPTCHA Enterprise Console trước khi bật `ENFORCE`; (2) dòng 48 truyền nguyên `{ meta: ctx.meta }` sang `config-service.getKeyByKeyType` khớp pattern `bookingTicket.getListCancelTicket.ts:29`, nhưng về lâu dài nên chỉ truyền meta tối thiểu (không kèm header `x-recaptcha-token`/`secret`).
