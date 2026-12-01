import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { OrderExportParams } from "../../../data-transfers/params/booking-ticket/order-export.params";
import { GetAllOrderExportQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { ORDER_STATUS } from "../../../utils/constants";

const buildOrderExportFilter = (params: OrderExportParams) => {
    const filter: any = {};

    filter["statusTicket.status"] = { $in: [ORDER_STATUS[4].value, ORDER_STATUS[5].value] };

    if (params.statusCode) {
        filter["statusTicket.status"] = {
            ...filter["statusTicket.status"],
            $eq: parseInt(params.statusCode, 10)
        };
    }

    if (params.ticketName) {
        filter["orderOwner.fullName"] = params.ticketName;
    }

    if (params.ticketPhone) {
        filter["orderOwner.phone"] = params.ticketPhone;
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

    return filter;
};

export const validate = (params: any, langCode: string): OrderExportParams =>
    validateParams<OrderExportParams>(OrderExportParams, params || {}, langCode);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildOrderExportFilter(validatedParams);

    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    return {
        query: new GetAllOrderExportQuery(filter, { createdAt: -1 }),
        columns: [
            { vi: "STT", en: "Order" },
            { vi: "Họ và tên", en: "Full Name" },
            { vi: "Số điện thoại", en: "Phone" },
            { vi: "Người liên hệ", en: "Contact the user" },
            { vi: "SĐT liên hệ", en: "Contact phone" },
            { vi: "Mã giao dịch ví", en: "Transaction ID" },
            { vi: "Mã đặt chỗ", en: "Ticket code" },
            { vi: "Ngày khởi hành", en: "Departure date" },
            { vi: "Tuyến", en: "Route name" },
            { vi: "Điểm đi", en: "Origin name" },
            { vi: "Điểm đến", en: "Destination name" },
            { vi: "Loại chuyến", en: "Round-trip" },
            { vi: "Số lượng ghế", en: "Ticket seat number" },
            { vi: "Số tiền", en: "Ticket amount" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Phí hủy", en: "Refund fee" },
            { vi: "Tiền hoàn", en: "Refund amount" },
            { vi: "Lý do hủy", en: "Refund reason" },
            { vi: "Ngày xuất vé", en: "Ticket issuance date" }
        ],
        fileName: {
            vi: `${dateStr}_Danh_sach_ve_da_ban`,
            en: `${dateStr}_Booking_ticket_list`
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    let ticketAmount = 0;
    let numOfTicket = 0;
    const infoTickets = item.infoTicket || [];

    for (const ticket of infoTickets) {
        ticketAmount += ticket?.priceInfo?.moneyOriginal || 0;
        numOfTicket += ticket?.numOfTicket || 0;
    }

    const firstTicket = infoTickets[0] || {};
    const statusObj = ORDER_STATUS.find(x => x.value === item?.statusTicket?.status);
    const statusLabel = statusObj ? statusObj.label[langCode] : "";
    const roundTrip = infoTickets.length > 1 ? (langCode === "vi" ? "Vé khứ hồi" : "Round trip") : "";

    const formatDate = (date: any) => date ? moment(date).format("DD/MM/YYYY HH:mm") : "";

    return [
        rowIndex,
        item.orderOwner?.fullName || "",
        item.orderOwner?.phone || "",
        item.infoContact?.userName || "",
        item.infoContact?.phone || "",
        item.paymentInfo?.transId || "",
        item.statusTicket?.code || "",
        firstTicket.departureDate || "",
        firstTicket.routeName || "",
        firstTicket.originName || "",
        firstTicket.destName || "",
        roundTrip,
        numOfTicket,
        ticketAmount,
        statusLabel,
        item.refundInfo?.refundFee || "",
        item.refundInfo?.total || "",
        item.refundInfo?.reason || "",
        formatDate(item.createdAt)
    ];
};
