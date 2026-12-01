import { Context } from "moleculer";
import IAction from "../../IAction";
import { RECAPTCHA } from "../../../defined/app-setting";
import {SVC_ENV} from "../../../svc-env";

class ForgotPassword implements IAction {
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
		recaptcha: { action: RECAPTCHA.ACTION.FORGOT_PASSWORD },
	};
	public readonly handlerObj = {
		handler(ctx: Context) {
			const params: any = ctx.params;
			params.link = `${SVC_ENV.get().ORIGIN}/user/reset-password`;
			return ctx.call(
				`${SVC_ENV.get().MERCHANT_SERVICE}.forgotPassword`,
				params,
				{ meta: ctx.meta }
			);
		},
	};
	public getAction(): any {
		return Object.assign(this.setting, this.handlerObj);
	}
}

export = ForgotPassword;
