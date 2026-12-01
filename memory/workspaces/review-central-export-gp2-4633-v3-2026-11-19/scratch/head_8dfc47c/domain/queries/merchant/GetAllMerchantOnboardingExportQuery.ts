import { IQuery } from "../../IQuery";

export class GetAllMerchantOnboardingExportQuery implements IQuery {
    public pipeline: any;

    public constructor(pipeline: any) {
        this.pipeline = pipeline;
    }
}
