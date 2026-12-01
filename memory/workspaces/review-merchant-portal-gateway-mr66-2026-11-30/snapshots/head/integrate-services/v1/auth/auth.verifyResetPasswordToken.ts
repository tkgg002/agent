import { Context } from "moleculer";
import IAction from "../../IAction";
import {SVC_ENV} from "../../../svc-env";

class VerifyResetPasswordToken implements IAction {
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
		encrypted: true,
	};
	public readonly handlerObj = {
		handler(ctx: Context) {
			return ctx.call(
				`${SVC_ENV.get().MERCHANT_SERVICE}.verifyResetPasswordToken`,
				ctx.params,
				{ meta: ctx.meta }
			);
		},
	};
	public getAction(): any {
		return Object.assign(this.setting, this.handlerObj);
	}
}

export = VerifyResetPasswordToken;
