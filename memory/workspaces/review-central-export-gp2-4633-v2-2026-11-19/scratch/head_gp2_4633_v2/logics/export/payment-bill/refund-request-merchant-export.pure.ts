// Pure functions cho RefundRequestForCurrentMerchantExport logic
import moment from "moment";
import _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllRefundRequestForCurrentMerchantExportQuery } from "../../../domain/queries";
import { RefundRequestExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import { REFUND_REQUEST_STATE_MEANING } from "../../../utils/constants";

const buildRefundRequestFilter = (params: any, currentUser: any) => {
    const filter: { [k: string]: any } = {};

    filter.isDelete = { $ne: true };
    filter["merchantInfo.merchantId"] = currentUser.merchantId;

    if (params.merchantEmail) {
        filter["merchantInfo.merchantEmail"] = params.merchantEmail;
    }

    const directFields = ["state", "processState", "orderId", "merchantTransId", "paymentId", "billId", "tranHisId"];
    directFields.forEach(field => {
        if (params[field]) {
            if (field === "paymentId" || field === "billId") {
                filter[field] = params[field].toString();
            } else {
                filter[field] = params[field];
            }
        }
    });

    const dateFr = new Date(params.dateFr);
    const dateTo = new Date(params.dateTo);

    filter.createdAt = {};
    filter.createdAt.$gte = dateFr;
    filter.createdAt.$lte = dateTo;

    return filter;
};

/**
 * Validate params
 */
export const validate = (params: any, langCode: string = "vi"): RefundRequestExportParams => {
    const validatedParams = validateParams<RefundRequestExportParams>(
        RefundRequestExportParams,
        params || {},
        langCode
    );
    return validatedParams;
};

/**
 * Build export config
 */
export const getConfigWithUser = (params: any, currentUser: any, langCode: string = "vi"): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildRefundRequestFilter(validatedParams, currentUser);

    return {
        query: new GetAllRefundRequestForCurrentMerchantExportQuery(filter, { createdAt: -1 }),
        columns: [
            { vi: "STT", en: "No" },
            { vi: "Mã đơn hàng", en: "Payment bill ID" },
            { vi: "Mã thanh toán", en: "Payment code" },
            { vi: "Mã hoàn tiền", en: "Refund ID" },
            { vi: "Số tiền thanh toán", en: "Paid amount" },
            { vi: "Số tiền hoàn lại", en: "Refund amount" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Ngày cập nhật", en: "Updated at " }
        ],
        fileName: {
            vi: moment().format("DD-MM-YYYY") + "_Lich_Su_Hoan_Tien",
            en: moment().format("DD-MM-YYYY") + "_Refund_Request_History"
        },
        maxRecords: 2_000_000
    };
};

/**
 * Transform row
 */
export const transformRow = (
    item: any,
    rowIndex: number,
    langCode: string = "vi"
): any[] => {
    const stateMeaning = REFUND_REQUEST_STATE_MEANING[item.state]?.[langCode];

    const lastUpdatedAt = item.lastUpdatedAt
        ? moment(item.lastUpdatedAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss")
        : "";

    return [
        rowIndex,
        item.orderId || "",
        item.paymentId || "",
        item.tranHisId || "",
        item.paidAmount || 0,
        item.refundAmount || 0,
        stateMeaning || item.state,
        lastUpdatedAt
    ];
};
