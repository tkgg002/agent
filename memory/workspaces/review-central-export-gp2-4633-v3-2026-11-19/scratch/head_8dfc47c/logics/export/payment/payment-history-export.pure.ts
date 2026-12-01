// Pure functions cho PaymentHistoryExport logic
import moment from "moment";
import _ from "lodash";
import { ExportConfig } from "../../processors/BaseExportProcessor";
import { GetAllPaymentHistoryExportQuery, GetPaymentHistoryExportAuxiliaryQuery } from "../../../domain/queries";
import { PaymentHistoryExportParams } from "../../../data-transfers/params";
import { validateParams } from "../../../utils/validator";
import { STATUS_LIST, API_TYPE } from "../../../defined/app-setting";
import { PAYMENT_CONNECTORS, PAYMENT_CHANNELS } from "../../../utils/constants";

const escapeRegex = (text: string) => text ? text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&') : "";

const buildRegexSearch = (val: string) => {
    if (typeof val === "string" && val.trim().length >= 3) {
        return { $regex: escapeRegex(val.trim()), $options: "i" };
    }
    return val;
};

const buildPaymentHistoryFilter = (params: any, dateFrMoment: moment.Moment, dateToMoment: moment.Moment) => {
    const filter: any = {};

    const mapping = {
        channelID: "channelID",
        state: "state",
        apiType: "apiType",
        connector: "connector",
        paymentBillId: "billId",
        serviceCode: "serviceCode"
    };

    for (const [paramKey, filterKey] of Object.entries(mapping)) {
        if (params[paramKey]) {
            filter[filterKey] = params[paramKey];
        }
    }

    const regexMapping = {
        merchantId: "merchant.id",
        partnerCode: "partnerCode",
        orderId: "orderId",
        trackingId: "trackingId",
        merchantTransId: "merchantTransId"
    };

    for (const [paramKey, filterKey] of Object.entries(regexMapping)) {
        if (params[paramKey]) {
            filter[filterKey] = buildRegexSearch(params[paramKey]);
        }
    }

    if ("bankCode" in params) {
        filter["instrument.issuer.bankCode"] = params.bankCode;
    }
    if ("accountMerchant" in params && params.accountMerchant) {
        filter["merchant.email"] = buildRegexSearch(params.accountMerchant);
    }
    if ("transId" in params && params.transId) {
        filter._id = params.transId;
    }

    if ("payerMerchantCode" in params && params.payerMerchantCode) {
        filter["transactionParties.payer.merchantCode"] = buildRegexSearch(params.payerMerchantCode);
    }

    if ("payeeMerchantCode" in params && params.payeeMerchantCode) {
        filter["transactionParties.payee.merchantCode"] = buildRegexSearch(params.payeeMerchantCode);
    }

    filter.createdAt = {
        $gte: dateFrMoment.toDate(),
        $lte: dateToMoment.toDate()
    };

    return filter;
};

const buildPaymentHistorySort = (params: any): object => {
    let sort: any = {};

    if (params.sortBy && params.sortType) {
        const sortType = params.sortType === "desc" || params.sortType === -1 ? -1 : 1;
        if (params.sortBy === "transId") {
            sort._id = sortType;
        }
        else if (params.sortBy === "cardIssuerBank") {
            sort["instrument.issuer.bankName"] = sortType;
        }
        else if (params.sortBy === "accountMerchant") {
            sort["merchant.email"] = sortType;
        }
        else {
            sort[`${params.sortBy}`] = sortType;
        }
    } else {
        sort = { createdAt: -1 };
    }
    return sort;
};

const SELECT_FIELDS = {
    _id: 1, createdAt: 1, orderId: 1, merchantTransId: 1, channelID: 1, apiType: 1,
    instrument: 1, partnerCode: 1, amount: 1, state: 1, lastUpdatedAt: 1, merchant: 1,
    trackingId: 1, connector: 1, extraInfo: 1, ewalletInfo: 1, transactionParties: 1,
    billId: 1, payments: 1, serviceCode: 1
};

/**
 * Validate payment history export params
 */
export const validate = (params: any, langCode: string = "vi"): PaymentHistoryExportParams => {
    const validatedParams = validateParams<PaymentHistoryExportParams>(
        PaymentHistoryExportParams,
        params || {},
        langCode
    );

    return validatedParams;
};

/**
 * Build export config
 */
export const getConfig = (params: any, langCode: string = "vi"): ExportConfig => {
    const validatedParams = validate(params, langCode);

    const dateFrMoment = moment(validatedParams.dateFr);
    const dateToMoment = moment(validatedParams.dateTo);

    const filter = buildPaymentHistoryFilter(validatedParams, dateFrMoment, dateToMoment);
    const sort = buildPaymentHistorySort(validatedParams);

    return {
        query: new GetAllPaymentHistoryExportQuery(filter, sort, SELECT_FIELDS),
        subQueryClass: GetPaymentHistoryExportAuxiliaryQuery,
        buildSubQueryParams: (primaryData: any[]) => {
            return {
                merchantTypeCodes: primaryData.map(item => _.get(item, "merchant.type")).filter(id => id)
            };
        },
        mergeData: (primaryData: any[], auxiliaryData: any) => {
            if (!auxiliaryData) { return primaryData; }
            const configs = auxiliaryData.merchantTypes || [];

            const configMap = new Map();
            for (const c of configs) {
                const key = c.key?.toString();
                if (key && !configMap.has(key)) {
                    configMap.set(key, c.value);
                }
            }

            return primaryData.map(item => {
                const type = _.get(item, "merchant.type")?.toString();
                return {
                    ...item,
                    merchantTypeConfig: type ? configMap.get(type) : null
                };
            });
        },
        columns: [
            { vi: "STT", en: "No." },
            { vi: "Mã đơn hàng", en: "Order id" },
            { vi: "Mã dịch vụ", en: "Service code" },
            { vi: "Mã giao dịch merchant", en: "Merchant transaction id" },
            { vi: "Mã giao dịch", en: "Payment code" },
            { vi: "Tài khoản Merchant", en: "Account merchant" },
            { vi: "Mã Payer", en: "Payer Code" },
            { vi: "Tên Payer", en: "Payer Name" },
            { vi: "Mã Payee", en: "Payee Code" },
            { vi: "Tên Payee", en: "Payee Name" },
            { vi: "Connector", en: "Connector" },
            { vi: "Kênh thanh toán", en: "Payment channel" },
            { vi: "Ngân hàng nhận", en: "Receiving bank" },
            { vi: "Số tài khoản nhận", en: "Account number" },
            { vi: "Tên tài khoản nhận", en: "Account name" },
            { vi: "Loại Api", en: "Api type" },
            { vi: "Tên ngân hàng/Đối tác", en: "Bank name" },
            { vi: "Mã đối tác", en: "Partner code" },
            { vi: "Loại merchant", en: "Merchant type" },
            { vi: "Số tiền giao dịch", en: "Amount" },
            { vi: "Trạng thái", en: "Status" },
            { vi: "Ngày tạo", en: "Created at" },
            { vi: "Ngày cập nhật", en: "Updated at" },
            { vi: "Tài khoản định danh", en: "Account number" },
            { vi: "Ngân hàng thu hộ", en: "Bank name" },
            { vi: "Nội dung thanh toán", en: "Transfer note" },
            { vi: "Số tiền đơn hàng", en: "Bill amount" },
            { vi: "Số điện thoại ví", en: "Wallet phone" },
            { vi: "Mã Tài xế", en: "Driver ID" },
            { vi: "Tên Tài xế", en: "Driver Name" },
            { vi: "SĐT Tài xế", en: "Driver Phone" }
        ],
        fileName: {
            vi: moment().format("DD-MM-YYYY") + "_Lich_Su_Thanh_Toan",
            en: moment().format("DD-MM-YYYY") + "_Payment_History"
        },
        chunkSize: 500,
        maxRecords: 2_000_000
    };
};

/**
 * Transform row
 */
export const transformRow = (
    item: any,
    rowIndex: number,
    langCode: string = "vi"
): any[] => {
    const statusType = STATUS_LIST?.find(x => x.value === item.state);

    const createdAt = item.createdAt
        ? moment(item.createdAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss")
        : "";
    const lastUpdatedAt = item.lastUpdatedAt
        ? moment(item.lastUpdatedAt).utcOffset(7).format("DD/MM/YYYY HH:mm:ss")
        : "";

    const transformedData = {
        id: rowIndex,
        orderId: item.orderId || null,
        serviceCode: item.serviceCode || "",
        merchantTransId: item.merchantTransId || "",
        transId: item._id,
        accountMerchant: item.accountMerchant,
        payerCode: item.transactionParties?.payer?.merchantCode || "",
        payerName: item.transactionParties?.payer?.name || "",
        payeeCode: item.transactionParties?.payee?.merchantCode || "",
        payeeName: item.transactionParties?.payee?.name || "",
        connector: PAYMENT_CONNECTORS?.find(
            (c: any) => c.value === item.connector
        )?.label?.[langCode] || item.connector || null,
        channelID: PAYMENT_CHANNELS?.find(
            (c: any) => c.value === item.channelID
        )?.label?.[langCode] || item.channelID || null,
        receivingBankName: item.transactionParties?.payee?.bankShortName || "",
        receivingAccountNumber: item.transactionParties?.payee?.bankAccountNumber || "",
        receivingAccountName: item.transactionParties?.payee?.bankAccountName || "",
        apiType: item.apiType || API_TYPE.REDIRECT,
        bankName: item.bankName || null,
        partnerCode: item.partnerCode,
        merchantType: item.merchantTypeConfig?.[langCode] || item?.merchant?.type || null,
        amount: item.amount,
        state: statusType?.label?.[langCode] || item.state || null,
        createdAt,
        lastUpdatedAt,
        bankTransferNumber: item.bankTransferNumber || null,
        bankTransferName: item.bankTransferName || null,
        remark: item.transferNote || null,
        billAmount: item.billAmount || null,
        walletPhone: item.walletPhone || null,
        driverId: item.transactionParties?.performer?.driverId || null,
        driverName: item.transactionParties?.performer?.driverName || null,
        driverPhone: item.transactionParties?.performer?.driverPhoneNumber || null
    };

    return [
        transformedData.id,
        transformedData.orderId,
        transformedData.serviceCode,
        transformedData.merchantTransId,
        transformedData.transId,
        transformedData.accountMerchant,
        transformedData.payerCode,
        transformedData.payerName,
        transformedData.payeeCode,
        transformedData.payeeName,
        transformedData.connector,
        transformedData.channelID,
        transformedData.receivingBankName,
        transformedData.receivingAccountNumber,
        transformedData.receivingAccountName,
        transformedData.apiType,
        transformedData.bankName,
        transformedData.partnerCode,
        transformedData.merchantType,
        transformedData.amount,
        transformedData.state,
        transformedData.createdAt,
        transformedData.lastUpdatedAt,
        transformedData.bankTransferNumber,
        transformedData.bankTransferName,
        transformedData.remark,
        transformedData.billAmount,
        transformedData.walletPhone,
        transformedData.driverId,
        transformedData.driverName,
        transformedData.driverPhone
    ].map(i => i?.toString() || "");
};
