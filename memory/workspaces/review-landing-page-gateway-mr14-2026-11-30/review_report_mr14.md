MR !14 | feature/GP2-5609-recaptcha (candidate) → develop (target_source=user) | state=UNAVAILABLE | nguồn=git-only | head=e84a9d43 | unavailable=[title, description, state, source_branch, target_branch]

# Review Report — `mr14`

- **Repo:** `/Users/trainguyen/Documents/work/landing-page-gateway` | **Range:** `origin/develop..origin/mr/14` (`f8aeb1a8..e84a9d43`)
- **Ngày:** `2026-11-30` | **Agent:** `Gemini 4 Neon` | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4: `security.md`, `logic.md`, `design.md`, `contract.md`) | L2 packs: `fintech.md` | L3 profile: `none` (repo chưa có `.agent-project.json`)
- **Scope file:** [scope_mr14.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/scope_mr14.json) (R0, 0 token) | **MR file:** [mr_mr14.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/mr_mr14.json)
- **Trạng thái head:** `fetch R0a lúc 2026-11-30T15:44:48+07:00`, `ls-remote trước R6 lúc 2026-11-30T15:58:36+07:00` | head `e84a9d43eda6fd42d560e5915e9f4172bad9b5f6` | `còn mới (chưa đổi SHA, chưa merge vào origin/develop)`
- **Lưu ý metadata:** `source=git-only` (`glab`/REST API trả `403 Forbidden` từ reverse proxy `openresty`), `target_branch=develop` do User xác nhận (`target_source=user`, `base_assumed=false`); mục đích MR trích từ 2 commit message (`f139e05`, `e84a9d4`) do `title`/`description` = `UNAVAILABLE`.

---

## 0. Design Verdict (R3.0, đứng đầu, bắt buộc)
**`ON-PATTERN`** — khuôn trên base `f8aeb1a8`: middleware auth `f8bf82e` (`middlewares/authenticate.middleware.ts` + `middlewares/index.ts` + `integrate-services/v1/auth/start.ts`), tra cứu `config-service` `41e9ea2` (`integrate-services/v1/consent/consent.getConfig.ts`), gọi HTTP ngoài bằng `axios` `a52b994` (`integrate-services/v1/miniapp/miniapp.tokenStash.ts`) (tìm bằng: `git log f8aeb1a84b614b6342f98b575ecd7ab8114c26b2 -n 15 --oneline -- middlewares/ helpers/ interceptors/ test/`).

| Lớp | Khuôn dùng trên base (`f8aeb1a8`) | Diff dùng (`e84a9d43`) | Lệch? | REF khuôn / REF diff |
| :--- | :--- | :--- | :---: | :--- |
| Nguồn cấu hình động | `ctx.call("${SVC_ENV.get().CONFIG_SERVICE}.getKeyByKeyType", { key, keyType })` + hằng trong `defined/app-setting.ts` | `ctx.call("${SVC_ENV.get().CONFIG_SERVICE}.getKeyByKeyType", { key, keyType: RECAPTCHA.CONFIG_KEY_TYPE }, { meta, timeout })` + `RECAPTCHA` trong `defined/app-setting.ts` | ✔ | `integrate-services/v1/consent/consent.getConfig.ts:16-24` / `snapshots/head/middlewares/recaptcha.middleware.ts:47-51`, `snapshots/head/defined/app-setting.ts:38-55` |
| Gọi HTTP bên ngoài | `axios.post(url, body, { headers, timeout, validateStatus: () => true })` | Tách helper `helpers/recaptcha.ts` gọi `axios.post` với `timeout: RECAPTCHA.TIMEOUT_MS` và `validateStatus: () => true` | ✔ | `integrate-services/v1/miniapp/miniapp.tokenStash.ts:43-47` / `snapshots/head/helpers/recaptcha.ts:41-55` |
| Middleware & khai báo per-action | `middlewares/*.middleware.ts`, export ở `middlewares/index.ts`, bật/tắt theo `IAction.setting` (`authenticate`, `authorization`), gắn trong `hooks.before["*"]` | `middlewares/recaptcha.middleware.ts`, export ở `middlewares/index.ts`, bật theo `setting.recaptcha: { action }`, gắn trong `hooks.before["*"]` của `AuthServiceV1` | ✔ | `middlewares/authenticate.middleware.ts:26-44`, `integrate-services/v1/auth/start.ts:48` / `snapshots/head/middlewares/recaptcha.middleware.ts:133-162`, `snapshots/head/integrate-services/v1/auth/start.ts:48` |
| Validate & mã lỗi HTTP | Throw `Errors.MoleculerError` tại middleware, format JSON tại `RoutingInterceptor.onErrorBase`, mã lỗi định nghĩa trong `defined/response.code.json` | Throw `Errors.MoleculerError(..., 403, "ERR_RECAPTCHA", { code: 1120 })`, thêm nhánh `err.type === "ERR_RECAPTCHA"` ở `onErrorBase` và `ERROR.RECAPTCHA_FAILED` ở `response.code.json` | ✔ | `interceptors/routing.interceptor.ts:81-113`, `defined/response.code.json` / `snapshots/head/interceptors/routing.interceptor.ts:94-101`, `snapshots/head/defined/response.code.json:135-144` |
| Biến môi trường & secret | Khai báo optional/secret trong `svc-env.ts` (`IEnvironmentField`), mẫu không chứa secret trong `.run.local.env` | Khai báo `RECAPTCHA_PROJECT_ID`, `RECAPTCHA_API_KEY`, `RECAPTCHA_SITE_KEY` trong `svc-env.ts`, để trống `RECAPTCHA_API_KEY=` trong `.run.local.env` | ✔ | `svc-env.ts:19-43`, `.run.local.env` / `snapshots/head/svc-env.ts:41-44`, `snapshots/head/.run.local.env:26-29` |
| Đăng ký route | `RestRoute(method, path, actionName, Action)` trong `integrate-services/v1/auth/start.ts` (`Object.assign(setting, restSetting)`) | Giữ nguyên `RestRoute`, chỉ bổ sung `recaptcha` vào `setting` của 4 action | ✔ | `mixins/rest-route.mixin.ts:1-21` / `snapshots/head/integrate-services/v1/auth/auth.checkPhone.ts:10-14` |
| Test | Jest + `ServiceBroker` + `SVC_ENV.setEnvForTesting` trong `test/unit/*.test.ts` | `test/unit/recaptcha.test.ts` (321 LOC) dùng đúng harness `ServiceBroker` + `SVC_ENV.setEnvForTesting` | ✔ | `test/unit/auth-check-phone.test.ts:1-40`, `test/unit/route-error-message.test.ts:1-68` / `snapshots/head/test/unit/recaptcha.test.ts:1-321` |

- **Số đo 0-token:** file mới theo lớp: `helpers/recaptcha.ts` (72 LOC), `middlewares/recaptcha.middleware.ts` (162 LOC), `test/unit/recaptcha.test.ts` (321 LOC); sửa nhỏ trên 11 file (+64/-6 LOC); tổng prod mới 298 LOC / test 321 LOC. Điểm mở rộng có sẵn bị bỏ qua: `none`.

---

## 1. Verdict
**`REQUEST_CHANGES`** — S0: `0` | S1: `3` | S2: `3` | S3: `1`
> Kiến trúc và wiring của MR `!14` đi đúng khuôn `ON-PATTERN`, build (`EV-20261130T155340-2240`) và 14/14 Jest suite (188 tests, `EV-20261130T155342-e3c7`) đều pass. Tuy nhiên, kiểm tra sâu code + liên repo + chạy đường lỗi HTTP thật (`EV-20261130T155536-c549`) phát hiện **3 lỗi S1** cần sửa trước khi merge: (1) route public `POST /api/v1/auth/pin/create` bị bỏ sót reCAPTCHA tạo cửa sau bypass phone-enumeration của `/check` và hở brute-force OTP đặt PIN; (2) kiểm tra cấu hình server (`isRecaptchaConfigured` + `RECAPTCHA_SITE_KEY`) đặt sai thứ tự và fail-closed khi thiếu `RECAPTCHA_SITE_KEY` (nguy cơ chặn 100% người dùng trong `ENFORCE`); (3) `configCache` cache luôn kết quả lỗi `null` từ `config-service` suốt 30 giây làm tắt `ENFORCE` về `OFF` sau một lỗi mạng thoáng qua.

---

## 2. Scope (từ `scope.py`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `14 / 3 / 0` |
| LOC +/- | `+619 / -6` |
| Layers touched | `unmapped` (repo chưa có `.agent-project.json`; thực tế chạm `helpers`, `middlewares`, `interceptors`, `integrate-services/v1/auth`, `defined`, `svc-env`, `.run.local.env`, `test/unit`) |
| `chokepoints_touched` | `none` |
| `god_files` (> `600` LOC) | `none` (lớn nhất sau diff: `test/unit/recaptcha.test.ts` 321 LOC, prod lớn nhất: `integrate-services/v1/auth/auth.register.ts` 230 LOC) |
| `money_path` files | `0` |
| `layer_violations` | `0` |

---

## 3. Findings (xếp theo severity, đã gộp theo `root_cause`)

### [S1] `B-SEC-16` / `B-SEC-10` — Endpoint public `POST /api/v1/auth/pin/create` bỏ sót reCAPTCHA, tạo cửa sau bypass phone-enumeration của `/check` và hở brute-force OTP đặt PIN
- **root_cause:** `public-auth-route-missing-recaptcha-protection`
- **REF:**
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/snapshots/head/test/unit/recaptcha.test.ts:291-294`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/snapshots/head/integrate-services/v1/auth/auth.createPin.ts:11-15,63-98`
  - `/Users/trainguyen/Documents/work/mobile-service/publish/otp.publish.ts:485-505`
- **Quote:**
  ```ts
  // integrate-services/v1/auth/auth.createPin.ts:11-15,63-95 (head e84a9d43)
  class AuthCreatePin implements IAction {
  	public readonly setting: object = {
  		authenticate: false,
  		authorization: false,
  	};
  ...
  				const authResult = await ctx.call<any, any>(
  					`${SVC_ENV.get().AUTH_SERVICE}.getCustomerAuthByPhone`,
  					{ phone: params.phone },
  					{ meta: ctx.meta },
  				);
  				if (!authResult.data) {
  					return ResponseHelper.resFailed(RESPONSE_CODES.VALIDATION.ACCOUNT_NOT_FOUND, STATE.FAILED, langCode);
  				}
  				if (authResult.data.isHavePassword === true) {
  					return ResponseHelper.resFailed(RESPONSE_CODES.VALIDATION.PIN_ALREADY_SET, STATE.FAILED, langCode);
  				}
  				const verifyOtpResult = await ctx.call<any, any>(
  					`${SVC_ENV.get().MOBILE_SERVICE}.verifyOtpSecReq`,
  					{ phone: params.phone, otp: params.otp, action: OTP_ACTION.SIGNIN },
  					{ meta: ctx.meta },
  				);
  ```
- **Vì sao:** MR `!14` gắn `recaptcha` cho `checkPhone` (`POST /api/v1/auth/check`) nhằm ngăn bot dò trạng thái `{ isExisted, isHavePassword }` và cho `register`, nhưng lại cố tình để `createPin` (`POST /api/v1/auth/pin/create`, `authenticate: false`) không có `recaptcha` (`recaptcha.test.ts:291`). Vì `AuthCreatePin` gọi `auth-service.getCustomerAuthByPhone` **trước** khi xác thực OTP và trả 3 mã phân biệt hoàn toàn (`1102 ACCOUNT_NOT_FOUND`, `1103 PIN_ALREADY_SET`, hoặc xuống `verifyOtpSecReq` → `2001`), bot chỉ cần gọi `/api/v1/auth/pin/create` mà không gửi bất kỳ header reCAPTCHA nào để dò chính xác 100% số điện thoại đã đăng ký và trạng thái có PIN hay chưa. Nghiêm trọng hơn, downstream `mobile-service.verifyOtpSecReq` (`otp.publish.ts:485-505`) **không có** bộ đếm số lần sai / khóa Redis (khác `verifyOtpForRegister:401-414` có khóa sau 5 lần sai) và `security/base.routing.ts:38-40` chưa cài rate-limit, nên tài khoản portal chưa đặt PIN cũng có nguy cơ bị brute-force OTP qua `/pin/create` mà không vướng reCAPTCHA.
- **Blast-radius:** Toàn bộ tập số điện thoại khách hàng UMS (`auth-service.getCustomerAuthByPhone`) và các tài khoản portal chưa đặt PIN (`auth-service.createPasswordMobileCustomerFirstTime`, `mobile-service.verifyOtpSecReq`).
- **Gợi ý sửa:** Bổ sung `recaptcha: { action: RECAPTCHA.ACTION.CREATE_PIN }` cho `AuthCreatePin` (đồng bộ tên action tương ứng với FE `goopay-landing-page`), và cân nhắc bật thêm bảo vệ cho `verifyOtp` nếu muốn đồng bộ toàn bộ nhóm auth public tương tác trực tiếp với người dùng.
- **Gate:** `laya dg3 = PASS` (`DG3-F1`, `ACCEPT`, r3 confidence `0.8134`) | `EV-20261130T155536-c549` (`case4_create_pin_enumeration_bypass`: HTTP không header trả `1102` / `1103` / `2001` khi `LP_MODE=ENFORCE`).

---

### [S1] `B-LOG-03` / `B-CON-16` — Kiểm tra cấu hình server (`isRecaptchaConfigured` & `RECAPTCHA_SITE_KEY`) đặt sai thứ tự và thiếu nhất quán fail-open/fail-closed trong `evaluate()`
- **root_cause:** `misordered-and-inconsistent-server-config-check`
- **REF:**
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/snapshots/head/middlewares/recaptcha.middleware.ts:96-111`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/snapshots/head/helpers/recaptcha.ts:23-35`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/snapshots/head/svc-env.ts:41-44`
- **Quote:**
  ```ts
  // middlewares/recaptcha.middleware.ts:96-111 (head e84a9d43)
  async function evaluate(ctx: Context<any, any>, expectedAction: string): Promise<IRecaptchaResult> {
  	const platform = getHeader(ctx, RECAPTCHA_PLATFORM_HEADER).toLowerCase();
  	const token = getHeader(ctx, RECAPTCHA_TOKEN_HEADER);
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
- **Vì sao:** Hai lỗi liên quan trực tiếp cùng nguồn gốc từ việc port cơ chế đa nền tảng của `mobile-auth-gateway` sang `landing-page-gateway` (nơi chỉ có duy nhất 1 platform `"web"`):
  1. `!token` và `!PLATFORMS.includes(platform)` chạy **trước** `!isRecaptchaConfigured()`. Khi pod chưa cấu hình `RECAPTCHA_PROJECT_ID`/`RECAPTCHA_API_KEY` nhưng `LP_MODE=ENFORCE`, client cũ chưa gửi header vẫn bị chặn `403 / 1120` (`MISSING_TOKEN`), mâu thuẫn trực tiếp với cam kết fail-open tại `svc-env.ts:41` (`"Thiếu PROJECT_ID/API_KEY thì middleware cho qua (NOT_CONFIGURED)"`), trong khi request gắn header rác (`x-recaptcha-token: junk`, `x-recaptcha-platform: web`) lại được cho qua `200 OK`.
  2. `RECAPTCHA_SITE_KEY` là biến môi trường optional (`svc-env.ts:4-17,44`), không nằm trong `REQUIRED_KEYS` nên pod vẫn lên được nếu quên cấu hình trên K8s ConfigMap. Nhưng khi `LP_MODE=ENFORCE`, thiếu `RECAPTCHA_SITE_KEY` lại rơi vào `REJECTED / PLATFORM_NOT_SUPPORTED` (fail-closed `403 / 1120`) — chặn **100% người dùng đăng nhập/đăng ký/gửi OTP** chỉ vì thiếu 1 biến env server, dù `platform="web"` hợp lệ.
- **Blast-radius:** Toàn bộ 4 route auth (`checkPhone`, `sendOtp`, `register`, `signin`) khi bật `LP_MODE=ENFORCE` trong quá trình rollout hoặc khi cấu hình K8s thiếu `RECAPTCHA_SITE_KEY` / `RECAPTCHA_API_KEY`.
- **Gợi ý sửa:** Đưa `RECAPTCHA_SITE_KEY` vào `isRecaptchaConfigured()` (vì Landing Page chỉ có 1 platform `web`, thiếu bất kỳ biến nào trong 3 biến đều là `NOT_CONFIGURED`), và chuyển `if (!isRecaptchaConfigured())` lên **đầu** `evaluate()` trước khi kiểm tra header `token`/`platform`; cập nhật lại unit test tại `test/unit/recaptcha.test.ts:176-181`.
- **Gate:** `laya dg3 = PASS` (`DG3-F2`, `ACCEPT`, r3 confidence `0.5849`) | `EV-20261130T155536-c549` (`case2_missing_site_key_fail_closed`: `403/1120`; `case3_not_configured_inconsistency`: không header `403/1120`, header rác `200/1`).

---

### [S1] `B-LOG-06` / `B-LOG-07` — `configCache` ghim kết quả lỗi `null` từ `config-service` suốt 30 giây khiến một sự cố thoáng qua tắt `ENFORCE` thành `OFF`
- **root_cause:** `negative-caching-transient-config-error`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/snapshots/head/middlewares/recaptcha.middleware.ts:39,45-68`
- **Quote:**
  ```ts
  // middlewares/recaptcha.middleware.ts:45-68 (head e84a9d43)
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
- **Vì sao:** `fetchConfigValue` bắt mọi exception (timeout 2s, NATS hiccup, `config-service` rolling restart) rồi trả `null`, đồng thời không kiểm tra `response?.code === 1` (`INTERNAL_CODES.SUCCESS.CODE`). `readConfigValue` lại gán trực tiếp `Promise` đó vào `configCache` với `expiresAt = now + 30000` mà không xóa/hạ TTL khi fetch lỗi. Do đó chỉ cần 1 lỗi thoáng qua của `config-service` đúng thời điểm hết hạn cache 30s, toàn bộ pod sẽ tự hạ `LP_MODE` từ `ENFORCE` xuống `OFF` (hoặc `LP_MIN_SCORE` về `0.5`) trong suốt **30 giây tiếp theo** dù `config-service` hồi phục ngay sau vài mili-giây.
- **Blast-radius:** Mọi request vào 4 route auth trên pod bị dính lỗi fetch config trong cửa sổ 30 giây sẽ vượt qua hoàn toàn kiểm tra reCAPTCHA (fail-open kéo dài trên toàn instance).
- **Gợi ý sửa:** Phân biệt "bản ghi không tồn tại" (`response?.code === INTERNAL_CODES.SUCCESS.CODE && response?.data == null`) với "lỗi gọi `config-service`" (exception hoặc `code !== 1`). Khi fetch lỗi: giữ lại `lastKnownValue` cũ nếu đã từng đọc thành công (stale-while-error), hoặc không cache `null` đủ 30s (xóa entry khỏi `configCache` / dùng negative TTL ngắn 2–3s).
- **Gate:** `laya dg3 = PASS` (`DG3-F3`, `ACCEPT`, r3 confidence `0.7660`) | `EV-20261130T155536-c549` (`case5_config_error_cached_30s`: `configCallsTotal=1`, request 2 sau khi `config-service` hồi phục và không có token vẫn nhận `200 OK`).

---

### [S2] `B-SEC-02` / `B-SEC-07` / `B-LOG-05` — Chưa lọc `platform` trước khi log `MISSING_TOKEN` (log delimiter spoofing) và chưa giới hạn độ dài `x-recaptcha-token`
- **root_cause:** `unsanitized-header-logging-and-unbounded-token`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/snapshots/head/middlewares/recaptcha.middleware.ts:97-104,143-144`
- **Quote:**
  ```ts
  // middlewares/recaptcha.middleware.ts:97-104 (head e84a9d43)
  	const platform = getHeader(ctx, RECAPTCHA_PLATFORM_HEADER).toLowerCase();
  	const token = getHeader(ctx, RECAPTCHA_TOKEN_HEADER);
  	if (!token) {
  		return { outcome: RecaptchaOutcome.REJECTED, reason: "MISSING_TOKEN", platform };
  	}
  	if (!PLATFORMS.includes(platform)) {
  		return { outcome: RecaptchaOutcome.REJECTED, reason: "INVALID_PLATFORM", platform: "" };
  	}
  ```
- **Vì sao:** Nhánh `INVALID_PLATFORM` (dòng 103) đã chủ đích gán `platform: ""` để tránh in header tùy ý vào structured log phân tách bằng `|`, nhưng nhánh `MISSING_TOKEN` (dòng 99-100) chạy trước nên trả thẳng `platform` thô từ client vào dòng log `recaptcha|mode=...|platform=...|outcome=...`. Khi client gửi `x-recaptcha-platform: evil|outcome=PASSED` và bỏ trống token, log sinh ra chứa thẳng `platform=evil|outcome=passed|outcome=REJECTED`, làm sai lệch log parser/alerting. Ngoài ra, `token` không được kiểm tra độ dài tối đa trước khi POST tới Google reCAPTCHA Enterprise API (Node mặc định cho header tới ~16KB), cho phép spam outbound payload lớn.
- **Blast-radius:** Hệ thống log monitoring/alerting của `landing-page-gateway` và quota/băng thông outbound tới `recaptchaenterprise.googleapis.com`.
- **Gợi ý sửa:** Chuẩn hoá `const safePlatform = PLATFORMS.includes(platform) ? platform : "";` trước mọi nhánh return, và chặn sớm `token.length > 4096` với `REJECTED / INVALID_TOKEN:TOO_LONG` trước khi gọi Google.
- **Gate:** `laya dg3 = PASS` (`DG3-F4`, `ACCEPT`, r3 confidence `0.6444`) | `EV-20261130T155536-c549` (`case1_missing_token_enforce.recaptchaWarnLog`).

---

### [S2] `B-LOG-05` — `getRecaptchaSiteKey(platform)` tra cứu trên plain object có `Object.prototype`
- **root_cause:** `prototype-lookup-in-sitekey-map`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/snapshots/head/helpers/recaptcha.ts:29-35`
- **Quote:**
  ```ts
  // helpers/recaptcha.ts:29-35 (head e84a9d43)
  export function getRecaptchaSiteKey(platform: string): string {
  	const env = SVC_ENV.get();
  	const siteKeys = {
  		web: env.RECAPTCHA_SITE_KEY,
  	};
  	return siteKeys[platform] || "";
  }
  ```
- **Vì sao:** `siteKeys` là plain object kế thừa `Object.prototype`. Tuy `recaptchaMiddleware` hiện lọc qua `PLATFORMS.includes(platform)` trước, nhưng `getRecaptchaSiteKey` là hàm `export` public: truyền `"toString"` hoặc `"constructor"` trả về `Function` (truthy) thay vì `""`, vi phạm chữ ký trả về `string`.
- **Blast-radius:** Bất kỳ caller mới nào tái sử dụng `getRecaptchaSiteKey` mà không whitelist trước.
- **Gợi ý sửa:** Đổi thành `return platform === "web" ? (SVC_ENV.get().RECAPTCHA_SITE_KEY || "") : "";` hoặc dùng `Object.prototype.hasOwnProperty.call(siteKeys, platform)`.
- **Gate:** `laya dg3 = PASS` (`DG3-F5`, `ACCEPT`, r3 confidence `0.7352`) | `EV-20261130T155536-c549` (`case6_prototype_lookup`: `typeofResult: "function", isTruthy: true`).

---

### [S2] `B-CON-16` / `B-CON-18` — Đồng bộ vận hành/liên repo (SRE manifest, FE `goopay-landing-page`, GCP domain verification) & noise từ `MoleculerErrorHandler`
- **root_cause:** `cross-repo-deployment-and-error-handler-noise`
- **REF:**
  - `/Users/trainguyen/Documents/work/workload-sre-testing/goopay-testing/testing-application/onpremise-fpt/landing-page-gateway.yaml:57-59,144-150`
  - `/Users/trainguyen/Documents/work/landing-page-gateway/errorHandler/handler.ts:12-24`
  - `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/snapshots/head/helpers/recaptcha.ts:65-71`
- **Quote:**
  ```ts
  // errorHandler/handler.ts:12-23
  	public async handler(err: Error, info, broker, logger) {
  		console.error("🔥 Global Error Caught: ", err.name, "-", err.message);
  		if (info.actionName) {
  			...
  			broker.metrics.increment("moleculer_required_service_actions_error_count", { service: serviceName, action: actionName, error_msg: err.message }, 1);
  		}
  		throw err;
  	}
  ```
- **Vì sao:**
  - **VERIFIED (Runtime `EV-20261130T155536-c549`):** Mỗi request bị `recaptchaMiddleware` từ chối `403 / ERR_RECAPTCHA` kích hoạt `MoleculerErrorHandler` in **2 dòng** `console.error("🔥 Global Error Caught: MoleculerError - ...")` (1 ở `v1.landing-page-auth.*`, 1 ở `landing-page-gateway.rest`). Khi bị bot flood trong `ENFORCE`, stderr và hệ thống log error sẽ bị ngập bởi client-rejection 403.
  - **VERIFIED (SRE manifest):** [landing-page-gateway.yaml](file:///Users/trainguyen/Documents/work/workload-sre-testing/goopay-testing/testing-application/onpremise-fpt/landing-page-gateway.yaml#L57-L59) trên `workload-sre-testing` chưa khai báo `RECAPTCHA_PROJECT_ID`, `RECAPTCHA_API_KEY` (secret), `RECAPTCHA_SITE_KEY` (và cũng chưa có `CONFIG_SERVICE` ở tag cũ `testing-1.1.0-05aa70b0`).
  - **HYPOTHESIS (chưa truy cập được repo FE & GCP Console trên máy):** (a) Cần đối chiếu repo FE `goopay-landing-page` khớp chính xác 4 action `check_phone`, `send_otp`, `register`, `login`, 2 header `x-recaptcha-token` / `x-recaptcha-platform: web`, và xử lý HTTP `403` + `code: 1120` + `type: "ERR_RECAPTCHA"`; (b) `helpers/recaptcha.ts:70` chỉ log `tokenProperties.hostname` mà không check allowlist ở backend → cần xác nhận tính năng **Domain Verification** đang bật trên site key tại GCP project `goopay-514903`.
- **Blast-radius:** Vận hành rollout trên `testing`/`prelive`/`live`, cảnh báo log error, và tương thích FE ↔ Gateway.
- **Gợi ý sửa:** Bổ sung biến env/secret reCAPTCHA vào `workload-sre-*` trước khi bật `LP_MODE=MONITOR|ENFORCE`, xác nhận Domain Verification trên GCP & action names với FE, và cân nhắc bỏ qua 4xx client error (`ERR_AUTH`, `ERR_RECAPTCHA`) trong `MoleculerErrorHandler` ở một MR riêng.
- **Gate:** `VERIFIED` cho SRE manifest + `MoleculerErrorHandler` (`EV-20261130T155536-c549`); `HYPOTHESIS` cho FE `goopay-landing-page` và cấu hình GCP Console.

---

### [S3] `B-DES-14` — Mô tả test case lệch tên key config
- **root_cause:** `stale-test-case-description`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/snapshots/head/test/unit/recaptcha.test.ts:85-98`
- **Quote:**
  ```ts
  	it("reads LANDING_PAGE_* keys under the shared RECAPTCHA_CONFIG keyType", async () => {
  		const { ctx, call } = buildCtx({ action: RECAPTCHA.ACTION.LOGIN, token: "t", config: { LP_MODE: "ENFORCE" } });
  		await recaptchaMiddleware(ctx);
  		expect(call).toHaveBeenCalledWith(
  			"config-service.getKeyByKeyType",
  			{ key: "LP_MODE", keyType: "RECAPTCHA_CONFIG" },
  ```
- **Vì sao:** Mô tả ghi `LANDING_PAGE_*` nhưng key thật đang test là `LP_MODE` / `LP_MIN_SCORE`.
- **Blast-radius:** Chỉ ảnh hưởng tính rõ ràng khi đọc log test.
- **Gợi ý sửa:** Đổi mô tả thành `reads LP_* keys under the shared RECAPTCHA_CONFIG keyType`.
- **Gate:** N/A (nit).

---

## 4. Blast-radius tổng hợp
| Chokepoint / Contract | Thay đổi trong diff | Callers / Consumers phải kiểm | Trạng thái |
| :--- | :--- | :--- | :---: |
| `v1.landing-page-auth` `hooks.before["*"]` | Thêm `recaptchaMiddleware` giữa `authenticateLandingPageMiddleware` và `processRequestLanguageMiddleware` | 9 action trong `integrate-services/v1/auth/start.ts:55-65` + 4 test auth cũ (`auth-check-phone`, `auth-otp-pin`, `auth-register`, `auth-session`) | **RISK** (`createPin` chưa gắn reCAPTCHA — F1; test cũ 188/188 PASS) |
| `config-service.getKeyByKeyType` | Gọi với `{ key: "LP_MODE" \| "LP_MIN_SCORE", keyType: "RECAPTCHA_CONFIG" }`, cache 30s | `/Users/trainguyen/Documents/work/config-service/start.ts:395-401`, `/Users/trainguyen/Documents/work/config-service/logics/system-config.logic.ts:348-366` | **RISK** (schema khớp 100%, nhưng negative cache 30s khi lỗi — F3) |
| HTTP Error Envelope `onErrorBase` | Thêm nhánh `err.type === "ERR_RECAPTCHA"` trả HTTP `403`, `{ code: 1120, message, type }` | `start.ts:57-59,79-81`, `test/unit/route-error-message.test.ts`, FE `goopay-landing-page` | **OK** (gateway verify qua `EV-20261130T155536-c549`; FE là `HYPOTHESIS`) |
| Google reCAPTCHA Enterprise API | `POST https://recaptchaenterprise.googleapis.com/v1/projects/{id}/assessments`, header `X-goog-api-key`, timeout 3s | `helpers/recaptcha.ts:38-72`, GCP project `goopay-514903` | **RISK** (thiếu `RECAPTCHA_SITE_KEY` fail-closed — F2; GCP Domain Verification là `HYPOTHESIS`) |
| K8s Env / Secret (`SVC_ENV`) | Thêm 3 biến optional `RECAPTCHA_PROJECT_ID`, `RECAPTCHA_API_KEY`, `RECAPTCHA_SITE_KEY` | `workload-sre-testing/.../landing-page-gateway.yaml:57-59,144-150`, `test/unit/svc-env.test.ts` | **RISK** (cần bổ sung vào manifest trước khi bật `LP_MODE` — F2, F6) |

---

## 5. Gate (R5)
- **Mode B `laya_gate.py review`:** [06_laya_summary_dg3review_20261130T155722.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/06_laya_summary_dg3review_20261130T155722.json) → `gate=PASS`, rounds `1/3`, engine primary VegaML `:8222` (14/14 file diff `ACCEPT`).
- **Mode A `laya_gate.py run --stage dg3`:** [06_laya_summary_dg3_20261130T155824.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/06_laya_summary_dg3_20261130T155824.json) → `gate=PASS` (`GATE_FALLBACK`: VegaML `:8222` timeout `<= 3.0s` → tự chuyển sang Laya `:8200`); `claims: 6/6 ACCEPT` (`DG3-F1..F6`), `evidence_error: ""`; `controls: true=1, false=2`, `trusted_rounds: ["r3"]`.
- **Dropped (BLOCK ở R5):** `none`.

---

## 6. Evidence
| EV | Kind | Lệnh | exit | Kết quả |
| :--- | :--- | :--- | :---: | :--- |
| [EV-20261130T155340-2240](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/06_evidence/EV-20261130T155340-2240.json) | `unit` | `npm run build` (`tsc -p tsconfig.build.json`) trên detached worktree `e84a9d43` | `0` | Build TypeScript thành công không lỗi |
| [EV-20261130T155342-e3c7](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/06_evidence/EV-20261130T155342-e3c7.json) | `unit` | `npx jest --verbose --detectOpenHandles --forceExit` trên `e84a9d43` | `0` | `14 passed / 14 total`, `188 passed / 188 total` |
| [EV-20261130T155536-c549](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-landing-page-gateway-mr14-2026-11-30/06_evidence/EV-20261130T155536-c549.json) | `runtime` | `node scratch/verify_e2e_mr14.js` (`LandingPageGateway` + `AuthServiceV1` + `RoutingInterceptor` + HTTP thật trên `127.0.0.1`) | `0` | Tái hiện thật cả 5 vấn đề F1–F5 + kiểm chứng đường lỗi 403/1120 end-to-end |

---

## 7. Không-finding đáng ghi (đã kiểm, OK)
- **`B-SEC-01` / `F-SEC-04` (Secrets):** Đã quét 0-token toàn bộ diff; `RECAPTCHA_API_KEY` để trống trong `.run.local.env:28`, chỉ inject qua K8s secret; `RECAPTCHA_SITE_KEY` và `RECAPTCHA_PROJECT_ID` là public identifier dùng trên trình duyệt.
- **`B-SEC-03` (Secret qua URL):** `helpers/recaptcha.ts:40,51` truyền API key qua header `X-goog-api-key`, không đặt trên query string.
- **`B-SEC-02` / `F-SEC-01` (Không lộ token trong log):** `middlewares/recaptcha.middleware.ts:143-144` không log `token`; đã kiểm tra thêm `tracking/routing.tracking.ts:15-36` và `goopay-library/helpers/logger.helper.js:12-13` xác nhận `LoggerHelper.getFormatLogGwAC` chỉ in `params`, không in `req.headers`.
- **`B-SEC-13` (CORS):** `start.ts:29` cấu hình `allowedHeaders: "*"`, không chặn header `x-recaptcha-token` / `x-recaptcha-platform`.
- **`B-LOG-05` (`Accept-Language` & thứ tự middleware):** `RequestHelper.getLangCode(ctx)` (`goopay-library/helpers/request.helper.js:51-57`) đọc trực tiếp `ctx.meta.headers["accept-language"]` nên chạy `recaptchaMiddleware` trước `processRequestLanguageMiddleware` không gây lỗi ngôn ngữ; đã verify `"vi-VN,vi;q=0.9"` → tiếng Việt ở `EV-20261130T155536-c549`.
- **`B-CON-14` / `B-SEC-04` (Error envelope):** `interceptors/routing.interceptor.ts:90,94-101` giữ đúng `Content-Type: application/json; charset=utf-8` và format `{ code: 1120, message, type: "ERR_RECAPTCHA" }`, không lộ stack trace hay lỗi nội bộ Google.
- **`B-CON-18` (`config-service`):** Đối chiếu trực tiếp `/Users/trainguyen/Documents/work/config-service/start.ts:395-401` và `logics/system-config.logic.ts:348-366` xác nhận chữ ký `{ key, keyType }` và payload trả về `response.data.value` hoàn toàn khớp.
