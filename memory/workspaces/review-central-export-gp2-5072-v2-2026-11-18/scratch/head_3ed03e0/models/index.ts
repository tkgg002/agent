// DEFAULT
import ExportJobModel from "./default/export-job.model";

// BOOKING-TICKET
import OrderModel from "./booking-ticket/order.model";

// CONFIG
import BusinessLineModel from "./config/business-line.model";
import ConsentPolicyModel from "./config/consent-policy.model";
import SystemConfigModel from "./config/system-config.model";

// CORE-TRANS-PROXY
import WalletAdjustmentModel from "./core-trans-proxy/wallet-adjustment.model";

// CUSTOMER
import CustomerModel from "./customer/customer.model";

// DISBURSEMENT
import DisbursementTicketModel from "./disbursement/disbursement-ticket.model";
import DisbursementTransHisModel from "./disbursement/disbursement-trans-his.model";
import DisbursementUnitModel from "./disbursement/disbursement-unit.model";

// MERCHANT
import MerchantModel from "./merchant/merchant.model";
import MerchantOnboardingModel from "./merchant/merchant-onboarding.model";
import MerchantBankAccountModel from "./merchant/merchant-bankaccount.model";
import PayoutRequestModel from "./merchant/payout-request.model";
import ReconciliationModel from "./merchant/reconciliation.model";
import RegistrationModel from "./merchant/registration.model";
import MerchantHistoryModel from "./merchant/merchant-history.model";

// NOTIFICATION
import NotificationModel from "./notification/notification.model";

// PAYMENT
import PaymentModel from "./payment/payment.model";

// PAYMENT-BILL
import PaymentBillModel from "./payment-bill/payment-bill.model";
import PaymentBillDocumentModel from "./payment-bill/payment-bill-document.model";
import RefundRequestModel from "./payment-bill/refund-request.model";

// PROFILE
import ProfileModel from "./profile/profile.model";
import IDExpiredNotificationLogModel from "./profile/id-expired-notification-log.model";
import IDExpiredModel from "./profile/id-expired.model";

// PROMOTION
import CampaignModel from "./promotion/campaign.model";
import PromotionLaunchingSeriesModel from "./promotion/promotion-launching-series.model";

// RECONCILE
import CentralReconModel from "./reconcile/centralrecon.model";

// TICKET
import TicketCategoriesModel from "./ticket/ticket-categories.model";
import TicketHistoryModel from "./ticket/ticket-history.model";

// TRANS-HIS
import TransHisModel from "./trans-his/trans-his.model";
import TransHisPgModel from "./trans-his-pg/trans-his-pg.model";
import PartnerDisbursementTransPgModel from "./trans-his-pg/partner-disbursement-trans-pg.model";

export {
  // default
  ExportJobModel,
  // booking-ticket
  OrderModel,
  // config
  BusinessLineModel,
  ConsentPolicyModel,
  SystemConfigModel,
  // core-trans-proxy
  WalletAdjustmentModel,
  // customer
  CustomerModel,
  // disbursement
  DisbursementTicketModel,
  DisbursementTransHisModel,
  DisbursementUnitModel,
  // merchant
  MerchantModel,
  MerchantOnboardingModel,
  MerchantBankAccountModel,
  PayoutRequestModel,
  ReconciliationModel,
  RegistrationModel,
  MerchantHistoryModel,
  // notification
  NotificationModel,
  // payment
  PaymentModel,
  // payment-bill
  PaymentBillModel,
  PaymentBillDocumentModel,
  RefundRequestModel,
  // profile
  ProfileModel,
  IDExpiredNotificationLogModel,
  IDExpiredModel,
  // promotion
  CampaignModel,
  PromotionLaunchingSeriesModel,
  // reconcile
  CentralReconModel,
  // ticket
  TicketCategoriesModel,
  TicketHistoryModel,
  // trans-his
  TransHisModel,
  TransHisPgModel,
  PartnerDisbursementTransPgModel
};

export const ModelRegistry: Record<string, any[]> = {
  "default": [
    ExportJobModel
  ],
  "booking-ticket": [
    OrderModel
  ],
  "config": [
    BusinessLineModel,
    ConsentPolicyModel,
    SystemConfigModel
  ],
  "core-trans-proxy": [
    WalletAdjustmentModel
  ],
  "customer": [
    CustomerModel
  ],
  "disbursement": [
    DisbursementTicketModel,
    DisbursementTransHisModel,
    DisbursementUnitModel
  ],
  "merchant": [
    MerchantModel,
    PayoutRequestModel,
    ReconciliationModel,
    RegistrationModel,
    MerchantHistoryModel,
    MerchantOnboardingModel,
    MerchantBankAccountModel
  ],
  "notification": [
    NotificationModel
  ],
  "payment": [
    PaymentModel
  ],
  "payment-bill": [
    PaymentBillModel,
    PaymentBillDocumentModel,
    RefundRequestModel
  ],
  "profile": [
    ProfileModel,
    IDExpiredNotificationLogModel,
    IDExpiredModel
  ],
  "promotion": [
    CampaignModel,
    PromotionLaunchingSeriesModel
  ],
  "reconcile": [
    CentralReconModel
  ],
  "ticket": [
    TicketHistoryModel,
    TicketCategoriesModel
  ],
  "trans-his": [
    TransHisModel
  ],
  "trans-his-pg": [
    TransHisPgModel,
    PartnerDisbursementTransPgModel
  ]
};
