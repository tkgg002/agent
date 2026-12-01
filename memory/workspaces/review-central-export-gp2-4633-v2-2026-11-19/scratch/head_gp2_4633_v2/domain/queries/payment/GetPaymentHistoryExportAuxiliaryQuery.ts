import { IQuery } from "../../IQuery";

export class GetPaymentHistoryExportAuxiliaryQuery implements IQuery {
    public merchantTypeCodes: string[];

    public constructor(params: { merchantTypeCodes: string[] }) {
        this.merchantTypeCodes = params.merchantTypeCodes || [];
    }
}
