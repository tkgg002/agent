// Pure functions cho PaymentBillExport logic
import moment from "moment";
import _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllPaymentBillExportQuery } from "../../../domain/queries";
import { PaymentBillExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import { PAYMENT_STATUS_LIST, CHANNELID_LIST } from "../../../utils/constants";
import { API_TYPE } from "../../../defined/app-setting";

const mappingPaymentChannelName = (
    payments: { channelID: string; state: string }[],
    langCode: "vi" | "en"
): string => {
    if (!Array.isArray(payments) || payments.length === 0) { return ""; }

    const channelIDs = Array.from(new Set(_.map(payments, item => item.channelID)));

    const labels: string[] = [];

    channelIDs.forEach(channelID => {
        const paymentChannel = CHANNELID_LIST?.find(x => x.value === channelID);

        if (paymentChannel?.label?.[langCode]) {
            labels.push(paymentChannel.label[langCode]);
        }
    });

    return labels.length > 0 ? labels.join("; ") : "";
};

const escapeRegex = (text: string) => text ? text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&') : "";

const buildRegexSearch = (val: string) => {
    if (typeof val === "string" && val.trim().length >= 3) {
        return { $regex: escapeRegex(val.trim()), $options: "i" };
    }
    return val;
};

const buildPaymentBillFilter = (params: any) => {
    const filter: { [k: string]: any } = {};

    if ("merchantId" in params) {
        filter["merchantInfo.id"] = params.merchantId;
    }

    if ("channelID" in params) {
        filter.$or = [
            { channelID: params.channelID },
            { "payments.channelID": params.channelID }
        ];
    }

    if ("merchantEmail" in params && params.merchantEmail) {
        filter["merchantInfo.email"] = buildRegexSearch(params.merchantEmail);
    }

    const directFields = ["apiType", "state", "serviceCode"];
    directFields.forEach(field => {
        if (field in params) {
            filter[field] = params[field];
        }
    });

    const regexFields = ["partnerCode", "orderId", "trackingId", "merchantTransId"];
    regexFields.forEach(field => {
        if (field in params && params[field]) {
            filter[field] = buildRegexSearch(params[field]);
        }
    });

    if ("payerMerchantCode" in params && params.payerMerchantCode) {
        filter["transactionParties.payer.merchantCode"] = buildRegexSearch(params.payerMerchantCode);
    }

    if ("payeeMerchantCode" in params && params.payeeMerchantCode) {
        filter["transactionParties.payee.merchantCode"] = buildRegexSearch(params.payeeMerchantCode);
    }

    if ("dateFr" in params || "dateTo" in params) {
        filter.createdAt = {};
        if ("dateFr" in params) {
            filter.createdAt.$gte = new Date(params.dateFr);
        }
        if ("dateTo" in params) {
            filter.createdAt.$lte = new Date(params.dateTo);
        }
    }

    if ("updatedFr" in params || "updatedTo" in params) {
        filter.lastUpdatedAt = {};
        if ("updatedFr" in params) {
            filter.lastUpdatedAt.$gte = new Date(params.updatedFr);
        }
        if ("updatedTo" in params) {
            filter.lastUpdatedAt.$lte = new Date(params.updatedTo);
        }
    }

    filter.isDelete = false;
    return filter;
};

/**
 * Validate payment bill export params
 */
export const validate = (params: any, langCode: string = "vi"): PaymentBillExportParams => validateParams<PaymentBillExportParams>(
    PaymentBillExportParams,
    params || {},
    langCode
);

/**
 * Build export config (query, columns, fileName)
 */
export const getConfig = (params: any, langCode: string = "vi"): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildPaymentBillFilter(validatedParams);

    return {
        query: new GetAllPaymentBillExportQuery(filter, { createdAt: -1 }),
        columns: [
            { vi: "STT", en: "Order" },
            { vi: "Tài khoản merchant", en: "Merchant account" },
            { vi: "Mã Payer", en: "Payer Code" },
            { vi: "Tên Payer", en: "Payer Name" },
            { vi: "Mã Payee", en: "Payee Code" },
            { vi: "Tên Payee", en: "Payee Name" },
            { vi: "Mã giao dịch merchant", en: "Merchant transaction ID" },
            { vi: "Mã đơn hàng", en: "Order ID" },
            { vi: "Mã dịch vụ", en: "Service code" },
            { vi: "Số tiền", en: "Amount" },
            { vi: "Số tiền thực nhận", en: "Paid amount" },
            { vi: "Tổng tiền đã hoàn", en: "Refunded amount" },
            { vi: "Thông tin đơn hàng", en: "Order information" },
            { vi: "Kênh thanh toán", en: "Channel ID" },
            { vi: "Loại api", en: "Api type" },
            { vi: "Loại tiền tệ", en: "Currency" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Ngày tạo", en: "Created at" },
            { vi: "Ngày cập nhật", en: "Updated at" },
            { vi: "Mã Tài xế", en: "Driver ID" },
            { vi: "Tên Tài xế", en: "Driver Name" },
            { vi: "SĐT Tài xế", en: "Driver Phone" }
        ],
        fileName: {
            vi: moment().format("DD-MM-YYYY") + "_Lich_Su_Don_Hang",
            en: moment().format("DD-MM-YYYY") + "_Payment_Bill_History"
        },
        maxRecords: 2_000_000
    };
};

/**
 * Transform DB row to Excel row
 */
export const transformRow = (
    item: any,
    rowIndex: number,
    langCode: "vi" | "en" = "vi"
): any[] => {
    const statusType = PAYMENT_STATUS_LIST?.find(x => x.value === item.state);

    const channelID = !_.isEmpty(item.payments)
        ? mappingPaymentChannelName(item.payments, langCode)
        : CHANNELID_LIST?.find(x => x.value === item.channelID)?.label?.[langCode];

    const createdAt = item.createdAt
        ? moment(item.createdAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss")
        : "";
    const lastUpdatedAt = item.lastUpdatedAt
        ? moment(item.lastUpdatedAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss")
        : "";

    return [
        rowIndex,
        item.merchantInfoEmail || "",
        item.transactionParties?.payer?.merchantCode || "",
        item.transactionParties?.payer?.name || "",
        item.transactionParties?.payee?.merchantCode || "",
        item.transactionParties?.payee?.name || "",
        item.merchantTransId || "",
        item.orderId || "",
        item.serviceCode || "",
        item.amount || 0,
        item.paidAmount || 0,
        item.refundedAmount || 0,
        item.orderInfo || "",
        channelID || "",
        item.apiType || API_TYPE.REDIRECT,
        item.currency || "VND",
        statusType?.label?.[langCode] || item.state,
        createdAt,
        lastUpdatedAt,
        item.transactionParties?.performer?.driverId || "",
        item.transactionParties?.performer?.driverName || "",
        item.transactionParties?.performer?.driverPhoneNumber || ""
    ];
};
