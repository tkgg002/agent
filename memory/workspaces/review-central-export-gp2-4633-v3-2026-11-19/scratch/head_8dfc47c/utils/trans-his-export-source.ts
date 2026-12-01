import { SVC_ENV } from "../svc-env";

export type TransHisExportSource = "mongo" | "postgres";

/** TRANS_HIS_EXPORT_SOURCE: where the trans-his exports read from. `mongo` (default) is the trans-his collection, `postgres` the v2 tables. */
export const getTransHisExportSource = (): TransHisExportSource => {
	const source = String(SVC_ENV.get().TRANS_HIS_EXPORT_SOURCE || "mongo").trim().toLowerCase();
	if (source !== "mongo" && source !== "postgres") {
		throw new Error(`Invalid TRANS_HIS_EXPORT_SOURCE "${source}": expected "mongo" or "postgres"`);
	}
	return source;
};

/** The model the trans-his exports need in the current source. */
export const transHisModelNames = (): string[] => (getTransHisExportSource() === "postgres" ? ["TransHisPgModel"] : ["TransHisModel"]);
