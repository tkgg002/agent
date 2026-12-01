import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { CampaignExportParams } from "../../../data-transfers/params";
import { GetAllCampaignExportQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { PROMOTION_STATUS, SERVICE_APPLICABLE_PAYMENT } from "../../../utils/constants";

const buildCampaignExportFilter = (params: CampaignExportParams) => {
    let filter: any = {};

    if (params.campaignCode) {
        filter.campaignCode = params.campaignCode;
    }

    if (params.campaignName) {
        filter.campaignName = { $regex: ".*" + params.campaignName + ".*", $options: "i" };
    }

    if (params.available !== undefined) {
        filter.available = { $eq: Number(params.available) };
    }

    if (params.dateFr && params.dateTo) {
        const dateFr = new Date(params.dateFr);
        const dateTo = new Date(params.dateTo);

        if (!isNaN(dateFr.getTime()) && !isNaN(dateTo.getTime())) {
            filter = {
                ...filter,
                $or: [
                    {
                        $and: [
                            { validStartDate: { $gt: dateFr } },
                            { validStartDate: { $lt: dateTo } }
                        ]
                    },
                    {
                        $and: [
                            { validEndDate: { $gt: dateFr } },
                            { validEndDate: { $lt: dateTo } }
                        ]
                    }
                ]
            };
        }
    }

    return filter;
};

const getServiceApplicablePaymentById = (serviceApplicablePaymentIds: string[]): string => {
    let serviceApplicablePaymentName = "";
    if (serviceApplicablePaymentIds && serviceApplicablePaymentIds.length > 0 && SERVICE_APPLICABLE_PAYMENT?.length > 0) {
        const filteredItems = SERVICE_APPLICABLE_PAYMENT.filter((x: any) =>
            serviceApplicablePaymentIds.some(id => x._id.includes(id))
        );
        const serviceApplicablePaymentNames = filteredItems.map((item: any) => item.label);
        serviceApplicablePaymentName = serviceApplicablePaymentNames.join(", ");
    }
    return serviceApplicablePaymentName;
};

const formatDate = (date: any) => date ? moment(date).format("DD/MM/YYYY HH:mm") : "";

export const validate = (params: any, langCode: string): CampaignExportParams => validateParams<CampaignExportParams>(
    CampaignExportParams,
    params || {},
    langCode
);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildCampaignExportFilter(validatedParams);
    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    return {
        query: new GetAllCampaignExportQuery(filter, { createdAt: -1 }),
        columns: [
            { vi: "STT", en: "Order" },
            { vi: "Mã chương trình khuyến mại", en: "Promotional program code" },
            { vi: "Tên chương trình khuyến mại", en: "Name of promotional program" },
            { vi: "Từ ngày", en: "From date" },
            { vi: "Đến ngày", en: "To date" },
            { vi: "Dịch vụ thanh toán áp dụng", en: "Applicable payment services" },
            { vi: "Trạng thái", en: "Status" }
        ],
        fileName: {
            vi: `${dateStr}_Danh_Sach_Chuong_Trinh_Khuyen_Mai`,
            en: `${dateStr}_Promotion_Program_List`
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const statusLabel = PROMOTION_STATUS.find((x: any) => x.value === item?.available)?.label[langCode] || "";
    const applicablePayment = getServiceApplicablePaymentById(item?.campaignConfig?.applyForMerchant);

    return [
        rowIndex,
        item.campaignCode || "",
        item.campaignName || "",
        formatDate(item.validStartDate),
        formatDate(item.validEndDate),
        applicablePayment,
        statusLabel
    ];
};
