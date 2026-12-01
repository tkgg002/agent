import moment from "moment";
import _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllPaymentBillForCurrentMerchantExportQuery } from "../../../domain/queries";
import { PaymentBillForCurrentMerchantExportParams } from "../../../data-transfers/params";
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

const buildPaymentBillForCurrentMerchantFilter = (params: any, currentUser: any) => {
    const filter: { [k: string]: any } = {};
    filter["merchantInfo.id"] = currentUser.merchantId;
    if ("channelID" in params) {
        filter.$or = [
            { channelID: params.channelID },
            { "payments.channelID": params.channelID }
        ];
    }

    if ("state" in params) {
        filter.state = params.state;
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

    filter.isDelete = false;

    return filter;
};

export const validate = (
    params: any,
    langCode: string = "vi"
): PaymentBillForCurrentMerchantExportParams => validateParams<PaymentBillForCurrentMerchantExportParams>(
    PaymentBillForCurrentMerchantExportParams,
    params || {},
    langCode
);

export const getConfigWithUser = (params: any, currentUser: any, langCode: string = "vi"): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildPaymentBillForCurrentMerchantFilter(validatedParams, currentUser);

    return {
        query: new GetAllPaymentBillForCurrentMerchantExportQuery(filter, { createdAt: -1 }),
        columns: [
            { vi: "STT", en: "No" },
            { vi: "Mã giao dịch merchant", en: "Merchant transaction ID" },
            { vi: "Mã đơn hàng", en: "Order ID" },
            { vi: "Hạng mục thanh toán", en: "Pay item ID" },
            { vi: "Số tiền đơn hàng", en: "Amount" },
            { vi: "Loại tiền tệ", en: "currency" },
            { vi: "Thông tin đơn hàng", en: "Order information" },
            { vi: "Kênh thanh toán", en: "Payment channel" },
            { vi: "Loại api", en: "Api type" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Được tạo bởi", en: "Created by" },
            { vi: "Ngày tạo", en: "Created at" },
            { vi: "Ngày cập nhật", en: "Updated at" }
        ],
        fileName: {
            vi: moment().format("DD-MM-YYYY") + "_Lich_Su_Don_Hang",
            en: moment().format("DD-MM-YYYY") + "_Payment_Bill_History"
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (
    item: any,
    rowIndex: number,
    langCode: "vi" | "en" = "vi"
): any[] | any[][] => {
    const statusType = PAYMENT_STATUS_LIST?.find(x => x.value === item.state);

    const channelID = !_.isEmpty(item.payments)
        ? mappingPaymentChannelName(item.payments, langCode)
        : CHANNELID_LIST?.find(x => x.value === item.channelID)?.label[langCode];

    const createdAt = item.createdAt
        ? moment(item.createdAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss")
        : "";
    const lastUpdatedAt = item.lastUpdatedAt
        ? moment(item.lastUpdatedAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss")
        : "";

    const baseRowMap = {
        merchantTransId: item.merchantTransId || "",
        orderId: item.orderId || "",
        amount: item.amount,
        currency: item.currency || "VND",
        orderInfo: item.orderInfo || "",
        channelID: channelID || "",
        apiType: item.apiType || API_TYPE.REDIRECT,
        state: statusType?.label[langCode] || item.state,
        createdByUser: item.createdByUser || "",
        createdAt,
        lastUpdatedAt
    };

    // Case 1: Has PayItems -> Return multiple rows
    if (item?.extraInfo?.orderData?.payItems && item?.extraInfo?.orderData?.payItems.length > 0) {
        const payItems = item?.extraInfo?.orderData?.payItems;
        return payItems.map((pi: any, idx: number) => [
                rowIndex,
                baseRowMap.merchantTransId,
                baseRowMap.orderId,
                pi.orderId,
                pi.price,
                baseRowMap.currency,
                baseRowMap.orderInfo,
                baseRowMap.channelID,
                baseRowMap.apiType,
                baseRowMap.state,
                baseRowMap.createdByUser,
                baseRowMap.createdAt,
                baseRowMap.lastUpdatedAt
            ]);
    }

    // Case 2: Single Row
    return [
        rowIndex,
        baseRowMap.merchantTransId,
        baseRowMap.orderId,
        "",
        baseRowMap.amount,
        baseRowMap.currency,
        baseRowMap.orderInfo,
        baseRowMap.channelID,
        baseRowMap.apiType,
        baseRowMap.state,
        baseRowMap.createdByUser,
        baseRowMap.createdAt,
        baseRowMap.lastUpdatedAt
    ];
};
