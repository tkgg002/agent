/* eslint-disable max-len */
"use strict";
import { Service, ServiceBroker } from "moleculer";
import {
	authenticateMiddleware, authorizationMiddleware,
	decryptRequestMiddleware,
	encryptResponseMiddleware,
	processMappingMiddleware,
	processRequestLanguageMiddleware,
	processResponseLanguageMiddleware,
	validationParameterMiddleware,
	requestSecureMiddleware,
	recaptchaMiddleware,
} from "../../middlewares";
import { RestRoute } from "../../mixins/rest-route.mixin";

import {
	ActionGetListCancelTicket,
	ActionFindOneCancelTicket

} from "./booking-ticket";

import {
	ActionAuthGenOtp, ActionChangePassword,
	ActionCheckEmailApproved,
	ActionForgotPassword,
	ActionGetPasswordPolicy,
	ActionResetPassword,
	ActionSignin,
	ActionSignout,
	ActionVerifyResetPasswordToken
} from "./auth";
import { GenerateTOTPRegistData, GetUser2FAConfig, SetInActive2FAwithTOTP, SetIsActive2FAwithEmail, ValidateSigninOTP, VerifyTOTPRegistData } from "./auth/2fa";
import {
	ActionGetBankListConfig, ActionGetListBusinessLineConfigs, ActionGetListSystemConfigByKeyType, ActionGetListSystemConfigs, ActionGetListValidationFormConfig, ActionGetMerchantConfigs, ActionGetMerchantDisbursementConfig
} from "./config";
import { ActionGetInstallmentDetail } from "./installment";
import {
	ActionCreatePayoutBank,
	ActionDeletePayoutBank,
	ActionGetConfigPaymentReconcileEmail,
	ActionGetConfigPaymentReconcileSFTP,
	ActionGetCurrentMerchant,
	ActionGetCurrentMerchantPaymentGw,
	ActionGetListMerchantImages,
	ActionGetListSubMerchantByCurrentMerchant,
	ActionGetPayoutConfig,
	ActionMerchantGetMerchantAfterSignin,
	ActionMerchantPayoutRequestGetConfigMinMax,
	ActionPayoutRequestCalcFee,
	ActionPayoutRequestCreate,
	ActionPayoutRequestDetail,
	ActionPayoutRequestGetList,
	ActionRequestApproveMerchantPaymentGw,
	ActionSaveDraftMerchantPaymentGw,
	ActionUpdateCurrentMerchant,
	ActionUpdateIPNForMerchantGw,
	ActionUpdateMerchantImages,
	ActionUpdatePaymentMethodForMerchantGw,
	ActionUpdatePayoutConfig,
	ActionUpdateVisibleAvatarForMerchantPortal,
	ActionUpsertConfigPaymentReconcileSFTP,
	ActionGetDetailMerchant
} from "./merchant";
import { ActionGetMerchantBalance, ActionGetMerchantBalanceHis, ActionGetMerchantWallet } from "./merchant-balance";
import {
	ActionMerchantGetLinkedWalletInfo,
	ActionMerchantLinkWalletCheckWallet,
	ActionMerchantLinkWalletCreateLinkWallet,
	ActionMerchantLinkWalletVerifyOTP
} from "./merchant-link-wallet";
import { ActionTrackingStepRegister } from "./merchant-onboarding";
import { ActionGetCurrentMerchantPaymentConfig, ActionRequestApproveMerchantPaymentConfig } from "./merchant-payment-page-config";
import {
	ActionExportMerchantReconciliationReport, ActionGetListMerchantReconciliation, ActionGetListMerchantReconciliationReport,
	ActionTotalAmountReconcileUnPaid
} from "./merchant-reconcile";
import {
	ActionActiveMerchantRegistration, ActionCreateMerchantRegistration, ActionCreateMerchantRegistrationWithEKYCs, ActionGetRecheckMerchantRegistration,
	ActionUpdateMerchantRegistration, ActionVerifyMerchantRegistrationActiveToken
} from "./merchant-registration";
import { ActionMerchantRelinkConfirm } from "./merchant-relink";
import {
	ActionCreateMerchantStore, ActionDeleteMerchantStore,
	ActionGetDetailMerchantStore,
	ActionGetListMerchantStore,
	ActionStoreCreateCashier, ActionStoreEditCashier, ActionStoreGetDetailCashier, ActionStoreGetListCashier,
	ActionStoreGetListCashierForStore, ActionStoreRemoveCashier,
	ActionStoreSetIsActiveCashier, ActionUpdateMerchantStore
} from "./merchant-store";
import {
	ActionCreateSupportRequest, ActionExportListSupportRequest, ActionGetDetailSupportRequest,
	ActionGetListSupportRequest, ActionMerchantSupportGetAllCategory
} from "./merchant-support";
import { ActionGetTransactionMerchantDetails, ActionGetTransactionMerchantWithdraw } from "./merchant-trans";
import {
	ActionActiveMerchantUser, ActionCreateMerchantUser, ActionDeleteMerchantUser, ActionGetDetailMerchantUser,
	ActionGetListMerchantUserRole, ActionGetListMerchantUsers, ActionGetRoleTable, ActionUpdateMerchantUser
} from "./merchant-user";
import {
	ActionGetNotificationDetail,
	ActionGetNotificationListing,
	ActionNotificationCounting, ActionUpdateNotificationStatus
} from "./notification";
import { ActionPaymentGetDetail, ActionPaymentGetList } from "./payment";
import {
	ActionCheckOrderIdForCurrentMerchant, ActionCreateRequestPaymentForMerchant, ActionExportPaymentBillsForCurrentMerchant, ActionGetPaymentBillByTrackingId,
	ActionGetPaymentBillChartData,
	ActionGetPaymentBillForCurrentMerchant, ActionGetPaymentBillHistories, ActionGetPaymentBillsForCurrentMerchant, ActionGetPaymentLinksForCurrentMerchant, ActionStatisticsPaymentBill,
	ActionUpdatePaymentBillStateManual
} from "./payment-bill";
import { ActionCaptureCreditBillHolding, ActionGetAllPaymentBillHoldingByBillId, ActionRevertCreditBillHolding } from "./payment-bill-holding";
import {
	ActionGetRefundTrans,
	ActionGetRefundTransByBill
} from "./refund";
import {
	ActionCreateRefundRequest,
	ActionDeleteRefundRequest,
	ActionExportListCurrentRefundRequests,
	ActionGetDetailCurrentRefundRequest,
	ActionGetListCurrentRefundRequests,
	ActionSendApproveRefundRequest,
	ActionUpdateRefundRequest,
	ActionBankAccountInquiry
} from "./refund-request";
import { ActionRequestBankTransfer } from "./simulator";
import { ActionGetSupersetGuest } from "./superset";
import { ActionChangeUserAuthPassword, ActionGetProfile, ActionUpdateProfile } from "./user";
import {
	ActionExportAsync,
	ActionExportStatus,
	ActionGetExportJobs,
} from "./centralized-export";
import {
	ActionGetListByCodeType
} from "./master-data";
import { ActionGetDetailPartnerLink, ActionGetListPartnerLinks } from "./merchant-partner-link-wallet";
import { ActionCustomerGetPlainDataV2 } from "./customer";
const ServiceName = "merchant";

class IntegrateServiceV1 extends Service {
	public constructor(public broker: ServiceBroker) {
		super(broker);
		this.parseServiceSchema({
			name: `${ServiceName}`,
			version: 1,
			settings: {},
			hooks: {
				/** Verify all expression before action call */
				before: {
					/** Check authentication, authorization on all action of V1 by defined actions need to checking */
					"*": [authenticateMiddleware, authorizationMiddleware, recaptchaMiddleware, decryptRequestMiddleware, processRequestLanguageMiddleware, requestSecureMiddleware, validationParameterMiddleware]
				},
				/** Verify data return or something jobs after action was called */
				after: {
					/** Checking correct format response before return to gateway */
					"*": [processMappingMiddleware, processResponseLanguageMiddleware, encryptResponseMiddleware]
				}
			},
			mixins: [
				// AUTH APIS
				RestRoute("POST", "/auth/signin", "signin", ActionSignin),
				RestRoute("POST", "/auth/signout", "signout", ActionSignout),
				RestRoute("POST", "/auth/validateSigninOTP", "validateSigninOTP", new ValidateSigninOTP().getAction()),
				RestRoute("PUT", "/userAuth/changePassword", "changePassword", ActionChangePassword),
				RestRoute("PUT", "/userAuth/changeUserAuthPassword", "changeUserAuthPassword", ActionChangeUserAuthPassword),
				RestRoute("POST", "/userAuth/forgotPassword", "forgotPassword", ActionForgotPassword),
				RestRoute("POST", "/userAuth/verifyResetPasswordToken", "verifyResetPasswordToken", ActionVerifyResetPasswordToken),
				RestRoute("PUT", "/userAuth/resetPassword", "resetPassword", ActionResetPassword),
				RestRoute("GET", "/userAuth/2faConfig", "getUser2FAConfig", new GetUser2FAConfig().getAction()),
				RestRoute("PUT", "/userAuth/setIsActive2FAwithEmail", "setIsActive2FAwithEmail", new SetIsActive2FAwithEmail().getAction()),
				RestRoute("PUT", "/userAuth/setInActive2FAwithTOTP", "setInActive2FAwithTOTP", new SetInActive2FAwithTOTP().getAction()),
				RestRoute("POST", "/userAuth/generateTOTPRegistData", "generateTOTPRegistData", new GenerateTOTPRegistData().getAction()),
				RestRoute("POST", "/userAuth/verifyTOTPRegistData", "verifyTOTPRegistData", new VerifyTOTPRegistData().getAction()),
				RestRoute("POST", "/genOtp", "customerGenOtp", ActionAuthGenOtp),
				// RestRoute("POST", "/verifyOtp", "customerVerifyOtp", ActionAuthVerifyOtp),
				// USER APIS
				RestRoute("GET", "/user/profile", "getProfile", ActionGetProfile),
				RestRoute("PUT", "/user/profile", "updateProfile", ActionUpdateProfile),
				// MERCHANT APIS
				RestRoute("GET", "/getListSubMerchantByCurrentMerchant", "getListSubMerchantByCurrentMerchant", ActionGetListSubMerchantByCurrentMerchant),
				RestRoute("GET", "/getDetailMerchant", "getDetailMerchant", ActionGetDetailMerchant),

				RestRoute("GET", "/getCurrentMerchantAfterSignin", "getCurrentMerchantAfterSignin", ActionMerchantGetMerchantAfterSignin),
				RestRoute("GET", "/getCurrentMerchant", "getCurrentMerchant", ActionGetCurrentMerchant),
				RestRoute("PUT", "/updateCurrentMerchant", "updateCurrentMerchant", ActionUpdateCurrentMerchant),
				RestRoute("GET", "/getCurrentMerchantPaymentGw", "getCurrentMerchantPaymentGw", ActionGetCurrentMerchantPaymentGw),
				RestRoute("PUT", "/saveDraftMerchantPaymentGw", "saveDraftMerchantPaymentGw", ActionSaveDraftMerchantPaymentGw),
				RestRoute("PUT", "/requestApproveMerchantPaymentGw", "requestApproveMerchantPaymentGw", ActionRequestApproveMerchantPaymentGw),
				RestRoute("GET", "/checkOrderIdForCurrentMerchant/:orderId", "checkOrderIdForCurrentMerchant", ActionCheckOrderIdForCurrentMerchant),
				RestRoute("PUT", "/updatePaymentMethod", "updatePaymentMethod", ActionUpdatePaymentMethodForMerchantGw),
				RestRoute("PUT", "/updateIPNForMerchantGw", "updateIPNForMerchantGw", ActionUpdateIPNForMerchantGw),
				RestRoute("PUT", "/updateVisibleAvatar", "updateVisibleAvatar", ActionUpdateVisibleAvatarForMerchantPortal),
				RestRoute("GET", "/payments/config/sftp", "getConfigPaymentReconcileSFTP", ActionGetConfigPaymentReconcileSFTP),
				RestRoute("PUT", "/payments/config/sftp", "upsertConfigPaymentReconcileSFTP", ActionUpsertConfigPaymentReconcileSFTP),
				RestRoute("GET", "/payments/config/email", "getConfigPaymentReconcileEmail", ActionGetConfigPaymentReconcileEmail),
				RestRoute("GET", "/merchant/getListMerchantImages", "getListMerchantImages", ActionGetListMerchantImages), // DMD - US: 23716
				RestRoute("PUT", "/merchant/updateMerchantImages", "updateMerchantImages", ActionUpdateMerchantImages), // DMD - US: 23716
				// REFUND APIS
				RestRoute("GET", "/getListCurrentRefundRequests", "getListCurrentRefundRequests", ActionGetListCurrentRefundRequests),
				RestRoute("GET", "/exportListCurrentRefundRequests", "exportListCurrentRefundRequests", ActionExportListCurrentRefundRequests),
				RestRoute("GET", "/getDetailCurrentRefundRequest", "getDetailCurrentRefundRequest", ActionGetDetailCurrentRefundRequest),
				RestRoute("POST", "/createRefundRequest", "createRefundRequest", ActionCreateRefundRequest),
				RestRoute("PUT", "/updateRefundRequest", "updateRefundRequest", ActionUpdateRefundRequest),
				RestRoute("PUT", "/sendApproveRefundRequest", "sendApproveRefundRequest", ActionSendApproveRefundRequest),
				RestRoute("DELETE", "/deleteRefundRequest", "deleteRefundRequest", ActionDeleteRefundRequest),
				RestRoute("GET", "/refunds/:transId", "getRefundTrans", ActionGetRefundTrans),
				RestRoute("GET", "/:billId/refunds", "getRefundTransByBill", ActionGetRefundTransByBill),
				RestRoute("GET", "/bankAccountInquiry", "bankAccountInquiry", ActionBankAccountInquiry),
				// PAYMENT INVOICE APIS
				RestRoute("GET", "/getPaymentBillForCurrentMerchant", "getPaymentBillForCurrentMerchant", ActionGetPaymentBillForCurrentMerchant),
				RestRoute("GET", "/getPaymentBillsForCurrentMerchant", "getPaymentBillsForCurrentMerchant", ActionGetPaymentBillsForCurrentMerchant),
				RestRoute("GET", "/getPaymentLinksForCurrentMerchant", "getPaymentLinksForCurrentMerchant", ActionGetPaymentLinksForCurrentMerchant),
				RestRoute("GET", "/paymentBill/tracking/:trackingId", "getPaymentBillByTrackingId", ActionGetPaymentBillByTrackingId),
				RestRoute("GET", "/exportPaymentBillsForCurrentMerchant", "exportPaymentBillsForCurrentMerchant", ActionExportPaymentBillsForCurrentMerchant),
				RestRoute("GET", "/paymentBills/statistics", "statisticsPaymentBill", ActionStatisticsPaymentBill),
				RestRoute("GET", "/paymentBills/statisticsChart", "getPaymentBillChartData", ActionGetPaymentBillChartData),
				RestRoute("GET", "/paymentBills/:billId/paymentHistories", "getPaymentBillHistories", ActionGetPaymentBillHistories),
				RestRoute("PUT", "/paymentBills/:billId", "updatePaymentBillStateManual", ActionUpdatePaymentBillStateManual),
				// PAYMENT REQUEST
				RestRoute("POST", "/createRequestPaymentForMerchant", "createRequestPaymentForMerchant", ActionCreateRequestPaymentForMerchant),
				// NOTIFICATION
				RestRoute("GET", "/notices", "getListNotification", ActionGetNotificationListing),
				RestRoute("GET", "/notices/:_id", "getDetailNotification", ActionGetNotificationDetail),
				RestRoute("GET", "/notices/total", "getTotalNotification", ActionNotificationCounting),
				RestRoute("PUT", "/notices/:_id", "updateStatusNotification", ActionUpdateNotificationStatus),
				// STORES
				RestRoute("GET", "/merchantStore", "getListMerchantStore", ActionGetListMerchantStore),
				RestRoute("GET", "/merchantStore/:_id", "getDetailMerchantStore", ActionGetDetailMerchantStore),
				RestRoute("POST", "/merchantStore", "createMerchantStore", ActionCreateMerchantStore),
				RestRoute("PUT", "/merchantStore", "updateMerchantStore", ActionUpdateMerchantStore),
				RestRoute("DELETE", "/merchantStore/:_id", "deleteMerchantStore", ActionDeleteMerchantStore),
				RestRoute("DELETE", "/merchantStore", "deleteMerchantStore", ActionDeleteMerchantStore),
				RestRoute("POST", "/stores/cashiers", "createCashier", ActionStoreCreateCashier),
				RestRoute("GET", "/stores/:storeId/cashiers", "getListCashiersForStore", ActionStoreGetListCashierForStore),
				RestRoute("PUT", "/stores/cashiers", "editCashier", ActionStoreEditCashier),
				RestRoute("PUT", "/stores/cashiers/setActive", "setIsActiveCashier", ActionStoreSetIsActiveCashier),
				RestRoute("DELETE", "/stores/cashiers", "removeCashier", ActionStoreRemoveCashier),
				RestRoute("GET", "/cashiers", "getListCashiers", ActionStoreGetListCashier),
				RestRoute("GET", "/cashiers/:_id", "getDetailCashier", ActionStoreGetDetailCashier),
				// MERCHANT REGISTRATION
				RestRoute("POST", "/merchantRegistration", "createMerchantRegistration", ActionCreateMerchantRegistration),
				RestRoute("POST", "/merchantRegistrationWithKycs", "createMerchantRegistrationWithEKYCs", ActionCreateMerchantRegistrationWithEKYCs),
				RestRoute("GET", "/recheckMerchantRegistration/:_id", "getRecheckMerchantRegistration", ActionGetRecheckMerchantRegistration),
				RestRoute("PUT", "/merchantRegistration/:_id", "updateMerchantRegistration", ActionUpdateMerchantRegistration),
				RestRoute("POST", "/merchantRegistration/verifyActiveToken",
					"verifyMerchantRegistrationActiveToken", ActionVerifyMerchantRegistrationActiveToken),
				RestRoute("POST", "/merchantRegistration/active", "actionActiveMerchantRegistration", ActionActiveMerchantRegistration),
				RestRoute("GET", "/passwordPolicy", "passwordPolicy", ActionGetPasswordPolicy),
				RestRoute("GET", "/checkEmailApproved", "checkEmailApproved", ActionCheckEmailApproved),
				// PAYOUT CONFIG
				RestRoute("GET", "/payoutConfigs", "getPayoutConfig", ActionGetPayoutConfig),
				RestRoute("PUT", "/payoutConfigs", "updatePayoutConfig", ActionUpdatePayoutConfig),
				RestRoute("POST", "/payoutConfigs/banks", "createPayoutBank", ActionCreatePayoutBank),
				RestRoute("DELETE", "/payoutConfigs/banks/:id", "deletePayoutBank", ActionDeletePayoutBank),
				RestRoute("GET", "/configs/banks", "getBankListConfig", ActionGetBankListConfig),
				// MERCHANT CONFIG
				RestRoute("GET", "/configs/disbursement", "getMerchantConfigsByMerchantId", ActionGetMerchantDisbursementConfig),
				// KEY-VALUES CONFIG
				RestRoute("GET", "/sysconfig", "getListSystemConfigs", ActionGetListSystemConfigs),
				RestRoute("GET", "/businessLine", "getListBusinessLineConfigs", ActionGetListBusinessLineConfigs),
				RestRoute("GET", "/sysconfig-by-type", "getListSystemConfigByKeyType", ActionGetListSystemConfigByKeyType),
				RestRoute("GET", "/validationConfigs", "getListValidationFormConfig", ActionGetListValidationFormConfig),
				// MERCHANt BALANCE & PAYOUT REQUEST
				RestRoute("GET", "/balance", "getMerchantBalance", ActionGetMerchantBalance),
				RestRoute("GET", "/balanceHistory", "getMerchantBalanceHis", ActionGetMerchantBalanceHis),
				RestRoute("GET", "/payoutRequestFee", "calcPayoutRequestFee", ActionPayoutRequestCalcFee),
				RestRoute("POST", "/payoutRequest", "createPayoutRequest", ActionPayoutRequestCreate),
				RestRoute("GET", "/payoutRequest", "getListPayoutRequest", ActionPayoutRequestGetList),
				RestRoute("GET", "/payoutRequest/:_id", "getPayoutRequest", ActionPayoutRequestDetail),
				// MERCHANT RECONCILIATION: Báo cáo đối soát kỳ
				RestRoute("GET", "/reconciliation", "getListMerchantReconciliation", ActionGetListMerchantReconciliation),
				RestRoute("GET", "/exportReconciliationReport", "exportMerchantReconciliationReport", ActionExportMerchantReconciliationReport),
				RestRoute("GET", "/totalAmountReconcileUnPaid", "totalAmountReconcileUnPaid", ActionTotalAmountReconcileUnPaid),
				// MERCHANT RECONCILIATION REPORT: Biên bản đối soát tháng
				RestRoute("GET", "/reconciliationReport", "getListMerchantReconciliationReport", ActionGetListMerchantReconciliationReport),
				// GOOPAY WALLET
				RestRoute("GET", "/linkedWallet", "getLinkedWalletInfo", ActionMerchantGetLinkedWalletInfo),

				RestRoute("GET", "/partner-link-wallet", "getListPartnerLinks", ActionGetListPartnerLinks),
				RestRoute("GET", "/partner-link-wallet/:id", "getDetailPartnerLink", ActionGetDetailPartnerLink),
				// CUSTOMER
				RestRoute("GET", "/customer-v2/:_id/plain-data", "getPlainDataCustomerV2", ActionCustomerGetPlainDataV2),
				// MERCHANT USER
				RestRoute("GET", "/merchant-user", "getListMerchantUsers", ActionGetListMerchantUsers),
				RestRoute("GET", "/merchant-user/:_id", "getDetailMerchantUser", ActionGetDetailMerchantUser),
				RestRoute("POST", "/merchant-user", "createMerchantUser", ActionCreateMerchantUser),
				RestRoute("PUT", "/merchant-user/:_id", "updateMerchantUser", ActionUpdateMerchantUser),
				RestRoute("DELETE", "/merchant-user/:_id", "deleteMerchantUser", ActionDeleteMerchantUser),
				RestRoute("PUT", "/merchant-user/set-active/:_id", "activeMerchantUser", ActionActiveMerchantUser),
				RestRoute("GET", "/merchant-user/roles", "getListMerchantUserRole", ActionGetListMerchantUserRole),
				RestRoute("GET", "/merchant-user/role-table", "getRoleTable", ActionGetRoleTable),
				// MERCHANGE PAYMENT PAGE CONFIG
				RestRoute("GET", "/merchant-payment-config", "getCurrentMerchantPaymentConfig", ActionGetCurrentMerchantPaymentConfig),
				RestRoute("POST", "/merchant-payment-config", "requestApproveMerchantPaymentConfig", ActionRequestApproveMerchantPaymentConfig),
				// MERCHANT SUPPORT REQUEST
				RestRoute("GET", "/supportRequest/categories", "getAllCategoryTicket", ActionMerchantSupportGetAllCategory),
				RestRoute("POST", "/supportRequest", "createSupportRequest", ActionCreateSupportRequest),
				RestRoute("GET", "/supportRequest", "getListSupportRequest", ActionGetListSupportRequest),
				RestRoute("GET", "/supportRequest/export", "exportListSupportRequest", ActionExportListSupportRequest),
				RestRoute("GET", "/supportRequest/:ticketId", "getDetailSupportRequest", ActionGetDetailSupportRequest),
				// MERCHANT INIT LINK WALLET
				RestRoute("POST", "/merchant-link-wallet/check", "checkWalletForMerchantLinkWallet", ActionMerchantLinkWalletCheckWallet),
				RestRoute("POST", "/merchant-link-wallet/verifyOTP", "verifyOTPLinkWallet", ActionMerchantLinkWalletVerifyOTP),
				RestRoute("POST", "/merchant-link-wallet/submitLinkWallet", "submitLinkWallet", ActionMerchantLinkWalletCreateLinkWallet),
				// PAYMENT
				RestRoute("GET", "/payments", "getPaymentList", ActionPaymentGetList),
				RestRoute("GET", "/payments/:id", "getPaymentDetail", ActionPaymentGetDetail),
				RestRoute("GET", "/installments/:paymentId", "getInstallmentDetail", ActionGetInstallmentDetail),
				// MERCHANT WALLET
				RestRoute("GET", "/wallets", "getMerchantWallets", ActionGetMerchantWallet),
				RestRoute("GET", "/transactions/green-wallet", "getTransactionMerchantWithdraw", ActionGetTransactionMerchantWithdraw),
				RestRoute("GET", "/transactions/green-wallet/:transId", "getMerchantTransHisDetails", ActionGetTransactionMerchantDetails),
				// MERCHANT TRACKING ONBOARDING
				RestRoute("POST", "/tracking/onboarding", "trackingMerchantOnboarding", ActionTrackingStepRegister),
				// MERCHANT CONFIG
				RestRoute("GET", "/merchant-configs", "getMerchantConfigs", ActionGetMerchantConfigs),
				RestRoute("GET", "/payoutRequest/configMinMax", "getPayoutConfigMinMaxValue", ActionMerchantPayoutRequestGetConfigMinMax),
				// SUPERSET
				RestRoute("GET", "superset/guest_token", "getSupersetGuest", ActionGetSupersetGuest),
				// MERCHANT RELINK
				RestRoute("POST", "/merchantRelink/confirmRequest", "merchantRelinkConfirm", ActionMerchantRelinkConfirm),
				// PAYMENT BILL HOLDING
				RestRoute("GET", "/payment-bill-holding/:billId", "getAllPaymentBillHoldingByBillId", ActionGetAllPaymentBillHoldingByBillId),
				RestRoute("POST", "/payment-bill-holding/capture", "captureCreditBillHolding", ActionCaptureCreditBillHolding),
				RestRoute("POST", "/payment-bill-holding/revert", "revertCreditBillHolding", ActionRevertCreditBillHolding),
				// SIMULATOR
				RestRoute("POST", "/simulation/request-bank-transfer", "requestBankTransfer", ActionRequestBankTransfer),

				// Booking Ticket
				RestRoute("POST", "/booking-ticket/getListCancelTicket", "getListCancelTicket", ActionGetListCancelTicket),
				RestRoute("GET", "/booking-ticket/findOneCancelTicket", "findOneCancelTicket", ActionFindOneCancelTicket),
				
				// Centralized Export
				RestRoute("GET", "/export-async", "exportAsync", ActionExportAsync),
				RestRoute("GET", "/export-status", "exportStatus", ActionExportStatus),
				RestRoute("GET", "/exports", "getExportJobs", ActionGetExportJobs),
				//Master data
				RestRoute(
					"GET",
					"/master-data/list-by-code-type",
					"getListByCodeType",
					ActionGetListByCodeType,
				),
			],
			meta: {
				scalable: true
			},
			dependencies: [],
			actions: {
				heathCheck: {
					desc: "Check service status ready working",
					handler: ctx => "OK"
				},
			},
			methods: {},
			events: {},
			created: this.serviceCreated,
			started: this.serviceStarted,
			stopped: this.serviceStopped
		});
	}
	private serviceCreated() {
		this.logger.info(`${ServiceName} created`);
	}

	private serviceStarted(): Promise<void> {
		this.logger.info(`${ServiceName} started`);
		return;
	}

	private serviceStopped(): Promise<void> {
		this.logger.info(`${ServiceName} stopped`);
		return;
	}
}

export = IntegrateServiceV1;
