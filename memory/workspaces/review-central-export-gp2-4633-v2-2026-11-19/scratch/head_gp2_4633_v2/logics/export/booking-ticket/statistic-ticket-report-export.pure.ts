import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { StatisticTicketReportExportParams } from "../../../data-transfers/params";
import { GetAllStatisticTicketReportExportQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { ORDER_STATUS } from "../../../utils/constants";

const buildStatisticTicketReportExportPipeline = (params: StatisticTicketReportExportParams) => {

    const filter: any = {};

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

    const sort: any = params.sortBy && params.sortType
        ? { [params.sortBy]: parseInt(params.sortType, 10) }
        : { _id: -1 };

    const pipeline = [
        { $match: filter },
        {
            $project: {
                orderOwner: 1,
                infoContact: 1,
                infoTicket: 1,
                refundInfo: 1,
                statusTicket: 1,
                createdAt: 1
            }
        },
        {
            $group: {
                _id: {
                    $dateToString: {
                        format: "%Y-%m-%dT00:00:00",
                        date: "$createdAt"
                    }
                },
                success: {
                    $sum: {
                        $cond: [{ $eq: ["$statusTicket.status", ORDER_STATUS[4].value] }, 1, 0]
                    }
                },
                cancelled: {
                    $sum: {
                        $cond: [{ $eq: ["$statusTicket.status", ORDER_STATUS[5].value] }, 1, 0]
                    }
                },
                amountsold: {
                    $sum: {
                        $cond: [
                            {
                                $or: [
                                    { $eq: ["$statusTicket.status", ORDER_STATUS[4].value] },
                                    { $eq: ["$statusTicket.status", ORDER_STATUS[5].value] }
                                ]
                            },
                            { $sum: "$infoTicket.priceInfo.money" },
                            0
                        ]
                    }
                },
                amountcancel: {
                    $sum: {
                        $cond: [
                            { $eq: ["$statusTicket.status", ORDER_STATUS[5].value] },
                            { $sum: "$refundInfo.total" },
                            0
                        ]
                    }
                }
            }
        },
        {
            $addFields: {
                totalRevenue: { $subtract: ["$amountsold", "$amountcancel"] }
            }
        },
        { $sort: sort }
    ];

    return pipeline;
};

export const validate = (params: any, langCode: string): StatisticTicketReportExportParams =>
    validateParams<StatisticTicketReportExportParams>(StatisticTicketReportExportParams, params || {}, langCode);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const pipeline = buildStatisticTicketReportExportPipeline(validatedParams);
    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();
    return {
        query: new GetAllStatisticTicketReportExportQuery(pipeline),

        columns: [
            { vi: "STT", en: "No" },
            { vi: "Ngày tháng", en: "Date" },
            { vi: "Thành công", en: "Success" },
            { vi: "Đã hủy", en: "Canceled" },
            { vi: "Số tiền đã bán", en: "Amount Sold" },
            { vi: "Số tiền phải hoàn/hủy", en: "Amount Cancel" },
            { vi: "Tổng doanh thu", en: "Total Revenue" }
        ],
        fileName: {
            vi: `${dateStr}_Bao_cao_thong_ke_so_luong_ve`,
            en: `${dateStr}_Statistical_report_on_number_of_tickets`
        },
        maxRecords: 2_000_000,
        chunkSize: 30,
        getSummaryRow: (chunkData: any[], currentSummary: any) => {
            const summary = currentSummary || {
                success: 0,
                cancelled: 0,
                amountSold: 0,
                amountCancel: 0,
                totalRevenue: 0
            };

            chunkData.forEach(item => {
                summary.success += Number(item.success || 0);
                summary.cancelled += Number(item.cancelled || 0);
                summary.amountSold += Number(item.amountsold || 0);
                summary.amountCancel += Number(item.amountcancel || 0);
                summary.totalRevenue += Number(item.totalRevenue || 0);
            });

            return summary;
        },

        formatSummary: (finalSummary: any) => {
            const s = finalSummary || { success: 0, cancelled: 0, amountSold: 0, amountCancel: 0, totalRevenue: 0 };
            const label = langCode === "vi" ? "Tổng" : "Total";

            return [
                "",
                label,
                s.success.toString(),
                s.cancelled.toString(),
                s.amountSold.toString(),
                s.amountCancel.toString(),
                s.totalRevenue.toString()
            ];
        }
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => [
        rowIndex,
        item._id ? moment(item._id).format("DD/MM/YYYY") : "",
        item.success || 0,
        item.cancelled || 0,
        item.amountsold || 0,
        item.amountcancel || 0,
        item.totalRevenue || 0
    ];
