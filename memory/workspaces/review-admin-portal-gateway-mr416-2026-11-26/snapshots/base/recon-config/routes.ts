import { BaseForwarder, HttpMethod } from "../../../helpers/forwarder.helper";
import { AUTH_AND_AUTHZ } from "../forward-access";
import { ListPartnerReportConfigs, GetPartnerReportConfig } from "./forwarders";

export const RECON_CONFIG_ROUTES: BaseForwarder[] = [
	new ListPartnerReportConfigs({ method: HttpMethod.Get, path: "/recon-configs/reports", name: "getPartnerReportConfigs" }, { service: "AUTO_RECON_SERVICE", action: "getPartnerReportConfigs" }, AUTH_AND_AUTHZ),
	new GetPartnerReportConfig({ method: HttpMethod.Get, path: "/recon-configs/:partnerCode/report", name: "getPartnerReportConfig" }, { service: "AUTO_RECON_SERVICE", action: "getPartnerReportConfig" }, AUTH_AND_AUTHZ),
];
