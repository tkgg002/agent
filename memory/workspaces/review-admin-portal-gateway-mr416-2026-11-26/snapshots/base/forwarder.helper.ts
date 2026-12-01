import { CallingOptions, Context } from "moleculer";
import { RestRoute } from "../mixins/rest-route.mixin";
import { SVC_ENV } from "../svc-env";

/** An env key that names a downstream Moleculer service (`ARTICLE_SERVICE`, `PAYMENT_BILL_SERVICE`). */
export type ServiceKey = Extract<keyof ReturnType<typeof SVC_ENV.get>, `${string}_SERVICE`>;

export enum HttpMethod {
	Get = "GET",
	Post = "POST",
	Put = "PUT",
	Delete = "DELETE",
	Patch = "PATCH",
}

/** How the portal calls the route. `method` + `path` is also the permission key `<AUTH_SERVICE>.authorize` checks. */
export interface IForwardApi {
	method: HttpMethod;
	path: string;
	/** v1 action name: socket events call actions by it, so it must stay as it is. */
	name: string;
}

/** The downstream action the route forwards to, and how it is called. */
export type IForwardTarget = {
	action: string;
	/** Fields added over the request meta for this call (`{ business: "merchantRefund" }`). */
	meta?: Record<string, string>;
	/** Call timeout in ms; without it the broker default applies. */
	timeout?: number;
} & (
	| { service: ServiceKey }
	/** A downstream with no env key in `svc-env.ts`: its fixed service name (`app-permission-service`). */
	| { serviceName: string }
);

/** The action flags the v1 hooks read (authenticate, authorization, request / response language). */
export interface IForwardAccess {
	authenticate: boolean;
	authorization: boolean;
	visibility?: "published" | "public" | "protected" | "private";
	langFields?: string[];
	/** The only fields of `data` the mapping hook returns to the portal (the rest is dropped). */
	selectFields?: string[];
}

/**
 * A v1 route that forwards the request to one downstream action.
 * `forwardRequest` is the fixed procedure: check the request -> rewrite params -> call the target -> shape the result.
 * A subclass overrides a step (`checkRequest`, `rewriteParams`, `shapeResult`), never the procedure.
 * Errors are not turned into a Result here: a failed call throws, as the class handlers do today,
 * so `onErrorBase` keeps answering for it.
 */
export abstract class BaseForwarder {
	constructor(
		readonly api: IForwardApi,
		readonly target: IForwardTarget,
		readonly access: IForwardAccess,
	) {}

	async forwardRequest(ctx: Context<object>): Promise<unknown> {
		const rejection = this.checkRequest(ctx);
		if (rejection !== undefined) {
			return rejection;
		}
		const params = this.rewriteParams(ctx);
		const action = this.targetAction();
		// keys only: param values can hold personal data
		ctx.service.logger.info(`[forwarder] forward API ${this.api.method} ${this.api.path} to ${action}, param = { ${Object.keys(params).join(", ")} }`);
		const response = await ctx.call(action, params, this.callOptions(ctx));
		return this.shapeResult(response, ctx);
	}

	/** Read on every call, not at import: the Vault overwrite fills SVC_ENV after the modules load. */
	targetAction(): string {
		const service = "serviceName" in this.target ? this.target.serviceName : SVC_ENV.get()[this.target.service];
		return `${service}.${this.target.action}`;
	}

	/** The request meta as it is, unless the target adds meta fields or a timeout. */
	private callOptions(ctx: Context<object>): CallingOptions {
		const options: CallingOptions = { meta: ctx.meta };
		if (this.target.meta) {
			options.meta = { ...ctx.meta as object, ...this.target.meta };
		}
		if (this.target.timeout !== undefined) {
			options.timeout = this.target.timeout;
		}
		return options;
	}

	/** The RestRoute mixin for this route. A new settings object each time: RestRoute writes `rest` into it. */
	toRoute() {
		const setting = {
			...this.access,
			handler: (ctx: Context<object>) => this.forwardRequest(ctx),
		};
		return RestRoute(this.api.method, this.api.path, this.api.name, setting);
	}

	/** The answer to send without calling the target (a missing param), or `undefined` to go on. */
	protected checkRequest(_ctx: Context<object>): unknown {
		return undefined;
	}

	protected rewriteParams(ctx: Context<object>): object {
		return ctx.params;
	}

	protected shapeResult(response: unknown, _ctx: Context<object>): unknown {
		return response;
	}
}

/** A route that forwards the request unchanged and returns the downstream answer as it is. */
export class Forward extends BaseForwarder {}

/**
 * The RestRoute mixins of a list of forwarders. Moleculer merges mixins silently, so a repeated
 * action name or method + path would replace another route: refuse it at start-up instead.
 */
export function toRoutes(forwarders: BaseForwarder[]) {
	const names = new Set<string>();
	const endpoints = new Set<string>();
	for (const forwarder of forwarders) {
		const { name, method, path } = forwarder.api;
		const endpoint = `${method} ${path}`;
		if (names.has(name)) {
			throw new Error(`Forward route: action name "${name}" is defined twice`);
		}
		if (endpoints.has(endpoint)) {
			throw new Error(`Forward route: "${endpoint}" is defined twice`);
		}
		names.add(name);
		endpoints.add(endpoint);
	}
	return forwarders.map(forwarder => forwarder.toRoute());
}

interface IActionMixin {
	actions?: Record<string, { rest?: { method?: string; path?: string } }>;
}

/**
 * The mixins of a service: the forwarder routes first, then the other mixins (`RestRoute` action
 * classes). Moleculer keeps one action per name and the first mixin wins, so a forwarder that reuses
 * the name or method + path of another mixin would replace it silently: refuse it at start-up.
 */
export function withForwarders<T extends IActionMixin>(forwarders: BaseForwarder[], others: T[]) {
	const names = new Set<string>();
	const endpoints = new Set<string>();
	for (const mixin of others) {
		for (const [name, action] of Object.entries(mixin.actions ?? {})) {
			names.add(name);
			if (action.rest) {
				endpoints.add(`${action.rest.method} ${action.rest.path}`);
			}
		}
	}
	for (const { name, method, path } of forwarders.map(forwarder => forwarder.api)) {
		if (names.has(name)) {
			throw new Error(`Forward route: action name "${name}" is also registered by another mixin`);
		}
		if (endpoints.has(`${method} ${path}`)) {
			throw new Error(`Forward route: "${method} ${path}" is also registered by another mixin`);
		}
	}
	return [...toRoutes(forwarders), ...others];
}
