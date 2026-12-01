// Pure functions cho RefundRequestExport logic
import moment from "moment";
import _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllRefundRequestExportQuery } from "../../../domain/queries";
import { RefundRequestExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import { REFUND_REQUEST_STATE_MEANING } from "../../../utils/constants";

const buildRefundRequestFilter = (params: any) => {
    const filter: { [k: string]: any } = {};

    filter.isDelete = { $ne: true };

    if (params?.merchantId) {
        filter["merchantInfo.merchantId"] = params.merchantId;
    }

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

    if (params.dateFr && params.dateTo) {
        filter.createdAt = {
            $gte: new Date(params.dateFr),
            $lte: new Date(params.dateTo)
        };
    }

    return filter;
};

/**
 * Validate refund request export params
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
export const getConfig = (params: any, langCode: string = "vi"): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildRefundRequestFilter(validatedParams);

    return {
        query: new GetAllRefundRequestExportQuery(filter, { createdAt: -1 }),
        columns: [
            { vi: "STT", en: "No" },
            { vi: "Tài khoản merchant", en: "Merchant account" },
            { vi: "Mã đơn hàng", en: "Order ID" },
            { vi: "Mã đơn hàng của merchant", en: "Merchant Order ID" },
            { vi: "Mã thanh toán", en: "Payment transID" },
            { vi: "Mã hoàn tiền", en: "Refund transID" },
            { vi: "Số tiền thanh toán", en: "Paid amount" },
            { vi: "Số tiền hoàn lại", en: "Refund amount" },
            { vi: "Mã đối tác", en: "Partner code" },
            { vi: "Trạng thái yêu cầu", en: "Request status" },
            { vi: "Trạng thái giao dịch", en: "Transaction status" },
            { vi: "Connector", en: "Connector" },
            { vi: "Ngày tạo", en: "Created at" },
            { vi: "Ngày cập nhật", en: "Updated at" },
            { vi: "Kênh hoàn tiền", en: "Refund channel" },
            { vi: "Tài khoản nhận", en: "Received number" },
            { vi: "Ngân hàng", en: "Received bank name" }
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

    const createdAt = item.createdAt
        ? moment(item.createdAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss")
        : "";
    const lastUpdatedAt = item.lastUpdatedAt
        ? moment(item.lastUpdatedAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss")
        : "";

    const receivedChannel = item.refundTargetSource?.type || "";
    const receivedNumber = item.refundTargetSource?.accountNumber || "";
    const receivedBankName = item.refundTargetSource?.bankName || "";

    return [
        rowIndex,
        item.merchantInfoEmail || "",
        item.orderId || "",
        item.merchantTransId || "",
        item.paymentId || "",
        item.tranHisId || "",
        item.paidAmount || 0,
        item.refundAmount || 0,
        item.partnerCode || "",
        stateMeaning || item.state,
        item.processState || "",
        item.bankConnector || "",
        createdAt,
        lastUpdatedAt,
        receivedChannel,
        receivedNumber,
        receivedBankName
    ];
};
