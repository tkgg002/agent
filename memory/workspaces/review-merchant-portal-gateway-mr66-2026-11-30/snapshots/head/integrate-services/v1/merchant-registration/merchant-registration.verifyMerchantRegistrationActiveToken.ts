import { Context } from "moleculer";
import IAction from "../../IAction";
import { RECAPTCHA } from "../../../defined/app-setting";
import {SVC_ENV} from "../../../svc-env";

class VerifyMerchantRegistrationActiveToken implements IAction {
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
		recaptcha: { action: RECAPTCHA.ACTION.VERIFY_ACTIVE_TOKEN },
	};
	public readonly handlerObj = {
		handler(ctx: Context) {
			return ctx.call(
				`${SVC_ENV.get().MERCHANT_SERVICE}.verifyMerchantRegistrationActiveToken`,
				ctx.params,
				{ meta: ctx.meta }
			);
		},
	};
	public getAction(): any {
		return Object.assign(this.setting, this.handlerObj);
	}
}

export = VerifyMerchantRegistrationActiveToken;
