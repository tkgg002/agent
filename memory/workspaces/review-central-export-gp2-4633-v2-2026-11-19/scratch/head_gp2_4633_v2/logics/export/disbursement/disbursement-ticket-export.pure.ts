import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { DisbursementTicketExportParams } from "../../../data-transfers/params";
import { GetAllDisbursementTicketExportQuery } from "../../../domain/queries";
import { GetListUnitByListIdQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";

const buildDisbursementTicketExportFilter = (params: DisbursementTicketExportParams) => {
    const filter: any = {
        isDelete: false
    };

    if (params.ticketCode) {
        filter.ticketCode = params.ticketCode;
    }

    if (params.ticketName) {
        filter.ticketName = { $regex: params.ticketName, $options: "i" };
    }

    if (params.status) {
        filter.status = params.status;
    }

    if (params.disbursementUnitId) {
        filter.disbursementUnitId = params.disbursementUnitId;
    }

    if (params.transactionDescription) {
        filter.transactionDescription = { $regex: params.transactionDescription, $options: "i" };
    }

    if (params.expenseType) {
        filter.expenseType = params.expenseType;
    }

    if (params.totalExpense !== undefined) {
        filter.totalExpense = params.totalExpense;
    }

    if (params.totalAmount !== undefined) {
        filter.totalAmount = params.totalAmount;
    }

    if (params.createdAtFrom && params.createdAtTo) {
        filter.createdAt = {
            $gte: new Date(params.createdAtFrom),
            $lte: new Date(params.createdAtTo)
        };
    }

    if (params.updatedAtFrom && params.updatedAtTo) {
        filter.updatedAt = {
            $gte: new Date(params.updatedAtFrom),
            $lte: new Date(params.updatedAtTo)
        };
    }

    return filter;
};

export const validate = (params: any, langCode: string): DisbursementTicketExportParams => validateParams<DisbursementTicketExportParams>(
    DisbursementTicketExportParams, params || {}, langCode
);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildDisbursementTicketExportFilter(validatedParams);
    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    // Sort
    const sortBy = validatedParams.sortBy || "createdAt";
    const sortType = validatedParams.sortType || "-1";
    const sort = { [sortBy]: parseInt(sortType, 10) };

    return {
        query: new GetAllDisbursementTicketExportQuery(filter, sort),
        columns: [
            { vi: "STT", en: "No." },
            { vi: "Mã yêu cầu", en: "Request Code" },
            { vi: "Yêu cầu chi", en: "Request Name" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Tên tổ chức/cá nhân", en: "Organization/Individual Name" },
            { vi: "Loại hình chi", en: "Expense Type" },
            { vi: "Tổng khoản chi", en: "Total Expense" },
            { vi: "Tổng số tiền", en: "Total Amount" },
            { vi: "Thời gian tạo", en: "Created At" },
            { vi: "Thời gian cập nhật", en: "Updated At" }
        ],
        fileName: {
            vi: `${dateStr}_Goopay_Yeu_Cau_Chi_Ho`,
            en: `${dateStr}_Goopay_Disbursement_Requests`
        },
        chunkSize: 500,
        maxRecords: 2_000_000,
        subQueryClass: GetListUnitByListIdQuery,
        buildSubQueryParams: (primaryData: any[]) => {
            const listId = [...new Set(primaryData.map(c => c.disbursementUnitId.toString()))];
            return listId;
        },
        mergeData: (primaryData: any[], subData: any[]) => {
            if (!subData || subData.length === 0) {return primaryData;}
            const subDataMap = new Map(subData.map(item => [item._id?.toString(), item]));
            return primaryData.map(item => ({
                ...item,
                disbursementUnit: subDataMap.get(item.disbursementUnitId?.toString()) || null
            }));
        }
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const disbursementUnit = item.disbursementUnit || {};
    return [
        rowIndex,
        item.ticketCode || "",
        item.ticketName || "",
        item.status || "",
        disbursementUnit.name || "",
        item.expenseType || "",
        item.totalExpense || 0,
        item.totalAmount || 0,
        item.createdAt ? moment(item.createdAt).format("DD/MM/YYYY HH:mm:ss") : "",
        item.updatedAt ? moment(item.updatedAt).format("DD/MM/YYYY HH:mm:ss") : ""
    ];
};
