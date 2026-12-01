import { Context } from "moleculer";
import IAction from "../../IAction";
import { RequestHelper, ResponseHelper, FunctionHelper } from "goopay-library/helpers";
import { STATE } from "goopay-library/defined/state-code";
import { RESPONSE_CODES, RECAPTCHA } from "../../../defined/app-setting";
import { SVC_ENV } from "../../../svc-env";

class AuthSignin implements IAction {
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
		recaptcha: { action: RECAPTCHA.ACTION.LOGIN },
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
			if (!params.password) {
				return ResponseHelper.resFailed(
					RESPONSE_CODES.VALIDATION.MISSING_PARAM_PASSWORD,
					STATE.FAILED,
					langCode,
				);
			}

			try {
				/** Gọi thẳng auth-service chứ không qua mobile-service.signin:
				 * bản của app bắt buộc deviceId và fail ngay khi khách hàng chưa có
				 * bản ghi device nào - điều luôn đúng với người dùng web. */
				const result = await ctx.call<any, any>(
					`${SVC_ENV.get().AUTH_SERVICE}.signinForLandingPage`,
					{ phone: params.phone, password: params.password },
					{ meta: ctx.meta },
				);
				if (result.code !== RESPONSE_CODES.SUCCESS.CODE) {
					ctx.broker.logger.error(`AuthSignin| thất bại ở bước [đăng nhập bằng PIN]: ${JSON.stringify(result)}`);
					return result;
				}

				/** Đồng bộ lifecycle/state của khách hàng như luồng app */
				ctx.call(
					`${SVC_ENV.get().CUSTOMER_SERVICE}.synchronizeUserModelState`,
					{ phone: params.phone },
					{ meta: ctx.meta },
				).catch(err =>
					ctx.broker.logger.error("AuthSignin| synchronizeUserModelState: ", err),
				);

				return result;
			} catch (error) {
				ctx.broker.logger.error("AuthSignin| error: ", error);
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

export = AuthSignin;
