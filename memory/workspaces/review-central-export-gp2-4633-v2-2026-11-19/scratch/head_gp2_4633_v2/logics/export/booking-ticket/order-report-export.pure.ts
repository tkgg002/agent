import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { OrderReportExportParams } from "../../../data-transfers/params/booking-ticket/order-report-export.params";
import { GetAllOrderReportExportQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { ORDER_STATUS } from "../../../utils/constants";

const buildOrderReportExportFilter = (params: OrderReportExportParams) => {
    const filter: any = {
        "statusTicket.status": { $in: [ORDER_STATUS[4].value, ORDER_STATUS[5].value] }
    };

    if (params.inDay) {
        filter.createdAt = new Date(params.inDay);
    }

    if (params.statusCode) {
        filter["statusTicket.status"] = Number.parseInt(params.statusCode, 10);
    }

    if (params.dateFr) {
        const dateFr = new Date(params.dateFr);
        if (!isNaN(dateFr.getTime())) {
            filter.createdAt = { ...filter.createdAt, $gt: dateFr };
        }
    }

    if (params.dateTo) {
        const dateTo = new Date(params.dateTo);
        if (!isNaN(dateTo.getTime())) {
            filter.createdAt = { ...filter.createdAt, $lt: dateTo };
        }
    }

    if (params.orderId) {
        filter["paymentInfo.orderId"] = params.orderId;
    }

    if (params.ticketName) {
        filter["orderOwner.fullName"] = params.ticketName;
    }

    if (params.ticketPhone) {
        filter["orderOwner.phone"] = params.ticketPhone;
    }

    if (params.transId) {
        filter["paymentInfo.transId"] = params.transId;
    }

    if (params.ticketContact) {
        filter["infoContact.userName"] = { $regex: ".*" + params.ticketContact.trim() + ".*", $options: "i" };
    }

    if (params.ticketPhoneContact) {
        filter["infoContact.phone"] = params.ticketPhoneContact;
    }

    if (params.ticketCode) {
        filter["statusTicket.code"] = params.ticketCode;
    }
    return filter;
};

export const validate = (params: any, langCode: string): OrderReportExportParams =>
    validateParams<OrderReportExportParams>(OrderReportExportParams, params || {}, langCode);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildOrderReportExportFilter(validatedParams);
    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    let sort: any = { createdAt: -1 };
    if (params.sortBy && params.sortType) {
        sort = { [params.sortBy]: parseInt(params.sortType, 10) };
    }

    return {
        query: new GetAllOrderReportExportQuery(filter, sort),
        columns: [
            { vi: "STT", en: "No" },
            { vi: "Họ và tên người mua", en: "Full name" },
            { vi: "SĐT", en: "Phone number" },
            { vi: "Người liên hệ", en: "Contact the user" },
            { vi: "SĐT liên hệ", en: "Phone number contact" },
            { vi: "Mã Vé", en: "Ticket code" },
            { vi: "SL ghế", en: "Number of seats" },
            { vi: "Số tiền", en: "Ticket amount" },
            { vi: "Khuyến mại", en: "Promo amount" },
            { vi: "Phải thanh toán", en: "Payable amount" },
            { vi: "Mã đơn hàng", en: "Order code" },
            { vi: "Mã GD", en: "Transaction code" },
            { vi: "Ngày xuất vé", en: "Issuance date" }
        ],
        fileName: {
            vi: `${dateStr}_Bao_cao_danh_sach_ve_ghe_da_ban`,
            en: `${dateStr}_Sold_tickets_report`
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const infoTicket = item.infoTicket || [];

    const ticketSeatNumber = infoTicket.reduce((acc: number, cur: any) => acc + (cur.numOfTicket || 0), 0);
    const ticketAmount = infoTicket.reduce((acc: number, cur: any) => acc + (cur.priceInfo?.moneyOriginal || 0), 0);
    const ticketAmountPromotion = infoTicket.reduce((acc: number, cur: any) => acc + (cur.priceInfo?.moneyPromotion || 0), 0);
    const ticketAmountPayable = infoTicket.reduce((acc: number, cur: any) => acc + (cur.priceInfo?.money || 0), 0);

    return [
        rowIndex,
        item.orderOwner?.fullName || "",
        item.orderOwner?.phone || "",
        item.infoContact?.userName || "",
        item.infoContact?.phone || "",
        item.statusTicket?.code || "",
        ticketSeatNumber,
        ticketAmount,
        ticketAmountPromotion,
        ticketAmountPayable,
        item.paymentInfo?.orderId || "",
        item.paymentInfo?.transId || "",
        item.createdAt ? moment(item.createdAt).format("DD/MM/YYYY") : ""
    ];
};
