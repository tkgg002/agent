import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { ErrorTicketReportExportParams } from "../../../data-transfers/params";
import { GetAllTicketReportExportQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { ORDER_STATUS, HANDLER_ERROR_STATUS } from "../../../utils/constants";

const buildErrorTicketReportExportFilter = (params: ErrorTicketReportExportParams) => {
    const filter: any = {};

    filter["statusTicket.status"] = ORDER_STATUS[3].value;

    if (params.inDay) {
        filter.updatedAt = params.inDay;
    }

    if (params.orderId) {
        filter["paymentInfo.orderId"] = params.orderId;
    }

    if (params.transId) {
        filter["paymentInfo.transId"] = params.transId;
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

const SELECT_FIELDS = {
    _id: 1,
    orderOwner: 1,
    infoContact: 1,
    infoTicket: 1,
    statusTicket: 1,
    refundInfo: 1,
    createdAt: 1,
    updatedAt: 1
};

export const validate = (params: any, langCode: string): ErrorTicketReportExportParams =>
    validateParams<ErrorTicketReportExportParams>(ErrorTicketReportExportParams, params || {}, langCode);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildErrorTicketReportExportFilter(validatedParams);
    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    let sort: any = { updatedAt: -1 };
    if (params.sortBy && params.sortType) {
        sort = { [params.sortBy]: parseInt(params.sortType, 10) };
    }

    return {
        query: new GetAllTicketReportExportQuery(filter, sort, SELECT_FIELDS),
        columns: [
            { vi: "STT", en: "No" },
            { vi: "Họ và tên người mua", en: "Full name" },
            { vi: "SĐT", en: "Phone number" },
            { vi: "Người liên hệ", en: "Contact the user" },
            { vi: "SĐT liên hệ", en: "Phone number contact" },
            { vi: "Mã Vé", en: "Ticket code" },
            { vi: "SL ghế", en: "Number of seats" },
            { vi: "Số tiền", en: "Ticket amount" },
            { vi: "Trạng thái xử lý", en: "Processing status" },
            { vi: "Ngày tạo", en: "Date created" }
        ],
        fileName: {
            vi: `${dateStr}_Bao_Cao_Danh_Sach_Ve_Loi`,
            en: `${dateStr}_Error_Ticket_Report`
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const infoTickets = item.infoTicket || [];

    const ticketSeatNumber = infoTickets.reduce((acc: number, cur: any) => acc + (cur.numOfTicket || 0), 0);
    const ticketAmount = infoTickets.reduce((acc: number, cur: any) => acc + (cur.priceInfo?.moneyOriginal || 0), 0);
    const handlerErrorStatusObj = HANDLER_ERROR_STATUS.find(x => x.value === item?.refundInfo?.status);
    const handlerErrorStatusLabel = handlerErrorStatusObj ? handlerErrorStatusObj.label[langCode] : "";

    return [
        rowIndex,
        item.orderOwner?.fullName || "",
        item.orderOwner?.phone || "",
        item.infoContact?.userName || "",
        item.infoContact?.phone || "",
        item.statusTicket?.code || "",
        ticketSeatNumber,
        ticketAmount,
        handlerErrorStatusLabel,
        item.createdAt ? moment(item.createdAt).format("DD/MM/YYYY") : ""
    ];
};
