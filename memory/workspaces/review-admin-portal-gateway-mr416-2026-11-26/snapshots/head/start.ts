/* eslint-disable max-len */

import { Service, type ServiceBroker } from "moleculer";

import {
	requestSecurityMiddleware,
	authenticateMiddleware,
	authorizationMiddleware,
	processMappingMiddleware,
	processRequestLanguageMiddleware,
	processResponseLanguageMiddleware,
	validationParameterMiddleware,
	auditLogMiddleware,
} from "../../middlewares";
import { RestRoute } from "../../mixins/rest-route.mixin";
import { SVC_ENV } from "../../svc-env";
import { closeNatsConnection } from "../../lib/audit-log.client";
import {
	ActionForgotPassword,
	} from "./auth";
import {
	ActionGetDetailEwalletTransactions,
} from "./bank";
import {
	ActionsGetBlackListNames,
	ActionsRemoveManyBlacklistByListName,
	} from "./blackList";
import {
	ActionCentralReconTemplate,
	ActionExportCentralRecons,
	ActionUpdateReconStatus,
} from "./centralrecon";
import {
	ActionUpdatePartnerReportConfig,
} from "./recon-config";
import {
	ActionListReconcilePeriods,
	ActionGetReconcilePeriodDetail,
	ActionRecreateReconcilePeriod,
	ActionCancelReconcilePeriod,
} from "./recon-settlement";
import { ActionGetFxRateByCodes } from "./common";
import {
	ActionCreateBankConfig,
	ActionCreateCreditBinConfig,
	ActionDeleteBankConfig,
	ActionDeleteCreditBinConfig,
	ActionFindOneCreditBinConfig,
	ActionGetDataPrivacyPolicieListPaging,
	ActionGetDetailBankConfig,
	ActionGetListCreditBinConfigs,
	ActionUpdateBankConfig,
	ActionUpdateCreditBinConfig,
	GetAllConfigMcc,
} from "./config";
import {
	ActionApproveConsentPolicy,
	ActionArchiveConsentPolicy,
	ActionCreateConsentPolicy,
	ActionCreateConsentPolicyVersion,
	ActionDeleteConsentPolicy,
	ActionRejectConsentPolicy,
	ActionSubmitConsentPolicyForApproval,
	ActionUpdateConsentPolicy,
} from "./consent-policy";
import { GetBankList } from "./config/config.getBankList";
import {
	ActionCountTransHis,
	ActionExportListMerchantTransHis,
	ActionExportListTransHis,
	ActionGetListInternalBankTransferRetries,
	ActionGetListMerchantTransHis,
	ActionGetMerchantTransHisDetails,
	ActionSummaryListTransHisByState,
	ActionSummaryListTransHisByTime,
	ActionTransHisGetDetail,
	ActionTransHisGetDetailCollectionPayment,
	ActionTransHisGetListCollectionPayment,
	ActionTransHisGetList,
	} from "./core-trans";
import {
	ActionCustomerExportExcel,
	ActionCustomerGetDetail,
	ActionCustomerGetDetailV2,
	ActionCustomerGetPlainDataV2,
	ActionCustomerGetListPaging,
	ActionCustomerGetListPagingV2,
	ActionCustomerIdNoSearch,
	ActionGetListCustomerGroup,
	ActionUpdateCustomer,
	} from "./customer";
import {
	ActionApproveTicket,
	ActionCreateDisbursementUnit,
	ActionCreateTicket,
	ActionExpenseAnalysis,
	ActionExportDisbursementTransHis,
	ActionExportTicket,
	ActionStartTicket,
	ActionTemplateTicket,
	ActionUpdateTicket,
} from "./disbursement";
import { ApprovalAction, InquiryIbftAction, } from "./approval";
import {
	ActionGetDetailEidUpdateRequest,
	ActionGetPlainDataEidUpdateRequest,
	ActionGetListEidUpdateHistoryRequest,
	ActionGetListEidUpdateRequest,
	ActionGetListKycApproveHistoryRequest,
	ActionUpdateEidUpdateRequest,
} from "./eid-update-request";
import {
	ActionHypervergeFindByEkycReqId,
	} from "./hyperverge";
import {
	ActionExportProfileExpNoti,
	ActionGetIdExpiredDetail,
	ActionGetListOfIdExpired,
	ActionGetListOfNotification,
} from "./id-expiry-tracker";
import {
	ActionApproveMerchantPaymentGw,
	ActionCreateAPIKeyMerchant,
	ActionMerchantPayoutRequestApprove,
	ActionMerchantPayoutRequestCheckPayoutRequest,
	ActionMerchantPayoutRequestDetail,
	ActionMerchantPayoutRequestGetList,
	ActionMerchantPayoutRequestReject,
	ActionMerchantPayoutRequestUpdateStatus,
	ActionMerchantReconciliationUpdateStateTemplate,
	ActionRejectMerchantPaymentGw,
	ActionSyncManualReconcile,
	ActionUpdateAPIKeyMerchant,
	ActionUpdateMerchantForGoopayPortal,
	} from "./merchant";
import {
	ActionUpsertTransFlow,
} from "./transfer-flow";
import { ActionGetDetailPartnerLink, ActionGetListPartnerLinks } from "./merchant-partner-link-wallet";
import {
	ActionGetInfoEwalletRequest,
	ActionGetInfoMerchantRequest,
} from "./merchant/merchant-support";
import { GetListMerchantHistory } from "./merchant-history";
import {
	ActionCheckPaymentState,
	ActionGetPaymentTrackingFlow,
	ActionPaymentGetDetail,
	ActionPaymentGetList,
	ActionPaymentUpdateManual,
	ActionUpdateManualStatus,
} from "./payment";
import {
	ActionDeleteCacheHoldingBalance,
	ActionGetPaymentBill,
	ActionGetPaymentBills,
} from "./payment-bill";
import { ActionGetAuditLog, ActionListAuditLogs } from "./audit-log";
import {
	ActionGetRefundTrans,
	ActionGetRefundTransList,
	ActionGetPayoutTransList,
	ActionGetPayoutTransDetail,
	ActionUpdateProcessStateTemplate,
	} from "./refund";
import {
	ActionCheckRefundStatus,
	ActionGetListRefundRequests,
	ActionGetListPayoutRequests,
	} from "./refund-request";
import {
	ActionGetListRuleCapset,
	} from "./rule";
import {
	CreateSalesman,
	DeleteSalesman,
	GetListSalesmen,
	UpdateSalesman,
} from "./salesman";
import {
	ActionUpdateScheduleHistoryState,
} from "./schedule-history";
import { ActionGetSupersetGuest } from "./superset";
import {
	ActionReAuthenticateKycRequest,
	ActionGetDetailKycRequest,
	ActionGetListKycRequest,
	ActionGetPlainDataKycRequest,
	} from "./wallet-kyc";
import { withForwarders } from "../../helpers/forwarder.helper";
import { TRANSFER_FLOW_ROUTES } from "./transfer-flow/routes";
import { SCHEDULE_HISTORY_ROUTES } from "./schedule-history/routes";
import { RECON_CONFIG_ROUTES } from "./recon-config/routes";
import { MERCHANT_STORE_ROUTES } from "./merchant-store/routes";
import { MERCHANT_COUNTER_ROUTES } from "./merchant-counter/routes";
import { DEVICE_ROUTES } from "./device/routes";
import { BANK_INTEGRATION_CONFIG_ROUTES } from "./bank-integration-config/routes";
import { APP_PERMISSION_ROUTES } from "./app-permission/routes";
import { WHITELIST_OTP_ROUTES } from "./whitelist-otp/routes";
import { WALLET_KYC_ROUTES } from "./wallet-kyc/routes";
import { USER_ROUTES } from "./user/routes";
import { TICKET_ROUTES } from "./ticket/routes";
import { SCHEDULE_ROUTES } from "./schedule/routes";
import { SALESMAN_ROUTES } from "./salesman/routes";
import { RULE_ROUTES } from "./rule/routes";
import { REFUND_REQUEST_ROUTES } from "./refund-request/routes";
import { REFUND_ROUTES } from "./refund/routes";
import { RECONCILE_ROUTES } from "./reconcile/routes";
import { PROMOTION_ROUTES } from "./promotion/routes";
import { PAYMENT_BILL_HOLDING_ROUTES } from "./payment-bill-holding/routes";
import { PAYMENT_BILL_ROUTES } from "./payment-bill/routes";
import { PAYMENT_ROUTES } from "./payment/routes";
import { NOTIFY_TEMPLATE_ROUTES } from "./notify-template/routes";
import { NOTIFY_ROUTES } from "./notify/routes";
import { NAPAS_ROUTES } from "./napas/routes";
import { MOBILE_APP_ROUTES } from "./mobile-app/routes";
import { MERCHANT_WALLET_REQUEST_ROUTES } from "./merchant-wallet-request/routes";
import { MERCHANT_USER_ROUTES } from "./merchant-user/routes";
import { MERCHANT_PAYMENT_METHOD_ROUTES } from "./merchant-payment-method/routes";
import { MERCHANT_ROUTES } from "./merchant/routes";
import { MERCHANT_TRACKING_ONBOARDING_ROUTES } from "./merchant/merchant-tracking-onboarding/routes";
import { MERCHANT_SUPPORT_ROUTES } from "./merchant/merchant-support/routes";
import { MERCHANT_BANKACCOUNT_ROUTES } from "./merchant/merchant-bankaccount/routes";
import { MASTER_DATA_ROUTES } from "./master-data/routes";
import { INSTALLMENT_ROUTES } from "./installment/routes";
import { HYPERVERGE_ROUTES } from "./hyperverge/routes";
import { FRAUD_ROUTES } from "./fraud/routes";
import { FILE_MANAGEMENT_ROUTES } from "./file-management/routes";
import { ERROR_CODE_ROUTES } from "./error-code/routes";
import { DISPUTE_ROUTES } from "./dispute/routes";
import { DISBURSEMENT_ROUTES } from "./disbursement/routes";
import { DASHBOARD_MERCHANT_ROUTES } from "./dashboard-merchant/routes";
import { DASHBOARD_BATCH_JOB_ROUTES } from "./dashboard-batch-job/routes";
import { DASHBOARD_BANK_ROUTES } from "./dashboard-bank/routes";
import { CUSTOMER_ROUTES } from "./customer/routes";
import { CORE_TRANS_ROUTES } from "./core-trans/routes";
import { CONSENT_POLICY_ROUTES } from "./consent-policy/routes";
import { CONFIG_ROUTES } from "./config/routes";
import { CENTRALRECON_ROUTES } from "./centralrecon/routes";
import { CENTRALIZED_EXPORT_ROUTES } from "./centralized-export/routes";
import { BOOKING_TICKET_ROUTES } from "./booking-ticket/routes";
import { BLACK_LIST_ROUTES } from "./blackList/routes";
import { BANK_SETTING_CONNECTOR_ROUTES } from "./bank-setting-connector/routes";
import { BANK_ROUTES } from "./bank/routes";
import { AUTH_ROUTES } from "./auth/routes";
import { ARTICLE_ROUTES } from "./article/routes";
import { APPROVAL_ROUTES } from "./approval/routes";
import { ACCOUNTANT_ROUTES } from "./accountant/routes";

class IntegrateServiceV1 extends Service {
	public constructor(public broker: ServiceBroker) {
		super(broker);
		this.parseServiceSchema({
			name: SVC_ENV.get().INTEGRATE_SERVICE_V1 || "admin-portal",
			version: 1,
			settings: {},
			hooks: {
				/** Verify all expression before action call */
				before: {
					/** Check authentication, authorization on all action of V1 by defined actions need to checking */
					"*": [
						requestSecurityMiddleware,
						authenticateMiddleware,
						authorizationMiddleware,
						processRequestLanguageMiddleware,
						validationParameterMiddleware,
					],
				},
				/** Verify data return or something jobs after action was called */
				after: {
					/** Checking correct format response before return to gateway */
					"*": [processMappingMiddleware, processResponseLanguageMiddleware, auditLogMiddleware],
				},
			},
			/** v1 routes that only forward to one action (integrate-services/v1/<folder>/routes.ts), then the action classes */
			mixins: withForwarders(
				[
					...ACCOUNTANT_ROUTES,
					...APPROVAL_ROUTES,
					...ARTICLE_ROUTES,
					...AUTH_ROUTES,
					...BANK_ROUTES,
					...BANK_SETTING_CONNECTOR_ROUTES,
					...BLACK_LIST_ROUTES,
					...BOOKING_TICKET_ROUTES,
					...CENTRALIZED_EXPORT_ROUTES,
					...CENTRALRECON_ROUTES,
					...CONFIG_ROUTES,
					...CONSENT_POLICY_ROUTES,
					...CORE_TRANS_ROUTES,
					...CUSTOMER_ROUTES,
					...DASHBOARD_BANK_ROUTES,
					...DASHBOARD_BATCH_JOB_ROUTES,
					...DASHBOARD_MERCHANT_ROUTES,
					...DISBURSEMENT_ROUTES,
					...DISPUTE_ROUTES,
					...ERROR_CODE_ROUTES,
					...FILE_MANAGEMENT_ROUTES,
					...FRAUD_ROUTES,
					...HYPERVERGE_ROUTES,
					...INSTALLMENT_ROUTES,
					...MASTER_DATA_ROUTES,
					...MERCHANT_BANKACCOUNT_ROUTES,
					...MERCHANT_SUPPORT_ROUTES,
					...MERCHANT_TRACKING_ONBOARDING_ROUTES,
					...MERCHANT_ROUTES,
					...MERCHANT_PAYMENT_METHOD_ROUTES,
					...MERCHANT_USER_ROUTES,
					...MERCHANT_WALLET_REQUEST_ROUTES,
					...MOBILE_APP_ROUTES,
					...NAPAS_ROUTES,
					...NOTIFY_ROUTES,
					...NOTIFY_TEMPLATE_ROUTES,
					...PAYMENT_ROUTES,
					...PAYMENT_BILL_ROUTES,
					...PAYMENT_BILL_HOLDING_ROUTES,
					...PROMOTION_ROUTES,
					...RECONCILE_ROUTES,
					...REFUND_ROUTES,
					...REFUND_REQUEST_ROUTES,
					...RULE_ROUTES,
					...SALESMAN_ROUTES,
					...SCHEDULE_ROUTES,
					...TICKET_ROUTES,
					...USER_ROUTES,
					...WALLET_KYC_ROUTES,
					...WHITELIST_OTP_ROUTES,
					...APP_PERMISSION_ROUTES,
					...BANK_INTEGRATION_CONFIG_ROUTES,
					...DEVICE_ROUTES,
					...MERCHANT_COUNTER_ROUTES,
					...MERCHANT_STORE_ROUTES,
					...RECON_CONFIG_ROUTES,
					...SCHEDULE_HISTORY_ROUTES,
					...TRANSFER_FLOW_ROUTES,
				],
				[
				/** BÁN VÉ FUTA */

				// forgotPassword
				//RestRoute("PUT", "/forgotPass/forgotPassword", "forgotPassword", ActionforgotPasswordCMS),
				// PROMOTION-LAUNCHING-SERIES
				// CAMPAIGN


				// NEWS

				// PROMOTION-GROUP

				//FILE-MANAGEMENT

				// AUTH APIS
				RestRoute(
					"POST",
					"/userAuth/forgotPassword",
					"forgotPassword",
					ActionForgotPassword,
				),
				// USER APIS

				// MERCHANT APIS

				RestRoute("PUT", "/updateMerchantForGoopayPortal", "updateMerchantForGoopayPortal", ActionUpdateMerchantForGoopayPortal),
				RestRoute("PUT", "/approveMerchantPaymentGw", "approveMerchantPaymentGw", ActionApproveMerchantPaymentGw),
				RestRoute("PUT", "/rejectMerchantPaymentGw", "rejectMerchantPaymentGw", ActionRejectMerchantPaymentGw),
				RestRoute("GET", "/merchants/history/:merchantId", "getListMerchantHistory", new GetListMerchantHistory().getAction()),
				RestRoute("POST", "/merchants/clear-cache/merchant", "deleteCacheHoldingBalance", ActionDeleteCacheHoldingBalance),
				// please do not commit entire block of code, this will lead to incorrect merge conflict resolve
				// if you want to add one line of code, just add this line, DO NOT TOUCH other lines
				// REFUND APIS
				RestRoute(
					"GET",
					"/getListRefundRequests",
					"getListRefundRequests",
					ActionGetListRefundRequests,
				),
				RestRoute(
					"GET",
					"/getListPayoutRequests",
					"getListPayoutRequests",
					ActionGetListPayoutRequests,
				),
				RestRoute(
					"GET",
					"/refund-request/:_id/action=checkRefundStatus",
					"checkRefundStatusS",
					ActionCheckRefundStatus,
				),
				RestRoute(
					"GET",
					"/refunds/:transId",
					"getRefundTrans",
					ActionGetRefundTrans,
				),
				RestRoute(
					"GET",
					"/refunds",
					"getRefundTransList",
					ActionGetRefundTransList,
				),
				RestRoute(
					"GET",
					"/payouts",
					"getPayoutTransList",
					ActionGetPayoutTransList,
				),
				RestRoute(
					"GET",
					"/payouts/:transId",
					"getPayoutTransDetail",
					ActionGetPayoutTransDetail,
				),
				RestRoute(
					"GET",
					"/refund-request/template",
					"updateProcessStateTemplate",
					ActionUpdateProcessStateTemplate,
				),
				// PAYMENTBILL APIS
				RestRoute(
					"GET",
					"/paymentBill",
					"getPaymentBills",
					ActionGetPaymentBills,
				),
				// RestRoute("GET", "/paymentBill/:id", "getPaymentBill", ActionGetPaymentBill),
				RestRoute(
					"GET",
					"/paymentBill/:_id",
					"getPaymentBill",
					ActionGetPaymentBill,
				),
				// PAYMENTBILL DOCUMENTS (hóa đơn/chứng từ)
				// PAYMENT
				RestRoute("GET", "/payments", "getListPayment", ActionPaymentGetList),
				RestRoute(
					"GET",
					"/payment/:id",
					"getDetailPayment",
					ActionPaymentGetDetail,
				),
				RestRoute(
					"PUT",
					"/payment/updateManualStatus",
					"updateManualStatus",
					ActionUpdateManualStatus,
				),
				RestRoute(
					"PUT",
					"/payment/updateManual/:paymentId",
					"updateManualPayment",
					ActionPaymentUpdateManual,
				),
				RestRoute(
					"PUT",
					"/payment/checkStatusPaymentViaBankConnector/:paymentId",
					"checkPaymentState",
					ActionCheckPaymentState,
				),
				RestRoute(
					"GET",
					"/payment/getPaymentTrackingFlow",
					"getPaymentTrackingFlow",
					ActionGetPaymentTrackingFlow,
				),
				// INSTALLMENT
				// CUSTOMER APIS
				RestRoute(
					"GET",
					"/customer/:_id",
					"getDetailCustomer",
					ActionCustomerGetDetail,
				),
				RestRoute("GET", "/customer/:_id/idNoSearch", "idNoSearch", ActionCustomerIdNoSearch),
				RestRoute(
					"GET",
					"/customer-v2/:_id/plain-data",
					"getPlainDataCustomerV2",
					ActionCustomerGetPlainDataV2,
				),
				RestRoute(
					"GET",
					"/customer-v2/:_id",
					"getDetailCustomerV2",
					ActionCustomerGetDetailV2,
				),
				RestRoute(
					"GET",
					"/customer",
					"getListPagingCustomer",
					ActionCustomerGetListPaging,
				),
				RestRoute(
					"GET",
					"/customer-v2",
					"getListPagingCustomerV2",
					ActionCustomerGetListPagingV2,
				),
				RestRoute(
					"GET",
					"/customer/exportListCustomerToExcel",
					"exportListCustomerToExcel",
					ActionCustomerExportExcel,
				),
				RestRoute(
					"PUT",
					"/customer/update",
					"UpdateCustomer",
					ActionUpdateCustomer,
				),
				// CUSTOMER GROUP
				RestRoute(
					"GET",
					"/customer-group",
					"getListCustomerGroup",
					ActionGetListCustomerGroup,
				),

				// MANAGE CONTAINER - WIDGET FOR MOBILE APP
				// COLLECTION PAYMENT TRANSACTIONS (THU HO THANH TOAN)
				RestRoute(
					"GET",
					"/collection-payment-trans/",
					"getListCollectionPaymentTrans",
					ActionTransHisGetListCollectionPayment,
				),
				RestRoute(
					"GET",
					"/collection-payment-trans/:_id",
					"getDetailCollectionPaymentTrans",
					ActionTransHisGetDetailCollectionPayment,
				),
				// MANAGE TRANS HIS FOR MOBILE APP
				RestRoute(
					"GET",
					"/trans/",
					"getListTransHisForManage",
					ActionTransHisGetList,
				),
				RestRoute(
					"GET",
					"/trans/internal-bank-transfer-retries",
					"getListInternalBankTransferRetries",
					ActionGetListInternalBankTransferRetries,
				),
				RestRoute(
					"GET",
					"/trans/:_id",
					"getDetailTransHisForManage",
					ActionTransHisGetDetail,
				),
				RestRoute(
					"GET",
					"/trans/countTransHis/",
					"countTransHis",
					ActionCountTransHis,
				),
				RestRoute(
					"GET",
					"/trans/:_id",
					"getDetailTransHisForManage",
					ActionTransHisGetDetail,
				),
				RestRoute(
					"GET",
					"/trans/exportListTransHis/",
					"exportListTransHis",
					ActionExportListTransHis,
				),
				RestRoute(
					"GET",
					"/trans/summaryListTransHisByState/",
					"summaryListTransHisByState",
					ActionSummaryListTransHisByState,
				),
				RestRoute(
					"GET",
					"/trans/summaryListTransHisByTime/",
					"summaryListTransHisByTime",
					ActionSummaryListTransHisByTime,
				),

				// SCHEDULE NOTIFY
				// MANUAL NOTIFY
				// NOTIFY FOR USER
				// TEMP
				// KEY-VALUES CONFIG
				// BUSINESS
				// TEMPLATE NOTIFY
				// FRAUD
				// MERCHANT REGISTRATION
				// BUSINESS LINE
				// DYNAMIC REPORT
				// BANK SETTING CONNECTOR
				/** Merchant cashout approving */
				RestRoute(
					"GET",
					"/merchant-payout-request/",
					"getListMerchantPayoutRequest",
					ActionMerchantPayoutRequestGetList,
				),
				RestRoute(
					"GET",
					"/merchant-payout-request/:_id",
					"getDetailMerchantPayoutRequest",
					ActionMerchantPayoutRequestDetail,
				),
				RestRoute(
					"PUT",
					"/merchant-payout-request/approve/:_id",
					"approveMerchantPayoutRequest",
					ActionMerchantPayoutRequestApprove,
				),
				RestRoute(
					"PUT",
					"/merchant-payout-request/reject/:_id",
					"rejectMerchantPayoutRequest",
					ActionMerchantPayoutRequestReject,
				),

				RestRoute(
					"POST",
					"/merchant-payout-request/:_id/action=updatePayoutStatus",
					"updatePayoutRequest",
					ActionMerchantPayoutRequestUpdateStatus,
				),
				RestRoute(
					"POST",
					"/merchant-payout-request/:_id/action=checkPayoutStatus",
					"checkPayoutRequest",
					ActionMerchantPayoutRequestCheckPayoutRequest,
				),
				// MERCHANT RECONCILIATION: Báo cáo đối soát kỳ T+
				RestRoute(
					"GET",
					"/reconciliation/template",
					"updateMerchantReconcileStateTemplate",
					ActionMerchantReconciliationUpdateStateTemplate,
				),
				// MERCHANT RECONCILIATION: Biên bản đối soát tháng
				RestRoute(
					"PUT",
					"/syncManualReconcile",
					"syncManualReconcile",
					ActionSyncManualReconcile,
				),
				// BANK SETTING CONNECTOR
				RestRoute(
					"GET",
					"/rule/capset",
					"getListRuleCapset",
					ActionGetListRuleCapset,
				),
				RestRoute(
					"GET",
					"/rule/capset",
					"getListRuleCapset",
					ActionGetListRuleCapset,
				),
				// RULE IN MERCHANT PAGE
				// BANK SERVICE
				// MERCHANT PAYMENT PAGE CONFIG
				// NAPAS RECONCILE
				// WALLET KYC
				RestRoute(
					"GET",
					"/wallet/kycRequest",
					"getListKycRequest",
					ActionGetListKycRequest,
				),
				RestRoute(
					"GET",
					"/wallet/kycRequest/:_id/plain-data",
					"getPlainDataKycRequest",
					ActionGetPlainDataKycRequest,
				),
				RestRoute(
					"GET",
					"/wallet/kycRequest/:_id",
					"getDetailKycRequest",
					ActionGetDetailKycRequest,
				),
				RestRoute(
					"PUT",
					"/wallet/kycRequest/re-authenticate/:id",
					"reAuthenticateKycRequest",
					ActionReAuthenticateKycRequest,
				),
				// MERCHANT SUPPORT RESQUEST
				RestRoute(
					"GET",
					"/supportRequest/getInforEwallet",
					"getinfoCustomer",
					ActionGetInfoEwalletRequest,
				),
				RestRoute(
					"GET",
					"/supportRequest/getInforMerchant",
					"getinfoMerchant",
					ActionGetInfoMerchantRequest,
				),
				// TICKET
				/** COMMON */
				RestRoute(
					"GET",
					"/common/listBanks",
					"commonGetListBank",
					new GetBankList().getAction(),
				),
				RestRoute(
					"GET",
					"/common/fxRates",
					"getFxRateByCodes",
					ActionGetFxRateByCodes,
				),
				// CORE-TRANS-HANDLER
				RestRoute(
					"GET",
					"/merchant/trans",
					"getListMerchantTransHis",
					ActionGetListMerchantTransHis,
				),
				RestRoute(
					"GET",
					"/merchant/trans/:transId",
					"getMerchantTransHisDetails",
					ActionGetMerchantTransHisDetails,
				),
				RestRoute(
					"GET",
					"/merchant/transHis/export",
					"exportListMerchantTransHis",
					ActionExportListMerchantTransHis,
				),
				// ARTICLE
				// BANK ACCOUNT
				// BANK ACCOUNT TRANFER
				// MERCHANT CONFIG
				RestRoute(
					"POST",
					"/merchant/createAPIKey",
					"createAPIKeyMerchant",
					ActionCreateAPIKeyMerchant,
				),
				RestRoute(
					"PUT",
					"/merchant/updateAPIKey",
					"updateAPIKeyMerchant",
					ActionUpdateAPIKeyMerchant,
				),
				// MERCHANT TRACKING ONBOARDING
				// BANK-STATE Báo cáo ngân hàng nhà nước
				RestRoute(
					"GET",
					"/reports/detailEwalletTransactions",
					"getDetailEwalletTransactions",
					ActionGetDetailEwalletTransactions,
				),
				RestRoute(
					"GET",
					"/reports/detailEwalletTransactions",
					"getDetailEwalletTransactions",
					ActionGetDetailEwalletTransactions,
				),
				// ACCOUNTANT tool support kế toán
				// BANK CONFIG
				RestRoute(
					"POST",
					"/createBankConfig",
					"createBankConfig",
					ActionCreateBankConfig,
				),
				RestRoute(
					"PUT",
					"/updateBankConfig",
					"updateBankConfig",
					ActionUpdateBankConfig,
				),
				RestRoute(
					"GET",
					"/getBankConfig/:id",
					"getDetailBankConfig",
					ActionGetDetailBankConfig,
				),
				RestRoute(
					"DELETE",
					"/deleteBankConfig/:_id",
					"deleteBankConfig",
					ActionDeleteBankConfig,
				),
				// ERROR CODE
				// BLACK LIST
				RestRoute(
					"GET",
					"/blackLists/names",
					"getBlackListNames",
					ActionsGetBlackListNames,
				),
				RestRoute(
					"DELETE",
					"/blackLists/names/:listName",
					"removeManyBlacklistByListName",
					ActionsRemoveManyBlacklistByListName,
				),
				// Customer Capset

				// MERCHANT WALLET REQUEST
				// MERCHANT-SHOW-TRACKING

				// SUPERSET
				RestRoute(
					"GET",
					"/superset/guest_token",
					"getSupersetGuest",
					ActionGetSupersetGuest,
				),

				// SCHEDULE

				// SCHEDULE HISTORY
				RestRoute(
					"PUT",
					"/schedule-history/set-state/:_id",
					"updateScheduleHistoryState",
					ActionUpdateScheduleHistoryState,
				),

				// MERCHANT RELINK
				RestRoute(
					"PUT",
					"/schedule-history/set-state/:_id",
					"updateScheduleHistoryState",
					ActionUpdateScheduleHistoryState,
				),

				// ERROR CODE

				// CREDIT BIN CONFIG
				RestRoute(
					"GET",
					"/credit-bin-config",
					"getListCreditBinConfigs",
					ActionGetListCreditBinConfigs,
				),
				RestRoute(
					"GET",
					"/credit-bin-config/:_id",
					"findOneCreditBinConfig",
					ActionFindOneCreditBinConfig,
				),
				RestRoute(
					"POST",
					"/credit-bin-config",
					"createCreditBinConfig",
					ActionCreateCreditBinConfig,
				),
				RestRoute(
					"PUT",
					"/credit-bin-config/:_id",
					"updateCreditBinConfig",
					ActionUpdateCreditBinConfig,
				),
				RestRoute(
					"DELETE",
					"/credit-bin-config/:_id",
					"deleteCreditBinConfig",
					ActionDeleteCreditBinConfig,
				),

				// CONFIGS
				RestRoute(
					"GET",
					"/sys-config/mccs",
					"getAllConfigMcc",
					new GetAllConfigMcc().getAction(),
				),
				RestRoute(
					"GET",
					"/sys-config/getDataPrivacyPolicieListPaging",
					"getDataPrivacyPolicieListPaging",
					ActionGetDataPrivacyPolicieListPaging,
				),

				// SALESMAN
				RestRoute(
					"GET",
					"/salesmen/",
					"getListSalesmen",
					new GetListSalesmen().getAction(),
				),
				RestRoute(
					"POST",
					"/salesmen",
					"createSalesman",
					new CreateSalesman().getAction(),
				),
				RestRoute(
					"PUT",
					"/salesmen/:id",
					"updateSalesman",
					new UpdateSalesman().getAction(),
				),
				RestRoute(
					"DELETE",
					"/salesmen/:id",
					"deleteSalesman",
					new DeleteSalesman().getAction(),
				),

				// RECONCILE

				// DISPUTE

				// DISBURSEMENT
				RestRoute(
					"POST",
					"/disbursement/tickets",
					"createTicket",
					ActionCreateTicket,
				),
				RestRoute(
					"PUT",
					"/disbursement/tickets/:id",
					"updateTicket",
					ActionUpdateTicket,
				),
				RestRoute(
					"POST",
					"/disbursement/tickets/:id/start",
					"startTicket",
					ActionStartTicket,
				),
				RestRoute(
					"GET",
					"/disbursement/tickets/export",
					"exportDisbursementTicket",
					ActionExportTicket,
				),
				RestRoute(
					"GET",
					"/disbursement/tickets/template",
					"templateDisbursementTicket",
					ActionTemplateTicket,
				),
				RestRoute(
					"PUT",
					"/disbursement/tickets/:id/approve",
					"approveDisbursementTicket",
					ActionApproveTicket,
				),

				RestRoute(
					"POST",
					"/disbursement/units",
					"createDisbursementUnit",
					ActionCreateDisbursementUnit,
				),
				RestRoute(
					"GET",
					"/disbursement/trans-his/export",
					"exportDisbursementTransHis",
					ActionExportDisbursementTransHis,
				),
				RestRoute(
					"POST",
					"/disbursement/expense-analysis-ticket",
					"expenseAnalysisDisbursementTicket",
					ActionExpenseAnalysis,
				),

				// centralized reconciliation
				RestRoute(
					"GET",
					"/central-recons/export",
					"exportCentralRecons",
					ActionExportCentralRecons,
				),
				RestRoute(
					"POST",
					"/central-recons/result",
					"updateReconStatus",
					ActionUpdateReconStatus,
				),
				RestRoute(
					"GET",
					"/central-recons/template",
					"templateCentralReconsHistory",
					ActionCentralReconTemplate,
				),

				// cấu hình Báo cáo đối soát theo đối tác (auto-recon-service, GP2-5237)
				RestRoute(
					"PUT",
					"/recon-configs/:partnerCode/report",
					"updatePartnerReportConfig",
					ActionUpdatePartnerReportConfig,
				),

				// Kỳ quyết toán đối soát / yêu cầu duyệt 06RS (auto-recon-service, GP2-5648)
				RestRoute(
					"GET",
					"/recon-settlement/periods",
					"listReconcilePeriods",
					ActionListReconcilePeriods,
				),
				RestRoute(
					"GET",
					"/recon-settlement/periods/:periodCode",
					"getReconcilePeriodDetail",
					ActionGetReconcilePeriodDetail,
				),
				RestRoute(
					"POST",
					"/recon-settlement/periods/:periodCode/recreate",
					"recreateReconcilePeriod",
					ActionRecreateReconcilePeriod,
				),
				RestRoute(
					"POST",
					"/recon-settlement/periods/:periodCode/cancel",
					"cancelReconcilePeriod",
					ActionCancelReconcilePeriod,
				),

				// dashboard merchant (auto-recon-service)

				// dashboard bank (auto-recon-service)

				// batch update + reload (GP2-4576, GP2-4577)

				// tien do job dung chung cho ca hai man — jobId da mang san scope

				// ID-EXPIRY-TRACKER
				RestRoute(
					"GET",
					"/id-expiry-tracker/records",
					"getListOfIdExpired",
					ActionGetListOfIdExpired,
				),
				RestRoute(
					"GET",
					"/id-expiry-tracker/records/:id",
					"getIdExpiredDetail",
					ActionGetIdExpiredDetail,
				),
				RestRoute(
					"GET",
					"/id-expiry-tracker/notifications",
					"getListOfNotification",
					ActionGetListOfNotification,
				),
				RestRoute(
					"GET",
					"/id-expiry-tracker/notifications/export",
					"exportProfileExpNoti",
					ActionExportProfileExpNoti,
				),

				// EID UPDATE REQUEST
				RestRoute(
					"GET",
					"/eid-update-request",
					"getListEidUpdateRequest",
					ActionGetListEidUpdateRequest,
				),
				RestRoute(
					"GET",
					"/eid-update-request/:id/plain-data",
					"getPlainDataEidUpdateRequest",
					ActionGetPlainDataEidUpdateRequest,
				),
				RestRoute(
					"GET",
					"/eid-update-request/:id",
					"getDetailEidUpdateRequest",
					ActionGetDetailEidUpdateRequest,
				),
				RestRoute(
					"PUT",
					"/eid-update-request/:id",
					"updateEidUpdateRequest",
					ActionUpdateEidUpdateRequest,
				),
				RestRoute(
					"GET",
					"/eid-update-request/history/:idRef",
					"getListEidUpdateHistoryRequest",
					ActionGetListEidUpdateHistoryRequest,
				),
				RestRoute(
					"GET",
					"/eid-update-request/kyc-approve-history/:kycId",
					"getListKycApproveHistory",
					ActionGetListKycApproveHistoryRequest,
				),

				// Centralized Export

				// Hyperverge
				RestRoute(
					"GET",
					"/hyperverge/transactions/ekyc-req/:ekycRequestId",
					"hypervergeFindByEkycReqId",
					ActionHypervergeFindByEkycReqId,
				),


				//Merchant Bank Account

				// APPROVAL
				RestRoute("POST", "/approval/:action", "approvalRequest", ApprovalAction),
				RestRoute("GET", "/approval/inquiryIbft", "inquiryIbft", InquiryIbftAction),


				// Merchant User
				//Master data
				// Payment Method Onboarding
				// Device
				// Merchant Counter
				// Merchant Store

				// BANK INTEGRATION CONFIG

				RestRoute(
					"POST",
					"/consent-policies",
					"createConsentPolicy",
					ActionCreateConsentPolicy,
				),
				RestRoute(
					"PUT",
					"/consent-policies/:_id",
					"updateConsentPolicy",
					ActionUpdateConsentPolicy,
				),
				RestRoute(
					"POST",
					"/consent-policies/:parentPolicyId/versions",
					"createConsentPolicyVersion",
					ActionCreateConsentPolicyVersion,
				),
				RestRoute(
					"POST",
					"/consent-policies/:_id/submissions",
					"submitConsentPolicyForApproval",
					ActionSubmitConsentPolicyForApproval,
				),
				RestRoute(
					"POST",
					"/consent-policies/:_id/approvals",
					"approveConsentPolicy",
					ActionApproveConsentPolicy,
				),
				RestRoute(
					"POST",
					"/consent-policies/:_id/rejections",
					"rejectConsentPolicy",
					ActionRejectConsentPolicy,
				),
				RestRoute(
					"POST",
					"/consent-policies/:_id/archives",
					"archiveConsentPolicy",
					ActionArchiveConsentPolicy,
				),
				RestRoute(
					"DELETE",
					"/consent-policies/:_id",
					"deleteConsentPolicy",
					ActionDeleteConsentPolicy,
				),

				// TransFlow config (GP2-3983) — proxy to wallet-service, immutable (no PUT/DELETE)
				RestRoute(
					"POST",
					"/transfer-flow",
					"upsertTransFlow",
					ActionUpsertTransFlow,
				),
				// Partner user wallet links — proxy to partner-service (HTTP)
				RestRoute(
					"GET",
					"/partner-link-wallet",
					"getListPartnerLinks",
					ActionGetListPartnerLinks,
				),
				RestRoute(
					"GET",
					"/partner-link-wallet/:id",
					"getDetailPartnerLink",
					ActionGetDetailPartnerLink,
				),
				],
			),
			meta: {
				scalable: true,
			},
			dependencies: [],
			actions: {
				heathCheck: {
					desc: "Check service status ready working",
					handler: (ctx) => "OK",
				},
			},
			methods: {},
			events: {},
			created: this.serviceCreated,
			started: this.serviceStarted,
			stopped: this.serviceStopped,
		});
	}

	private serviceCreated() {
		this.logger.info(`${SVC_ENV.get().INTEGRATE_SERVICE_V1} created.`);
	}

	private serviceStarted(): Promise<void> {
		this.logger.info(`${SVC_ENV.get().INTEGRATE_SERVICE_V1} started.`);
		return;
	}

	private async serviceStopped(): Promise<void> {
		this.logger.info(`${SVC_ENV.get().INTEGRATE_SERVICE_V1} stopped.`);
		try {
			await closeNatsConnection();
		} catch (err) {
			this.logger.error("Failed to close NATS connection", err);
		}
	}
}

export = IntegrateServiceV1;
