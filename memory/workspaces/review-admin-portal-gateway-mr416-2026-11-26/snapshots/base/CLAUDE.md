# admin-portal-gateway

REST + socket.io gateway for the ops / admin portal. Every `/api` call lands on the Moleculer
service `v1.admin-portal` (`integrate-services/v1/start.ts`), whose routes are registered with
`RestRoute(method, path, name, setting)` (`mixins/rest-route.mixin.ts`). The v1 hooks run on every
action (`"*"`): request security → authenticate → authorization → request language → validation;
after: mapping → response language.

## Rule: a route that only forwards is a `Forward`, not a class

Most v1 routes do one thing: call one downstream action with `ctx.params` and `{ meta: ctx.meta }`
and return its answer. Those are written with `helpers/forwarder.helper.ts`, not as a new class file.

| The route… | Write it as |
|---|---|
| calls one downstream action with the request as it is and returns the answer as it is | a `Forward` row |
| calls one action but answers early on a bad request (missing param), changes the params (pick fields, add the logged-in user) or the answer (map an error code, unwrap `data`) | a subclass of `BaseForwarder` in `<folder>/forwarders.ts` that overrides `checkRequest`, `rewriteParams` and / or `shapeResult` |
| calls two or more actions, branches, loops, or does anything else | a normal action class (the existing `IAction` style) |

DON'T write a new `IAction` class whose handler is only `return ctx.call(..., ctx.params, { meta: ctx.meta })`.

### A plain forward

```ts
import { Forward, HttpMethod } from "../../../helpers/forwarder.helper";

new Forward(
	{ method: HttpMethod.Post, path: "/article", name: "createArticle" },   // api
	{ service: "ARTICLE_SERVICE", action: "createArticle" },               // target
	{ authenticate: true, authorization: true },                           // access
);
```

- `api.method` + `api.path` is the **permission key** `<AUTH_SERVICE>.authorize` checks and the URL the
  portal calls. Copy it exactly; never rename a path to make it look tidy.
- `api.name` is the v1 action name. Socket events call actions by this name (`socket-io/event.ts`),
  so an existing name never changes.
- `target.service` is an env key from `svc-env.ts` ending in `_SERVICE`; a typo fails `tsc`.
  The service name is read on every call (Vault fills `SVC_ENV` after the modules load). A downstream
  with no env key (`app-permission-service`) takes `serviceName: "<name>"` instead.
- `target.timeout` (ms) and `target.meta` (fields added over the request meta, e.g.
  `{ business: "merchantRefund" }`) change how the call is made; without them it is
  `ctx.call(action, params, { meta: ctx.meta })`.
- `access` carries the flags the hooks read: `authenticate`, `authorization`, and when needed
  `visibility`, `langFields`, `selectFields` (the only `data` fields the mapping hook returns: it
  keeps downstream secrets out of the portal answer). Moving a handler, copy **every** key of its old
  `setting`; a key the row does not carry is silently dropped. A route is public only with an explicit `authenticate: false`; say why in
  a comment.

### A forward with a step changed

```ts
class RetryRefundRequest extends BaseForwarder {
	protected shapeResult(resp: { error?: string }, ctx: Context<object>) {
		if (resp.error) {
			return ResponseHelper.resFailed(MERCHANT_CREATE_REFUND_RESPONSE[resp.error] ?? RESPONSE_CODES.FAILED, STATE.FAILED, RequestHelper.getLangCode(ctx.broker));
		}
		return ResponseHelper.resOK(resp);
	}
}
```

- A downstream that answers `{ code, data, message }` (`SUCCESS.CODE` = ok, anything else = failed with
  its message) is a `CodeEnvelopeForwarder` (`integrate-services/v1/code-envelope.forwarder.ts`), not a
  copied `shapeResult`. Override `successData(data)` to change what an ok answer carries
  (`toMongoosePaging(data)`) or `failureMessage(response)` to pick another message.
- Override `checkRequest(ctx)`, `rewriteParams(ctx)` and / or `shapeResult(response, ctx)` only. Never
  override `forwardRequest`: it is the fixed procedure (check request → rewrite params → call target →
  shape result). `checkRequest` returns the answer to send without calling, or `undefined` to go on.
- In a step, `this.broker` of the old handler is `ctx.broker` and `this.logger` is `ctx.service.logger`.
- A subclass that overrides nothing is a `Forward` row. Don't override a step only to log the call:
  `forwardRequest` already logs it.
- A field that names the acting user (`createdBy`, `approver`, `decidedBy`, `updatedBy`) is set from
  `ctx.meta.user` **after** the request params, so the request body cannot replace it:
  `return { ...ctx.params, approver: ctx.meta.user.email };`
- `forwardRequest` logs one info line before the call:
  `[forwarder] forward API <METHOD> <path> to <service>.<action>, param = { <keys> }` — the keys of the
  params actually sent (after `rewriteParams`), never their values.
- A failed downstream call throws, as before; `onErrorBase` answers it. Don't catch it in a step
  unless the route maps that error to a response.

### Registration

- Each `integrate-services/v1/<folder>/` keeps its routes in `routes.ts`: an array of forwarders
  (`Forward` rows and `BaseForwarder` subclasses). The subclasses of a folder live in
  its `forwarders.ts`. `start.ts` registers them with
  `mixins: withForwarders([...all folders], [...the RestRoute action classes])`.
- `withForwarders` throws at start-up on a repeated action name or method + path: among the forwarders,
  and between a forwarder and an action class (Moleculer keeps one action per name, silently). Pass
  every folder's forwarders in that **one** call so the check covers the whole service.
- One route = one row. Keep rows sorted as the portal menu is, and put shared `access` objects in a
  constant (`AUTH_AND_AUTHZ`) instead of copying them.

### Tests

`test/forwarder.helper.test.ts` covers the helper. Each `<folder>/forwarders.ts` has
`test/forwarders.<folder>.test.ts`; a new subclass adds a test there for every step it overrides.
Tests are TypeScript, type-checked by `ts-node`: a file calls `suite("<name>")` from
`test/_support/suite.ts` and builds its fake context with `test/_support/fake-ctx.ts`. Use
`import * as assert from "assert"` (this repo has `@types/node` 13, no `node:` modules).
`npm test` runs every `test/*.test.ts`; one file runs alone with `npx ts-node test/<file>.test.ts`.
Before pushing to a release branch, run the image build
(`NODE_ENV=production npm install` + `npm run build`), not only a local `tsc`.

## Migration status

This branch (testing-1.12.0) got the migration done on `main` (`feature/base-forwarder`) by porting it:
a route moved only when it is registered the same way here and its handler file is byte-identical to
the one replaced on `main`.

- **Moved (port)**: the routes registered the same way here and whose handler file is byte-identical to
  the one replaced on `main`.
- **Phase 1c (this branch)**: 73 more single-call routes, incl. the ones only on this branch, calls with a
  `timeout` or an added meta field (`target.timeout` / `target.meta`) and calls to
  `app-permission-service` by name (`target.serviceName`).
- **Now**: 509 rows (429 `Forward`, 80 `BaseForwarder` subclasses in `<folder>/forwarders.ts`), 123
  routes still action classes. Each step was checked by running every v1 action before and after on 8
  cases (request with / without params × downstream ok / error answer / throws / null): same call
  target, params, options, meta, answer and error for all 643 actions. Log lines are not compared.
- **Still classes**: a `try` / `catch` or `.catch` around the call, two or more calls, a computed
  target, a handler that changes `ctx.meta` itself (`ctx.meta.business = ...`), `auditLog`, names
  registered twice, handlers imported by other code.
- **Phase 2 (planned)**: load the `Forward` rows from a database, so a plain forward can be added
  without a deploy. Only plain forwards move there; subclasses and action classes stay in code.
  Before it starts, settle: who may write a row and how the change is approved and logged
  (a row can expose a downstream action to the portal), the default being `authenticate: true,
  authorization: true`, how the gateway picks up a change (Moleculer actions are registered at
  start-up), and that code rows win over database rows on a name or method + path clash.
