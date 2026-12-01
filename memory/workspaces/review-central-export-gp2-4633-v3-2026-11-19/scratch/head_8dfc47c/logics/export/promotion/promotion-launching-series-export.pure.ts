import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { PromotionLaunchingSeriesExportParams } from "../../../data-transfers/params/promotion/promotion-launching-series-export.params";
import { GetAllPromotionLaunchingSeriesExportQuery } from "../../../domain/queries";
import { GetPromotionCodeCountQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { PROMOTION_STATUS } from "../../../utils/constants";

const buildPromotionLaunchingSeriesExportFilter = (params: PromotionLaunchingSeriesExportParams) => {
    let filter: any = {};

    if (params.promotionlaunchingSeriesCode) {
        filter.promotionlaunchingSeriesCode = params.promotionlaunchingSeriesCode;
    }

    if (params.promotionlaunchingSeriesName) {
        filter.promotionlaunchingSeriesName = { $regex: ".*" + params.promotionlaunchingSeriesName + ".*", $options: "i" };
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

export const validate = (params: any, langCode: string): PromotionLaunchingSeriesExportParams =>
    validateParams<PromotionLaunchingSeriesExportParams>(PromotionLaunchingSeriesExportParams, params || {}, langCode);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildPromotionLaunchingSeriesExportFilter(validatedParams);

    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    let sort: any = {};
    if (validatedParams.sortBy && validatedParams.sortType) {
        sort = { [validatedParams.sortBy]: parseInt(validatedParams.sortType, 10) };
    } else {
        sort = { createdAt: -1 };
    }

    return {
        query: new GetAllPromotionLaunchingSeriesExportQuery(filter, sort),

        subQueryClass: GetPromotionCodeCountQuery,

        buildSubQueryParams: (primaryData: any[]) => {
            const subCollections = primaryData
                .map(item => item.promotionlaunchingSeriesDynamic?.subCollection)
                .filter(Boolean);
            return { subCollections };
        },

        mergeData: (seriesList: any[], counts: any[]) => {
            if (!counts || counts.length === 0) {return seriesList;}

            const countMap = new Map(counts.map(c => [c.subCollection, c.count]));

            return seriesList.map(item => {
                const subColl = item.promotionlaunchingSeriesDynamic?.subCollection;
                return {
                    ...item,
                    promotionCodeTotal: subColl ? (countMap.get(subColl) || 0) : 0
                };
            });
        },

        columns: [
            { vi: "STT", en: "Order" },
            { vi: "Mã đợt", en: "Release code" },
            { vi: "Tên đợt", en: "Release name" },
            { vi: "Từ ngày", en: "From date" },
            { vi: "Đến ngày", en: "To date" },
            { vi: "Số lượng", en: "Quantity" },
            { vi: "Giá trị", en: "Value" },
            { vi: "Trạng thái", en: "Status" }
        ],
        fileName: {
            vi: `${dateStr}_Danh_sach_dot_phat_hanh`,
            en: `${dateStr}_Promotion_launching_series_list`
        },
        chunkSize: 500,
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const status = PROMOTION_STATUS.find(x => x.value === item?.available)?.label[langCode] || "";
    const formatDate = (date: any) => date ? moment(date).format("DD/MM/YYYY HH:mm") : "";

    return [
        rowIndex,
        item.promotionlaunchingSeriesCode || "",
        item.promotionlaunchingSeriesName || "",
        formatDate(item.validStartDate),
        formatDate(item.validEndDate),
        item.promotionCodeTotal || 0,
        item.promotionlaunchingSeriesConfig?.value || 0,
        status
    ];
};
