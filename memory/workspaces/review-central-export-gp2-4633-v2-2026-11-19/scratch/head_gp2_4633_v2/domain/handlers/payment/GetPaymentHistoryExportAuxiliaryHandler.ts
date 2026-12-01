import { IQueryHandler } from "../../IQueryHandler";
import { GetPaymentHistoryExportAuxiliaryQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetPaymentHistoryExportAuxiliaryHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetPaymentHistoryExportAuxiliaryQuery, context: any, options: any): Promise<any> {
        const { merchantTypeCodes } = query;

        const systemConfigModel = this.mainProcess.models.SystemConfigModel;

        const [merchantTypes] = await Promise.all([
            merchantTypeCodes?.length ? systemConfigModel.find({
                keyType: "MERCHANT_TYPE",
                key: { $in: merchantTypeCodes },
                isDelete: false
            }).lean().exec() : Promise.resolve([])
        ]);

        return {
            data: {
                merchantTypes
            }
        };
    }
}
