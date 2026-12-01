import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { CustomerExportParams } from "../../../data-transfers/params";
import { GetAllCustomerExportQuery } from "../../../domain/queries";
import { GetListProfileByListIdRefQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { STATUS_ACTIVE } from "../../../utils/constants";

const buildCustomerExportFilter = (params: CustomerExportParams) => {
    const filter: any = {
        isDelete: false
    };

    if (params.dateFr && params.dateTo) {
        filter.createdAt = {
            $gte: new Date(params.dateFr),
            $lte: new Date(params.dateTo)
        };
    }

    if (params.phone) {
        filter.phone = params.phone;
    }

    if (params.isActive !== undefined) {
        filter.isActive = params.isActive;
    }

    return filter;
};

export const validate = (params: any, langCode: string): CustomerExportParams => validateParams<CustomerExportParams>(
    CustomerExportParams,
    params || {},
    langCode
);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildCustomerExportFilter(validatedParams);
    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    let sort: any = { createdAt: -1 };
    if (params.sortBy && params.sortType) {
        sort = { [params.sortBy]: parseInt(params.sortType, 10) };
    }

    return {
        query: new GetAllCustomerExportQuery(filter, sort),
        columns: [
            { vi: "STT", en: "No." },
            { vi: "Số điện thoại", en: "Phone" },
            { vi: "Tên khách hàng", en: "Customer name" },
            { vi: "Email", en: "Email" },
            { vi: "Loại giấy tờ", en: "Identification type" },
            { vi: "Số giấy tờ", en: "Identification number" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Ngày tạo", en: "Created at" }
        ],
        fileName: {
            vi: `${dateStr}_Danh_Sach_Khach_Hang`,
            en: `${dateStr}_Customers_List`
        },
        chunkSize: 500,
        maxRecords: 2_000_000,
        subQueryClass: GetListProfileByListIdRefQuery,
        buildSubQueryParams: (primaryData: any[]) => {
            const listId = [...new Set(primaryData.map(c => c._id.toString()))];
            return listId;
        },
        mergeData: (customers: any[], profiles: any[]) => {
            if (!profiles || profiles.length === 0) { return customers; }
            const profileMap = new Map(profiles.map(p => [p.idRef.toString(), p]));
            return customers.map(customer => {
                const profile = profileMap.get(customer._id.toString());
                return {
                    ...customer,
                    profile: profile || null
                };
            });
        }
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const statusActive = STATUS_ACTIVE.find(x => x.value === item.isActive);
    const statusLabel = statusActive ? statusActive.label[langCode] : "";

    const profile = item.profile;
    const fullName = profile && profile.firstName ? profile.firstName : (item.fullName || "");
    const idType = profile && profile.identification ? profile.identification.idType : "";
    const idNo = profile && profile.identification ? profile.identification.idNo : "";

    return [
        rowIndex,
        item.phone || "",
        fullName,
        item.email || "",
        idType,
        idNo,
        statusLabel,
        item.createdAt ? moment(item.createdAt).format("DD/MM/YYYY HH:mm:ss") : ""
    ];
};
