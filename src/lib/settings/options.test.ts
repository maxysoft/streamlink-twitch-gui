import { describe, expect, it } from "vitest";
import en from "../i18n/locales/en.json";
import {
	DEFAULT_VODCAST_REGEXP,
	fixMinimize,
	hasAnyLanguage,
	isValidRegexp,
	LANGUAGES,
	minimizeDisabled,
} from "./options";
import { defaults, sanitize } from "./schema";

describe("settings options", () => {
	it("disables the minimize options the integration cannot do", () => {
		expect([0, 1, 2].map((minimize) => minimizeDisabled(3, minimize))).toEqual([false, false, false]);
		expect([0, 1, 2].map((minimize) => minimizeDisabled(1, minimize))).toEqual([false, false, true]);
		expect([0, 1, 2].map((minimize) => minimizeDisabled(2, minimize))).toEqual([false, true, false]);
	});

	it("moves a disabled minimize option to the available one", () => {
		expect(fixMinimize(2, 1)).toBe(2);
		expect(fixMinimize(1, 2)).toBe(1);
		expect(fixMinimize(1, 1)).toBe(1);
		expect(fixMinimize(2, 0)).toBe(0);
		expect(fixMinimize(3, 2)).toBe(2);
	});

	it("lists only languages that have a name and can be filtered", () => {
		const names: Record<string, string> = en.languages;
		expect(LANGUAGES.filter((code) => typeof names[code] !== "string")).toEqual([]);
		expect(new Set(LANGUAGES).size).toBe(LANGUAGES.length);
		for (const disabled of ["asl", "other", "en-gb", "en-us", "es-mx", "pt-br", "zh-cn", "zh-tw"]) {
			expect(LANGUAGES).not.toContain(disabled);
		}
	});

	it("keeps a selected language through the settings sanitizer", () => {
		const settings = defaults();
		settings.streams.languages = Object.fromEntries(LANGUAGES.map((code) => [code, true]));
		expect(sanitize(settings).streams.languages).toEqual(settings.streams.languages);
	});

	it("knows whether any language is selected", () => {
		expect(hasAnyLanguage({})).toBe(false);
		expect(hasAnyLanguage({ en: false, de: false })).toBe(false);
		expect(hasAnyLanguage({ en: false, de: true })).toBe(true);
		expect(hasAnyLanguage({ other: true })).toBe(false);
	});

	it("validates the vodcast expression", () => {
		expect(isValidRegexp("")).toBe(true);
		expect(isValidRegexp(DEFAULT_VODCAST_REGEXP)).toBe(true);
		expect(isValidRegexp("(")).toBe(false);
		expect(isValidRegexp("a".repeat(501))).toBe(false);
	});
});
