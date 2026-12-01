import { Pool, QueryConfig, QueryResultRow } from "pg";
import { DB_COLLECTION } from "../../defined/app-setting";
import { IDisbursementCriteria } from "../../domain/queries";
import {
	IDisbursementTransDocument,
	IDisbursementTransPage
} from "../../domain/queries/trans-his/disbursement.contracts";
import { DISBURSEMENT_CD_FLOW } from "../../domain/queries/trans-his/partner-disbursement-trans.defined";
import { TransHisPgRow, toHistoryProjection } from "./trans-his-pg.mapper";
import { approvedRegex, numericEjsonSql, QUERY_TIMEOUT_MS } from "./trans-his-pg.query";
import { Bind, bindTo, decodeCursor, encodeCursor } from "./trans-his-pg.sort";

const QUERY_TIMEOUT_OPTION = "query_timeout";
const COLUMN_CHECK_TIMEOUT_MS = 3000;
const INVALID_LIMIT_MESSAGE = "partner disbursement export: limit must be a positive integer";
// cd_flow and the Chi hộ filter columns exist once migration 011 of core-trans-proxy-history-service-v2 is applied
const CLASSIFICATION_COLUMNS = [
	"cd_flow", "connector_code", "sender_party_type", "sender_merchant_id", "merchant_trans_id"
];
const MISSING_COLUMNS_MESSAGE = "partner disbursement export: history v2 lacks the classification columns"
	+ " (run migration 011 and set CLASSIFICATION_COLUMNS=true)";
const CLASSIFICATION_COLUMNS_SQL = `SELECT count(*) AS "total" FROM information_schema.columns
	WHERE table_schema = 'public' AND table_name = 'transaction_history' AND column_name = ANY($1::text[])`;
const DOCUMENT_PATHS = [
	"transId", "status", "value", "serviceCode", "channelId", "createdAt", "info", "receiver"
];

const SELECT_SQL = `SELECT
		core.id AS "_id",
		core.trans_id AS "transId",
		core.original_trans_his_id AS "originalTransHisId",
		core.request_id AS "requestId",
		core.trans_type AS "transType",
		core.status AS "status",
		core.sys_trans AS "sysTrans",
		core.value AS "value",
		core.noted AS "noted",
		core.service_code AS "serviceCode",
		core.channel_id AS "channelId",
		core.is_delete AS "isDelete",
		core.created_at AS "createdAt",
		core.updated_at AS "updatedAt",
		payload.info AS "info",
		payload.sender AS "sender",
		payload.receiver AS "receiver",
		payload.error AS "error",
		payload.transaction_history_id AS "payloadId",
		payload.source_field_types AS "sourceFieldTypes",
		(payload.info IS NULL) AS "infoSqlNull",
		(payload.sender IS NULL) AS "senderSqlNull",
		(payload.receiver IS NULL) AS "receiverSqlNull",
		(payload.error IS NULL) AS "errorSqlNull",
		core.created_at::text AS "cursorCreatedAt"`;

const FROM_SQL = `FROM ${DB_COLLECTION.TRANS_HIS_PG__TRANSACTION_HISTORY} AS core
	JOIN ${DB_COLLECTION.TRANS_HIS_PG__TRANSACTION_HISTORY_PAYLOAD} AS payload
		ON payload.transaction_history_id = core.id`;

const ORDER_SQL = "core.created_at DESC NULLS LAST, core.id DESC";

const BILL_ID_TEXT_SQL = "(jsonb_typeof(payload.info -> 'billId') = 'string'"
	+ " AND payload.info ->> 'billId' = ";
const BILL_ID_NUMBER_SQL = numericEjsonSql("(payload.info -> 'billId')");

interface IDisbursementTransRow extends TransHisPgRow {
	cursorCreatedAt: string;
}

interface ICountRow {
	total: string;
}

const isNumericText = (text: string): boolean => text.trim() !== "" && !Number.isNaN(Number(text));

const isPositiveLimit = (limit?: number): limit is number => Number.isSafeInteger(limit) && limit > 0;

const hasCursor = (cursor: unknown): boolean => cursor !== null && cursor !== undefined && cursor !== 0;

const toTransDocument = (row: IDisbursementTransRow): IDisbursementTransDocument =>
	toHistoryProjection(row, DOCUMENT_PATHS) as unknown as IDisbursementTransDocument;

function billIdSql(billId: string, bind: Bind): string {
	if (!isNumericText(billId)) {
		return `${BILL_ID_TEXT_SQL}${bind(billId)})`;
	}
	const text = String(Number(billId));
	return `(${BILL_ID_TEXT_SQL}${bind(text)}) OR ${BILL_ID_NUMBER_SQL} = ${bind(text)}::numeric)`;
}

function buildDisbursementWhere(criteria: IDisbursementCriteria, values: unknown[]): string {
	const bind = bindTo(values);
	const parts = [
		"core.is_delete IS DISTINCT FROM TRUE",
		`core.cd_flow = ${bind(DISBURSEMENT_CD_FLOW)}`,
		`core.created_at >= ${bind(criteria.dateFr.toISOString())}::timestamptz`,
		`core.created_at <= ${bind(criteria.dateTo.toISOString())}::timestamptz`
	];
	if (criteria.transId) { parts.push(`core.trans_id = ${bind(criteria.transId)}`); }
	if (criteria.statuses?.length) { parts.push(`core.status = ANY(${bind(criteria.statuses)}::text[])`); }
	if (criteria.serviceCode) { parts.push(`core.service_code = ${bind(criteria.serviceCode)}`); }
	if (criteria.merchantTransIdPattern) {
		parts.push(`core.merchant_trans_id COLLATE "C" ~* ${bind(approvedRegex(criteria.merchantTransIdPattern))}`);
	}
	if (criteria.billId) { parts.push(billIdSql(criteria.billId, bind)); }
	if (criteria.channelId) { parts.push(`core.channel_id = ${bind(criteria.channelId)}`); }
	if (criteria.connectorCode) { parts.push(`core.connector_code = ${bind(criteria.connectorCode)}`); }
	if (criteria.senderPartyType) { parts.push(`core.sender_party_type = ${bind(criteria.senderPartyType)}`); }
	if (criteria.payerMerchantIds) {
		const ids = bind(criteria.payerMerchantIds);
		parts.push(`(core.merchant_info_id = ANY(${ids}::text[]) OR core.sender_merchant_id = ANY(${ids}::text[]))`);
	}
	if (criteria.merchantInfoIds) {
		parts.push(`core.merchant_info_id = ANY(${bind(criteria.merchantInfoIds)}::text[])`);
	}
	return parts.join("\n\t\tAND ");
}

function buildPageSql(criteria: IDisbursementCriteria, cursor: unknown, limit: number, values: unknown[]): string {
	const bind = bindTo(values);
	const where = buildDisbursementWhere(criteria, values);
	let keyset = "";
	if (hasCursor(cursor)) {
		const after = decodeCursor(cursor);
		keyset = `\n\t\tAND (core.created_at, core.id) < (${bind(after.value)}::timestamptz, ${bind(after.id)})`;
	}
	const filterSql = `WHERE ${where}${keyset}`;
	return `${SELECT_SQL}\n\t${FROM_SQL}\n\t${filterSql}\n\tORDER BY ${ORDER_SQL}\n\tLIMIT ${bind(limit)}`;
}

function toNextCursor(rows: IDisbursementTransRow[], limit: number): string | null {
	if (rows.length < limit) {
		return null;
	}
	const last = rows[rows.length - 1];
	return encodeCursor({ value: last.cursorCreatedAt, id: String(last._id) });
}

export default class PartnerDisbursementTransPgModel {
	private readonly pool: Pool;
	private hasClassificationColumnsPromise?: Promise<void>;

	public constructor(pool: Pool) {
		this.pool = pool;
	}

	public async getPage(
		criteria: IDisbursementCriteria,
		cursor: unknown,
		limit?: number
	): Promise<IDisbursementTransPage> {
		if (!isPositiveLimit(limit)) {
			throw new TypeError(INVALID_LIMIT_MESSAGE);
		}
		await this.ensureClassificationColumns();
		const values: unknown[] = [];
		const text = buildPageSql(criteria, cursor, limit, values);
		const rows = await this.run<IDisbursementTransRow>(text, values);
		return { data: rows.map(toTransDocument), nextCursor: toNextCursor(rows, limit) };
	}

	public async countDocuments(criteria: IDisbursementCriteria): Promise<number> {
		await this.ensureClassificationColumns();
		const values: unknown[] = [];
		const where = buildDisbursementWhere(criteria, values);
		const rows = await this.run<ICountRow>(`SELECT count(*) AS "total"\n\t${FROM_SQL}\n\tWHERE ${where}`, values);
		return Number(rows[0].total);
	}

	private ensureClassificationColumns(): Promise<void> {
		if (!this.hasClassificationColumnsPromise) {
			this.hasClassificationColumnsPromise = this.checkClassificationColumns().catch(error => {
				this.hasClassificationColumnsPromise = undefined;
				throw error;
			});
		}
		return this.hasClassificationColumnsPromise;
	}

	private async checkClassificationColumns(): Promise<void> {
		const values = [CLASSIFICATION_COLUMNS];
		const rows = await this.run<ICountRow>(CLASSIFICATION_COLUMNS_SQL, values, COLUMN_CHECK_TIMEOUT_MS);
		if (Number(rows[0].total) < CLASSIFICATION_COLUMNS.length) {
			throw new Error(MISSING_COLUMNS_MESSAGE);
		}
	}

	private async run<TRow extends QueryResultRow>(
		text: string,
		values: unknown[],
		timeoutMs: number = QUERY_TIMEOUT_MS
	): Promise<TRow[]> {
		const config = { text, values, [QUERY_TIMEOUT_OPTION]: timeoutMs } as QueryConfig;
		const { rows } = await this.pool.query<TRow>(config);
		return rows;
	}
}
