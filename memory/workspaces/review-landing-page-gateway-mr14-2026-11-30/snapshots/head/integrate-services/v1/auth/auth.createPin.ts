import { Context } from "moleculer";
import IAction from "../../IAction";
import { RequestHelper, ResponseHelper, FunctionHelper } from "goopay-library/helpers";
import { STATE } from "goopay-library/defined/state-code";
import { RESPONSE_CODES, OTP_ACTION } from "../../../defined/app-setting";
import { SVC_ENV } from "../../../svc-env";

/** Dành cho tài khoản đã tồn tại trên UMS nhưng chưa có PIN - trường hợp
 * /auth/check trả về isExisted = true, isHavePassword = false (tài khoản được tạo
 * từ portal). Nếu không có luồng này khách hàng đó không đăng nhập được bằng cách nào. */
class AuthCreatePin implements IAction {
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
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
			if (!params.otp) {
				return ResponseHelper.resFailed(
					RESPONSE_CODES.VALIDATION.MISSING_PARAM_OTP,
					STATE.FAILED,
					langCode,
				);
			}
			if (!params.newPassword) {
				return ResponseHelper.resFailed(
					RESPONSE_CODES.VALIDATION.MISSING_PARAM_PASSWORD,
					STATE.FAILED,
					langCode,
				);
			}
			if (params.newPassword !== params.confirmPassword) {
				return ResponseHelper.resFailed(
					RESPONSE_CODES.VALIDATION.PIN_NOT_MATCH,
					STATE.FAILED,
					langCode,
				);
			}

			try {
				/** Chốt chặn chiếm tài khoản: action đặt PIN lần đầu ở auth-service ghi đè
				 * password theo số điện thoại mà không kiểm tra đã có PIN hay chưa. Nếu
				 * không chặn ở đây thì ai nhận được OTP cũng đặt lại PIN của tài khoản
				 * đang dùng rồi đăng nhập luôn. auth-service cũng đã có chốt riêng. */
				const authResult = await ctx.call<any, any>(
					`${SVC_ENV.get().AUTH_SERVICE}.getCustomerAuthByPhone`,
					{ phone: params.phone },
					{ meta: ctx.meta },
				);
				if (authResult.code !== RESPONSE_CODES.SUCCESS.CODE) {
					ctx.broker.logger.error(`AuthCreatePin| thất bại ở bước [tra cứu tài khoản]: ${JSON.stringify(authResult)}`);
					return authResult;
				}
				if (!authResult.data) {
					return ResponseHelper.resFailed(
						RESPONSE_CODES.VALIDATION.ACCOUNT_NOT_FOUND,
						STATE.FAILED,
						langCode,
					);
				}
				if (authResult.data.isHavePassword === true) {
					ctx.broker.logger.error(
						`AuthCreatePin| từ chối đặt PIN cho tài khoản đã có PIN | phone=${params.phone}`,
					);
					return ResponseHelper.resFailed(
						RESPONSE_CODES.VALIDATION.PIN_ALREADY_SET,
						STATE.FAILED,
						langCode,
					);
				}

				const verifyOtpResult = await ctx.call<any, any>(
					`${SVC_ENV.get().MOBILE_SERVICE}.verifyOtpSecReq`,
					{ phone: params.phone, otp: params.otp, action: OTP_ACTION.SIGNIN },
					{ meta: ctx.meta },
				);
				if (verifyOtpResult.code !== RESPONSE_CODES.SUCCESS.CODE) {
					ctx.broker.logger.error(`AuthCreatePin| thất bại ở bước [xác thực lại OTP]: ${JSON.stringify(verifyOtpResult)}`);
					return verifyOtpResult;
				}

				const createPinResult = await ctx.call<any, any>(
					`${SVC_ENV.get().AUTH_SERVICE}.createPasswordMobileCustomerFirstTime`,
					{ phone: params.phone, newPassword: params.newPassword },
					{ meta: ctx.meta },
				);
				if (
					createPinResult.code !== RESPONSE_CODES.SUCCESS.CODE ||
					createPinResult.data !== true
				) {
					ctx.broker.logger.error(`AuthCreatePin| thất bại ở bước [đặt PIN lần đầu]: ${JSON.stringify(createPinResult)}`);
					return createPinResult;
				}

				/** Đặt PIN xong thì đăng nhập luôn, giống AC10 của luồng đăng ký */
				const signinResult = await ctx.call<any, any>(
					`${SVC_ENV.get().AUTH_SERVICE}.signinForLandingPage`,
					{ phone: params.phone, password: params.newPassword },
					{ meta: ctx.meta },
				);
				if (signinResult.code !== RESPONSE_CODES.SUCCESS.CODE) {
					ctx.broker.logger.error(`AuthCreatePin| thất bại ở bước [tự động đăng nhập sau khi đặt PIN]: ${JSON.stringify(signinResult)}`);
					ctx.broker.logger.error(
						`AuthCreatePin| PIN ĐÃ ĐẶT XONG nhưng không cấp được token | phone=${params.phone}`,
					);
				}
				return signinResult;
			} catch (error) {
				ctx.broker.logger.error("AuthCreatePin| error: ", error);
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

export = AuthCreatePin;
