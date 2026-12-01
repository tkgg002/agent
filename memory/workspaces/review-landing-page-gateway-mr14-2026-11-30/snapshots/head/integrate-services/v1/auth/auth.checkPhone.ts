import { Context } from "moleculer";
import IAction from "../../IAction";
import { RequestHelper, ResponseHelper, FunctionHelper } from "goopay-library/helpers";
import { STATE } from "goopay-library/defined/state-code";
import { RESPONSE_CODES, RECAPTCHA } from "../../../defined/app-setting";
import { SVC_ENV } from "../../../svc-env";

class AuthCheckPhone implements IAction {
	// Public: đây là bước đầu tiên của luồng đăng nhập nên chưa có token
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
		recaptcha: { action: RECAPTCHA.ACTION.CHECK_PHONE },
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
				/** Landing page không kiểm tra device, nên chỉ cần tra UMS theo số điện thoại.
				 * Luồng app còn gọi thêm getByDeviceIdAndCustomerId/getLatestDeviceByCustomerId
				 * để tính isNewDevice - ở đây bỏ hẳn. */
				const result = await ctx.call<any, any>(
					`${SVC_ENV.get().AUTH_SERVICE}.getCustomerAuthByPhone`,
					{ phone: params.phone },
					{ meta: ctx.meta },
				);
				if (result.code !== RESPONSE_CODES.SUCCESS.CODE) {
					ctx.broker.logger.error(`AuthCheckPhone| thất bại ở bước [tra cứu tài khoản theo số điện thoại]: ${JSON.stringify(result)}`);
					return result;
				}

				const customerAuth = result.data;
				return ResponseHelper.resOK({
					isExisted: !!customerAuth,
					// false khi tài khoản được tạo từ portal nhưng chưa đặt PIN
					isHavePassword: customerAuth ? !!customerAuth.isHavePassword : false,
				});
			} catch (error) {
				ctx.broker.logger.error("AuthCheckPhone| error: ", error);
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

export = AuthCheckPhone;
