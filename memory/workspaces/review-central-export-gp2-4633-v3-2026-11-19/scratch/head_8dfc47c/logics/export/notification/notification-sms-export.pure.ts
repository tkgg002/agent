import moment from "moment";
import { Moment } from "moment";
import _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllNotificationSMSExportQuery } from "../../../domain/queries";
import { NotificationSMSExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import { TELEPHONE_PROVIDER, NOTIFY_STATE_OBJECT } from "../../../utils/constants";

interface NotificationSMSParams {
    phone?: string;
    telephoneProvider?: string;
    state?: string;
    dateFr: string;
    dateTo: string;
    sortBy?: string;
    sortType?: string;
}

const buildNotificationSMSFilter = (
    params: NotificationSMSParams,
    dateFrMoment: Moment,
    dateToMoment: Moment
): object => {
    const filter: any = {
        actionType: "SEND_SMS",
        createdAt: {
            $gte: dateFrMoment.toDate(),
            $lte: dateToMoment.toDate()
        }
    };
    if (params.phone) {
        filter.to = String(params.phone);
    }
    if (params.telephoneProvider) {
        filter["data.telephoneProvider.key"] = String(params.telephoneProvider);
    }
    if (params.state) {
        filter.state = String(params.state);
    }
    return filter;
};

const buildNotificationSMSSort = (params: NotificationSMSParams): object =>
    params.sortBy && params.sortType ? {
        [`${params.sortBy}`]: parseInt(params.sortType, 10)
    } : { createdAt: -1 };

export const validate = (params: any, langCode: string = "vi"): NotificationSMSParams => {
    const validatedParams = validateParams<NotificationSMSParams>(
        NotificationSMSExportParams,
        params || {},
        langCode
    ) as NotificationSMSParams;
    return validatedParams;
};

export const getConfig = (params: any, langCode: string = "vi"): ExportConfig => {
    const validatedParams = validate(params, langCode);

    const dateFrMoment = moment(validatedParams.dateFr);
    const dateToMoment = moment(validatedParams.dateTo);

    const filter = buildNotificationSMSFilter(validatedParams, dateFrMoment, dateToMoment);
    const sort = buildNotificationSMSSort(validatedParams);

    const select = {
        "to": 1,
        "state": 1,
        "createdAt": 1,
        "lastUpdatedAt": 1,
        "notification.body": 1,
        "data.telephoneProvider": 1
    };

    const columnName = [
        { vi: "STT", en: "No." },
        { vi: "Số điện thoại", en: "Phone number" },
        { vi: "Nhà mạng", en: "Telephone provider" },
        { vi: "Nội dung", en: "Content" },
        { vi: "Trạng thái", en: "State" },
        { vi: "Ngày tạo", en: "Created at" },
        { vi: "Ngày cập nhật", en: "Updated at" }
    ];

    return {
        query: new GetAllNotificationSMSExportQuery(filter, sort, select),
        columns: columnName,
        fileName: {
            vi: `${moment().format("DD-MM-YYYY")}_Bao_Cao_SMS`,
            en: `${moment().format("DD-MM-YYYY")}_SMS_Report`
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (
    notify: any,
    rowIndex: number,
    langCode: string = "vi"
): any[] => {

    const teleProvider = TELEPHONE_PROVIDER?.find((x: any) => x.key === notify?.data?.telephoneProvider?.key);
    const state = NOTIFY_STATE_OBJECT?.find((x: any) => x.key === notify?.state);
    const bodyContent = notify?.notification?.body?.replace(/(\d+){6}/g, "XXXXXX");
    const createdAt = new Date(notify?.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour12: false });
    const lastUpdatedAt = new Date(notify?.lastUpdatedAt).toLocaleString("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour12: false });

    return [
        rowIndex,
        notify?.to || "",
        teleProvider?.name || "",
        bodyContent || "",
        state?.label?.[langCode] || state?.label?.vi || "",
        createdAt,
        lastUpdatedAt
    ].map(i => String(i || ""));
};
