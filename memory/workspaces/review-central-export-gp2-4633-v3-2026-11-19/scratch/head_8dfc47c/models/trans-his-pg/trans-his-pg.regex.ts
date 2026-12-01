/**
 * Value cast and JavaScript-to-PostgreSQL ARE regex translation for trans-his Postgres export filters.
 * Ported from core-trans-proxy-history-service-v2 (dbHandler/postgres/transaction-history.find-filter.ts).
 */

/** Mongoose's lenient Boolean cast (SchemaBoolean): true/"true"/1/"1"/"yes" -> true; false/"false"/0/"0"/"no" -> false. */
export function coerceMongooseBoolean(value: unknown): boolean | undefined {
	if (value === true || value === "true" || value === 1 || value === "1" || value === "yes") { return true; }
	if (value === false || value === "false" || value === 0 || value === "0" || value === "no") { return false; }
	return undefined;
}

/** A JavaScript regex (ASCII only, no lookaround or flags) as the PostgreSQL ARE that matches the same text; throws for what it cannot translate. */
export function approvedRegex(value: string): string {
	if (/[^\x09-\x0d\x20-\x7e]/.test(value)) { throw new Error("Invalid transaction history regex"); }
	try {
		new RegExp(value, "i");
	} catch {
		throw new Error("Invalid transaction history regex");
	}
	const classes: Record<string, string> = { d: "0-9", w: "A-Za-z0-9_", s: " \\t\\n\\v\\f\\r" };
	const controls: Record<string, string> = { n: "\\n", r: "\\r", t: "\\t", f: "\\f", v: "\\v" };
	let pattern = "";
	let inClass = false;
	let classStart = -1;
	let previousWasQuantifier = false;
	for (let index = 0; index < value.length; index += 1) {
		const character = value[index];
		if (character === "\\") {
			previousWasQuantifier = false;
			const escaped = value[++index];
			const classBody = classes[escaped?.toLowerCase()];
			if (classBody !== undefined) {
				if (inClass && escaped === escaped.toUpperCase()) { throw new Error("Invalid transaction history regex"); }
				pattern += inClass ? classBody : `[${escaped === escaped.toUpperCase() ? "^" : ""}${classBody}]`;
			} else if (controls[escaped] !== undefined) {
				pattern += controls[escaped];
			} else if (escaped === "b") {
				pattern += inClass ? "\\b" : "\\y";
			} else if (escaped === "B" && !inClass) {
				pattern += "\\Y";
			} else if (escaped && /[\^$.*+?()[\]{}|/\\-]/.test(escaped)) {
				pattern += `\\${escaped}`;
			} else {
				throw new Error("Invalid transaction history regex");
			}
			continue;
		}
		if (character === "[") {
			if (inClass) { throw new Error("Invalid transaction history regex"); }
			inClass = true;
			classStart = index;
		} else if (character === "]") {
			if (!inClass || index === classStart + 1 || (index === classStart + 2 && value[classStart + 1] === "^")) {
				throw new Error("Invalid transaction history regex");
			}
			inClass = false;
		} else if (!inClass) {
			if (character === "(" && value[index + 1] === "?" && value[index + 2] !== ":") { throw new Error("Invalid transaction history regex"); }
			if (character === "?" && previousWasQuantifier) { throw new Error("Invalid transaction history regex"); }
			if (character === "{") {
				const repetition = /^\{(\d+)(?:,(\d*))?\}/.exec(value.slice(index));
				if (!repetition || Number(repetition[1]) > 255 || Number(repetition[2] || 0) > 255) { throw new Error("Invalid transaction history regex"); }
				pattern += repetition[0];
				index += repetition[0].length - 1;
				previousWasQuantifier = true;
				continue;
			}
			if (character === "}") { throw new Error("Invalid transaction history regex"); }
			previousWasQuantifier = "*+?".includes(character);
			if (character === ".") { pattern += "[^\\n]"; continue; }
			if (character === "^") { pattern += "\\A"; continue; }
			if (character === "$") { pattern += "(?=\\n?\\Z)"; continue; }
		}
		if (inClass || character === "]") { previousWasQuantifier = false; }
		pattern += character;
	}
	if (inClass) { throw new Error("Invalid transaction history regex"); }
	return pattern;
}
