import { IQueryHandler } from "../../IQueryHandler";
import { GetMerchantExportAuxiliaryQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetMerchantExportAuxiliaryHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetMerchantExportAuxiliaryQuery, context: any, options: any): Promise<any> {
        const { merchantIds, businessLineCodes, allMerchantIds, merchantTypeCodes, masterMerchantIds } = query;

        const businessLineModel = this.mainProcess.models.BusinessLineModel;
        const merchantHistoryModel = this.mainProcess.models.MerchantHistoryModel;
        const merchantBankAccountModel = this.mainProcess.models.MerchantBankAccountModel;
        const systemConfigModel = this.mainProcess.models.SystemConfigModel;
        const merchantModel = this.mainProcess.models.MerchantModel;

        const [businessLines, activationHistories, bankAccounts, merchantTypes, masterMerchants] = await Promise.all([
            businessLineModel.find({ code: { $in: businessLineCodes } }).lean().exec(),
            merchantHistoryModel.find({
                merchantId: { $in: merchantIds },
                data: {
                    $elemMatch: {
                        field: "isActive",
                        oldValue: false,
                        newValue: true
                    }
                }
            }).sort({ createdAt: -1 }).lean().exec(),
            merchantBankAccountModel.getAll(
                {
                    merchantId: { $in: allMerchantIds },
                    isDelete: false,
                    status: "ACTIVATED"
                },
                { createdAt: -1 }
            ),
            systemConfigModel.find({
                keyType: "MERCHANT_TYPE",
                key: { $in: merchantTypeCodes },
                isDelete: false
            }).lean().exec(),
            merchantModel.find({ _id: { $in: masterMerchantIds }, isDelete: false }).lean().exec()
        ]);

        return {
            data: {
                businessLines,
                activationHistories: (activationHistories || []).map((h: any) => ({
                    merchantId: h.merchantId,
                    createdAt: h.createdAt,
                    createdBy: h.createdBy
                })),
                bankAccounts,
                merchantTypes,
                masterMerchants
            }
        };
    }
}
