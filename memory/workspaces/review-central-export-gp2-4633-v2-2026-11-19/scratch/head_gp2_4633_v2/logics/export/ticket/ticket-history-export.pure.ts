import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { TicketHistoryExportParams } from "../../../data-transfers/params";
import { GetAllTicketHistoryExportQuery } from "../../../domain/queries";
import { GetListCategoryByIdsQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { TICKET_STATUS, TICKET_STATUS_ENUM } from "../../../utils/constants";

const buildTicketHistoryExportFilter = (params: TicketHistoryExportParams) => {
    const filter: any = {
        createdAt: {
            $gte: new Date(params.dateFr),
            $lte: new Date(params.dateTo)
        }
    };

    if (params.ownerId) {
        filter.personInCharges = params.ownerId;
    }

    if (params.supportId) {
        filter.supportId = params.supportId;
    }

    if (params.status) {
        filter.status = params.status;
    }

    return filter;
};

export const validate = (params: any, langCode: string): TicketHistoryExportParams =>
    validateParams<TicketHistoryExportParams>(TicketHistoryExportParams, params || {}, langCode);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildTicketHistoryExportFilter(validatedParams);

    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    return {
        query: new GetAllTicketHistoryExportQuery(filter, { createdAt: -1 }),
        subQueryClass: GetListCategoryByIdsQuery,
        buildSubQueryParams: (primaryData: any[]) => {
            const allIds = primaryData.flatMap(item => [
                item.supportId,
                item.comments?.[0]?.categoryId
            ]);
            return [...new Set(allIds)].filter(Boolean) as string[];
        },
        mergeData: (tickets: any[], categories: any[]) => {
            if (!categories || categories.length === 0) { return tickets; }
            const categoryMap = new Map(categories.map(c => [c.id.toString(), c]));

            return tickets.map(item => {
                const supportCat = item.supportId ? categoryMap.get(item.supportId.toString()) : null;

                let requestCat = null;
                if (item.status === TICKET_STATUS_ENUM.CLOSED && item.comments && item.comments.length > 0) {
                    const catId = item.comments[0].categoryId;
                    if (catId) {
                        requestCat = categoryMap.get(catId.toString());
                    }
                }

                return {
                    ...item,
                    supportTypeName: supportCat ? supportCat.name : null,
                    requestTypeName: requestCat ? requestCat.name : null
                };
            });
        },
        columns: [
            { vi: "STT", en: "No." },
            { vi: "Thời gian yêu cầu", en: "Request time" },
            { vi: "Mã yêu cầu", en: "Ticket Id" },
            { vi: "Tài khoản", en: "Account" },
            { vi: "Loại hỗ trợ", en: "Support type" },
            { vi: "Loại yêu cầu", en: "Request type" },
            { vi: "Nội dung", en: "Content" },
            { vi: "Trạng thái", en: "Status" }
        ],
        fileName: {
            vi: `${dateStr}_Yeu_cau_ho_tro`,
            en: `${dateStr}_Ticket_History`
        },
        chunkSize: 500,
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const statusObj = TICKET_STATUS.find(x => x.value === item.status);
    const statusLabel = statusObj ? statusObj.label[langCode] : item.status;

    const supportType = item.supportTypeName ? item.supportTypeName[langCode] : "";
    const requestType = item.requestTypeName ? item.requestTypeName[langCode] : "";

    return [
        rowIndex,
        item.createdAt ? moment(item.createdAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss") : "",
        item.ticketId || "",
        item.ticketOwner?.userName || "",
        supportType,
        requestType,
        item.content || "",
        statusLabel
    ];
};
