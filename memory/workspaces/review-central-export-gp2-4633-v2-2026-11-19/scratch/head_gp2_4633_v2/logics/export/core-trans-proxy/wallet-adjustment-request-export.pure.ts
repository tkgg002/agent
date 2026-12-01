import moment from "moment";
import { validateParams } from "../../../utils/validator";
import { WalletAdjustmentRequestExportParams } from "../../../data-transfers/params";
import { GetAllWalletAdjustmentRequestExportQuery } from "../../../domain/queries";
import { GetListSystemConfigByKeyTypeQuery } from "../../../domain/queries";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import {
    ADJUSTMENT_REQUEST_STATUS,
    ADJUSTMENT_TRANSACTION_STATUS
} from "../../../utils/constants";
import { SVC_ENV } from "../../../svc-env";

const buildWalletAdjustmentRequestExportFilter = (params: WalletAdjustmentRequestExportParams) => {
    const filter: any = {
        createdAt: {
            $gte: new Date(params.dateFr),
            $lte: new Date(params.dateTo)
        }
    };

    if (params.requestId) {
        filter.requestId = params.requestId;
    }
    if (params.walletType) {
        filter.walletType = params.walletType;
    }
    if (params.approvalStatus) {
        filter.approvalStatus = params.approvalStatus;
    }
    if (params.transStatus) {
        filter.transStatus = params.transStatus;
    }
    if (params.currency) {
        filter.currency = params.currency;
    }

    if (params.transId) {
        filter.transId = params.transId;
    }

    return filter;
};

export const validate = (params: any, langCode: string): WalletAdjustmentRequestExportParams =>
    validateParams<WalletAdjustmentRequestExportParams>(WalletAdjustmentRequestExportParams, params || {}, langCode);

export const getConfig = (params: any, langCode: string): ExportConfig => {
    const validatedParams = validate(params, langCode);
    const filter = buildWalletAdjustmentRequestExportFilter(validatedParams);

    const dateStr = moment(new Date()).format("DD-MM-YYYY").toString();

    return {
        query: new GetAllWalletAdjustmentRequestExportQuery(filter, { createdAt: -1 }),
        subQueryClass: GetListSystemConfigByKeyTypeQuery,
        buildSubQueryParams: () => ({
            keyType: SVC_ENV.get().SYSTEM_WALLET_ADJUSTMENT_TYPE_CONFIG_KEY_TYPE
        }),

        mergeData: (primaryData: any[], configs: any[]) => {
            if (!configs || configs.length === 0) { return primaryData; }
            const walletTypeMap = new Map(configs.map(c => [Number(c.key), c.value]));
            return primaryData.map(item => {
                const walletTypeName = item.walletType ? walletTypeMap.get(item.walletType) : null;
                return {
                    ...item,
                    walletTypeName: walletTypeName || item.walletType
                };
            });
        },

        columns: [
            { vi: "STT", en: "No." },
            { vi: "Mã yêu cầu", en: "Request ID" },
            { vi: "Loại ví", en: "Wallet type" },
            { vi: "Từ ví", en: "From wallet" },
            { vi: "Đến ví", en: "To wallet" },
            { vi: "Mã tham chiếu", en: "Alias ID" },
            { vi: "Số tiền giao dịch", en: "Transaction amount" },
            { vi: "Đơn vị tiền tệ", en: "Currency" },
            { vi: "Trạng thái yêu cầu", en: "Request status" },
            { vi: "Trạng thái giao dịch", en: "Transaction status" },
            { vi: "Ngày cập nhật", en: "Updated at" }
        ],
        fileName: {
            vi: `${dateStr}_Danh_sach_giao_dich_dieu_chinh`,
            en: `${dateStr}_Adjustment_transaction_list`
        },
        maxRecords: 2_000_000
    };
};

export const transformRow = (item: any, rowIndex: number, langCode: "vi" | "en"): any[] => {
    const approvalObj = ADJUSTMENT_REQUEST_STATUS.find(x => x.value === item.approvalStatus);
    const approvalLabel = approvalObj ? approvalObj.label[langCode] : item.approvalStatus;

    const transStatusObj = ADJUSTMENT_TRANSACTION_STATUS.find(x => x.value === item.transStatus);
    const transStatusLabel = transStatusObj ? transStatusObj.label[langCode] : item.transStatus;

    return [
        rowIndex,
        item.requestId || "",
        item.walletTypeName || "",
        item.fromWalletName || "",
        item.toWalletName || "",
        item.referenceId || "",
        item.amount || 0,
        item.currency || "",
        approvalLabel || "",
        transStatusLabel || "",
        item.updatedAt ? moment(item.updatedAt).utcOffset(7).format("MM/DD/YYYY, h:mm:ss A") : ""
    ];
};
