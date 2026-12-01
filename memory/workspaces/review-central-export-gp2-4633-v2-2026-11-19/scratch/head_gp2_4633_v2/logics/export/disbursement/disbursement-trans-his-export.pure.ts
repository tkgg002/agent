import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { DisbursementTransHisExportParams } from "../../../data-transfers/params";
import { GetAllDisbursementTransHisExportQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";

const STATUS_MAP: Record<string, { vi: string; en: string }> = {
    SUCCESS: { vi: "Thành công", en: "Success" },
    FAILED: { vi: "Thất bại", en: "Failed" },
    PROCESSING: { vi: "Chờ chi", en: "Processing" }
};

const EXPENSE_TYPE_MAP: Record<string, { vi: string; en: string }> = {
    GooPay: { vi: "Ví GooPay", en: "GooPay Wallet" },
    Bank: { vi: "Ngân hàng", en: "Bank" }
};

const UNKNOWN_VALUE = { vi: "Không xác định", en: "Unknown" };

const buildDisbursementTransHisExportFilter = (params: DisbursementTransHisExportParams) => {
    const filter: any = {
        isDelete: false
    };

    if (params.ticketName) {
        filter.ticketName = { $regex: params.ticketName, $options: "i" };
    }

    if (params.ticketCode) {
        filter.ticketCode = params.ticketCode;
    }

    if (params.legacyNumber) {
        filter["receiver.phone"] = params.legacyNumber;
    }

    if (params.expenseType) {
        filter.expenseType = params.expenseType;
    }

    if (params.status) {
        filter.status = params.status;
    }

    if (params.createdAtFrom && params.createdAtTo) {
        filter.createdAt = {
            $gte: new Date(params.createdAtFrom),
            $lte: new Date(params.createdAtTo)
        };
    }

    return filter;
};

export const validate = (params: any, langCode: string): DisbursementTransHisExportParams => validateParams<DisbursementTransHisExportParams>(
    DisbursementTransHisExportParams, params || {}, langCode
);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildDisbursementTransHisExportFilter(validatedParams);
    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    const sortBy = validatedParams.sortBy || "createdAt";
    const sortType = validatedParams.sortType || "-1";
    const sort = { [sortBy]: parseInt(sortType, 10) };

    return {
        query: new GetAllDisbursementTransHisExportQuery(filter, sort),
        columns: [
            { vi: "STT", en: "No." },
            { vi: "Mã khoản chi", en: "Transaction ID" },
            { vi: "Yêu cầu chi", en: "Request Name" },
            { vi: "Mã yêu cầu", en: "Request Code" },
            { vi: "Loại hình chi", en: "Expense Type" },
            { vi: "Mã giao dịch", en: "Transaction Code" },
            { vi: "Tên người nhận", en: "Receiver Name" },
            { vi: "Tài khoản", en: "Account" },
            { vi: "Số tiền", en: "Amount" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Thời gian chi", en: "Transaction Time" }
        ],
        fileName: {
            vi: `${dateStr}_Lich_Su_Giao_Dich_Tap_Trung`,
            en: `${dateStr}_Disbursement_Trans_History`
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const status = item.status ? (STATUS_MAP[item.status]?.[langCode] || UNKNOWN_VALUE[langCode]) : UNKNOWN_VALUE[langCode];
    const expenseType = item.expenseType === "GooPay" ? EXPENSE_TYPE_MAP.GooPay[langCode] : EXPENSE_TYPE_MAP.Bank[langCode];

    return [
        rowIndex,
        (item._id || item.id || "").toString(),
        item.ticketName || "",
        item.ticketCode || "",
        expenseType,
        item.transId || "",
        item.receiver?.fullName || "",
        item.receiver?.phone || "",
        item.value || 0,
        status,
        item.createdAt ? moment(item.createdAt).format("DD/MM/YYYY HH:mm:ss") : ""
    ];
};
