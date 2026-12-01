import { Context } from "moleculer";
import IAction from "../../IAction";
import { RequestHelper, ResponseHelper, FunctionHelper } from "goopay-library/helpers";
import { STATE } from "goopay-library/defined/state-code";
import { RESPONSE_CODES, OTP_ACTION, RECAPTCHA } from "../../../defined/app-setting";
import { SVC_ENV } from "../../../svc-env";

class AuthSendOtp implements IAction {
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
		recaptcha: { action: RECAPTCHA.ACTION.SEND_OTP },
	};

	public readonly handlerObj = {
		async handler(ctx: Context) {
			const langCode = RequestHelper.getLangCode(ctx);
			const params = RequestHelper.getParams(ctx);

			if (!params || !params.phone) {
				return ResponseHelper.resFailed(
					RESPONSE_CODES.VALIDATION.MISSING_PARAM_PHONE,
					STATE.FAILED,
					langCode,
				);
			}
			if (!FunctionHelper.validPhoneNumber(params.phone)) {
				return ResponseHelper.resFailed(
					RESPONSE_CODES.VALIDATION.PHONE_INVALID_FORMAT,
					STATE.FAILED,
					langCode,
				);
			}

			try {
				/** Dùng chung action OTP với app nên thừa hưởng nguyên rule gửi lại,
				 * thời gian hiệu lực và số lần thử của UMS (collection otp-rules). */
				const result = await ctx.call<any, any>(
					`${SVC_ENV.get().MOBILE_SERVICE}.genOtp`,
					{ phone: params.phone, action: OTP_ACTION.SIGNIN },
					{ meta: ctx.meta },
				);
				if (result.code !== RESPONSE_CODES.SUCCESS.CODE) {
					ctx.broker.logger.error(`AuthSendOtp| thất bại ở bước [gửi OTP]: ${JSON.stringify(result)}`);
				}
				return result;
			} catch (error) {
				ctx.broker.logger.error("AuthSendOtp| error: ", error);
				ctx.meta["error"] = error;
				return ResponseHelper.resFailed(
					RESPONSE_CODES.FAILED,
					STATE.FAILED,
					langCode,
				);
			}
		},
	};

	public getAction(): any {
		return Object.assign(this.setting, this.handlerObj);
	}
}

export = AuthSendOtp;
