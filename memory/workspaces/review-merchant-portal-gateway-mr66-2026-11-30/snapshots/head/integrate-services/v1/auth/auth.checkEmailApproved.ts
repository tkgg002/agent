import { Context } from "moleculer";
import IAction from "../../IAction";
import {SVC_ENV} from "../../../svc-env";

interface ParamsRequest {
  email: string;
}

class CheckEmailApproved implements IAction {
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
	};
	public readonly handlerObj = {
		handler(ctx: Context<ParamsRequest, any>) {
			const params: ParamsRequest = ctx.params;
			return ctx.call(
				`${SVC_ENV.get().MERCHANT_SERVICE}.checkMerchantApprovedByEmail`,
				params,
				{ meta: ctx.meta }
			);
		},
	};
	public getAction(): any {
		return Object.assign(this.setting, this.handlerObj);
	}
}

export = CheckEmailApproved;
