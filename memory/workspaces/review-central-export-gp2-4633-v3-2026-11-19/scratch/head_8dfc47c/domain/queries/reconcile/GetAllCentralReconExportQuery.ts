// <DOCUMENT filename="domain/queries/CentralReconExportQuery.ts">
import { IQuery } from "../../IQuery";
import { FilterCondition } from "../../../data-transfers/entities/reconcile/centralrecon.entity";

export class GetAllCentralReconExportQuery implements IQuery {
    public selectColumns: string[];
    public filterConditions: FilterCondition[];
    public sort: object;

    public constructor(selectColumns: string[], filterConditions: FilterCondition[], sort: object = { transactionCreatedAt: -1 }) {
        this.selectColumns = selectColumns;
        this.filterConditions = filterConditions;
        this.sort = sort;
    }
}
