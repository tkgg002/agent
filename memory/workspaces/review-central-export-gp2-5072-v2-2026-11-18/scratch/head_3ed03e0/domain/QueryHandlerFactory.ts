import MainProcess from "../data-transfers/main-process";
import { getTransHisExportSource } from "../utils/trans-his-export-source";
import { IQueryHandler } from "./IQueryHandler";

// BOOKING-TICKET
import { GetAllTicketReportExportHandler } from "./handlers/booking-ticket/GetAllTicketReportExportHandler";
import { GetAllOrderExportHandler } from "./handlers/booking-ticket/GetAllOrderExportHandler";
import { GetAllOrderReportExportHandler } from "./handlers/booking-ticket/GetAllOrderReportExportHandler";
import { GetAllSalesRevenueReportExportHandler } from "./handlers/booking-ticket/GetAllSalesRevenueReportExportHandler";
import { GetAllStatisticTicketReportExportHandler } from "./handlers/booking-ticket/GetAllStatisticTicketReportExportHandler";

// CONFIG
import { GetAllConsentPolicyExportHandler } from "./handlers/config/GetAllConsentPolicyExportHandler";
import { GetListBusinessLineHandler } from "./handlers/config/GetListBusinessLineHandler";
import { GetListSystemConfigByKeyTypeHandler } from "./handlers/config/GetListSystemConfigByKeyTypeHandler";

// CORE-TRANS-PROXY
import { GetAllWalletAdjustmentRequestExportHandler } from "./handlers/core-trans-proxy/GetAllWalletAdjustmentRequestExportHandler";

// CUSTOMER
import { GetAllCustomerExportHandler } from "./handlers/customer/GetAllCustomerExportHandler";

// DEFAULT
import { GetAllExportJobsHandler } from "./handlers/default/GetAllExportJobsHandler";

// DISBURSEMENT
import { GetAllDisbursementTicketExportHandler } from "./handlers/disbursement/GetAllDisbursementTicketExportHandler";
import { GetAllDisbursementTransHisExportHandler } from "./handlers/disbursement/GetAllDisbursementTransHisExportHandler";
import { GetListUnitByListIdHandler } from "./handlers/disbursement/GetListUnitByListIdHandler";

// MERCHANT
import { GetAllMerchantExportHandler } from "./handlers/merchant/GetAllMerchantExportHandler";
import { GetAllMerchantOnboardingExportHandler } from "./handlers/merchant/GetAllMerchantOnboardingExportHandler";
import { GetAllPayoutRequestExportHandler } from "./handlers/merchant/GetAllPayoutRequestExportHandler";
import { GetAllReconciliationReportExportHandler } from "./handlers/merchant/GetAllReconciliationReportExportHandler";
import { GetAllRegistrationExportHandler } from "./handlers/merchant/GetAllRegistrationExportHandler";
import { GetListMerchantByIdsHandler } from "./handlers/merchant/GetListMerchantByIdsHandler";
import { GetMerchantHandler } from "./handlers/merchant/GetMerchantHandler";
import { GetMerchantExportAuxiliaryHandler } from "./handlers/merchant/GetMerchantExportAuxiliaryHandler";

// NOTIFICATION
import { GetAllNotificationSMSExportHandler } from "./handlers/notification/GetAllNotificationSMSExportHandler";

// PAYMENT
import { GetAllPaymentHistoryExportHandler } from "./handlers/payment/GetAllPaymentHistoryExportHandler";
import { GetPaymentHistoryExportAuxiliaryHandler } from "./handlers/payment/GetPaymentHistoryExportAuxiliaryHandler";

// PAYMENT-BILL
import { GetAllCollectionDisbursementOrdersExportHandler } from "./handlers/payment-bill/GetAllCollectionDisbursementOrdersExportHandler";
import { GetAllPaymentBillExportHandler } from "./handlers/payment-bill/GetAllPaymentBillExportHandler";
import { GetAllPaymentBillForCurrentMerchantExportHandler } from "./handlers/payment-bill/GetAllPaymentBillForCurrentMerchantExportHandler";
import { GetAllRefundRequestExportHandler } from "./handlers/payment-bill/GetAllRefundRequestExportHandler";
import { GetAllRefundRequestForCurrentMerchantExportHandler } from "./handlers/payment-bill/GetAllRefundRequestForCurrentMerchantExportHandler";
import { GetPaymentBillExportAuxiliaryHandler } from "./handlers/payment-bill/GetPaymentBillExportAuxiliaryHandler";

// PROFILE
import { GetListProfileByListIdRefHandler } from "./handlers/profile/GetListProfileByListIdRefHandler";
import { GetAllIDExpiredNotificationLogExportHandler } from "./handlers/profile/GetAllIDExpiredNotificationLogExportHandler";
import { GetListIDExpiredHandler } from "./handlers/profile/GetListIDExpiredHandler";

// PROMOTION
import { GetAllCampaignExportHandler } from "./handlers/promotion/GetAllCampaignExportHandler";
import { GetAllPromotionLaunchingSeriesExportHandler } from "./handlers/promotion/GetAllPromotionLaunchingSeriesExportHandler";
import { GetPromotionCodeCountHandler } from "./handlers/promotion/GetPromotionCodeCountHandler";

// RECONCILE
import { GetAllCentralReconExportHandler } from "./handlers/reconcile/GetAllCentralReconExportHandler";

// TICKET
import { GetAllTicketHistoryExportHandler } from "./handlers/ticket/GetAllTicketHistoryExportHandler";
import { GetListCategoryByIdsHandler } from "./handlers/ticket/GetListCategoryByIdsHandler";

// TRANS-HIS
import { GetAllTransHisExportHandler } from "./handlers/trans-his/GetAllTransHisExportHandler";
import { GetListTransHisByTransIdHandler } from "./handlers/trans-his/GetListTransHisByTransIdHandler";
import { GetAllTransHisExportPgHandler } from "./handlers/trans-his/GetAllTransHisExportPgHandler";
import { GetListTransHisByTransIdPgHandler } from "./handlers/trans-his/GetListTransHisByTransIdPgHandler";
import {
  GetAllPartnerDisbursementTransExportHandler
} from "./handlers/trans-his/GetAllPartnerDisbursementTransExportHandler";

export default class QueryHandlerFactory {
  private readonly handlers: Map<string, IQueryHandler> = new Map();

  public getHandler(queryName: string): IQueryHandler | undefined {
    return this.handlers.get(queryName);
  }

  public registerHandlers(mainProcess: MainProcess): void {
    // booking-ticket
    this.handlers.set("GetAllTicketReportExportQuery", new GetAllTicketReportExportHandler(mainProcess));
    this.handlers.set("GetAllOrderExportQuery", new GetAllOrderExportHandler(mainProcess));
    this.handlers.set("GetAllOrderReportExportQuery", new GetAllOrderReportExportHandler(mainProcess));
    this.handlers.set("GetAllSalesRevenueReportExportQuery", new GetAllSalesRevenueReportExportHandler(mainProcess));
    this.handlers.set("GetAllStatisticTicketReportExportQuery", new GetAllStatisticTicketReportExportHandler(mainProcess));

    // config
    this.handlers.set("GetAllConsentPolicyExportQuery", new GetAllConsentPolicyExportHandler(mainProcess));
    this.handlers.set("GetListBusinessLineQuery", new GetListBusinessLineHandler(mainProcess));
    this.handlers.set("GetListSystemConfigByKeyTypeQuery", new GetListSystemConfigByKeyTypeHandler(mainProcess));

    // core-trans-proxy
    this.handlers.set("GetAllWalletAdjustmentRequestExportQuery", new GetAllWalletAdjustmentRequestExportHandler(mainProcess));

    // customer
    this.handlers.set("GetAllCustomerExportQuery", new GetAllCustomerExportHandler(mainProcess));

    // default
    this.handlers.set("GetAllExportJobsQuery", new GetAllExportJobsHandler(mainProcess));

    // disbursement
    this.handlers.set("GetAllDisbursementTicketExportQuery", new GetAllDisbursementTicketExportHandler(mainProcess));
    this.handlers.set("GetAllDisbursementTransHisExportQuery", new GetAllDisbursementTransHisExportHandler(mainProcess));
    this.handlers.set("GetListUnitByListIdQuery", new GetListUnitByListIdHandler(mainProcess));

    // merchant
    this.handlers.set("GetAllMerchantExportQuery", new GetAllMerchantExportHandler(mainProcess));
    this.handlers.set("GetAllMerchantOnboardingExportQuery", new GetAllMerchantOnboardingExportHandler(mainProcess));
    this.handlers.set("GetAllPayoutRequestExportQuery", new GetAllPayoutRequestExportHandler(mainProcess));
    this.handlers.set("GetAllReconciliationReportExportQuery", new GetAllReconciliationReportExportHandler(mainProcess));
    this.handlers.set("GetAllRegistrationExportQuery", new GetAllRegistrationExportHandler(mainProcess));
    this.handlers.set("GetListMerchantByIdsQuery", new GetListMerchantByIdsHandler(mainProcess));
    this.handlers.set("GetMerchantQuery", new GetMerchantHandler(mainProcess));
    this.handlers.set("GetMerchantExportAuxiliaryQuery", new GetMerchantExportAuxiliaryHandler(mainProcess));

    // notification
    this.handlers.set("GetAllNotificationSMSExportQuery", new GetAllNotificationSMSExportHandler(mainProcess));

    // payment
    this.handlers.set("GetAllPaymentHistoryExportQuery", new GetAllPaymentHistoryExportHandler(mainProcess));
    this.handlers.set("GetPaymentHistoryExportAuxiliaryQuery", new GetPaymentHistoryExportAuxiliaryHandler(mainProcess));

    // payment-bill
    this.handlers.set("GetAllCollectionDisbursementOrdersExportQuery", new GetAllCollectionDisbursementOrdersExportHandler(mainProcess));
    this.handlers.set("GetAllPaymentBillExportQuery", new GetAllPaymentBillExportHandler(mainProcess));
    this.handlers.set("GetAllPaymentBillForCurrentMerchantExportQuery", new GetAllPaymentBillForCurrentMerchantExportHandler(mainProcess));
    this.handlers.set("GetAllRefundRequestExportQuery", new GetAllRefundRequestExportHandler(mainProcess));
    this.handlers.set("GetAllRefundRequestForCurrentMerchantExportQuery", new GetAllRefundRequestForCurrentMerchantExportHandler(mainProcess));
    this.handlers.set("GetPaymentBillExportAuxiliaryQuery", new GetPaymentBillExportAuxiliaryHandler(mainProcess));

    // profile
    this.handlers.set("GetListProfileByListIdRefQuery", new GetListProfileByListIdRefHandler(mainProcess));
    this.handlers.set("GetAllIDExpiredNotificationLogExportQuery", new GetAllIDExpiredNotificationLogExportHandler(mainProcess));
    this.handlers.set("GetListIDExpiredQuery", new GetListIDExpiredHandler(mainProcess));

    // promotion
    this.handlers.set("GetAllCampaignExportQuery", new GetAllCampaignExportHandler(mainProcess));
    this.handlers.set("GetAllPromotionLaunchingSeriesExportQuery", new GetAllPromotionLaunchingSeriesExportHandler(mainProcess));
    this.handlers.set("GetPromotionCodeCountQuery", new GetPromotionCodeCountHandler(mainProcess));

    // reconcile
    this.handlers.set("GetAllCentralReconExportQuery", new GetAllCentralReconExportHandler(mainProcess));

    // ticket
    this.handlers.set("GetAllTicketHistoryExportQuery", new GetAllTicketHistoryExportHandler(mainProcess));
    this.handlers.set("GetListCategoryByIdsQuery", new GetListCategoryByIdsHandler(mainProcess));

    // trans-his
    this.handlers.set(
      "GetAllPartnerDisbursementTransExportQuery",
      new GetAllPartnerDisbursementTransExportHandler(mainProcess)
    );
    if (getTransHisExportSource() === "postgres") {
      this.handlers.set("GetAllTransHisExportQuery", new GetAllTransHisExportPgHandler(mainProcess));
      this.handlers.set("GetListTransHisByTransIdQuery", new GetListTransHisByTransIdPgHandler(mainProcess));
    } else {
      this.handlers.set("GetAllTransHisExportQuery", new GetAllTransHisExportHandler(mainProcess));
      this.handlers.set("GetListTransHisByTransIdQuery", new GetListTransHisByTransIdHandler(mainProcess));
    }
  }
}
