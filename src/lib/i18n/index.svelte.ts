import localesConfig from "../../config/locales.json";
import en from "./locales/en.json";
import { matchLocale, translate, type Messages, type MessageValues } from "./messages";

const loaders = import.meta.glob<{ default: Messages }>(["./locales/*.json", "!./locales/en.json"]);

let current = $state.raw<{ locale: string; messages: Messages }>({ locale: "en", messages: en });
let requested = "";

export const locales: Record<string, string> = localesConfig.locales;

export function t(key: string, values?: MessageValues): string {
	return translate(current.locale, current.messages, en, key, values);
}

export const tLines = (key: string, values?: MessageValues): string =>
	t(key, values).replace(/<br>\s*/g, "\n").trim();

export function systemLocale(): string {
	return matchLocale(navigator.languages, Object.keys(locales), localesConfig.default);
}

export async function setLanguage(setting: string): Promise<void> {
	const wanted = Object.hasOwn(locales, setting) ? setting : systemLocale();
	requested = wanted;
	let locale = wanted;
	let messages: Messages = en;
	if (locale !== "en") {
		try {
			messages = (await loaders[`./locales/${locale}.json`]()).default;
		} catch (error) {
			console.warn(`Could not load locale ${locale}`, error);
			locale = "en";
		}
	}
	if (requested !== wanted) return;
	current = { locale, messages };
	document.documentElement.lang = locale;
}
