import { IQueryHandler } from "../../IQueryHandler";
import { GetListSystemConfigByKeyTypeQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";
import DbConnectorFactory, { DbType } from "../../../dbHandler/DbConnectorFactory";


export class GetListSystemConfigByKeyTypeHandler implements IQueryHandler {
    private mainProcess: MainProcess;

    public constructor(mainProcess: MainProcess) {
        this.mainProcess = mainProcess;
    }

    public async execute(query: GetListSystemConfigByKeyTypeQuery, context: any): Promise<any> {
        const { keyType } = query;

        if (!keyType || (Array.isArray(keyType) && keyType.length === 0)) {
            return [];
        }

        const SystemConfigModel = this.mainProcess.models.SystemConfigModel;

        const filter = {
            isDelete: false,
            keyType: Array.isArray(keyType) ? { $in: keyType } : keyType
        };

        const selectFields = {
            _id: 1,
            key: 1,
            keyType: 1,
            value: 1,
            valueType: 1,
            extraInfo: 1
        };

        const result = await SystemConfigModel.find(filter)
            .select(selectFields)
            .lean()
            .exec();

        return result;
    }
}
