import { IQuery } from "../../IQuery";

export class GetPromotionCodeCountQuery implements IQuery {
    public readonly subCollections: string[];

    public constructor(params?: { subCollections: string[] }) {
        this.subCollections = params?.subCollections || [];
    }
}
