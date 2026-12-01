// Thin adapter - delegates to pure functions in export/trans-his
import { RequestHelper } from "@goopay/goopay-library/helpers";
import { BaseExportProcessor, ExportConfig } from "../../processors/BaseExportProcessor";
import { PartnerDisbursementTransExportPure } from "../index";

export class PartnerDisbursementTransExport extends BaseExportProcessor {
    private rowIndex: number = 0;

    protected validate(): void {
        const langCode = RequestHelper.getLangCode(this.context);
        PartnerDisbursementTransExportPure.validate(this.context.params, langCode);
    }

    protected async getConfig(): Promise<ExportConfig> {
        const langCode = RequestHelper.getLangCode(this.context);
        const queryExecutor = async (query: any) => this.queryBus.execute(query, this.context, {}, this.mainProcess);
        return PartnerDisbursementTransExportPure.getConfig(this.context.params, langCode, queryExecutor);
    }

    protected transformRow(item: any, langCode: string): any[] {
        return PartnerDisbursementTransExportPure.transformRow(item, ++this.rowIndex, langCode);
    }

    protected getRequiredModelName(): string[] {
        // Always Postgres whatever TRANS_HIS_EXPORT_SOURCE: only history v2 has cd_flow; orders and merchants stay in Mongo
        return ["PartnerDisbursementTransPgModel", "PaymentBillModel", "MerchantModel"];
    }
}

export default PartnerDisbursementTransExport;
