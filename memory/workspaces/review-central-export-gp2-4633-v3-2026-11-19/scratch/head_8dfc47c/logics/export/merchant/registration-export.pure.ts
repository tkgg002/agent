import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { RegistrationExportParams } from "../../../data-transfers/params";
import { GetAllRegistrationExportQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import {
    REGISTRATION_STATUS_LIST,
    BUSINESS_TYPE,
    REGISTRATION_CHANNELS_LIST,
    MERCHANT_REGISTRATION_STATE
} from "../../../utils/constants";


const buildRegistrationExportFilter = (params: RegistrationExportParams) => {
    const filter: any = {
        isDelete: false,
        createdAt: {
            $gte: new Date(params.dateFr),
            $lte: new Date(params.dateTo)
        }
    };

    if (params.merchantName) {
        filter.merchantName = { $regex: params.merchantName, $options: "i" };
    }

    if (params.merchantEmail) {
        filter.merchantEmail = params.merchantEmail;
    }

    if (params.merchantPhone) {
        filter.merchantPhone = params.merchantPhone;
    }

    if (params.businessType) {
        filter.businessType = params.businessType;
    }

    if (params.state) {
        if (params.state === MERCHANT_REGISTRATION_STATE.ACTIVATION_PENDING) {
            filter.state = MERCHANT_REGISTRATION_STATE.ACTIVATION_PENDING;
            filter.registrationLinkDueTime = { $gt: new Date() };
        } else if (params.state === MERCHANT_REGISTRATION_STATE.ACTIVATION_TIMEOUT) {
            filter.state = MERCHANT_REGISTRATION_STATE.ACTIVATION_PENDING;
            filter.registrationLinkDueTime = { $lt: new Date() };
        } else {
            filter.state = params.state;
        }
    }

    return filter;
};

export const validate = (params: any, langCode: string): RegistrationExportParams =>
    validateParams<RegistrationExportParams>(RegistrationExportParams, params || {}, langCode);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildRegistrationExportFilter(validatedParams);

    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    let sort: any = { createdAt: -1 };
    if (validatedParams.sortBy && validatedParams.sortType) {
        sort = { [validatedParams.sortBy]: parseInt(validatedParams.sortType, 10) };
    }

    return {
        query: new GetAllRegistrationExportQuery(filter, sort),
        columns: [
            { vi: "STT", en: "No." },
            { vi: "Ngày đăng ký", en: "Registered at" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Merchant email", en: "Merchant email" },
            { vi: "Tên định danh", en: "Identity name" },
            { vi: "SĐT cửa hàng", en: "Merchant phone" },
            { vi: "Tên merchant", en: "Merchant name" },
            { vi: "Loại merchant", en: "Merchant type" },
            { vi: "Được tạo từ", en: "Registration channel" },
            { vi: "Ngày cập nhật", en: "Last update" },
            { vi: "Người duyệt", en: "Approved by" },
            { vi: "Ghi chú", en: "Note" }
        ],
        fileName: {
            vi: `${dateStr}_Danh_sach_yeu_cau_dang_ky`,
            en: `${dateStr}_Registration_request_list`
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const stateObj = item.state ? REGISTRATION_STATUS_LIST.find(x => x.value === item.state) : null;
    const businessTypeObj = item.businessType ? BUSINESS_TYPE.find(x => x.value === item.businessType) : null;
    const regChannelObj = item.registrationChannel ? REGISTRATION_CHANNELS_LIST.find(x => x.value === item.registrationChannel) : null;

    const formatDate = (date: any) => date ? moment(date).format("DD/MM/YYYY HH:mm:ss") : "";

    return [
        rowIndex,
        formatDate(item.createdAt),
        stateObj ? stateObj.label[langCode] : "",
        item.merchantEmail || "",
        item.identityName || "",
        item.merchantPhone || "",
        item.merchantName || "",
        businessTypeObj ? businessTypeObj.label[langCode] : "",
        regChannelObj ? regChannelObj.label : "",
        formatDate(item.lastUpdatedAt),
        item.approvedBy || "",
        item.note || ""
    ];
};
