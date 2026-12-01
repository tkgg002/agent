/**
 * The Mongo filter / sort / select / cursor of the trans-his exports as parameterized SQL over
 *   core    = public.transaction_history
 *   payload = public.transaction_history_payload (JSONB info, sender, receiver, error)
 *
 * Only the shapes the exports build are accepted (logics/export/trans-his/*.pure.ts, payout-request-export.pure.ts); anything else
 * (unknown key, operator, value type, sort key) is refused with TransHisPgUnsupportedError before any SQL exists. A caller value is
 * never written into the SQL text: it is appended to `values` and referenced as $n. The only text in the SQL is from the tables below.
 *
 * Mongo semantics kept:
 *  - `$in: [1, null]` on a path inside the Mixed `info` also matches a missing / null field; numbers are stored as Extended JSON
 *    wrappers ({"$numberInt": "1"}...), so int32, long, double and decimal of equal value match each other.
 *  - A value of a path inside `info` / `sender` is looked up with a jsonpath in lax mode (an array on the way is unwrapped, a final array
 *    is expanded) and compared type-strict: only a stored string matches a string.
 *  - createdAt bounds are inclusive ($gte / $lte) or exclusive ($gt / $lt) exactly as given.
 *  - `sysTrans: {$ne: true}` also matches a missing field; a text on the Boolean path sysTrans is cast like Mongoose does.
 *  - A top-level name no stored document has (`transIdRef`, or the characters of the string `info` param, which the exports spread into
 *    the filter as keys "0", "1"...) never matches an equality / $in, as in Mongo (strictQuery off): the condition is FALSE, the export empty.
 *  - A keyword regex is translated by approvedRegex (JavaScript regex -> Postgres regex) and compared under COLLATE "C".
 *  - null and missing sort first in ascending order and last in descending order.
 * Copied from core-trans-proxy-history-service-v2 (git 7ac7627, approvedRegex from origin/develop): dbHandler/postgres/transaction-history.find-filter.ts
 * (numericEjsonSql, coerceMongooseBoolean, approvedRegex, the jsonpath candidate test) and transaction-history.mongo-sort.ts (the sort table).
 *
 * Refused on purpose (an error, not an ignored filter): a key below a stored field that is not listed here, a sort by a stored field that
 * has no column or path in the sort table, a multi-key sort, a regex approvedRegex cannot translate.
 *
 * Known differences: a regex is the Postgres translation of a JavaScript one (ASCII only, no lookaround or flags: see approvedRegex); a value
 * of the wrong type where Mongo fails the query ($regexMatch on a non-string) is simply no match; `info.partnerCode` / `sender.phone`... equality
 * reads the core column, which holds the string value only, so a stored array of them does not match.
 */
import { approvedRegex, coerceMongooseBoolean } from "./trans-his-pg.regex";
import {
	Bind,
	bindTo,
	decodeCursor,
	encodeCursor,
	isPlainObject,
	normalizeSelect,
	PageCursor,
	PageSegment,
	pageSegments,
	refuse,
	resolveSort,
	shown,
	SortSpec,
	storable,
	STORED_FIELDS,
	TransHisPgUnsupportedError
} from "./trans-his-pg.sort";

export {
	approvedRegex,
	coerceMongooseBoolean,
	decodeCursor,
	encodeCursor,
	normalizeSelect,
	PageCursor,
	PageSegment,
	pageSegments,
	resolveSort,
	SortSpec,
	TransHisPgUnsupportedError
};

// ---- value casts ------------------------------------------------------------------------------------------------------------

/** A string or a finite number (Mongoose casts a number on a String path to its text). */
function textOf(key: string, value: unknown): string {
	if (typeof value === "string") {
		return storable(value) ? value : refuse("unsupported_value", `value of "${shown(key)}" (NUL character)`);
	}
	if (typeof value === "number" && Number.isFinite(value)) { return String(value); }
	return refuse("unsupported_value", `value of "${shown(key)}" (a string or a number is expected)`);
}

function listOf(key: string, value: unknown): unknown[] {
	if (!Array.isArray(value)) { return refuse("unsupported_value", `$in on "${shown(key)}" (an array is expected)`); }
	return value;
}

// ---- field tables -----------------------------------------------------------------------------------------------------------

/** Text paths that have a core column (the column holds the string value of the path). */
const TEXT_COLUMNS: Readonly<Record<string, string>> = {
	"transId": "core.trans_id",
	"transType": "core.trans_type",
	"status": "core.status",
	"originalTransHisId": "core.original_trans_his_id",
	"serviceCode": "core.service_code",
	"channelId": "core.channel_id",
	"sender.customerId": "core.sender_customer_id",
	"receiver.customerId": "core.receiver_customer_id",
	"sender.phone": "core.sender_phone",
	"receiver.phone": "core.receiver_phone",
	"receiver.credit": "core.receiver_credit",
	"info.partnerCode": "core.partner_code",
	// classification columns (migration 011 of core-trans-proxy-history-service-v2, CLASSIFICATION_COLUMNS): the screens of the CMS
	"cdFlow": "core.cd_flow",
	"bizType": "core.biz_type",
	// the Chi hộ filters of opsSearchDisbursementTrans (CLASSIFICATION_FILTER_COLUMNS of v2; info.merchantInfo.id is its strictText column)
	"merchantTransId": "core.merchant_trans_id",
	"connectorCode": "core.connector_code",
	"sender.partyType": "core.sender_party_type",
	"sender.merchantId": "core.sender_merchant_id",
	"info.merchantInfo.id": "core.merchant_info_id"
};

/** Text paths whose column is NOT NULL: no document has them missing or null. */
const NEVER_NULL_TEXT: readonly string[] = ["transId"];

/** Operators each text path takes: "eq", "$in", "$ne", "$regex" (case-insensitive only). */
const TEXT_OPERATORS: Readonly<Record<string, readonly string[]>> = {
	"transId": ["eq", "$in"],
	"transType": ["eq", "$in", "$ne"],
	"status": ["eq", "$in"],
	"originalTransHisId": ["$regex"],
	"serviceCode": ["eq", "$ne"],
	"channelId": ["eq"],
	"sender.customerId": ["eq"],
	"receiver.customerId": ["eq"],
	"sender.phone": ["eq"],
	"receiver.phone": ["eq"],
	"receiver.credit": ["$regex"],
	"info.partnerCode": ["eq", "$regex"],
	"cdFlow": ["eq"],
	"bizType": ["$nin"],
	"merchantTransId": ["$regex"],
	"connectorCode": ["eq"],
	"sender.partyType": ["eq"],
	"sender.merchantId": ["$in"],
	"info.merchantInfo.id": ["$in"]
};

/** String paths below a JSONB column of payload (no core column): [column, ...segments]. */
const JSON_STRING_PATHS: Readonly<Record<string, { column: "info" | "sender"; segments: readonly string[]; operators: readonly string[] }>> = {
	// UC02 (partner collection export): the filters on the collection row
	"info.masterMerchantInfo.email": { column: "info", segments: ["masterMerchantInfo", "email"], operators: ["$regex"] },
	"info.merchantInfo.code": { column: "info", segments: ["merchantInfo", "code"], operators: ["$regex"] },
	"info.masterMerchantInfo.merchantEmail": { column: "info", segments: ["masterMerchantInfo", "merchantEmail"], operators: ["eq"] },
	"info.bankConnector": { column: "info", segments: ["bankConnector"], operators: ["eq"] },
	// UC04 (partner user reserve export): the filters on info.extData
	"info.extData.reserveId": { column: "info", segments: ["extData", "reserveId"], operators: ["eq"] },
	"info.extData.merchantCode": { column: "info", segments: ["extData", "merchantCode"], operators: ["eq"] },
	"info.extData.partnerUserId": { column: "info", segments: ["extData", "partnerUserId"], operators: ["eq"] },
	"info.extData.statusAfter": { column: "info", segments: ["extData", "statusAfter"], operators: ["$in"] },
	"info.bankTransferResponse.partnerCode": { column: "info", segments: ["bankTransferResponse", "partnerCode"], operators: ["$regex"] }
};

/** String paths of JSON_STRING_PATHS that also take `{$exists: boolean}` (a stored null counts as existing, as in Mongo). */
const JSON_EXISTS_PATHS: readonly string[] = ["info.merchantInfo.code"];

/** `{$in: [numbers and strings]}` paths inside info, stored as a number or as a string (info.billId). */
const JSON_MIXED_IN_PATHS: Readonly<Record<string, readonly string[]>> = {
	"info.billId": ["billId"]
};

/** `{$in: [numbers, null]}` paths inside info. */
const JSON_NUMBER_PATHS: Readonly<Record<string, readonly string[]>> = {
	"info.adjustWalletType": ["adjustWalletType"]
};

// ---- filter -----------------------------------------------------------------------------------------------------------------

export const MAX_FILTER_DEPTH = 4;

/** The condition for `filter` (a Mongo filter object); every value is appended to `values`. */
export function compileFilter(filter: unknown, values: unknown[]): string {
	if (!isPlainObject(filter)) { return refuse("unsupported_filter", "filter (an object is expected)"); }
	const parts = conjunction(filter, bindTo(values), 0);
	if (parts.length === 0) { return refuse("unsupported_filter", "filter (empty)"); }
	return parts.join("\n\t\tAND ");
}

function conjunction(filter: Record<string, any>, bind: Bind, depth: number): string[] {
	const parts: string[] = [];
	for (const key of Object.keys(filter)) {
		if (key === "$or") {
			parts.push(disjunction(filter.$or, bind, depth));
		} else if (key === "$and") {
			parts.push(...conjunctionList(filter.$and, bind, depth));
		} else if (key === "$expr") {
			parts.push(exprSql(filter.$expr, bind));
		} else if (key.startsWith("$")) {
			return refuse("unsupported_operator", `top-level operator "${shown(key)}"`);
		} else {
			parts.push(...fieldSql(key, filter[key], bind));
		}
	}
	return parts;
}

function conjunctionList(branches: unknown, bind: Bind, depth: number): string[] {
	if (depth >= MAX_FILTER_DEPTH) { return refuse("unsupported_filter", "$and (nested too deep)"); }
	if (!Array.isArray(branches) || branches.length === 0) { return refuse("unsupported_value", "$and (a non-empty array is expected)"); }
	const compiled: string[] = [];
	for (const branch of branches) {
		if (!isPlainObject(branch)) { return refuse("unsupported_value", "$and (an array of objects is expected)"); }
		const parts = conjunction(branch, bind, depth + 1);
		if (parts.length === 0) { return refuse("unsupported_value", "$and (empty branch)"); }
		compiled.push(...parts);
	}
	return compiled;
}

function disjunction(branches: unknown, bind: Bind, depth: number): string {
	if (depth >= MAX_FILTER_DEPTH) { return refuse("unsupported_filter", "$or (nested too deep)"); }
	if (!Array.isArray(branches) || branches.length === 0) { return refuse("unsupported_value", "$or (a non-empty array is expected)"); }
	const compiled = branches.map(branch => {
		if (!isPlainObject(branch)) { return refuse("unsupported_value", "$or (an array of objects is expected)"); }
		const parts = conjunction(branch, bind, depth + 1);
		if (parts.length === 0) { return refuse("unsupported_value", "$or (empty branch)"); }
		return `(${parts.join(" AND ")})`;
	});
	return `(${compiled.join("\n\t\t\tOR ")})`;
}

/** The operators of a key's value: `[name, operand]` pairs ("eq" for a plain value; "$regex" with the pattern text for the regex form). */
function operatorsOf(key: string, spec: unknown, allowed: readonly string[]): [string, unknown][] {
	if (!isPlainObject(spec)) {
		if (!allowed.includes("eq")) { return refuse("unsupported_operator", `"${shown(key)}" (a plain value is not supported)`); }
		return [["eq", spec]];
	}
	const names = Object.keys(spec);
	if (names.length === 0 || names.some(name => !name.startsWith("$"))) {
		return refuse("unsupported_value", `value of "${shown(key)}" (an embedded document)`);
	}
	if (names.includes("$regex")) {
		if (!allowed.includes("$regex")) { return refuse("unsupported_operator", `operator "$regex" on "${shown(key)}"`); }
		return [["$regex", regexOf(key, spec)]];
	}
	return names.map((name): [string, unknown] => {
		if (!allowed.includes(name === "$eq" ? "eq" : name)) { return refuse("unsupported_operator", `operator "${shown(name)}" on "${shown(key)}"`); }
		return [name === "$eq" ? "eq" : name, spec[name]];
	});
}

/** `{$regex: text, $options: "i"}` -> the text. Only the case-insensitive string form the exports build. */
function regexOf(key: string, spec: unknown): string {
	if (!isPlainObject(spec) || Object.keys(spec).length !== 2 || typeof spec.$regex !== "string" || spec.$options !== "i") {
		return refuse("unsupported_pattern", `$regex on "${shown(key)}" (only {$regex: text, $options: "i"})`);
	}
	return textOf(key, spec.$regex);
}

function fieldSql(key: string, spec: unknown, bind: Bind): string[] {
	if (Object.prototype.hasOwnProperty.call(TEXT_COLUMNS, key)) { return [textSql(key, TEXT_COLUMNS[key], spec, bind)]; }
	if (Object.prototype.hasOwnProperty.call(JSON_STRING_PATHS, key)) {
		if (JSON_EXISTS_PATHS.includes(key) && isPlainObject(spec) && Object.prototype.hasOwnProperty.call(spec, "$exists")) {
			return [jsonExistsSql(key, spec, bind)];
		}
		return [jsonStringSql(key, spec, bind)];
	}
	if (Object.prototype.hasOwnProperty.call(JSON_MIXED_IN_PATHS, key)) { return [jsonMixedInSql(key, JSON_MIXED_IN_PATHS[key], spec, bind)]; }
	if (Object.prototype.hasOwnProperty.call(JSON_NUMBER_PATHS, key)) { return [jsonInSql(key, JSON_NUMBER_PATHS[key], spec, bind)]; }
	if (key === "sysTrans") { return [booleanSql(key, "core.sys_trans", spec)]; }
	if (key === "isDelete") { return [booleanSql(key, "core.is_delete", spec)]; }
	if (key === "createdAt") { return dateSql(key, "core.created_at", spec, bind); }
	// a top-level name no stored document has (`transIdRef`, "0", "1"... the characters of the string `info` param): v1 strictQuery is off, so
	// Mongo sends it as is and nothing matches
	if (!STORED_FIELDS.includes(key.split(".")[0])) { return [absentSql(key, spec)]; }
	return refuse("unsupported_key", `filter key "${shown(key)}"`);
}

function textSql(key: string, column: string, spec: unknown, bind: Bind): string {
	const allowed = TEXT_OPERATORS[key];
	const operators = operatorsOf(key, spec, allowed);
	if (operators.length !== 1) { return refuse("unsupported_operator", `"${shown(key)}" (one operator)`); }
	const [name, operand] = operators[0];
	if (name === "eq") { return `${column} = ${bind(textOf(key, operand))}`; }
	if (name === "$ne") {
		if (operand === null) {
			return NEVER_NULL_TEXT.includes(key) ? "TRUE" : `${column} IS NOT NULL`;
		}
		const text = textOf(key, operand);
		return NEVER_NULL_TEXT.includes(key)
			? `${column} <> ${bind(text)}`
			: `${column} IS DISTINCT FROM ${bind(text)}`;
	}
	if (name === "$in") {
		// Mongo: null / undefined in $in matches a missing or null field, and transId (required, NOT NULL) is never that: such an item matches nothing
		const items = listOf(key, operand).filter(item => !(NEVER_NULL_TEXT.includes(key) && (item === null || item === undefined)));
		const texts = items.map(item => textOf(key, item));
		return texts.length === 0 ? "FALSE" : `${column} = ANY(${bind(texts)}::text[])`;
	}
	if (name === "$nin") {
		// Mongo: a missing or null field is not in the list
		const texts = listOf(key, operand).map(item => textOf(key, item));
		return texts.length === 0 ? "TRUE" : `(${column} IS NULL OR NOT (${column} = ANY(${bind(texts)}::text[])))`;
	}
	return `${column} COLLATE "C" ~* ${bind(approvedRegex(operand as string))}`;
}

/** Candidates of a path in a JSONB column (lax jsonpath: arrays on the way are unwrapped, a final array is expanded). */
function candidates(column: string, segments: readonly string[], bind: Bind): string {
	const path = `$${segments.map(segment => `."${segment}"`).join("")}`;
	return `jsonb_path_query(${column}, ${bind(`${path}[*]`)}::jsonpath)`;
}

function jsonStringSql(key: string, spec: unknown, bind: Bind): string {
	const { column, segments, operators: allowed } = JSON_STRING_PATHS[key];
	const operators = operatorsOf(key, spec, allowed);
	if (operators.length !== 1) { return refuse("unsupported_operator", `"${shown(key)}" (one operator)`); }
	const [name, operand] = operators[0];
	if (name === "eq" && typeof operand !== "string") { return refuse("unsupported_value", `value of "${shown(key)}" (a string is expected)`); }
	const from = candidates(`payload.${column}`, segments, bind);
	if (name === "$in") {
		// strings only, as for "eq": the stored value is a JSON string, a number would have to match a string
		const texts = listOf(key, operand).map(item => (typeof item === "string"
			? textOf(key, item)
			: refuse("unsupported_value", `value of "${shown(key)}" (strings are expected)`)));
		return texts.length === 0
			? "FALSE"
			: `EXISTS (SELECT 1 FROM ${from} AS cand(v) WHERE jsonb_typeof(cand.v) = 'string' AND (cand.v #>> '{}') = ANY(${bind(texts)}::text[]))`;
	}
	const comparison = name === "eq" ? "=" : 'COLLATE "C" ~*';
	const text = name === "eq" ? textOf(key, operand) : approvedRegex(textOf(key, operand));
	return `EXISTS (SELECT 1 FROM ${from} AS cand(v) WHERE jsonb_typeof(cand.v) = 'string' AND (cand.v #>> '{}') ${comparison} ${bind(text)})`;
}

/** `{path: {$exists: true | false}}` inside info: the path leads to a value (a stored null included) or to none. */
function jsonExistsSql(key: string, spec: Record<string, unknown>, bind: Bind): string {
	if (Object.keys(spec).length !== 1 || typeof spec.$exists !== "boolean") {
		return refuse("unsupported_value", `value of "${shown(key)}" ({$exists: true | false} is expected)`);
	}
	const { segments } = JSON_STRING_PATHS[key];
	const path = `$${segments.map(segment => `."${segment}"`).join("")}`;
	const exists = `COALESCE(jsonb_path_exists(payload.info, ${bind(path)}::jsonpath), FALSE)`;
	return spec.$exists ? exists : `NOT ${exists}`;
}

const NUMERIC_TEXT_SQL = "'^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$'";

/** A canonical Extended JSON number wrapper at `path` as a SQL numeric, NULL when the value is not one. */
export function numericEjsonSql(path: string): string {
	const text = `COALESCE(${path} ->> '$numberInt', ${path} ->> '$numberLong', ${path} ->> '$numberDouble', ${path} ->> '$numberDecimal')`;
	return `CASE WHEN ${text} ~ ${NUMERIC_TEXT_SQL} THEN ${text}::numeric ELSE NULL END`;
}

/** `{path: {$in: [numbers and null]}}` inside info: null matches a null or missing field. */
function jsonInSql(key: string, segments: readonly string[], spec: unknown, bind: Bind): string {
	const operators = operatorsOf(key, spec, ["$in"]);
	if (operators.length !== 1) { return refuse("unsupported_operator", `"${shown(key)}" (one operator)`); }
	const numbers: string[] = [];
	let nullable = false;
	for (const item of listOf(key, operators[0][1])) {
		if (item === null) {
			nullable = true;
		} else if (typeof item === "number" && Number.isFinite(item)) {
			numbers.push(String(Object.is(item, -0) ? 0 : item));
		} else {
			return refuse("unsupported_value", `value of "${shown(key)}" (a number or null is expected)`);
		}
	}
	const matches: string[] = [];
	if (numbers.length > 0) { matches.push(`${numericEjsonSql("cand.v")} = ANY(${bind(numbers)}::numeric[])`); }
	if (nullable) { matches.push("cand.v = 'null'::jsonb"); }
	if (matches.length === 0) { return "FALSE"; }
	const exists = `EXISTS (SELECT 1 FROM ${candidates("payload.info", segments, bind)} AS cand(v) WHERE ${matches.join(" OR ")})`;
	if (!nullable) { return exists; }
	// missing = the path leads to no value at all (an `info` that is SQL NULL included); the cheap test for the common case comes first
	const plainPath = `$${segments.map(segment => `."${segment}"`).join("")}`;
	const missing = `NOT COALESCE(jsonb_path_exists(payload.info, ${bind(plainPath)}::jsonpath), FALSE)`;
	const cheap = segments.length === 1 ? `(jsonb_typeof(payload.info) = 'object' AND NOT payload.info ? '${segments[0]}')\n\t\t\tOR ` : "";
	return `(${cheap}${exists}\n\t\t\tOR ${missing})`;
}

/** `{path: {$in: [numbers and strings]}}` inside info: a stored number matches the numbers (any Extended JSON type), a stored string the strings. */
function jsonMixedInSql(key: string, segments: readonly string[], spec: unknown, bind: Bind): string {
	const operators = operatorsOf(key, spec, ["$in"]);
	if (operators.length !== 1) { return refuse("unsupported_operator", `"${shown(key)}" (one operator)`); }
	const numbers: string[] = [];
	const texts: string[] = [];
	for (const item of listOf(key, operators[0][1])) {
		if (typeof item === "number" && Number.isFinite(item)) {
			numbers.push(String(Object.is(item, -0) ? 0 : item));
		} else if (typeof item === "string") {
			texts.push(textOf(key, item));
		} else {
			return refuse("unsupported_value", `value of "${shown(key)}" (a number or a string is expected)`);
		}
	}
	const matches: string[] = [];
	if (numbers.length > 0) {
		const list = `${bind(numbers)}::numeric[]`;
		matches.push(`${numericEjsonSql("cand.v")} = ANY(${list})`);
		matches.push(`(jsonb_typeof(cand.v) = 'number' AND (cand.v #>> '{}')::numeric = ANY(${list}))`);
	}
	if (texts.length > 0) { matches.push(`(jsonb_typeof(cand.v) = 'string' AND (cand.v #>> '{}') = ANY(${bind(texts)}::text[]))`); }
	if (matches.length === 0) { return "FALSE"; }
	return `EXISTS (SELECT 1 FROM ${candidates("payload.info", segments, bind)} AS cand(v) WHERE ${matches.join(" OR ")})`;
}

function absentSql(key: string, spec: unknown): string {
	const operators = operatorsOf(key, spec, ["eq", "$in"]);
	if (operators.length !== 1) { return refuse("unsupported_operator", `"${shown(key)}" (one operator)`); }
	const [name, operand] = operators[0];
	const items = name === "$in" ? listOf(key, operand) : [operand];
	items.forEach(item => textOf(key, item));
	return "FALSE";
}

function booleanSql(key: string, column: string, spec: unknown): string {
	const operators = operatorsOf(key, spec, ["eq", "$ne"]);
	if (operators.length !== 1) { return refuse("unsupported_operator", `"${shown(key)}" (one operator)`); }
	const [name, operand] = operators[0];
	if (name === "$ne") {
		if (typeof operand !== "boolean") { return refuse("unsupported_value", `$ne on "${shown(key)}" (true or false is expected)`); }
		return `${column} IS DISTINCT FROM ${operand ? "TRUE" : "FALSE"}`;
	}
	if (typeof operand === "object") { return refuse("unsupported_value", `value of "${shown(key)}" (a scalar is expected)`); }
	const flag = coerceMongooseBoolean(operand);
	if (flag === undefined) { throw new TypeError(`Cast to boolean failed for "${shown(key)}"`); }
	return `${column} IS ${flag ? "TRUE" : "FALSE"}`;
}

const RANGE_OPERATORS: Readonly<Record<string, string>> = { $gt: ">", $gte: ">=", $lt: "<", $lte: "<=" };

function dateSql(key: string, column: string, spec: unknown, bind: Bind): string[] {
	return operatorsOf(key, spec, Object.keys(RANGE_OPERATORS)).map(([name, operand]) => {
		if (!(operand instanceof Date) || Number.isNaN(operand.getTime())) {
			return refuse("unsupported_value", `value of "${shown(key)}.${name}" (a valid Date is expected)`);
		}
		return `${column} ${RANGE_OPERATORS[name]} ${bind(operand.toISOString())}::timestamptz`;
	});
}

// ---- $expr ------------------------------------------------------------------------------------------------------------------

/** `ifNull(info.<first>, <column>.<second>)`: the first value unless it is missing or null. */
const ifNullSql = (first: string, second: { column: "info" | "sender"; key: string }): string =>
	`CASE WHEN payload.info -> '${first}' IS NOT NULL AND payload.info -> '${first}' <> 'null'::jsonb
		THEN payload.info -> '${first}' ELSE payload.${second.column} -> '${second.key}' END`;

function exprSql(expr: unknown, bind: Bind): string {
	// {$regexMatch: {input: {$ifNull: ["$info.bankAccountNumber", "$sender.bankAccount"]}, regex: text, options: "i"}}
	if (isPlainObject(expr) && isPlainObject(expr.$regexMatch)) {
		const match = expr.$regexMatch;
		const shape = { input: { $ifNull: ["$info.bankAccountNumber", "$sender.bankAccount"] }, regex: match.regex, options: "i" };
		if (Object.keys(expr).length !== 1 || typeof match.regex !== "string" || JSON.stringify(match) !== JSON.stringify(shape)) {
			return refuse("unsupported_expr", "$expr ($regexMatch)");
		}
		const regex = bind(approvedRegex(textOf("$expr.regex", match.regex)));
		const value = ifNullSql("bankAccountNumber", { column: "sender", key: "bankAccount" });
		return `COALESCE((SELECT jsonb_typeof(x.v) = 'string' AND (x.v #>> '{}') COLLATE "C" ~* ${regex} FROM (SELECT ${value} AS v) AS x), FALSE)`;
	}
	// {$eq: [{$ifNull: ["$info.bankConnector", "$info.connector"]}, text]}
	if (isPlainObject(expr) && Array.isArray(expr.$eq) && expr.$eq.length === 2) {
		const [input, connector] = expr.$eq;
		const shape = { $ifNull: ["$info.bankConnector", "$info.connector"] };
		if (Object.keys(expr).length !== 1 || JSON.stringify(input) !== JSON.stringify(shape) || typeof connector !== "string") {
			return refuse("unsupported_expr", "$expr ($eq)");
		}
		const text = bind(textOf("$expr.connector", connector));
		const value = ifNullSql("bankConnector", { column: "info", key: "connector" });
		return `COALESCE((SELECT jsonb_typeof(x.v) = 'string' AND (x.v #>> '{}') = ${text} FROM (SELECT ${value} AS v) AS x), FALSE)`;
	}
	return refuse("unsupported_expr", "$expr");
}
