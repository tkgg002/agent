/**
 * BSON Extended JSON numeric decoding, canonical type detection and metadata validation for trans-his Postgres rows.
 * Ported from core-trans-proxy-history-service-v2 (dbHandler/postgres/numeric-value.ts).
 */
import { mongo } from "mongoose";

const { EJSON } = mongo.BSON;
const { Decimal128, Double, Int32, Long } = mongo;

export type JsonObject = Record<string, unknown>;

const NUMERIC_TYPES = ["int32", "long", "double", "decimal128", "number"];

export function isPlainObject(value: unknown): value is JsonObject {
	if (typeof value !== "object" || value === null || Array.isArray(value)) { return false; }
	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

function deserialize(value: unknown): any {
	if (value === null || value === undefined || typeof value === "string") { return value; }
	return EJSON.deserialize(value as JsonObject, { relaxed: false });
}

function normalize(value: any): any {
	if (value instanceof Int32 || value instanceof Double) { return value.valueOf(); }
	if (value instanceof Long) {
		const number = value.toNumber();
		return Number.isSafeInteger(number) ? number : value;
	}
	if (Array.isArray(value)) { return value.map(normalize); }
	if (isPlainObject(value)) {
		const result: JsonObject = {};
		Object.keys(value).forEach(key => { result[key] = normalize(value[key]); });
		return result;
	}
	return value;
}

export function decodeCanonicalValue(value: unknown): any {
	return normalize(deserialize(value));
}

export function canonicalValueType(value: unknown): string | undefined {
	const decoded = deserialize(value);
	if (decoded === null) { return "null"; }
	if (Array.isArray(decoded)) { return "array"; }
	if (decoded instanceof Date) { return "date"; }
	if (isPlainObject(decoded)) { return "object"; }
	if (decoded instanceof Int32) { return "int32"; }
	if (decoded instanceof Long) { return "long"; }
	if (decoded instanceof Double) { return "double"; }
	if (decoded instanceof Decimal128) { return "decimal128"; }
	if (typeof decoded !== "object") { return typeof decoded; }
	const labels: Record<string, string> = {
		ObjectId: "objectId",
		Timestamp: "timestamp",
		Binary: "binary",
		BSONRegExp: "regex",
		BSONSymbol: "symbol",
		Code: "code",
		DBRef: "dbRef",
		MaxKey: "maxKey",
		MinKey: "minKey"
	};
	return labels[(decoded as { _bsontype?: string })._bsontype];
}

function numericError(): never {
	throw new Error("Transaction history numeric metadata is inconsistent");
}

function numericText(value: unknown): { text: string; bsonType?: string } {
	const decoded = deserialize(value);
	if (decoded instanceof Int32) { return { text: decoded.toString(), bsonType: "int32" }; }
	if (decoded instanceof Long) { return { text: decoded.toString(), bsonType: "long" }; }
	if (decoded instanceof Double) { return { text: decoded.toString(), bsonType: "double" }; }
	if (decoded instanceof Decimal128) { return { text: decoded.toString(), bsonType: "decimal128" }; }
	if (typeof decoded === "number") { return { text: String(decoded), bsonType: "number" }; }
	if (typeof decoded === "string") { return { text: decoded }; }
	return numericError();
}

function canonicalNumber(text: string): string {
	const parts = /^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:[eE]([+-]?\d+))?$/.exec(text);
	if (!parts) { numericError(); }
	let digits = parts[2].replace(".", "").replace(/^0+/, "") || "0";
	if (digits === "0") { return "0"; }
	let scale = (parts[2].split(".")[1] || "").length - (parts[3] === undefined ? 0 : Number(parts[3]));
	while (digits.endsWith("0")) {
		digits = digits.slice(0, -1);
		scale -= 1;
	}
	return `${parts[1] === "-" ? "-" : ""}${digits}e${scale}`;
}

export function validateNumericValue(value: unknown, sourceType: unknown): string | undefined {
	if (value === null || value === undefined || !NUMERIC_TYPES.includes(String(sourceType))) {
		return undefined;
	}

	const type = String(sourceType);
	const { text, bsonType } = numericText(value);
	if (bsonType !== undefined && bsonType !== type && !(type === "double" && bsonType === "number")) {
		numericError();
	}

	if (type === "decimal128") {
		let decimal: any;
		try {
			decimal = Decimal128.fromString(text);
		} catch {
			return numericError();
		}
		if (["NaN", "Infinity", "-Infinity"].includes(decimal.toString()) || /^-0(?:\.0*)?(?:e[+-]?\d+)?$/i.test(text)) {
			numericError();
		}
		return undefined;
	}

	const match = /^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:[eE]([+-]?\d+))?$/.exec(text);
	if (!match) { return numericError(); }
	const coefficient = match[2].replace(".", "");
	const nonZero = /[1-9]/.test(coefficient);
	const negativeZero = match[1] === "-" && !nonZero;

	if (type === "double" || type === "number") {
		const number = Number(text);
		if (!Number.isFinite(number) || (number === 0 && nonZero) || negativeZero ||
			(type === "number" && Number.isInteger(number) && !Number.isSafeInteger(number))) {
			numericError();
		}
		if (canonicalNumber(text) !== canonicalNumber(String(number))) { numericError(); }
		if (bsonType === "double" && (!Number.isFinite(Number(deserialize(value))) || Object.is(Number(deserialize(value)), -0))) {
			numericError();
		}
		if (typeof deserialize(value) === "number" && (!Number.isFinite(Number(deserialize(value))) ||
			Object.is(Number(deserialize(value)), -0) ||
			(type === "number" && Number.isInteger(Number(deserialize(value))) && !Number.isSafeInteger(Number(deserialize(value)))))) {
			numericError();
		}
		return undefined;
	}

	if (!nonZero) { return "0"; }
	const exponent = match[3] === undefined ? 0 : Number(match[3]);
	if (!Number.isSafeInteger(exponent)) { numericError(); }
	const fractionalDigits = (match[2].split(".")[1] || "").length - exponent;
	if (fractionalDigits > 0) {
		const fractional = coefficient.slice(Math.max(0, coefficient.length - fractionalDigits));
		if (fractionalDigits >= coefficient.length || /[1-9]/.test(fractional)) { numericError(); }
	}

	const significant = coefficient.replace(/^0+/, "") || "0";
	const zeroCount = Math.max(0, -fractionalDigits);
	if (fractionalDigits <= 0 && significant !== "0" && significant.length + zeroCount > (type === "int32" ? 10 : 19)) {
		numericError();
	}
	const integer = fractionalDigits > 0
		? coefficient.slice(0, coefficient.length - fractionalDigits).replace(/^0+/, "") || "0"
		: significant + "0".repeat(zeroCount);
	const limit = type === "int32"
		? (match[1] === "-" ? "2147483648" : "2147483647")
		: (match[1] === "-" ? "9223372036854775808" : "9223372036854775807");
	if (integer.length > limit.length || (integer.length === limit.length && integer > limit)) { numericError(); }
	return `${match[1] === "-" ? "-" : ""}${integer}`;
}

export function toNativeNumericValue(value: unknown, sourceType: unknown): unknown {
	if (value === null || value === undefined) { return value; }
	const type = String(sourceType);
	const normalized = validateNumericValue(value, sourceType);
	if (type === "long") {
		const long = Long.fromString(normalized as string);
		const number = long.toNumber();
		return Number.isSafeInteger(number) ? number : long;
	}
	if (type === "decimal128") { return Decimal128.fromString(numericText(value).text); }
	const decoded = deserialize(value);
	return Number(decoded);
}
