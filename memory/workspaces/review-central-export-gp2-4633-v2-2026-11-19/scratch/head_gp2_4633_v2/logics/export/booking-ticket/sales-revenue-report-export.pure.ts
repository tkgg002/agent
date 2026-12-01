import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { SalesRevenueReportExportParams } from "../../../data-transfers/params";
import { GetAllSalesRevenueReportExportQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { ORDER_STATUS } from "../../../utils/constants";

const buildSalesRevenueReportExportFilter = (params: SalesRevenueReportExportParams) => {
    const filter: any = {
        "statusTicket.status": { $in: [ORDER_STATUS[4].value, ORDER_STATUS[5].value] }
    };

    if (params.inDay) {
        const startOfDay = new Date(params.inDay);
        const endOfDay = new Date(startOfDay.getTime() + 86400000);
        filter.createdAt = { $gte: startOfDay, $lt: endOfDay };
    } else if (params.dateFr && params.dateTo) {
        filter.createdAt = {
            $gte: new Date(params.dateFr),
            $lte: new Date(params.dateTo)
        };
    }

    if (params.orderId) {
        filter["paymentInfo.orderId"] = params.orderId;
    }

    if (params.transId) {
        filter["paymentInfo.transId"] = params.transId;
    }

    if (params.TicketCode) {
        filter["statusTicket.code"] = params.TicketCode;
    }

    return filter;
};

export const validate = (params: any, langCode: string): SalesRevenueReportExportParams =>
    validateParams<SalesRevenueReportExportParams>(SalesRevenueReportExportParams, params || {}, langCode);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildSalesRevenueReportExportFilter(validatedParams);

    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    return {
        query: new GetAllSalesRevenueReportExportQuery(filter, { createdAt: -1 }),
        columns: [
            { vi: "STT", en: "No" },
            { vi: "Mã đơn hàng", en: "order code" },
            { vi: "Mã GD", en: "Transaction code" },
            { vi: "Mã vé", en: "Ticket Code" },
            { vi: "Số ghế", en: "Seats" },
            { vi: "Số tiền", en: "Price" },
            { vi: "Khuyến mại", en: "Promotion" },
            { vi: "Phải thanh toán", en: "Payable" },
            { vi: "Ngày xuất vé", en: "Ticket Issuance Date" }
        ],
        fileName: {
            vi: `${dateStr}_Bao_cao_doanh_thu_ban_ve`,
            en: `${dateStr}_Sales_Revenue_Report`
        },
        maxRecords: 2_000_000,
        getSummaryRow: (chunkData: any[], currentSummary: any) => {
            const summary = currentSummary || {
                seat: 0,
                amount: 0,
                promotion: 0,
                payable: 0
            };

            chunkData.forEach(item => {
                const infoTickets = item.infoTicket || [];

                summary.seat += infoTickets.reduce((acc: number, cur: any) => acc + (cur.numOfTicket || 0), 0);
                summary.amount += infoTickets.reduce((acc: number, cur: any) => acc + (cur.priceInfo?.moneyOriginal || 0), 0);
                summary.promotion += infoTickets.reduce((acc: number, cur: any) => acc + (cur.priceInfo?.moneyPromotion || 0), 0);
                summary.payable += infoTickets.reduce((acc: number, cur: any) => acc + (cur.priceInfo?.money || 0), 0);
            });

            return summary;
        },
        formatSummary: (finalSummary: any) => {
            const s = finalSummary || { seat: 0, amount: 0, promotion: 0, payable: 0 };
            const label = langCode === "vi" ? "Tổng Cộng" : "Total";

            return [
                "", "", "", label,
                s.seat.toString(),
                s.amount.toString(),
                s.promotion.toString(),
                s.payable.toString(),
                ""
            ];
        }
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const infoTickets = item.infoTicket || [];

    const ticketSeatNumber = infoTickets.reduce((acc: number, cur: any) => acc + (cur.numOfTicket || 0), 0);
    const ticketAmount = infoTickets.reduce((acc: number, cur: any) => acc + (cur.priceInfo?.moneyOriginal || 0), 0);
    const ticketAmountPromotion = infoTickets.reduce((acc: number, cur: any) => acc + (cur.priceInfo?.moneyPromotion || 0), 0);
    const ticketAmountPayable = infoTickets.reduce((acc: number, cur: any) => acc + (cur.priceInfo?.money || 0), 0);

    return [
        rowIndex,
        item.paymentInfo?.orderId || "",
        item.paymentInfo?.transId || "",
        item.statusTicket?.code || "",
        ticketSeatNumber,
        ticketAmount,
        ticketAmountPromotion,
        ticketAmountPayable,
        item.createdAt ? moment(item.createdAt).format("DD/MM/YYYY") : ""
    ];
};
