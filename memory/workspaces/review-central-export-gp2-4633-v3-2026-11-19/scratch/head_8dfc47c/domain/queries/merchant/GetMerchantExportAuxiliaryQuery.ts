import { IQuery } from "../../IQuery";

export class GetMerchantExportAuxiliaryQuery implements IQuery {
    public merchantIds: string[];
    public businessLineCodes: string[];
    public allMerchantIds: string[];
    public merchantTypeCodes: string[];
    public masterMerchantIds: string[];

    public constructor(params: { merchantIds: any[]; businessLineCodes: string[]; allMerchantIds: any[]; merchantTypeCodes: string[]; masterMerchantIds: string[] }) {
        this.merchantIds = params.merchantIds;
        this.businessLineCodes = params.businessLineCodes;
        this.allMerchantIds = params.allMerchantIds;
        this.merchantTypeCodes = params.merchantTypeCodes;
        this.masterMerchantIds = params.masterMerchantIds;
    }
}
