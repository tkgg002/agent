import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { PayoutRequestExportParams } from "../../../data-transfers/params/merchant/payout-request-export.params";
import { GetAllPayoutRequestExportQuery } from "../../../domain/queries";
import { GetListTransHisByTransIdQuery } from "../../../domain/queries";
import { GetMerchantQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { WITHDRAWAL_STATUS_LIST, TRANSACTION_STATUS_LIST } from "../../../utils/constants";

const buildPayoutRequestExportFilter = async (params: PayoutRequestExportParams, queryExecutor?: (q: any) => Promise<any>) => {
    const filter: any = {
        isDelete: { $ne: true }
    };

    if (params.dateFr && params.dateTo) {
        filter.createdAt = {
            $gte: new Date(params.dateFr),
            $lte: new Date(params.dateTo)
        };
    }

    if (params.merchantAccount && queryExecutor) {
        const filterMerchant: any = {
            isDelete: { $ne: true }
        };
        filterMerchant.merchantEmail = params.merchantAccount;
        const merchantQuery = new GetMerchantQuery(filterMerchant);
        const merchantInfo = await queryExecutor(merchantQuery);
        const merchantData = merchantInfo?.data;
        filter.merchantId = merchantData?._id?.toString();
    }

    if (params.status) {
        filter.status = params.status;
    }

    if (params.reqCode) {
        filter.reqCode = params.reqCode;
    }
    return filter;
};

export const validate = (params: any, langCode: string): PayoutRequestExportParams =>
    validateParams<PayoutRequestExportParams>(PayoutRequestExportParams, params || {}, langCode);

export const getConfig = async (params: any, langCode: string, queryExecutor?: (q: any) => Promise<any>): Promise<ExportConfig> => {
    const validatedParams = validate(params, langCode);
    const filter = await buildPayoutRequestExportFilter(validatedParams, queryExecutor);

    const dateStr = moment().format("DD-MM-YYYY");

    return {
        query: new GetAllPayoutRequestExportQuery(filter, { createdAt: -1 }),
        subQueryClass: GetListTransHisByTransIdQuery,
        buildSubQueryParams: (primaryData: any[]) => {
            const listTransId = [...new Set(primaryData.map(c => c.transInfo?.transId).filter(Boolean))];
            return listTransId;
        },
        mergeData: (payoutRequests: any[], transactions: any[]) => {
            if (!transactions || transactions.length === 0) { return payoutRequests; }
            const transMap = new Map(transactions.map(t => [t.transId, t]));
            return payoutRequests.map(item => {
                const transId = item?.transInfo?.transId;
                const transObj = transId ? transMap.get(transId) : null;
                return {
                    ...item,
                    cashOutTransStatus: transObj ? transObj.status : null
                };
            });
        },
        columns: [
            { vi: "STT", en: "No" },
            { vi: "Ngày tạo", en: "Created at" },
            { vi: "Mã yêu cầu", en: "Request ID" },
            { vi: "Tài khoản merchant", en: "Merchant account" },
            { vi: "Tên merchant", en: "Merchant name" },
            { vi: "Rút về", en: "Target" },
            { vi: "Chi nhánh", en: "Branch" },
            { vi: "Số tài khoản", en: "Account number" },
            { vi: "Tên tài khoản", en: "Account name" },
            { vi: "Số tiền", en: "Amount" },
            { vi: "Trạng thái yêu cầu rút tiền", en: "State payout request" },
            { vi: "Trạng thái giao dịch rút tiền", en: "State transaction payout request" }
        ],
        fileName: {
            vi: `${dateStr}_yeu_cau_rut_tien`,
            en: `${dateStr}_Payout_request`
        },
        chunkSize: 500,
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const statusPayout = WITHDRAWAL_STATUS_LIST.find(x => x.value === item.status);
    const statusPayoutLabel = statusPayout ? statusPayout.label[langCode] : "";

    const statusCashOut = TRANSACTION_STATUS_LIST.find(x => x.value === item.cashOutTransStatus);
    const statusCashOutLabel = statusCashOut ? statusCashOut.label[langCode] : "";

    return [
        rowIndex,
        item.createdAt ? moment(item.createdAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss") : "",
        item.reqCode || "",
        item.merchantEmail || "",
        item.merchantName || "",
        item.payoutInfo?.name || "",
        item.payoutInfo?.branch || "",
        item.payoutInfo?.accountNumber || "",
        item.payoutInfo?.accountName || "",
        item.value || 0,
        statusPayoutLabel,
        statusCashOutLabel
    ];
};
