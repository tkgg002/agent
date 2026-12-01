import { IQuery } from "../../IQuery";

export class GetListSystemConfigByKeyTypeQuery implements IQuery {
    public keyType: number | string | string[];

    public constructor(params: { keyType: number | string | string[] }) {
        this.keyType = params.keyType;
    }
}
