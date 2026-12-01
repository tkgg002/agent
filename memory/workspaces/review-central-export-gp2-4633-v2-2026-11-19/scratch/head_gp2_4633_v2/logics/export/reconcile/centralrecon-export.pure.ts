import moment from "moment";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllCentralReconExportQuery } from "../../../domain/queries";
import { validateParams } from "../../../utils/validator";
import { CentralReconExportParams } from "../../../data-transfers/params";
import {
    CENTRAL_RECON_PARTNER_LIST,
    CENTRAL_RECON_RECONCILE_STATUS_LIST,
    CENTRAL_RECON_STATUS_LIST,
    CENTRAL_RECON_REASON_LIST
} from "../../../utils/centralrecon.constants";
import { FilterCondition, CentralReconFilter } from "../../../data-transfers/entities/reconcile/centralrecon.entity";

export const CENTRAL_RECON_SELECT_COLUMNS = [
    "id",
    "goopay_code as goopayCode",
    "transaction_type as transactionType",
    "partner_id as partnerId",
    "partner_service_type as partnerServiceType",
    "reference_code as referenceCode",
    "partner_transaction_id as transactionPartnerId",
    "merchant_code as merchantCode",
    "merchant_transaction_id as merchantTransactionId",
    "status",
    "user_wallet_name as userWalletName",
    "user_wallet_phone as userWalletPhone",
    "system_wallet_name as systemWalletName",
    "amount",
    "reconcile_status as reconcileStatus",
    "transaction_created_at as transactionCreatedAt",
    "updated_at as updatedAt",
    "execution_time as executionTime",
    "original_transaction_id as originalTransactionId",
    "description",
    "error_code as errorCode",
    "payer_merchant_code as payerCode",
    "payer_merchant_name as payerName",
    "payee_merchant_code as payeeCode",
    "payee_merchant_name as payeeName",
    "channel_id as channelId",
    "bank_received as bankReceived",
    "bank_received_account as bankReceivedAccount",
    "bank_sender as bankSender",
    "bank_sender_account as bankSenderAccount",
    "connector",
    "reason",
    "note"
];

const mappingPartnerDisplay = (partnerId: number, langCode: "vi" | "en"): string => {
    const partner = CENTRAL_RECON_PARTNER_LIST.find(x => x.value === partnerId);
    return partner?.label?.[langCode] || "";
};

const mappingReconcileStatusDisplay = (reconcileStatus: number, langCode: "vi" | "en"): string => {
    const status = CENTRAL_RECON_RECONCILE_STATUS_LIST.find(x => x.value === reconcileStatus);
    return status?.label?.[langCode] || "";
};

const mappingStatusDisplay = (status: number, langCode: "vi" | "en"): string => {
    const statusItem = CENTRAL_RECON_STATUS_LIST.find(x => x.value === status);
    return statusItem?.label?.[langCode] || "";
};

const mappingReasonDisplay = (reason: string, langCode: "vi" | "en"): string => {
    const reasonItem = CENTRAL_RECON_REASON_LIST.find(x => x.value === reason);
    return reasonItem?.label?.[langCode] || reason;
};

const buildCentralReconFilter = (params: CentralReconFilter): FilterCondition[] => {
    const conditions: FilterCondition[] = [];

    // Exact match filters
    const exactFields = ["goopayCode", "referenceCode", "userWalletPhone", "connector", "transactionType", "channelId", "reconcileStatus"];
    exactFields.forEach(field => {
        if (params[field] !== undefined && params[field] !== "") {
            conditions.push({
                field,
                value: params[field],
                operator: "="
            });
        }
    });

    // LIKE search filters
    const likeFields = ["transactionPartnerId", "merchantCode", "merchantTransactionId"];
    likeFields.forEach(field => {
        if (params[field] !== undefined && params[field] !== "") {
            conditions.push({
                field,
                value: `%${params[field]}%`,
                operator: "LIKE"
            });
        }
    });

    // Array/IN filters
    if (params.partnerId) {
        const arrayPartnerId = String(params.partnerId).split(",");
        conditions.push({
            field: "partnerId",
            value: arrayPartnerId,
            operator: "IN"
        });
    }

    if (params.partnerServiceType) {
        const arrayPartnerServiceType = String(params.partnerServiceType).split(",");
        conditions.push({
            field: "partnerServiceType",
            value: arrayPartnerServiceType,
            operator: "IN"
        });
    }

    // Date range filters
    if (params.transactionCreatedAtFr) {
        conditions.push({
            field: "transactionCreatedAtFr",
            value: params.transactionCreatedAtFr,
            operator: ">="
        });
    }

    if (params.transactionCreatedAtTo) {
        conditions.push({
            field: "transactionCreatedAtTo",
            value: params.transactionCreatedAtTo,
            operator: "<"
        });
    }

    if (params.updatedAtFr) {
        conditions.push({
            field: "updatedAtFr",
            value: params.updatedAtFr,
            operator: ">="
        });
    }

    if (params.updatedAtTo) {
        conditions.push({
            field: "updatedAtTo",
            value: params.updatedAtTo,
            operator: "<"
        });
    }

    return conditions;
};

export const validate = (params: any, langCode: string = "vi"): CentralReconExportParams => validateParams<CentralReconExportParams>(
    CentralReconExportParams,
    params || {},
    langCode
);

export const getConfig = (params: any, langCode: string = "vi"): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filterConditions = buildCentralReconFilter(validatedParams);

    return {
        query: new GetAllCentralReconExportQuery(CENTRAL_RECON_SELECT_COLUMNS, filterConditions, { id: -1 }),
        columns: [
            { vi: "STT", en: "Order" },
            { vi: "Mã GooPay", en: "Goopay Code" },
            { vi: "Thời gian tạo", en: "Created At" },
            { vi: "Thời gian đi lệnh", en: "Execution Time" },
            { vi: "Loại giao dịch/yêu cầu", en: "Transaction Type" },
            { vi: "Đối tác", en: "Partner" },
            { vi: "Mã Merchant", en: "Merchant Code" },
            { vi: "Mã giao dịch đối tác", en: "Partner Transaction ID" },
            { vi: "Mã giao dịch Merchant", en: "Merchant Transaction ID" },
            { vi: "Giao dịch gốc", en: "Original Transaction Id" },
            { vi: "Loại dịch vụ", en: "Partner Service Type" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Giá trị giao dịch", en: "Amount" },
            { vi: "Trạng thái kiểm tra", en: "Reconcile Status" },
            { vi: "Thời gian cập nhật", en: "Updated At" },
            { vi: "Mô tả", en: "Description" },
            { vi: "Tên user ví", en: "User Wallet Name" },
            { vi: "SĐT ví", en: "User Wallet Phone" },
            { vi: "Tên ví hệ thống", en: "System Wallet Name" },
            { vi: "Mã Payer", en: "Payer Code" },
            { vi: "Tên Payer", en: "Payer Name" },
            { vi: "Mã Payee", en: "Payee Code" },
            { vi: "Tên Payee", en: "Payee Name" },
            { vi: "Kênh thanh toán", en: "Channel ID" },
            { vi: "Ngân hàng nhận", en: "Bank Received" },
            { vi: "Tài khoản nhận", en: "Bank Received Account" },
            { vi: "Ngân hàng chuyển", en: "Bank Sender" },
            { vi: "Tài khoản chuyển", en: "Bank Sender Account" },
            { vi: "Connector", en: "Connector" },
            { vi: "Mã tham chiếu", en: "Reference Code" },
            { vi: "Mã lỗi", en: "Error Code" },
            { vi: "Lý do", en: "Reason" },
            { vi: "Ghi chú", en: "Note" }
        ],
        fileName: {
            vi: moment().format("DD-MM-YYYY") + "_Danh_Sach_Doi_Soat",
            en: moment().format("DD-MM-YYYY") + "_Reconcile_List"
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en" = "vi"): any[] => {
    const partnerDisplay = mappingPartnerDisplay(item.partnerId, langCode);
    const statusDisplay = mappingStatusDisplay(item.status, langCode);
    const reconcileStatusDisplay = mappingReconcileStatusDisplay(item.reconcileStatus, langCode);
    const reasonDisplay = mappingReasonDisplay(item.reason, langCode);

    const transactionCreatedAt = item.transactionCreatedAt
        ? moment(item.transactionCreatedAt).add(7, "hours").format("DD/MM/YYYY HH:mm:ss")
        : "";

    const updatedAt = item.updatedAt
        ? moment(item.updatedAt).add(7, "hours").format("DD/MM/YYYY HH:mm:ss")
        : "";

    const executionTime = item.executionTime
        ? moment(item.executionTime).add(7, "hours").format("DD/MM/YYYY HH:mm:ss")
        : "";

    return [
        rowIndex,
        item.goopayCode || "",
        transactionCreatedAt,
        executionTime,
        item.transactionType || "",
        partnerDisplay || "",
        item.merchantCode || "",
        item.transactionPartnerId || item.partnerTransactionID || "",
        item.merchantTransactionId || "",
        item.originalTransactionId || "",
        item.partnerServiceType || "",
        statusDisplay || "",
        item.amount || 0,
        reconcileStatusDisplay || "",
        updatedAt,
        item.description || "",
        item.userWalletName || "",
        item.userWalletPhone || "",
        item.systemWalletName || "",
        item.payerCode || "",
        item.payerName || "",
        item.payeeCode || "",
        item.payeeName || "",
        item.channelId || "",
        item.bankReceived || "",
        item.bankReceivedAccount || "",
        item.bankSender || "",
        item.bankSenderAccount || "",
        item.connector || "",
        item.referenceCode || "",
        item.errorCode || "",
        reasonDisplay || "",
        item.note || ""
    ];
};
