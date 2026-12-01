import { IQuery } from "../../IQuery";

/** Email and name of merchants by merchantCode, for an export that carries only the code. Immutable, read only. */
export class GetMerchantByCodesExportAuxiliaryQuery implements IQuery {
    public readonly merchantCodes: string[];

    public constructor(params: { merchantCodes?: string[] }) {
        this.merchantCodes = params.merchantCodes || [];
    }
}
