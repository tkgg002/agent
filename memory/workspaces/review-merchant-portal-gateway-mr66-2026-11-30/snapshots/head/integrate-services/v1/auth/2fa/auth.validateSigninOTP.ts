import { Context } from "moleculer";
import { SVC_ENV } from "../../../../svc-env";
import IAction from "../../../IAction";

export class ValidateSigninOTP implements IAction {
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
		encrypted: true,
	};
	public readonly handlerObj = {
		handler(ctx: Context) {
			return ctx.call(
				`${SVC_ENV.get().AUTH_SERVICE}.validateSigninOTP`,
				ctx.params,
				{ meta: ctx.meta }
			);
		},
	};
	public getAction(): any {
		return Object.assign(this.setting, this.handlerObj);
	}
}
