// Central Recon Constants
export const CENTRAL_RECON_PARTNER_LIST = [
    {
        value: 1,
        label: {
            vi: "Napas",
            en: "Napas"
        }
    },
    {
        value: 2,
        label: {
            vi: "BIDV",
            en: "BIDV"
        }
    },
    {
        value: 3,
        label: {
            vi: "VMG",
            en: "VMG"
        }
    },
    {
        value: 4,
        label: {
            vi: "VNPT Epay",
            en: "VNPT Epay"
        }
    },
    {
        value: 5,
        label: {
            vi: "SHB",
            en: "SHB"
        }
    },
    {
        value: 6,
        label: {
            vi: "BVB",
            en: "BVB"
        }
    }
];

export const CENTRAL_RECON_RECONCILE_STATUS_LIST = [
    {
        value: 1,
        label: {
            vi: "Chờ đối soát",
            en: "Pending Reconciliation"
        }
    },
    {
        value: 2,
        label: {
            vi: "Đã khớp",
            en: "Matched"
        }
    },
    {
        value: 3,
        label: {
            vi: "Sai lệch",
            en: "Unmatched"
        }
    },
    {
        value: 4,
        label: {
            vi: "Đã xử lý",
            en: "Processed"
        }
    },
    {
        value: 5,
        label: {
            vi: "Đã quyết toán",
            en: "Settled"
        }
    },
    {
        value: 6,
        label: {
            vi: "Không tra soát",
            en: "Not Reconciled"
        }
    }
];

export const CENTRAL_RECON_STATUS_LIST = [
    {
        value: 1,
        label: {
            vi: "Thành công",
            en: "Success"
        }
    },
    {
        value: 2,
        label: {
            vi: "Thất bại",
            en: "Failed"
        }
    },
    {
        value: 3,
        label: {
            vi: "Đang xử lý",
            en: "Processing"
        }
    }
];

export const CENTRAL_RECON_REASON_LIST = [
    { value: "DIFF_AMT", label: { vi: "Lệch số tiền", en: "Amount Difference" } },
    { value: "DIFF_STS", label: { vi: "Lệch trạng thái giao dịch", en: "Status Difference" } },
    { value: "DIFF_TxnDate", label: { vi: "Lệch ngày giao dịch", en: "Transaction Date Difference" } },
    { value: "DIFF_MCCode", label: { vi: "Lệch thông tin MerchantCode", en: "Merchant Code Difference" } },
    { value: "DIFF_Txn_Less", label: { vi: "Thiếu giao dịch", en: "Missing Transaction" } },
    { value: "DIFF_Txn_More", label: { vi: "Thừa giao dịch", en: "Excess Transaction" } },
    { value: "DIFF_Others", label: { vi: "Lý do khác", en: "Other Reason" } }
];
