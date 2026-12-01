// <DOCUMENT filename="domain/handlers/GetAllNotificationSMSExportHandler.ts">
import * as _ from "lodash";
import { IQueryHandler } from "../../IQueryHandler";
import { GetAllNotificationSMSExportQuery } from "../../queries";
import MainProcess from "../../../data-transfers/main-process";

export class GetAllNotificationSMSExportHandler implements IQueryHandler {
  private mainProcess: MainProcess;

  public constructor(mainProcess: MainProcess) {
    this.mainProcess = mainProcess;
  }

  public async execute(query: GetAllNotificationSMSExportQuery, context: any, options: any): Promise<any> {
    const { filter, sort, select } = query;
    const { cursor, limit } = options?.params || {};

    const Model = this.mainProcess.models.NotificationModel;

    let findQuery = Model.find(filter)
      .sort(sort)
      .select(select)
      .limit(limit);

    if (cursor && cursor > 0) {
      findQuery = findQuery.skip(cursor);
    }
    const [data, total] = await Promise.all([
      findQuery.lean().exec(),
      cursor ? Promise.resolve(0) : Model.countDocuments(filter)
    ]);

    const nextCursor = Array.isArray(data) && data.length === limit ? (cursor || 0) + limit : null;

    return {
      data,
      nextCursor,
      total
    };
  }
}
