import { Context } from "moleculer";
import IAction from "../../IAction";
import { SVC_ENV } from "../../../svc-env";
import { ResponseHelper, RequestHelper } from "goopay-library/helpers";
import { SUCCESS } from "../defined/common-codes";
import { INTERNAL_CODES, STATE } from "goopay-library/defined/state-code";

// Danh sách giao dịch của kỳ phân trang keyset: `txnSize` (mặc định 20, tối đa
// 100) và `txnAfterCode` (truyền lại `txnNextCursor` của trang trước). Rỗng
// `txnNextCursor` nghĩa là đã hết.
class GetReconcilePeriodDetail implements IAction {
	public readonly setting: object = {
		authenticate: true,
		authorization: true
	};
	public readonly handlerObj = {
		async handler(ctx: Context<any, { userAgent: string; url: string }>) {
			const langCode = RequestHelper.getLangCode(ctx);

			this.logger.info(`Calling ${SVC_ENV.get().AUTO_RECON_SERVICE}.getReconcilePeriodDetail with context ${JSON.stringify(ctx.meta.url)}`);
			const response: any = await ctx.call(
				`${SVC_ENV.get().AUTO_RECON_SERVICE}.getReconcilePeriodDetail`,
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

export = GetReconcilePeriodDetail;
