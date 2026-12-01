/**
 * Select normalization, sort expression resolution and keyset pagination cursor helpers for trans-his Postgres exports.
 * Ported from core-trans-proxy-history-service-v2 (dbHandler/postgres/transaction-history.mongo-sort.ts).
 */

export class TransHisPgUnsupportedError extends Error {
	public readonly reason: string;

	public constructor(reason: string, message: string) {
		super(`trans-his postgres export: unsupported ${message}`);
		this.name = "TransHisPgUnsupportedError";
		this.reason = reason;
	}
}

export function refuse(reason: string, message: string): never {
	throw new TransHisPgUnsupportedError(reason, message);
}

/** A caller-chosen name as it may appear in an error: bounded, and only characters of a path. */
export function shown(name: string): string {
	const text = name.length > 64 ? `${name.slice(0, 64)}...` : name;
	return text.replace(/[^A-Za-z0-9_.$-]/g, "?");
}

export function isPlainObject(value: unknown): value is Record<string, any> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) { return false; }
	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

export const storable = (text: string): boolean => !text.includes("\u0000");

export type Bind = (value: unknown) => string;

export const bindTo = (values: unknown[]): Bind => value => {
	values.push(value);
	return `$${values.length}`;
};

// ---- select -----------------------------------------------------------------------------------------------------------------

/** Top-level names of a stored document, and the one name the exports select that no document has. */
export const STORED_FIELDS: readonly string[] = [
	"_id", "transId", "originalTransHisId", "requestId", "idempotencyKey", "transType", "status", "sysTrans", "value", "noted", "serviceCode", "channelId",
	"isDelete", "createdAt", "updatedAt", "info", "sender", "receiver", "error"
];
const SELECTABLE_ABSENT_FIELDS: readonly string[] = ["transIdRef"];
const SEGMENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** The paths of a Mongo select (all 1). `undefined`: no select, the whole document. */
export function normalizeSelect(select: unknown): string[] | undefined {
	if (select === undefined || select === null) { return undefined; }
	if (!isPlainObject(select)) { return refuse("unsupported_select", "select (an object is expected)"); }
	const paths = Object.keys(select);
	if (paths.length === 0) { return undefined; }
	for (const path of paths) {
		const segments = path.split(".");
		if (segments.length > 8 || !segments.every(segment => SEGMENT.test(segment))) { return refuse("unsupported_select", `field "${shown(path)}"`); }
		if (!STORED_FIELDS.includes(segments[0]) && !SELECTABLE_ABSENT_FIELDS.includes(segments[0])) {
			return refuse("unsupported_select", `field "${shown(path)}"`);
		}
		if (select[path] !== 1) { return refuse("unsupported_select", `field "${shown(path)}" (select it with 1)`); }
	}
	return paths;
}

// ---- sort -------------------------------------------------------------------------------------------------------------------

type SortType = "timestamptz" | "text" | "numeric" | "boolean";

const TEXT_OF = (path: string, column: "info" | "sender" | "receiver" = "info"): string =>
	`(CASE WHEN jsonb_typeof(payload.${column} #> '${path}') = 'string' THEN payload.${column} #>> '${path}' END) COLLATE "C"`;

/** Sortable paths and the SQL expression (with its type) that holds their value. */
const SORT_EXPRESSIONS: Readonly<Record<string, { expr: string; type: SortType }>> = {
	"createdAt": { expr: "core.created_at", type: "timestamptz" },
	"updatedAt": { expr: "core.updated_at", type: "timestamptz" },
	"transId": { expr: "core.trans_id COLLATE \"C\"", type: "text" },
	"originalTransHisId": { expr: "core.original_trans_his_id COLLATE \"C\"", type: "text" },
	"requestId": { expr: "core.request_id COLLATE \"C\"", type: "text" },
	"transType": { expr: "core.trans_type COLLATE \"C\"", type: "text" },
	"status": { expr: "core.status COLLATE \"C\"", type: "text" },
	"sysTrans": { expr: "core.sys_trans", type: "boolean" },
	"value": { expr: "core.value", type: "numeric" },
	"serviceCode": { expr: "core.service_code COLLATE \"C\"", type: "text" },
	"channelId": { expr: "core.channel_id COLLATE \"C\"", type: "text" },
	"isDelete": { expr: "core.is_delete", type: "boolean" },
	"sender.fullName": { expr: "core.sender_full_name COLLATE \"C\"", type: "text" },
	"receiver.fullName": { expr: "core.receiver_full_name COLLATE \"C\"", type: "text" },
	"sender.phone": { expr: "core.sender_phone COLLATE \"C\"", type: "text" },
	"receiver.phone": { expr: "core.receiver_phone COLLATE \"C\"", type: "text" },
	"sender.customerId": { expr: "core.sender_customer_id COLLATE \"C\"", type: "text" },
	"receiver.customerId": { expr: "core.receiver_customer_id COLLATE \"C\"", type: "text" },
	"info.fee": { expr: "core.fee", type: "numeric" },
	"info.partnerCode": { expr: "core.partner_code COLLATE \"C\"", type: "text" },
	"info.merchantInfo.email": { expr: "core.merchant_info_email COLLATE \"C\"", type: "text" },
	"info.merchantInfo.name": { expr: "core.merchant_info_name COLLATE \"C\"", type: "text" },
	"info.merchant.merchantEmail": { expr: TEXT_OF("{merchant,merchantEmail}"), type: "text" },
	"info.merchant.merchantName": { expr: TEXT_OF("{merchant,merchantName}"), type: "text" },
	"info.productInvestTypeName": { expr: TEXT_OF("{productInvestTypeName}"), type: "text" },
	// the other stored fields that have a column or a String path of the schema (ObjectId text sorts as the ObjectId does: lower-case hex)
	"_id": { expr: "core.id COLLATE \"C\"", type: "text" },
	"noted": { expr: "core.noted COLLATE \"C\"", type: "text" },
	"receiver.credit": { expr: "core.receiver_credit COLLATE \"C\"", type: "text" },
	"receiver.email": { expr: "core.receiver_email COLLATE \"C\"", type: "text" },
	"receiver.merchantId": { expr: "core.receiver_merchant_id COLLATE \"C\"", type: "text" },
	"receiver.merchantCode": { expr: "core.receiver_merchant_code COLLATE \"C\"", type: "text" },
	"info.merchantInfo.id": { expr: "core.merchant_info_id COLLATE \"C\"", type: "text" },
	"info.masterMerchantInfo.merchantCode": { expr: "core.master_merchant_code COLLATE \"C\"", type: "text" },
	"sender.email": { expr: TEXT_OF("{email}", "sender"), type: "text" },
	"sender.avatar": { expr: TEXT_OF("{avatar}", "sender"), type: "text" },
	"sender.authId": { expr: TEXT_OF("{authId}", "sender"), type: "text" },
	"sender.walletId": { expr: TEXT_OF("{walletId}", "sender"), type: "text" },
	"sender.merchantId": { expr: TEXT_OF("{merchantId}", "sender"), type: "text" },
	"receiver.avatar": { expr: TEXT_OF("{avatar}", "receiver"), type: "text" },
	"receiver.authId": { expr: TEXT_OF("{authId}", "receiver"), type: "text" },
	"receiver.creditName": { expr: TEXT_OF("{creditName}", "receiver"), type: "text" },
	"receiver.bankCode": { expr: TEXT_OF("{bankCode}", "receiver"), type: "text" },
	"receiver.userId": { expr: TEXT_OF("{userId}", "receiver"), type: "text" },
	"receiver.masterMerchantId": { expr: TEXT_OF("{masterMerchantId}", "receiver"), type: "text" }
};

export interface SortSpec {
	readonly expr: string;
	readonly type: SortType;
	readonly direction: "ASC" | "DESC";
}

const DEFAULT_SORT: SortSpec = { expr: "core.created_at", type: "timestamptz", direction: "DESC" };

/**
 * The one key of a Mongo sort object, `{key: 1|-1}`. Absent / empty is createdAt newest first. A name no stored document has sorts
 * nothing (every document is equal on it), so it also gives the default order. `id` always breaks the ties, in the same direction.
 */
export function resolveSort(sort: unknown): SortSpec {
	if (sort === undefined || sort === null) { return DEFAULT_SORT; }
	if (!isPlainObject(sort)) { return refuse("unsupported_sort", "sort (an object is expected)"); }
	const keys = Object.keys(sort);
	if (keys.length === 0) { return DEFAULT_SORT; }
	if (keys.length > 1) { return refuse("unsupported_sort", "sort (one key is expected)"); }
	const key = keys[0];
	if (sort[key] !== 1 && sort[key] !== -1) { return refuse("unsupported_sort", `sort direction of "${shown(key)}" (1 or -1 is expected)`); }
	if (Object.prototype.hasOwnProperty.call(SORT_EXPRESSIONS, key)) {
		return { ...SORT_EXPRESSIONS[key], direction: sort[key] === 1 ? "ASC" : "DESC" };
	}
	if (STORED_FIELDS.includes(key.split(".")[0])) { return refuse("unsupported_sort", `sort key "${shown(key)}"`); }
	// Mongo: every document lacks the key, so all are equal and come in storage order; the closest stable order is the default one
	return DEFAULT_SORT;
}

// ---- keyset cursor ----------------------------------------------------------------------------------------------------------

/** The sort value (text, null when NULL) and the id of the last row of a page. */
export interface PageCursor {
	readonly value: string | null;
	readonly id: string;
}

export function encodeCursor(cursor: PageCursor): string {
	return Buffer.from(JSON.stringify([cursor.value, cursor.id])).toString("base64url");
}

export function decodeCursor(encoded: unknown): PageCursor {
	if (typeof encoded !== "string") { throw new TypeError("trans-his postgres export: the cursor must be the text a previous page gave"); }
	let parsed: unknown;
	try {
		parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
	} catch {
		throw new TypeError("trans-his postgres export: malformed cursor");
	}
	const wellFormed = Array.isArray(parsed) && parsed.length === 2 && (parsed[0] === null || typeof parsed[0] === "string") &&
		typeof parsed[1] === "string" && storable(parsed[1]);
	if (!wellFormed) {
		throw new TypeError("trans-his postgres export: malformed cursor");
	}
	return { value: (parsed as any[])[0], id: (parsed as any[])[1] };
}

export interface PageSegment {
	readonly where: string;
	readonly orderBy: string;
	/** The values of this segment's $n, numbered from `firstParameter`. */
	readonly values: unknown[];
}

/**
 * The queries that make up the page after `cursor`, in order (the caller runs them until `limit` rows are gathered). Rows with a NULL
 * sort value are one segment and the others another, so that the keyset condition `(expr, id) > (value, id)` is a plain row comparison
 * an index serves (NULL compares as unknown). Ascending puts NULL first, descending last.
 */
export function pageSegments(sort: SortSpec, cursor: PageCursor | null, firstParameter: number): PageSegment[] {
	const ascending = sort.direction === "ASC";
	const comparison = ascending ? ">" : "<";
	const orderBy = `${sort.expr} ${sort.direction} ${ascending ? "NULLS FIRST" : "NULLS LAST"}, core.id ${sort.direction}`;
	const segment = (isNull: boolean, after: PageCursor | null): PageSegment => {
		const values: unknown[] = [];
		const bind: Bind = value => {
			values.push(value);
			return `$${firstParameter + values.length - 1}`;
		};
		if (isNull) {
			return { where: `(${sort.expr}) IS NULL${after ? ` AND core.id ${comparison} ${bind(after.id)}::text` : ""}`, orderBy, values };
		}
		const keyset = after ? ` AND ((${sort.expr}), core.id) ${comparison} (${bind(after.value)}::${sort.type}, ${bind(after.id)}::text)` : "";
		return { where: `(${sort.expr}) IS NOT NULL${keyset}`, orderBy, values };
	};
	if (cursor === null) { return ascending ? [segment(true, null), segment(false, null)] : [segment(false, null), segment(true, null)]; }
	if (cursor.value === null) { return ascending ? [segment(true, cursor), segment(false, null)] : [segment(true, cursor)]; }
	return ascending ? [segment(false, cursor)] : [segment(false, cursor), segment(true, null)];
}
