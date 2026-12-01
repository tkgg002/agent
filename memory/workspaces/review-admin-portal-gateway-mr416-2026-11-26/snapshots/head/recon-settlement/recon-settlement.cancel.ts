import { Context } from "moleculer";
import IAction from "../../IAction";
import { SVC_ENV } from "../../../svc-env";
import { ResponseHelper, RequestHelper } from "goopay-library/helpers";
import { SUCCESS } from "../defined/common-codes";
import { INTERNAL_CODES, STATE } from "goopay-library/defined/state-code";

// "Huỷ" (Quy tắc 7, GP2-5648): OPS huỷ kèm lý do bắt buộc, kỳ chuyển CANCELLED
// và giao dịch của kỳ được nhả khoá.
class CancelReconcilePeriod implements IAction {
	public readonly setting: object = {
		authenticate: true,
		authorization: true,
		auditLog: {
			entityType: "RECONCILE_PERIOD",
			entityIdField: "params.periodCode"
		}
	};
	public readonly handlerObj = {
		async handler(ctx: Context<any, { user?: { userName?: string; email?: string }; userAgent: string; url: string }>) {
			const langCode = RequestHelper.getLangCode(ctx);
			const user = ctx.meta?.user;
			const params = { ...ctx.params, cancelledBy: user?.email || user?.userName || "" };

			this.logger.info(`Calling ${SVC_ENV.get().AUTO_RECON_SERVICE}.cancelReconcilePeriod with context ${JSON.stringify(ctx.meta.url)}`);
			const response: any = await ctx.call(
				`${SVC_ENV.get().AUTO_RECON_SERVICE}.cancelReconcilePeriod`,
				params,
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

export = CancelReconcilePeriod;
