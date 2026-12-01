import { Context } from "moleculer";
import { INTERNAL_CODES, STATE } from "goopay-library/defined/state-code";
import { RequestHelper, ResponseHelper } from "goopay-library/helpers";
import { BaseForwarder } from "../../../helpers/forwarder.helper";
import { SUCCESS } from "../defined/common-codes";

/** The auto-recon answer is a code envelope; a failure carries `{ errorCode, errorMessage }` as its data. */
abstract class PartnerReportConfigForwarder extends BaseForwarder {
	protected shapeResult(response: any, ctx: Context<any>) {
		const langCode = RequestHelper.getLangCode(ctx);
		const { code, data, message } = response;

		if (code !== SUCCESS.CODE) {
			return ResponseHelper.resFailed(INTERNAL_CODES.FAILED, STATE.FAILED, langCode, {
				errorCode: data?.errorCode || "",
				errorMessage: message || data?.errorMessage || data?.message || ""
			});
		}

		return ResponseHelper.resOK(data);
	}
}

export class ListPartnerReportConfigs extends PartnerReportConfigForwarder {}

export class GetPartnerReportConfig extends PartnerReportConfigForwarder {}
