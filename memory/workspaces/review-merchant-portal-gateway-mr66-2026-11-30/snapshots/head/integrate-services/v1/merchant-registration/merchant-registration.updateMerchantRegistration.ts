import { Context } from "moleculer";
import IAction from "../../IAction";
import { RECAPTCHA } from "../../../defined/app-setting";
import { WEB_CHANNEL } from "../../../constants/registration-channel";
import {SVC_ENV} from "../../../svc-env";

class UpdateMerchantRegistration implements IAction {
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
		recaptcha: { action: RECAPTCHA.ACTION.UPDATE_REGISTRATION },
	};
	public readonly handlerObj = {
		handler(ctx: Context) {
			const params: any = ctx.params;
			params.registrationChannel = WEB_CHANNEL;
			return ctx.call(
				`${SVC_ENV.get().MERCHANT_SERVICE}.updateMerchantRegistration`,
				params,
				{ meta: ctx.meta }
			);
		},
	};
	public getAction(): any {
		return Object.assign(this.setting, this.handlerObj);
	}
}

export = UpdateMerchantRegistration;
