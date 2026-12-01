import { Context } from "moleculer";
import IAction from "../../IAction";
import { RequestHelper, ResponseHelper, FunctionHelper } from "goopay-library/helpers";
import { STATE } from "goopay-library/defined/state-code";
import { RESPONSE_CODES, OTP_ACTION, RECAPTCHA } from "../../../defined/app-setting";
import { SVC_ENV } from "../../../svc-env";

/** Dọn dẹp khi tạo ví thất bại: tài khoản đã tạo dở phải bị xoá để khách hàng
 * có thể đăng ký lại bằng chính số điện thoại đó. */
async function rollbackAccount(ctx: Context, customerId: string, authId: string) {
	await Promise.all([
		ctx.call(
			`${SVC_ENV.get().CUSTOMER_SERVICE}.deleteRecordCustomer`,
			{ _id: customerId },
			{ meta: ctx.meta },
		).catch(err => ctx.broker.logger.error("AuthRegister| rollback customer: ", err)),
		ctx.call(
			`${SVC_ENV.get().AUTH_SERVICE}.deleteRecordAuthForMobileApp`,
			{ _id: authId },
			{ meta: ctx.meta },
		).catch(err => ctx.broker.logger.error("AuthRegister| rollback userAuth: ", err)),
	]);
}

class AuthRegister implements IAction {
	public readonly setting: object = {
		authenticate: false,
		authorization: false,
		recaptcha: { action: RECAPTCHA.ACTION.REGISTER },
	};

	public readonly handlerObj = {
		async handler(ctx: Context) {
			const SCOPE = "AuthRegister";
			const langCode = RequestHelper.getLangCode(ctx);
			const params = RequestHelper.getParams(ctx);

			/** AC03/AC06/AC09 - validate đầu vào */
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
			if (!params.password) {
				return ResponseHelper.resFailed(
					RESPONSE_CODES.VALIDATION.MISSING_PARAM_PASSWORD,
					STATE.FAILED,
					langCode,
				);
			}
			if (params.password !== params.confirmPassword) {
				return ResponseHelper.resFailed(
					RESPONSE_CODES.VALIDATION.PIN_NOT_MATCH,
					STATE.FAILED,
					langCode,
				);
			}
			if (params.acceptTerms !== true) {
				return ResponseHelper.resFailed(
					RESPONSE_CODES.VALIDATION.TERMS_NOT_ACCEPTED,
					STATE.FAILED,
					langCode,
				);
			}

			try {
				/** AC07 - chỉ được tạo tài khoản sau khi số điện thoại đã xác thực OTP */
				const verifyOtpResult = await ctx.call<any, any>(
					`${SVC_ENV.get().MOBILE_SERVICE}.verifyOtpSecReq`,
					{ phone: params.phone, otp: params.otp, action: OTP_ACTION.SIGNIN },
					{ meta: ctx.meta },
				);
				if (verifyOtpResult.code !== RESPONSE_CODES.SUCCESS.CODE) {
					ctx.broker.logger.error(`${SCOPE}| thất bại ở bước [xác thực lại OTP]: ${JSON.stringify(verifyOtpResult)}`);
					return verifyOtpResult;
				}

				/** AC04 - số điện thoại chỉ map với một tài khoản UMS (BR01) */
				const existedResult = await ctx.call<any, any>(
					`${SVC_ENV.get().AUTH_SERVICE}.checkCustomerPhoneExisted`,
					{ phone: params.phone },
					{ meta: ctx.meta },
				);
				if (existedResult.code !== RESPONSE_CODES.SUCCESS.CODE) {
					ctx.broker.logger.error(`${SCOPE}| thất bại ở bước [kiểm tra số điện thoại đã tồn tại]: ${JSON.stringify(existedResult)}`);
					return existedResult;
				}
				if (existedResult.data === true) {
					return ResponseHelper.resFailed(
						RESPONSE_CODES.VALIDATION.EXISTED_PHONE,
						STATE.FAILED,
						langCode,
					);
				}

				/** AC08 - tạo customer trên UMS, sinh userId duy nhất.
				 * Luồng app còn nâng cấp customer ẩn danh theo deviceId - web không có device. */
				const createCustomerResult = await ctx.call<any, any>(
					`${SVC_ENV.get().CUSTOMER_SERVICE}.createCustomer`,
					{
						fullName: params.fullName,
						phone: params.phone,
						email: params.email,
						refPhone: params.refPhone || "",
					},
					{ meta: ctx.meta },
				);
				if (
					createCustomerResult.code !== RESPONSE_CODES.SUCCESS.CODE ||
					!createCustomerResult.data?._id
				) {
					ctx.broker.logger.error(`${SCOPE}| thất bại ở bước [tạo customer]: ${JSON.stringify(createCustomerResult)}`);
					return createCustomerResult;
				}
				const customerId = createCustomerResult.data._id.toString();

				/** AC09 - đặt PIN. PIN được kiểm theo passwordPolicy của app MOBILE-APP
				 * và băm bằng chính hàm của UMS, nên dùng lại được khi đăng nhập trên app. */
				const createAuthResult = await ctx.call<any, any>(
					`${SVC_ENV.get().AUTH_SERVICE}.createUserAuthForMobileApp`,
					{
						customerId,
						fullName: params.fullName,
						phone: params.phone,
						password: params.password,
						isActive: true,
					},
					{ meta: ctx.meta },
				);
				if (createAuthResult.code !== RESPONSE_CODES.SUCCESS.CODE) {
					ctx.broker.logger.error(`${SCOPE}| thất bại ở bước [tạo user-auth và đặt PIN]: ${JSON.stringify(createAuthResult)}`);
					await ctx.call(
						`${SVC_ENV.get().CUSTOMER_SERVICE}.deleteRecordCustomer`,
						{ _id: customerId },
						{ meta: ctx.meta },
					).catch(err =>
						ctx.broker.logger.error("AuthRegister| rollback customer: ", err),
					);
					return createAuthResult;
				}
				const authId = createAuthResult.data._id.toString();

				/** Tạo ví giống hệt luồng app để tài khoản tạo từ web dùng được ngay trên app */
				const createWalletResult = await ctx.call<any, any>(
					`${SVC_ENV.get().CORE_TRANS_PROXY_SERVICE}.createWallet`,
					{
						profileId: customerId,
						typeRef: "CUSTOMER",
						walletType: 1,
						walletCode: params.phone,
						createdBy: "CUSTOMER",
					},
					{ meta: ctx.meta },
				);
				if (createWalletResult.code !== RESPONSE_CODES.SUCCESS.CODE) {
					ctx.broker.logger.error(`${SCOPE}| thất bại ở bước [tạo ví]: ${JSON.stringify(createWalletResult)}`);
					ctx.broker.logger.warn(
						`${SCOPE}| rollback customer=${customerId} userAuth=${authId} vì tạo ví thất bại`,
					);
					await rollbackAccount(ctx, customerId, authId);
					return createWalletResult;
				}

				/** AC10 - tự động đăng nhập, khách hàng không phải nhập lại SĐT/PIN */
				const signinResult = await ctx.call<any, any>(
					`${SVC_ENV.get().AUTH_SERVICE}.signinForLandingPage`,
					{ phone: params.phone, password: params.password },
					{ meta: ctx.meta },
				);
				if (signinResult.code !== RESPONSE_CODES.SUCCESS.CODE) {
					ctx.broker.logger.error(`${SCOPE}| thất bại ở bước [tự động đăng nhập sau đăng ký]: ${JSON.stringify(signinResult)}`);
					/** Tài khoản đã tạo xong rồi: ghi rõ để người vận hành biết đây là tài khoản
					 * tồn tại thật nhưng client lại nhận về lỗi, đăng ký lại sẽ báo trùng số. */
					ctx.broker.logger.error(
						`${SCOPE}| TÀI KHOẢN ĐÃ TẠO nhưng không cấp được token`
						+ ` | phone=${params.phone} customerId=${customerId} authId=${authId}`
						+ ` | khách hàng cần đăng nhập bằng PIN vừa đặt`,
					);
				}

				ctx.call(
					`${SVC_ENV.get().CUSTOMER_SERVICE}.synchronizeUserModelState`,
					{ customerId },
					{ meta: ctx.meta },
				).catch(err =>
					ctx.broker.logger.error("AuthRegister| synchronizeUserModelState: ", err),
				);
				ctx.call(
					`${SVC_ENV.get().NOTIFICATION_SERVICE || "notification-service"}.sendAuthRegisterSuccessfullySms`,
					{ phone: params.phone },
					{ meta: ctx.meta },
				).catch(err =>
					ctx.broker.logger.error("AuthRegister| sendRegisterSms: ", err),
				);

				return signinResult;
			} catch (error) {
				ctx.broker.logger.error("AuthRegister| error: ", error);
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

export = AuthRegister;
