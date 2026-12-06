import { IntlMessageFormat } from "intl-messageformat";

export type Messages = { [key: string]: string | Messages };
export type MessageValues = Record<string, string | number | boolean | Date | null | undefined>;

const compiled = new Map<string, IntlMessageFormat>();

export function lookup(messages: Messages, key: string): string | undefined {
	let node: string | Messages = messages;
	for (const part of key.split(".")) {
		if (typeof node !== "object" || !Object.hasOwn(node, part)) return undefined;
		node = node[part];
	}
	return typeof node === "string" ? node : undefined;
}

function render(locale: string, message: string, values?: MessageValues): string {
	const id = locale + "\n" + message;
	try {
		let formatter = compiled.get(id);
		if (!formatter) {
			// ignoreTag keeps HTML in a message as literal text: the result must only ever land in text nodes.
			formatter = new IntlMessageFormat(message, locale, undefined, { ignoreTag: true });
			compiled.set(id, formatter);
		}
		return String(formatter.format(values));
	} catch {
		return message;
	}
}

export function translate(locale: string, messages: Messages, fallback: Messages, key: string, values?: MessageValues): string {
	const message = lookup(messages, key);
	if (message !== undefined) return render(locale, message, values);
	const english = lookup(fallback, key);
	return english === undefined ? key : render("en", english, values);
}

export function matchLocale(preferred: readonly string[], available: readonly string[], fallback: string): string {
	for (const tag of preferred) {
		const wanted = tag.toLowerCase();
		const language = wanted.split("-")[0];
		const match = available.find((id) => id === wanted) ?? available.find((id) => id.split("-")[0] === language);
		if (match) return match;
	}
	return fallback;
}
