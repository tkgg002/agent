import {RequestHelper, ResponseHelper} from "goopay-library/helpers";
import {Context} from "moleculer";
import {redis} from "../../../caching";
import {IResponseService} from "../../../data-transfer/IResponseService";
import {RESPONSE_CODES, RECAPTCHA} from "../../../defined/app-setting";
import {SVC_ENV} from "../../../svc-env";
import IAction from "../../IAction";

class Signin implements IAction {
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
		encrypted: true,
		recaptcha: { action: RECAPTCHA.ACTION.LOGIN },
	};
	public readonly handlerObj = {
		async handler(ctx: Context<any>) {
			const langCode = RequestHelper.getLangCode(ctx);
			const userName = ctx.params.userName;
			const lockKey = `signin_merchant:${userName}`;

			try {
				const lockAcquired = await redis.setLock(lockKey, 10);
				if (!lockAcquired) {
					await new Promise(resolve => setTimeout(resolve, 500));
					return ResponseHelper.resFailed(RESPONSE_CODES.FAILED, RESPONSE_CODES.STATE.FAILED, langCode);
				}

				try {
					const resultSignResp: IResponseService = await ctx.call(
						`${SVC_ENV.get().AUTH_SERVICE}.signin`,
						ctx.params,
						{meta: ctx.meta}
					);

					if (resultSignResp.code !== RESPONSE_CODES.SUCCESS.CODE) {
						return resultSignResp;
					}

					const locked = await redis.get(`lock-signin-merchant-portal-${userName}`);
					if (locked) {
						return ResponseHelper.resFailed(RESPONSE_CODES.VALIDATION.MERCHANT_LOCK_SIGNIN, RESPONSE_CODES.STATE.FAILED, langCode);
					}

					if (resultSignResp.code === 1) {
						ctx.call(
							`${SVC_ENV.get().MERCHANT_SERVICE}.sendNoticeWhenMerchantFirstLogin`,
							{merchantEmail: resultSignResp?.data?.profile?.email},
							{
								meta: ctx.meta,
								timeout: 0
							}
						).catch(error => {
							console.error("Error sending first login notice:", error);
						});
					}

					return resultSignResp;

				} finally {
					await redis.releaseLock(lockKey);
				}

			} catch (error) {
				console.error("Error in signin handler:", error);
				return ResponseHelper.resFailed(RESPONSE_CODES.FAILED, RESPONSE_CODES.STATE.FAILED, langCode);
			}
		}
	};

	public getAction(): any {
		return Object.assign(this.setting, this.handlerObj);
	}
}

export = Signin;
