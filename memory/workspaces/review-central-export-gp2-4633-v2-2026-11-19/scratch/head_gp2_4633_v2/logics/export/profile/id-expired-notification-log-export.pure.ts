import moment from "moment";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllIDExpiredNotificationLogExportQuery } from "../../../domain/queries";
import { IDExpiredNotificationLogExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";

interface NotificationLogParams {
    sentFrom: string;
    sentTo: string;
    sentStatus?: string;
    type?: string;
    phone?: string;
    expiredAtFrom?: string;
    expiredAtTo?: string;
    sortBy?: string;
    sortType?: string;
}

const buildFilter = (params: NotificationLogParams) => {
    const logFilter: any = {};
    const idExpiredFilter: any = {};

    if (params.sentStatus) {logFilter.status = params.sentStatus;}

    if (params.sentFrom && params.sentTo) {
        logFilter.sentAt = {
            $gte: new Date(params.sentFrom),
            $lte: new Date(params.sentTo)
        };
    }

    if (params.type) {idExpiredFilter.type = params.type;}
    if (params.phone) {idExpiredFilter.phone = params.phone;}
    if (params.expiredAtFrom && params.expiredAtTo) {
        idExpiredFilter.expiredAt = {
            $gte: new Date(params.expiredAtFrom),
            $lte: new Date(params.expiredAtTo)
        };
    }

    return { logFilter, idExpiredFilter };
};

const buildSort = (params: NotificationLogParams): object =>
    params.sortBy && params.sortType ? {
        [`${params.sortBy}`]: parseInt(params.sortType, 10)
    } : { sentAt: -1 };

export const validate = (params: any, langCode: string = "vi"): NotificationLogParams => validateParams<NotificationLogParams>(
        IDExpiredNotificationLogExportParams,
        params || {},
        langCode
    ) as NotificationLogParams;

import { GetListIDExpiredQuery } from "../../../domain/queries";

export const getConfig = (params: any, langCode: string = "vi"): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildFilter(validatedParams);
    const sort = buildSort(validatedParams);

    const { logFilter, idExpiredFilter } = filter;

    return {
        query: new GetAllIDExpiredNotificationLogExportQuery({ logFilter, idExpiredFilter }, sort),
        subQueryClass: GetListIDExpiredQuery,
        buildSubQueryParams: (primaryData: any[]) => {
            const listIds = [...new Set(primaryData.map(item => item.idExpired))].filter(Boolean);
            return { listIds, filter: idExpiredFilter };
        },
        mergeData: (logs: any[], profiles: any[]) => {
            const profileMap = new Map((profiles || []).map(p => [p._id.toString(), p]));
            return logs.reduce((acc: any[], log) => {
                const profile = log.idExpired ? profileMap.get(log.idExpired.toString()) : null;
                if (profile) {
                    acc.push({ ...log, IdExpired: profile });
                }
                return acc;
            }, []);
        },
        columns: [
            { vi: "STT", en: "No." },
            { vi: "Ngày gửi", en: "Sent at" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Mã lỗi", en: "Error code" },
            { vi: "Tiêu đề", en: "Title" },
            { vi: "Nội dung", en: "Content" },
            { vi: "Người nhận", en: "Recipient" },
            { vi: "Số điện thoại", en: "Phone number" },
            { vi: "Ngày hết hạn", en: "Expiry date" },
            { vi: "Trạng thái giấy tờ", en: "ID Status" },
            { vi: "Hình thức gửi", en: "Send type" }
        ],
        fileName: {
            vi: `${moment().format("DD-MM-YYYY")}_Bao_cao_thong_bao`,
            en: `${moment().format("DD-MM-YYYY")}_Notification_Report`
        },
        chunkSize: 200,
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: string = "vi"): any[] => {
    const sentAt = item.sentAt
        ? moment(item.sentAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss")
        : "";
    const expiredAt = item.IdExpired?.expiredAt
        ? moment(item.IdExpired?.expiredAt).utcOffset(7).format("DD/MM/YYYY")
        : "";
    return [
        rowIndex,
        sentAt,
        item.status === "SUCCESS" ? (langCode === "vi" ? "Thành công" : "Success") : (langCode === "vi" ? "Thất bại" : "Failed"),
        item.error || "",
        item.title || "",
        item.content || "",
        item.IdExpired?.fullname || "",
        item.IdExpired?.phone || "",
        expiredAt,
        item.IdExpired?.type === "EXPIRED" ? (langCode === "vi" ? "Đã hết hạn" : "Expired") : (langCode === "vi" ? "Sắp hết hạn" : "Expiring soon"),
        item.sendType !== "NOTIFY" ? item.sendType : (langCode === "vi" ? "App" : "In-app")
    ].map(i => String(i ?? ""));
};
