// Thin adapter - delegates to pure functions in export/trans-his
import { RequestHelper } from "@goopay/goopay-library/helpers";
import { BaseExportProcessor, ExportConfig } from "../../processors/BaseExportProcessor";
import { transHisModelNames } from "../../../utils/trans-his-export-source";
import { PartnerUserReserveExportPure } from "../index";

export class PartnerUserReserveExport extends BaseExportProcessor {
    private rowIndex: number = 0;

    protected validate(): void {
        const langCode = RequestHelper.getLangCode(this.context);
        PartnerUserReserveExportPure.validate(this.context.params, langCode);
    }

    protected getConfig(): ExportConfig {
        const langCode = RequestHelper.getLangCode(this.context);
        return PartnerUserReserveExportPure.getConfig(this.context.params, langCode);
    }

    // The first column of the template is the STT: ++rowIndex numbers the rows of the whole job
    protected transformRow(item: any, langCode: string): any[] {
        return PartnerUserReserveExportPure.transformRow(item, ++this.rowIndex, langCode);
    }

    protected getRequiredModelName(): string[] {
        // trans-his follows TRANS_HIS_EXPORT_SOURCE (mongo | postgres); the merchants stay in Mongo
        return [...transHisModelNames(), "MerchantModel"];
    }
}

export default PartnerUserReserveExport;
