import {
    BANK_TRANSFER_CHANNEL,
    PayerType
} from "../../../domain/queries/trans-his/partner-disbursement-trans.defined";

// eslint-disable-next-line no-shadow
export enum ExportLang {
    Vi = "vi",
    En = "en"
}

export interface ILabel {
    vi: string;
    en: string;
}

export type LabelTable = Readonly<Record<string, ILabel>>;

export const XLSX_MAX_DATA_ROWS = 1_048_575;
export const DISPLAY_UTC_OFFSET_HOURS = 7;
export const DISPLAY_DATETIME_FORMAT = "DD/MM/YYYY HH:mm:ss";
export const FILE_DATE_FORMAT = "DD-MM-YYYY";
export const STATUS_SEPARATOR = ",";
export const MASK_CHAR = "*";
export const MIN_MASK_LENGTH = 2;
export const NAME_SEPARATOR = " ";
export const EMPTY_AMOUNT = 0;

export const FILE_NAME_SUFFIX: ILabel = {
    vi: "_Giao_Dich_Chi_Ho",
    en: "_Partner_Disbursement_Transactions"
};

export const EXPORT_COLUMNS: readonly ILabel[] = [
    { vi: "STT", en: "No." },
    { vi: "Ngày tạo", en: "Created at" },
    { vi: "Trạng thái", en: "Status" },
    { vi: "Mã chi hộ", en: "Disbursement code" },
    { vi: "Số tiền", en: "Amount" },
    { vi: "Mã GD merchant", en: "Merchant transaction ID" },
    { vi: "Tài khoản merchant", en: "Merchant account" },
    { vi: "Loại bên trả tiền", en: "Payer type" },
    { vi: "Mã bên trả tiền", en: "Payer code" },
    { vi: "Tên bên trả tiền", en: "Payer name" },
    { vi: "Loại dịch vụ", en: "Service type" },
    { vi: "Kênh thanh toán", en: "Payment channel" },
    { vi: "Connector", en: "Connector" },
    { vi: "Loại giao dịch đối tác", en: "Partner transaction type" }
];

export const STATUS_LABELS: LabelTable = {
    PENDING: { vi: "Chờ xử lý", en: "Pending" },
    PROCESSING: { vi: "Đang xử lý", en: "Processing" },
    SUCCESS: { vi: "Thành công", en: "Success" },
    FAILED: { vi: "Thất bại", en: "Failed" },
    REJECTED: { vi: "Từ chối", en: "Rejected" }
};

export const PAYER_TYPE_LABELS: LabelTable = {
    [PayerType.User]: { vi: "Người dùng Ví GooPay", en: "GooPay Wallet user" },
    [PayerType.Merchant]: { vi: "Merchant", en: "Merchant" }
};

export const SERVICE_LABELS: LabelTable = {
    COLLECTION_DISBURSEMENT: { vi: "Dịch vụ Thu chi hộ", en: "Collection - disbursement service" }
};

export const CHANNEL_LABELS: LabelTable = {
    WALLET: { vi: "Ví", en: "Wallet" },
    GOOPAY_WALLET: { vi: "Ví Goopay", en: "Goopay wallet" },
    VIET_QR: { vi: "VietQR", en: "VietQR" },
    ATM: { vi: "Thẻ ATM nội địa", en: "Domestic ATM card" },
    CC: { vi: "Thẻ quốc tế", en: "International card" },
    [BANK_TRANSFER_CHANNEL]: { vi: "Chuyển khoản ngân hàng", en: "Bank transfer" },
    INSTALLMENT: { vi: "Trả góp qua thẻ tín dụng", en: "Installment" }
};
