import { LoggerInstance } from "moleculer";
import { Pool, QueryConfig } from "pg";
import { DB_COLLECTION } from "../../defined/app-setting";
import { toHistoryProjection } from "./trans-his-pg.mapper";
import {
	compileFilter,
	decodeCursor,
	encodeCursor,
	normalizeSelect,
	pageSegments,
	QUERY_TIMEOUT_MS,
	resolveSort
} from "./trans-his-pg.query";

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
		(payload.error IS NULL) AS "errorSqlNull"`;

// idempotency_key exists once migration 009 of core-trans-proxy-history-service-v2 is applied: select it only then (v2 reads it behind a flag)
const REQUEST_ID_COLUMN = "core.request_id AS \"requestId\",";
const IDEMPOTENCY_KEY_COLUMN = `${REQUEST_ID_COLUMN}\n\t\tcore.idempotency_key AS "idempotencyKey",`;
const HAS_IDEMPOTENCY_KEY_SQL = `SELECT 1 FROM information_schema.columns
	WHERE table_schema = 'public' AND table_name = 'transaction_history' AND column_name = 'idempotency_key'`;

const FROM_SQL = `FROM ${DB_COLLECTION.TRANS_HIS_PG__TRANSACTION_HISTORY} AS core
	JOIN ${DB_COLLECTION.TRANS_HIS_PG__TRANSACTION_HISTORY_PAYLOAD} AS payload
		ON payload.transaction_history_id = core.id`;

/**
 * Reads trans-his from Postgres (public.transaction_history + _payload) for the exports; the documents are what the Mongo model gives
 * (see trans-his-pg.mapper.ts). Read-only: it only ever runs SELECT.
 */
class TransHisPgModel {
	private readonly logger: LoggerInstance;
	private readonly pool: Pool;
	private hasIdempotencyKey: boolean | undefined;
	private hasIdempotencyKeyPromise: Promise<boolean> | undefined;

	public constructor(pool: Pool, logger: LoggerInstance) {
		this.pool = pool;
		this.logger = logger;
	}

	/**
	 * One page of `limit` documents after `cursor` (keyset: the text a previous page gave, null for the first page) and the cursor of the
	 * next page (null when this page is not full).
	 */
	public async getPage(filter: object, sort: object, select: object, cursor: unknown, limit: number): Promise<{ data: any[]; nextCursor: string | null }> {
		if (!Number.isSafeInteger(limit) || limit <= 0) { throw new TypeError("trans-his postgres export: limit must be a positive integer"); }
		const spec = resolveSort(sort);
		const paths = normalizeSelect(select);
		const filterValues: unknown[] = [];
		const where = compileFilter(filter, filterValues);
		const after = cursor === null || cursor === undefined || cursor === 0 ? null : decodeCursor(cursor);

		const selectSql = await this.selectSql();
		const rows: any[] = [];
		for (const segment of pageSegments(spec, after, filterValues.length + 1)) {
			const remaining = limit - rows.length;
			if (remaining <= 0) { break; }
			const values = [...filterValues, ...segment.values, remaining];
			const text = `${selectSql},\n\t\t(${spec.expr})::text AS "sortKey"\n\t${FROM_SQL}\n\tWHERE ${where}\n\t\tAND ${segment.where}\n` +
				`\tORDER BY ${segment.orderBy}\n\tLIMIT $${values.length}`;
			const result = await this.run(text, values);
			rows.push(...result.rows);
		}

		const data = rows.map(row => toHistoryProjection(row, paths));
		const last = rows[rows.length - 1];
		return {
			data,
			nextCursor: rows.length === limit ? encodeCursor({ value: last.sortKey, id: last._id }) : null
		};
	}

	public async countDocuments(filter: object): Promise<number> {
		const values: unknown[] = [];
		const where = compileFilter(filter, values);
		// the same INNER JOIN as the pages: the total is the number of rows the export can produce
		const result = await this.run(`SELECT count(*) AS "total"\n\t${FROM_SQL}\n\tWHERE ${where}`, values);
		return Number(result.rows[0].total);
	}

	/** The documents of a Mongo `find(filter).select(select).lean()` (no sort, no limit). */
	public async find(filter: object, select: object = {}): Promise<any[]> {
		const values: unknown[] = [];
		const where = compileFilter(filter, values);
		const paths = normalizeSelect(select);
		const result = await this.run(`${await this.selectSql()}\n\t${FROM_SQL}\n\tWHERE ${where}`, values);
		return result.rows.map(row => toHistoryProjection(row, paths));
	}

	private async selectSql(): Promise<string> {
		if (this.hasIdempotencyKey === undefined) {
			if (!this.hasIdempotencyKeyPromise) {
				this.hasIdempotencyKeyPromise = this.run(HAS_IDEMPOTENCY_KEY_SQL, [], 3000)
					.then(res => {
						this.hasIdempotencyKey = res.rows.length > 0;
						return this.hasIdempotencyKey;
					})
					.catch(err => {
						this.hasIdempotencyKeyPromise = undefined;
						throw err;
					});
			}
			await this.hasIdempotencyKeyPromise;
		}
		return this.hasIdempotencyKey ? SELECT_SQL.replace(REQUEST_ID_COLUMN, IDEMPOTENCY_KEY_COLUMN) : SELECT_SQL;
	}

	private async run(text: string, values: unknown[], timeoutMs: number = QUERY_TIMEOUT_MS): Promise<{ rows: any[] }> {
		// query_timeout is a pg option the typings lack
		// eslint-disable-next-line camelcase
		const config: QueryConfig & { query_timeout: number } = { text, values, query_timeout: timeoutMs };
		return this.pool.query(config);
	}
}

export = TransHisPgModel;
