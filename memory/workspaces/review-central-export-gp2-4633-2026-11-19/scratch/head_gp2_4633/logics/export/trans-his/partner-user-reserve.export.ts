// Thin adapter - delegates to pure functions in export/trans-his
import { RequestHelper } from "@goopay/goopay-library/helpers";
import { BaseExportProcessor, ExportConfig } from "../../processors/BaseExportProcessor";
import { PartnerUserReserveExportPure } from "../index";

export class PartnerUserReserveExport extends BaseExportProcessor {
    protected validate(): void {
        const langCode = RequestHelper.getLangCode(this.context);
        PartnerUserReserveExportPure.validate(this.context.params, langCode);
    }

    protected getConfig(): ExportConfig {
        const langCode = RequestHelper.getLangCode(this.context);
        return PartnerUserReserveExportPure.getConfig(this.context.params, langCode);
    }

    // The template has no STT column, so the row index is not used
    protected transformRow(item: any, langCode: string): any[] {
        return PartnerUserReserveExportPure.transformRow(item, 0, langCode);
    }

    protected getRequiredModelName(): string[] {
        return ["TransHisModel", "MerchantModel"];
    }
}

export default PartnerUserReserveExport;
