import { Context } from "moleculer";
import IAction from "../../IAction";
import { SVC_ENV } from "../../../svc-env";
import { ResponseHelper, RequestHelper } from "goopay-library/helpers";
import { SUCCESS } from "../defined/common-codes";
import { INTERNAL_CODES, STATE } from "goopay-library/defined/state-code";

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

			const { code, data, message } = response;

			if (code !== SUCCESS.CODE) {
				return ResponseHelper.resFailed(INTERNAL_CODES.FAILED, STATE.FAILED, langCode, {
					errorCode: data?.errorCode || "",
					errorMessage: message || data?.errorMessage || data?.message || ""
				});
			}

			return ResponseHelper.resOK(data);
		}
	};
	public getAction(): any {
		return Object.assign(this.setting, this.handlerObj);
	}
}

export = ListReconcilePeriods;
