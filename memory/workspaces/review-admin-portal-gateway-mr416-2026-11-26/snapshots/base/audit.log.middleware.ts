import { Context } from "moleculer";
import { RequestHelper } from "goopay-library/helpers";
import { publishEventAudit } from "../lib/audit-log.client";
import _ from "lodash";

export function auditLogMiddleware(ctx: Context<any, any>, res: any) {
	if (!ctx || !ctx.action) {
		return res;
	}
	const auditLogSetting = (ctx.action as any).auditLog;
	if (!auditLogSetting) {
		return res;
	}

	try {
		let entityId = "";
		if (auditLogSetting.entityIdField) {
			const fields = Array.isArray(auditLogSetting.entityIdField)
				? auditLogSetting.entityIdField
				: [auditLogSetting.entityIdField];
			
			for (const field of fields) {
				if (field.startsWith("params.")) {
					entityId = _.get(ctx, field);
				} else if (field.startsWith("res.") || field.startsWith("response.")) {
					const path = field.startsWith("res.") ? field.substring(4) : field.substring(9);
					entityId = _.get(res, path);
				} else {
					entityId = _.get(ctx.params, field) || _.get(res, field) || _.get(res.data, field);
				}
				if (entityId) {
					break;
				}
			}
		}

		const currentUser = RequestHelper.getCurrentAccount(ctx);
		const logger = (this as any)?.logger || ctx.broker.logger;

		void publishEventAudit({
			request: ctx.params,
			response: res,
			operator: currentUser,
			meta: ctx.meta,
			actionName: ctx.action.name,
			caller: ctx.caller,
			entityType: auditLogSetting.entityType,
			entityId: String(entityId || ""),
		}, logger);
	} catch (err) {
		const logger = (this as any)?.logger || ctx.broker.logger;
		logger.error("auditLogMiddleware error", err);
	}

	return res;
}
