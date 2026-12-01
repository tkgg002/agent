import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { ReconciliationReportExportParams } from "../../../data-transfers/params/merchant/reconciliation-report-export.params";
import { GetAllReconciliationReportExportQuery } from "../../../domain/queries";
import { GetMerchantQuery } from "../../../domain/queries";
import { GetListMerchantByIdsQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { RECONCILE_REPORT_STATUS } from "../../../utils/constants";

const buildReconciliationReportExportFilter = async (params: ReconciliationReportExportParams, queryExecutor?: (q: any) => Promise<any>) => {
    const filter: any = {
        $or: [
            { totalBill: { $gt: 0 } },
            { totalRefund: { $gt: 0 } }
        ],
        createdAt: {
            $gte: new Date(params.dateFr),
            $lte: new Date(params.dateTo)
        }
    };

    if (params.code) {
        filter.code = params.code;
    }

    if (params.state) {
        filter.state = params.state;
    }

    if (params.merchantEmail && queryExecutor) {
        const filterMerchant: any = {
            isDelete: { $ne: true }
        };
        filterMerchant.merchantEmail = params.merchantEmail;
        const merchantQuery = new GetMerchantQuery(filterMerchant);
        const merchantInfo = await queryExecutor(merchantQuery);
        const merchantData = merchantInfo?.data;
        filter.merchantId = merchantData?._id?.toString();
    }

    if (params.reconciliationNegative) {
        filter.totalAmount = { $lt: 0 };
    }

    return filter;
};

export const validate = (params: any, langCode: string): ReconciliationReportExportParams =>
    validateParams<ReconciliationReportExportParams>(ReconciliationReportExportParams, params || {}, langCode);

export const getConfig = async (params: any, langCode: string, queryExecutor: (query: any) => Promise<any>): Promise<ExportConfig> => {
    const validatedParams = validate(params, langCode);
    const filter = await buildReconciliationReportExportFilter(validatedParams, queryExecutor);

    const dateStr = moment().format("DD-MM-YYYY");

    return {
        query: new GetAllReconciliationReportExportQuery(filter, { createdAt: -1 }),

        subQueryClass: GetListMerchantByIdsQuery,

        buildSubQueryParams: (primaryData: any[]) => {
            const listId = [...new Set(primaryData.map(c => c.merchantId.toString()))];
            return listId;
        },

        mergeData: (reconciles: any[], merchants: any[]) => {
            if (!merchants || merchants.length === 0) { return reconciles; }
            const merchantMap = new Map(merchants.map(m => [m._id.toString(), m]));
            return reconciles.map(item => {
                const merchant = item.merchantId ? merchantMap.get(item.merchantId.toString()) : null;
                return {
                    ...item,
                    merchantEmail: merchant ? merchant.merchantEmail : ""
                };
            });
        },

        columns: [
            { vi: "STT", en: "No." },
            { vi: "Mã đối soát", en: "Reconciliation code" },
            { vi: "Tài khoản merchant", en: "Merchant account" },
            { vi: "Kỳ đối soát", en: "Reconciliation period" },
            { vi: "Tổng số giao dịch", en: "Transaction" },
            { vi: "Tổng tiền thanh toán", en: "Total Payment Bill Amount" },
            { vi: "Số giao dịch hoàn", en: "Rufund transaction" },
            { vi: "Tổng tiền hoàn", en: "Refund amount" },
            { vi: "Phí dịch vụ", en: "Fee" },
            { vi: "Số tiền sau đối soát", en: "After reconcile amount" },
            { vi: "Công nợ sau đối soát", en: "After settlement debt" },
            { vi: "Số tiền nhận thực tế", en: "Total amount" },
            { vi: "Trạng thái", en: "Status" }
        ],
        fileName: {
            vi: `${dateStr}_Goopay_Doi_Soat`,
            en: `${dateStr}_Goopay_Reconciliation`
        },
        chunkSize: 500,
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const status = RECONCILE_REPORT_STATUS.find(x => x.value === item.state);
    const statusLabel = status ? status.label[langCode] : item.state;

    const startPeriod = item.startTime ? moment(item.startTime).utcOffset(7).format("DD-MM-YYYY") : "";
    const endPeriod = item.endTime ? moment(item.endTime).utcOffset(7).format("DD-MM-YYYY") : "";
    const period = `${startPeriod} => ${endPeriod}`;
    const totalAmount = item.totalAmount || 0;
    const settlementDebt = item.settlementDebt || 0;
    let actualReceived = totalAmount - settlementDebt;
    if (actualReceived < 0) { actualReceived = 0; }

    return [
        rowIndex,
        item.code || "",
        item.merchantEmail || "",
        period,
        (item.totalBill || 0) + (item.totalRefund || 0),
        item.totalBillPaidAmount || 0,
        item.totalRefund || 0,
        item.totalRefundAmount || 0,
        item.totalFee || 0,
        totalAmount,
        settlementDebt,
        actualReceived,
        statusLabel
    ];
};
