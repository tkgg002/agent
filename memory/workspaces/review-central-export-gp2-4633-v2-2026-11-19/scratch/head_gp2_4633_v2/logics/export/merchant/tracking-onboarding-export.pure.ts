import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { MerchantOnboardingExportParams } from "../../../data-transfers/params";
import { GetAllMerchantOnboardingExportQuery } from "../../../domain/queries";
import { GetListBusinessLineQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import {
    STEP,
    BUSSINESS_TYPES,
    GENDERS
} from "../../../utils/constants";

const buildTrackingOnboardingExportPipeline = (params: MerchantOnboardingExportParams) => {
    const dateFrMoment = moment(params.dateFr);
    const dateToMoment = moment(params.dateTo);

    const filter: any = {
        createdAt: {
            $gte: dateFrMoment.toDate(),
            $lte: dateToMoment.toDate()
        }
    };

    if (params.reqId) {
        filter.reqId = params.reqId;
    }
    if (params.phoneNumber) {
        filter["stepInfo.merchantPhone"] = params.phoneNumber;
    }
    if (params.email) {
        filter["stepInfo.merchantEmail"] = params.email;
    }
    if (params.step !== undefined) {
        filter.step = params.step;
    }
    const pipeline = [
        { $match: filter },
        {
            $group: {
                _id: "$reqId",
                data: { $push: "$$ROOT" },
                merchantEmail: { $max: "$stepInfo.merchantEmail" }
            }
        },

        {
            $lookup: {
                from: "merchants",
                localField: "merchantEmail",
                foreignField: "merchantEmail",
                as: "merchantInfo"
            }
        },

        {
            $addFields: {
                platformClient: {
                    $arrayElemAt: ["$merchantInfo.platformClient", 0]
                }
            }
        },

        ...(params.platformClient ? [{
            $match: {
                platformClient: params.platformClient
            }
        }] : []),

        {
            $project: {
                merchantInfo: 0,
                platformClient: 0,
                merchantEmail: 0
            }
        },

        { $sort: { "data.createdAt": -1 } }
    ];

    return pipeline;
};

export const validate = (params: any, langCode: string): MerchantOnboardingExportParams => {
    const validatedParams = validateParams<MerchantOnboardingExportParams>(MerchantOnboardingExportParams, params || {}, langCode);
    return validatedParams;
};

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const pipeline = buildTrackingOnboardingExportPipeline(validatedParams);

    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    return {
        query: new GetAllMerchantOnboardingExportQuery(pipeline),

        subQueryClass: GetListBusinessLineQuery,

        buildSubQueryParams: (primaryData: any[]) => {
            const listBusinessLine = primaryData.flatMap(group => {
                if (group.data && Array.isArray(group.data)) {
                    const step1 = group.data.find((c: any) => c.step === 1);
                    if (step1 && step1.stepInfo?.businessLine) {
                        return step1.stepInfo.businessLine.toString();
                    }
                }
                return [];
            });
            return [...new Set(listBusinessLine)];
        },

        mergeData: (primaryData: any[], businessLines: any[]) => {
            const blMap = new Map(businessLines.map(bl => [bl.code, bl]));

            return primaryData.map(group => {
                const combinedData: any = {
                    reqId: group._id,
                    maxStep: 0,
                    merchantEmail: "",
                    merchantPhone: "",
                    merchantName: "",
                    merchantAddress: "",
                    businessType: "",
                    businessLineName: "",
                    taxNo: "",
                    identityType: "",
                    identityName: "",
                    identityNumber: "",
                    identityDob: "",
                    identityAddress: "",
                    gender: "",
                    identityIssuedBy: "",
                    identityIssuedAt: ""
                };

                if (group.data && Array.isArray(group.data)) {
                    combinedData.maxStep = Math.max(...group.data.map((x: any) => x.step || 0));

                    group.data.forEach((el: any) => {
                        switch (el.step) {
                            case 0:
                                combinedData.createdAt = el.createdAt;
                                break;
                            case 1:
                                combinedData.businessType = el.stepInfo?.businessType || "";
                                combinedData.merchantEmail = el.stepInfo?.merchantEmail || "";
                                combinedData.merchantPhone = el.stepInfo?.merchantPhone || "";

                                const addr = el.stepInfo?.merchantAddress;
                                combinedData.merchantAddress = addr
                                    ? `${addr.detail || ""}, ${addr.ward?.name || ""}, ${addr.district?.name || ""}, ${addr.province?.name || ""}`
                                    : "";

                                combinedData.merchantName = el.stepInfo?.merchantName || "";
                                combinedData.createdAt = el.createdAt;
                                combinedData.taxNo = el.stepInfo?.taxNo;

                                const bCode = el.stepInfo?.businessLine;
                                if (bCode) {
                                    const blObj = blMap.get(bCode);
                                    combinedData.businessLineObj = blObj || "";
                                }
                                break;
                            case 2:
                                combinedData.createdAt = el.createdAt;
                                break;
                            case 3:
                                combinedData.identityName = el.stepInfo?.identityName || "";
                                combinedData.identityNumber = el.stepInfo?.identityNumber || "";
                                combinedData.identityDob = el.stepInfo?.identityDob || "";
                                combinedData.identityAddress = el.stepInfo?.identityAddress || "";
                                combinedData.gender = el.stepInfo?.gender || "";
                                combinedData.identityIssuedBy = el.stepInfo?.identityIssuedBy || "";
                                combinedData.identityIssuedAt = el.stepInfo?.identityIssuedAt || el.stepInfo?.identityIssuedDate || "";
                                combinedData.identityType = el.stepInfo?.identityType || "";
                                combinedData.createdAt = el.createdAt;
                                break;
                        }
                    });
                }
                return combinedData;
            });
        },

        columns: [
            { vi: "STT", en: "No." },
            { vi: "RequestID", en: "RequestID" },
            { vi: "Step", en: "Step" },
            { vi: "Time", en: "Time" },
            { vi: "Loại hình kinh doanh", en: "Business type" },
            { vi: "Email", en: "Email" },
            { vi: "Số điện thoại", en: "Phone Number" },
            { vi: "Địa chỉ cửa hàng", en: "Merchant address" },
            { vi: "Tên cửa hàng", en: "Merchant name" },
            { vi: "Ngành nghề kinh doanh", en: "Business line" },
            { vi: "Mã số thuế", en: "Tax No" },
            { vi: "Loại giấy tờ", en: "Identity type" },
            { vi: "Họ và tên", en: "Identity name" },
            { vi: "Số CMND/CCCD", en: "Identity number" },
            { vi: "Ngày sinh", en: "Identity BOD" },
            { vi: "Nơi đăng ký hộ khẩu thường trú", en: "Identity Address" },
            { vi: "Giới tính", en: "Gender" },
            { vi: "Ngày cấp", en: "Identity issued date" },
            { vi: "Nơi cấp", en: "Identity issued by" }
        ],
        fileName: {
            vi: `${dateStr}_Dang_ky_merchant`,
            en: `${dateStr}_Merchant_registration`
        },
        chunkSize: 500,
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const valueStep = STEP.find(x => x.step === item.maxStep)?.value || item.maxStep;
    const businessType = BUSSINESS_TYPES.find(x => x.type === item.businessType)?.value || item.businessType;
    const businessLineName = item.businessLineObj ? item.businessLineObj.name[langCode] : "";
    const genderLabel = item.maxStep >= 3
        ? GENDERS.find(x => x.value === item.gender)?.label[langCode]
        : "";

    return [
        rowIndex,
        item.reqId || "",
        valueStep,
        item.createdAt ? moment(item.createdAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss") : "",
        businessType,
        item.merchantEmail,
        item.merchantPhone,
        item.merchantAddress,
        item.merchantName,
        businessLineName,
        item.taxNo,
        item.identityType,
        item.identityName,
        item.identityNumber,
        item.identityDob,
        item.identityAddress,
        genderLabel,
        item.identityIssuedAt,
        item.identityIssuedBy
    ];
};
