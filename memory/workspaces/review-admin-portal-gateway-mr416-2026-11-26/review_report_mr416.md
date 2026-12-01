MR !416 | feat/GP2-5647 (candidate) → testing-1.12.0 (target_source=user) | state=UNAVAILABLE | nguồn=git-only | head=6245bb27 | unavailable=[title, description, state, source_branch, target_branch]

# Review Report — `mr416`

- **Repo:** `/Users/trainguyen/Documents/work/admin-portal-gateway` | **Range:** `origin/testing-1.12.0..origin/mr/416` (`2ea67eb5..6245bb27`)
- **Ngày:** `2026-11-26` | **Agent:** `Gemini 4 Neon` | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4: security, logic, design, contract) | L2 packs: `fintech.md` | L3 profile: `none` (đối chiếu trực tiếp `CLAUDE.md` trên base `2ea67eb5`)
- **Scope file:** [scope_mr416.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-admin-portal-gateway-mr416-2026-11-26/scope_mr416.json) (R0, 0 token) | **MR file:** [mr_mr416.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-admin-portal-gateway-mr416-2026-11-26/mr_mr416.json)
- **Trạng thái head:** `fetch & ls-remote lúc 2026-11-26T15:41:58+07:00` | head `6245bb277cddff633a20b990a10d7741770eb22b` | `còn mới (chưa đổi SHA, chưa merge vào testing-1.12.0)`

## 0. Design Verdict (R3.0, đứng đầu, bắt buộc)
**`OFF-PATTERN`** — khuôn: `recon-config` (`BaseForwarder` + `routes.ts` + `forwarders.ts` + ngoại lệ `auditLog` class) @ `21f7c06f` trên base `2ea67eb5` (tìm bằng: `git log 2ea67eb5 -n 10 --oneline -- integrate-services/v1/start.ts`)

| Lớp | Khuôn dùng (`21f7c06f` / `recon-config`) | Diff dùng (`6245bb27` / `recon-settlement`) | Lệch? | REF khuôn / REF diff |
| :--- | :--- | :--- | :---: | :--- |
| Nguồn dữ liệu / Downstream | `SVC_ENV.get().AUTO_RECON_SERVICE` đọc động qua `BaseForwarder.targetAction()` | `SVC_ENV.get().AUTO_RECON_SERVICE` gọi trực tiếp `ctx.call` trong từng `IAction` | ✘ (2 GET) | `helpers/forwarder.helper.ts:75-78` / `integrate-services/v1/recon-settlement/recon-settlement.list.ts:19-23` |
| Truy vấn / Forward (không `auditLog`) | `BaseForwarder` subclass trong `forwarders.ts` + mảng `BaseForwarder[]` trong `routes.ts` | 2 class `IAction` riêng (`recon-settlement.list.ts`, `recon-settlement.detail.ts`) | ✘ | `integrate-services/v1/recon-config/routes.ts:1-8`, `forwarders.ts:8-26` / `recon-settlement.list.ts:8-41`, `recon-settlement.detail.ts:11-44` |
| Ghi / Mutate (có `auditLog`) | Ngoại lệ `CLAUDE.md:120-122`: `class ... implements IAction` + `auditLog` + `RestRoute` | `RecreateReconcilePeriod`, `CancelReconcilePeriod` (`implements IAction` + `auditLog` + `RestRoute`) | ✔ | `CLAUDE.md:120-122`, `recon-config/recon-config.report.update.ts:8-47` / `recon-settlement.recreate.ts:10-49`, `recon-settlement.cancel.ts:10-49` |
| Làm giàu tham số (actor) | Gắn actor từ `ctx.meta?.user` **sau** `...ctx.params` | `{ ...ctx.params, createdBy/cancelledBy: user?.email \|\| user?.userName \|\| "" }` | ✔ | `CLAUDE.md:73-75`, `recon-config.report.update.ts:20-21` / `recon-settlement.recreate.ts:22-23`, `recon-settlement.cancel.ts:22-23` |
| Validate tham số | `checkRequest(ctx)` (nếu validate ở gateway) hoặc đẩy downstream | Không validate ở gateway (đẩy `ctx.params` xuống `AUTO_RECON_SERVICE`) | ✔ (HYPOTHESIS) | `helpers/forwarder.helper.ts:102` / `recon-settlement.cancel.ts:23-29` |
| Đăng ký route | 2 GET đăng ký qua `...RECON_CONFIG_ROUTES` trong `withForwarders(...)`; chỉ route có `auditLog` mới dùng `RestRoute` trong `start.ts` | Cả 4 route (kể cả 2 GET) đăng ký bằng `RestRoute(...)` trong god-file `start.ts` (1232 LOC) | ✘ | `CLAUDE.md:84-92`, `integrate-services/v1/start.ts:187,327,986-991` / `integrate-services/v1/start.ts:36-41,999-1023` |
| Test | `test/forwarders.recon-config.test.ts` (55 LOC) cover `shapeResult` (ok + các nhánh lỗi) | Không có file test nào (0 file) | ✘ | `CLAUDE.md:96-97`, `test/forwarders.recon-config.test.ts:1-55` / *(không có)* |

- **Số đo 0-token (cho 2 route GET pure-forward không có `auditLog`):**
  - File mới theo lớp: `diff 2 class IAction` (`list.ts`, `detail.ts`) + export trong `index.ts` / khuôn `1 routes.ts + 1 forwarders.ts + 1 test/forwarders.*.test.ts`.
  - LOC mới / LOC khuôn: `diff 85 LOC` (`41 + 44`, chưa kể `index.ts` và 12 dòng `RestRoute` trong `start.ts`) / `khuôn 34 LOC` (`recon-config/routes.ts` 8 LOC + `forwarders.ts` 26 LOC) = **2.5× LOC khuôn**.
  - Điểm mở rộng có sẵn bị bỏ qua: `BaseForwarder` (`helpers/forwarder.helper.ts:54`), `AUTH_AND_AUTHZ` (`integrate-services/v1/forward-access.ts:6`), `withForwarders(...)` (`helpers/forwarder.helper.ts:149`), và `test/forwarders.<folder>.test.ts` (`CLAUDE.md:96-97`).
- **Yêu cầu viết lại theo khuôn:** Viết lại 2 route GET (`listReconcilePeriods`, `getReconcilePeriodDetail`) thành `BaseForwarder` subclass trong `integrate-services/v1/recon-settlement/forwarders.ts` + `RECON_SETTLEMENT_ROUTES` trong `routes.ts`, đăng ký qua `withForwarders(...)` tại `integrate-services/v1/start.ts`, và bổ sung `test/forwarders.recon-settlement.test.ts` theo đúng khuôn `recon-config`. Giữ 2 route POST (`recreateReconcilePeriod`, `cancelReconcilePeriod`) dạng `IAction` do có `auditLog` (hoặc mở rộng `IForwardAccess` hỗ trợ `auditLog` ở một MR riêng). Lỗi vi mô trong 2 file GET sẽ biến mất khi viết lại theo khuôn → gộp ở mục 3A.

## 1. Verdict
**`REQUEST_CHANGES`** — S0: `0` | S1: `1` | S2: `1` | S3: `0`
> Design Verdict là **`OFF-PATTERN`** vì 2 route GET pure-forward (`listReconcilePeriods`, `getReconcilePeriodDetail`) bỏ qua khuôn `BaseForwarder` vừa được chuẩn hoá ngay trên `testing-1.12.0` (`21f7c06f`, `CLAUDE.md:9-20`), tạo 85 LOC boilerplate (2.5× khuôn `recon-config`), nhồi thêm vào god-file `start.ts` (1232 LOC) và không có unit test `test/forwarders.recon-settlement.test.ts`. Không có lỗ hổng S0 (auth/authz, actor spoofing, auditLog, duplicate route đều đạt).

## 2. Scope (từ `scope.py`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `6 / 5 / 0` |
| LOC +/- | `+231 / -0` |
| Layers touched | `unmapped` (repo chưa có `.agent-project.json`) |
| `chokepoints_touched` | `none` |
| `god_files` (> `600` LOC) | `integrate-services/v1/start.ts (1232 LOC, +32)` |
| `money_path` files | `2` (`integrate-services/v1/recon-settlement/index.ts`, `integrate-services/v1/start.ts`) |
| `layer_violations` | `0` |

## 3. Findings (xếp theo severity, đã gộp theo `root_cause`)

### [S1] `B-DES-03` / `B-DES-18` / `B-DES-06` / `B-LOG-20` — 2 route GET pure-forward dựng `IAction` riêng thay vì `BaseForwarder`, nhồi vào god-file `start.ts` và thiếu unit test
- **root_cause:** `bypass-base-forwarder-for-pure-get-routes`
- **REF:** `integrate-services/v1/recon-settlement/recon-settlement.list.ts:8-41`, `integrate-services/v1/recon-settlement/recon-settlement.detail.ts:11-44`, `integrate-services/v1/start.ts:999-1011` (đối chiếu `CLAUDE.md:9-20`, `CLAUDE.md:96-97`, `integrate-services/v1/recon-config/routes.ts:1-8`, `integrate-services/v1/recon-config/forwarders.ts:8-26`)
- **Quote:**
  ```ts
  // integrate-services/v1/recon-settlement/recon-settlement.list.ts:8-23
  class ListReconcilePeriods implements IAction {
  	public readonly setting: object = {
  		authenticate: true,
  		authorization: true
  	};
  	public readonly handlerObj = {
  		async handler(ctx: Context<any, { userAgent: string; url: string }>) {
  			const langCode = RequestHelper.getLangCode(ctx);

  			this.logger.info(`Calling ${SVC_ENV.get().AUTO_RECON_SERVICE}.listReconcilePeriods with context ${JSON.stringify(ctx.meta.url)}`);
  			const response: any = await ctx.call(
  				`${SVC_ENV.get().AUTO_RECON_SERVICE}.listReconcilePeriods`,
  				ctx.params,
  				{ meta: ctx.meta }
  			);
  ```
- **Vì sao:** `listReconcilePeriods` và `getReconcilePeriodDetail` không có `auditLog`, không `try/catch`, không đổi `ctx.meta` — hoàn toàn thuộc phạm vi bắt buộc dùng `BaseForwarder` theo `CLAUDE.md:9-20` (đã áp dụng ngay trên `testing-1.12.0` ở commit `21f7c06f`). Việc tự dựng 2 class `IAction` riêng tạo 85 LOC (gấp 2.5× khuôn `recon-config` 34 LOC), tăng thêm 12 dòng `RestRoute` vào god-file `integrate-services/v1/start.ts` (1232 LOC > 600), mất kiểm tra trùng tên/endpoint lúc start-up của `withForwarders(...)`, và thiếu hẳn `test/forwarders.recon-settlement.test.ts` (`CLAUDE.md:96-97`).
- **Blast-radius:** `integrate-services/v1/start.ts:999-1011` (duy trì song song 2 cơ chế đăng ký cho cùng nhóm `AUTO_RECON_SERVICE`), thiếu test regression khi `shapeResult` hoặc `SVC_ENV.AUTO_RECON_SERVICE` thay đổi.
- **Gợi ý sửa:** Chuyển `listReconcilePeriods` và `getReconcilePeriodDetail` sang `integrate-services/v1/recon-settlement/forwarders.ts` (kế thừa `BaseForwarder`, chỉ override `shapeResult` tương tự `PartnerReportConfigForwarder`) + `integrate-services/v1/recon-settlement/routes.ts` (`export const RECON_SETTLEMENT_ROUTES: BaseForwarder[]`), truyền `...RECON_SETTLEMENT_ROUTES` vào `withForwarders(...)` ở `start.ts`, xoá 2 file `list.ts`/`detail.ts`, và thêm `test/forwarders.recon-settlement.test.ts`.
- **Gate:** Mode B `review` = `PASS` (6/6 file); Mode A `dg3` = `PASS` (`DG3-F1=ACCEPT`, `trusted_rounds=[r2, r3]`, `06_laya_summary_dg3_20261126T154718.json`).

### [S2] `B-CON-18` (`HYPOTHESIS`) — Contract liên repo với `auto-recon-service` và `admin-portal-web` chưa được kiểm chứng trong phạm vi diff
- **root_cause:** `cross-repo-downstream-contract-unverified`
- **REF:** `integrate-services/v1/recon-settlement/recon-settlement.cancel.ts:8-38`, `integrate-services/v1/recon-settlement/recon-settlement.recreate.ts:8-38`
- **Quote:**
  ```ts
  // integrate-services/v1/recon-settlement/recon-settlement.cancel.ts:8-29
  // "Huỷ" (Quy tắc 7, GP2-5648): OPS huỷ kèm lý do bắt buộc, kỳ chuyển CANCELLED
  // và giao dịch của kỳ được nhả khoá.
  ...
  const params = { ...ctx.params, cancelledBy: user?.email || user?.userName || "" };
  const response: any = await ctx.call(
  	`${SVC_ENV.get().AUTO_RECON_SERVICE}.cancelReconcilePeriod`,
  	params,
  	{ meta: ctx.meta }
  );
  ```
- **Vì sao:** MR thêm 4 downstream call tới `AUTO_RECON_SERVICE` (`listReconcilePeriods`, `getReconcilePeriodDetail`, `recreateReconcilePeriod`, `cancelReconcilePeriod`) với giả định envelope `{ code, data, message }` và đẩy toàn bộ validation (như lý do huỷ bắt buộc ở `cancel`, `periodCode`, quyền/trạng thái kỳ) xuống `auto-recon-service`. Repo `auto-recon-service` và `admin-portal-web` không nằm trong diff nên chưa thể kiểm chứng 2 đầu (`B-CON-18`). Ngoài ra, MR metadata `description=UNAVAILABLE` (do `git-only`) nên chưa đối chiếu được mô tả PR trên GitLab.
- **Blast-radius:** Downstream `auto-recon-service` (4 action trên) và FE `admin-portal-web` (4 path `/recon-settlement/periods...`).
- **Gợi ý sửa:** Xác nhận tên 4 action, tên field actor (`createdBy` / `cancelledBy`), validation lý do huỷ bắt buộc, và format response `{ code, data, message }` khớp 100% với MR tương ứng bên `auto-recon-service` và `admin-portal-web` trước khi merge.
- **Gate:** `HYPOTHESIS` (cần kiểm liên repo).

### 3A. Lỗi vi mô mất khi viết lại theo khuôn (không đếm severity)
- `bypass-base-forwarder-for-pure-get-routes`: `recon-settlement.list.ts:18` và `recon-settlement.detail.ts:21` log toàn bộ `ctx.meta.url` (có thể chứa query params nhạy cảm) thay vì chỉ log param keys như `BaseForwarder.forwardRequest` (`helpers/forwarder.helper.ts:68-69`).
- `bypass-base-forwarder-for-pure-get-routes`: `recon-settlement.list.ts:25-34` và `recon-settlement.detail.ts:28-37` lặp lại nguyên khối `shapeResult` của `PartnerReportConfigForwarder` (`integrate-services/v1/recon-config/forwarders.ts:9-21`).

## 4. Blast-radius tổng hợp
| Chokepoint / Contract | Thay đổi trong diff | Callers/Consumers phải kiểm | Trạng thái |
| :--- | :--- | :--- | :--- |
| `integrate-services/v1/start.ts` (god-file 1232 LOC) | Thêm 4 `RestRoute` mới (không sửa/xoá route cũ) | Toàn bộ routes v1 (không trùng path/action name — đã grep trên base) | OK (nhưng nên chuyển 2 GET sang `withForwarders`) |
| `AUTO_RECON_SERVICE` contract | Gọi mới 4 action `listReconcilePeriods`, `getReconcilePeriodDetail`, `recreateReconcilePeriod`, `cancelReconcilePeriod` | `auto-recon-service` (downstream) & `admin-portal-web` (FE) | HYPOTHESIS (chưa mở repo phía kia) |
| `auditLogMiddleware` | Gắn `auditLog: { entityType: "RECONCILE_PERIOD", entityIdField: "params.periodCode" }` cho `recreate` & `cancel` | `middlewares/audit.log.middleware.ts:17-35` (hỗ trợ `params.*`, bắt lỗi trong `try/catch` không làm fail response) | OK |

## 5. Gate (R5)
- **Mode B `laya_gate.py review`:** [06_laya_summary_dg3review_20261126T154140.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-admin-portal-gateway-mr416-2026-11-26/06_laya_summary_dg3review_20261126T154140.json) → `gate=PASS`, rounds `1/3` (`GATE_FALLBACK` Vega `:8222` timeout > 3s → Laya `:8200`).
- **Mode A `laya_gate.py run --stage dg3`:** [06_laya_summary_dg3_20261126T154718.json](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-admin-portal-gateway-mr416-2026-11-26/06_laya_summary_dg3_20261126T154718.json) → `gate=PASS` (`trusted_rounds=[r2, r3]`, `DG3-F1=ACCEPT`, `DG3-F2=ACCEPT`, `evidence_error=""`); controls: `true=1`, `false=2`.
- **Dropped:** `none`.

## 6. Evidence
| EV / Artifact | Kind | Lệnh / Nguồn | exit |
| :--- | :--- | :--- | :---: |
| `EV-20261126T154327-79a0` | runtime | `git diff --stat 2ea67eb5..origin/mr/416` (6 files, +231) | 0 |
| `mr_mr416.json` | R0a | `mr_resolve.py --repo admin-portal-gateway --mr .../416 --target testing-1.12.0` | 0 |
| `scope_mr416.json` | R0 | `scope.py --repo admin-portal-gateway --base 2ea67eb5 --head origin/mr/416 --pack fintech.md` | 0 |
| `06_laya_summary_dg3review_20261126T154140.json` | R5 Mode B | `laya_gate.py review --diff-file diff_mr416.patch --max-rounds 3` | 0 |
| `06_laya_summary_dg3_20261126T154718.json` | R5 Mode A | `laya_gate.py run --stage dg3 --claims claims_dg3_mr416.json` | 0 (`PASS`) |

## 7. Không-finding đáng ghi (đã kiểm, OK)
- `B-SEC-01`: Quét 0-token regex secret/credential trên toàn bộ diff → `SEC_GREP_CLEAN`.
- `B-SEC-10`: Cả 4 route mới đều bật `authenticate: true, authorization: true` (`list.ts:10-11`, `detail.ts:13-14`, `recreate.ts:12-13`, `cancel.ts:12-13`).
- `B-SEC-11` / Actor spoofing (`CLAUDE.md:73-75`): `createdBy` (`recreate.ts:23`) và `cancelledBy` (`cancel.ts:23`) đều ghi đè **sau** `...ctx.params`, client không thể giả mạo actor qua request body.
- `F-SEC-05` (`auditLog`): `recreate` và `cancel` cấu hình `auditLog: { entityType: "RECONCILE_PERIOD", entityIdField: "params.periodCode" }`; đã đọc call-site `middlewares/audit.log.middleware.ts:23-24,50-53`, xác nhận `params.periodCode` được `_.get(ctx, field)` đọc đúng và đường lỗi fire-and-forget không nuốt sai luồng chính.
- `B-CON-13`: Không có trùng lặp action name hay HTTP path với bất kỳ route nào trên `testing-1.12.0` (`git grep` trả `NO_DUPLICATES`).
- `CLAUDE.md:120-122` (Ngoại lệ `auditLog`): `recreateReconcilePeriod` và `cancelReconcilePeriod` giữ dạng `IAction` là đúng ngoại lệ hiện tại vì `IForwardAccess` (`helpers/forwarder.helper.ts:38-45`) chưa hỗ trợ `auditLog`.
