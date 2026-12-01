import { Context } from "moleculer";
import IAction from "../../IAction";
import { RECAPTCHA } from "../../../defined/app-setting";
import {SVC_ENV} from "../../../svc-env";

class ActiveMerchantRegistration implements IAction {
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
		recaptcha: { action: RECAPTCHA.ACTION.ACTIVATE_REGISTRATION },
	};
	public readonly handlerObj = {
		handler(ctx: Context) {
			return ctx.call(
				`${SVC_ENV.get().MERCHANT_SERVICE}.activeMerchantRegistration`,
				ctx.params,
				{ meta: ctx.meta }
			);
		},
	};
	public getAction(): any {
		return Object.assign(this.setting, this.handlerObj);
	}
}

export = ActiveMerchantRegistration;
