import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { MerchantExportParams } from "../../../data-transfers/params/merchant/merchant-export.params";
import { GetAllMerchantExportQuery, GetMerchantExportAuxiliaryQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { STATUS_ACTIVE, BUSINESS_TYPE } from "../../../utils/constants";

const buildMerchantExportFilter = (params: MerchantExportParams) => {
    const filter: any = {
        isDelete: false,
        createdAt: {
            $gte: new Date(params.dateFr),
            $lte: new Date(params.dateTo)
        }
    };

    if (params.name) {
        filter.name = { $regex: params.name, $options: "i" };
    }

    if (params.merchantCode) {
        filter.merchantCode = { $regex: params.merchantCode, $options: "i" };
    }

    if (params.merchantEmail) {
        filter.merchantEmail = { $regex: params.merchantEmail, $options: "i" };
    }

    if (params.taxCode) {
        filter.taxCode = { $regex: params.taxCode, $options: "i" };
    }

    if (params.isActive !== undefined) {
        filter.isActive = params.isActive;
    }

    if (params.merchantType) {
        filter.merchantType = params.merchantType;
    }

    if (params.businessLine) {
        filter.businessLine = params.businessLine;
    }

    return filter;
};

export const validate = (params: any, langCode: string): MerchantExportParams =>
    validateParams<MerchantExportParams>(MerchantExportParams, params || {}, langCode);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildMerchantExportFilter(validatedParams);
    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    let sort: any = { createdAt: -1 };
    if (validatedParams.sortBy && validatedParams.sortType) {
        sort = { [validatedParams.sortBy]: parseInt(validatedParams.sortType, 10) };
    }

    return {
        query: new GetAllMerchantExportQuery(filter, sort),
        subQueryClass: GetMerchantExportAuxiliaryQuery,
        buildSubQueryParams: (primaryData: any[]) => {
            const allMerchantIds = [...new Set(primaryData.map(m => m._id.toString()))];
            const businessLineCodes = [...new Set(primaryData.map(m => m.businessLine?.toString()).filter(Boolean))];
            const merchantTypeCodes = [...new Set(primaryData.map(m => m.merchantType?.toString()).filter(Boolean))];
            const masterMerchantIds = [...new Set(primaryData.map(m => m.masterMerchantId?.toString()).filter(Boolean))];
            return {
                merchantIds: allMerchantIds,
                businessLineCodes,
                allMerchantIds,
                merchantTypeCodes,
                masterMerchantIds
            };
        },
        mergeData: (primaryData: any[], auxiliaryData: any) => {
            const { businessLines = [], activationHistories = [], bankAccounts = [], merchantTypes = [], masterMerchants = [] } = auxiliaryData || {};

            const blMap = new Map();
            for (const bl of businessLines) {
                const code = bl.code?.toString();
                if (code && !blMap.has(code)) {
                    blMap.set(code, bl);
                }
            }
            
            const bankMap = new Map();
            for (const ba of bankAccounts) {
                const mId = ba.merchantId?.toString();
                if (mId && !bankMap.has(mId)) {
                    bankMap.set(mId, ba);
                }
            }

            const typeMap = new Map();
            for (const t of merchantTypes) {
                const key = t.key?.toString();
                if (key && !typeMap.has(key)) {
                    typeMap.set(key, t);
                }
            }

            const masterMerchantMap = new Map();
            for (const m of masterMerchants) {
                const id = m._id?.toString();
                if (id && !masterMerchantMap.has(id)) {
                    masterMerchantMap.set(id, m);
                }
            }
            const activationMap = new Map();

            for (const history of activationHistories) {
                const mId = history.merchantId?.toString();
                if (mId && !activationMap.has(mId)) {
                    activationMap.set(mId, {
                        activeAt: history.createdAt,
                        activator: history.createdBy || ""
                    });
                }
            }

            primaryData.forEach(merchant => {
                const mId = merchant._id?.toString();
                const bCode = merchant.businessLine?.toString();
                const mType = merchant.merchantType?.toString();
                const masterMid = merchant.masterMerchantId?.toString();

                const historyInfo = activationMap.get(mId);

                if (typeof merchant.set === "function") {
                    if (bCode) { merchant.set("businessLineObj", blMap.get(bCode), { strict: false }); }
                    if (mType) { merchant.set("merchantTypeObj", typeMap.get(mType), { strict: false }); }
                    if (masterMid) { merchant.set("masterMerchantObj", masterMerchantMap.get(masterMid), { strict: false }); }
                    merchant.set("bankAccount", bankMap.get(mId), { strict: false });

                    if (historyInfo) {
                        merchant.set("activeAt", historyInfo.activeAt, { strict: false });
                        merchant.set("activator", historyInfo.activator, { strict: false });
                    } else {
                        merchant.set("activeAt", merchant.activeAt || merchant.createdAt, { strict: false });
                        merchant.set("activator", merchant.activator || merchant.createdBy || "", { strict: false });
                    }
                } else {
                    if (bCode) { merchant.businessLineObj = blMap.get(bCode); }
                    if (mType) { merchant.merchantTypeObj = typeMap.get(mType); }
                    if (masterMid) { merchant.masterMerchantObj = masterMerchantMap.get(masterMid); }
                    merchant.bankAccount = bankMap.get(mId);

                    if (historyInfo) {
                        merchant.activeAt = historyInfo.activeAt;
                        merchant.activator = historyInfo.activator;
                    } else {
                        merchant.activeAt = merchant.activeAt || merchant.createdAt;
                        merchant.activator = merchant.activator || merchant.createdBy || "";
                    }
                }
            });

            return primaryData;
        },

        columns: [
            { vi: "STT", en: "No." },
            { vi: "Mã merchant", en: "Merchant code" },
            { vi: "Tên merchant", en: "Merchant name" },
            { vi: "Email merchant", en: "Email account" },
            { vi: "Mã số thuế", en: "Tax code" },
            { vi: "SĐT merchant", en: "Merchant phone" },
            { vi: "Số ĐT Ví", en: "Goopay Account" },
            { vi: "Loại hình kinh doanh", en: "Business Type" },
            { vi: "Ngành nghề kinh doanh", en: "Business line" },
            { vi: "Loại Merchant", en: "Merchant type" },
            { vi: "Địa chỉ Merchant", en: "Address" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Tạo bởi", en: "Created by" },
            { vi: "Ngày tạo", en: "Created at" },
            { vi: "Ngày kích hoạt", en: "Activation date" },
            { vi: "Người kích hoạt", en: "Activator" },
            { vi: "Số ID (người đại diện)", en: "Representative ID" },
            { vi: "Loại ID (người đại diện)", en: "Representative ID Type" },
            { vi: "Tên người đại diện", en: "Representative name" },
            { vi: "Ngày sinh người đại diện", en: "Representative DOB" },
            { vi: "Quốc tịch", en: "Nationality" },
            { vi: "Số tài khoản nhận quyết toán", en: "Settlement account number" },
            { vi: "Tên chủ tài khoản", en: "Account name" },
            { vi: "Ngân hàng mở tài khoản", en: "Bank name" },
            { vi: "MasterMerchantID", en: "MasterMerchantID" },
            { vi: "Tên Đơn vị phát lệnh", en: "Master Merchant Name" }
        ],
        fileName: {
            vi: `${dateStr}_Danh_sach_merchant`,
            en: `${dateStr}_Merchant_list`
        },
        chunkSize: 500,
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const statusActive = STATUS_ACTIVE.find(x => x.value === item.isActive);
    const businessType = item.businessType ? BUSINESS_TYPE.find(x => x.value === item.businessType) : null;

    const addressParts = [
        item.address?.detail,
        item.address?.ward?.name,
        item.address?.district?.name,
        item.address?.province?.name
    ].filter(Boolean);
    const fullAddress = addressParts.join(", ");

    const businessLineName = item.businessLineObj ? item.businessLineObj.name?.[langCode] : "";
    const merchantTypeName = item.merchantTypeObj ? item.merchantTypeObj.value?.[langCode] : item.merchantType;
    const bankAccount = item.bankAccount || {};

    const formatDateTime = (dateValue: any) => {
        if (!dateValue) { return ""; }
        const m = moment(dateValue);
        return m.isValid() ? m.format("DD/MM/YYYY, HH:mm:ss") : "";
    };

    const formatDateOnly = (dateValue: any) => {
        if (!dateValue) { return ""; }
        const m = moment(dateValue);
        return m.isValid() ? m.format("DD/MM/YYYY") : "";
    };

    const activeDate = item.activeAt || item.createdAt;

    return [
        rowIndex,
        item.merchantCode || "",
        item.name || "",
        item.merchantEmail || "",
        item.taxCode || "",
        item.merchantPhone || "",
        item.userMobileRef || "",
        businessType ? businessType.label?.[langCode] : "",
        businessLineName,
        merchantTypeName || "",
        fullAddress,
        statusActive ? statusActive.label?.[langCode] : "",
        item.createdBy || "",
        formatDateTime(item.createdAt),
        formatDateTime(activeDate),
        item.activator || "",
        item.identityNumber || bankAccount.identityNumber || "",
        item.identityType || bankAccount.identityType || "",
        item.identityName || bankAccount.identityName || "",
        formatDateOnly(item.identityDob || bankAccount.identityDob),
        item.nationality || bankAccount.nationality || "VietNam",
        bankAccount.accountNo || "",
        bankAccount.accountName || "",
        bankAccount.bankName || "",
        item.masterMerchantId || "",
        item.masterMerchantObj?.name || ""
    ];
};
