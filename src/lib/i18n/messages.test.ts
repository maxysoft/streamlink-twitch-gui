import { describe, expect, it } from "vitest";
import en from "./locales/en.json";
import de from "./locales/de.json";
import { lookup, matchLocale, translate } from "./messages";

const fallback = { a: { b: "English {name}", only: "Only English" }, count: "{n, plural, one {# stream} other {# streams}}" };
const german = { a: { b: "Deutsch {name}" } };

describe("i18n messages", () => {
	it("looks up nested keys and rejects non-leaf or inherited keys", () => {
		expect(lookup(fallback, "a.b")).toBe("English {name}");
		expect(lookup(fallback, "a")).toBeUndefined();
		expect(lookup(fallback, "a.toString")).toBeUndefined();
		expect(lookup(en, "components.main-menu.browse.games")).toBe("Games");
		expect(lookup(de, "components.main-menu.browse.games")).toBe("Spiele");
	});

	it("falls back from the locale to English and then to the key", () => {
		expect(translate("de", german, fallback, "a.b", { name: "X" })).toBe("Deutsch X");
		expect(translate("de", german, fallback, "a.only")).toBe("Only English");
		expect(translate("de", german, fallback, "a.missing")).toBe("a.missing");
	});

	it("formats ICU plurals and keeps markup and broken messages as text", () => {
		expect(translate("en", fallback, fallback, "count", { n: 1 })).toBe("1 stream");
		expect(translate("en", fallback, fallback, "count", { n: 3 })).toBe("3 streams");
		expect(translate("en", { m: "<b>{x}</b>" }, {}, "m", { x: "<i>" })).toBe("<b><i></b>");
		expect(translate("en", { m: "broken {x" }, {}, "m")).toBe("broken {x");
		expect(translate("en", fallback, fallback, "a.b")).toBe("English {name}");
	});

	it("matches browser languages against the available locales", () => {
		const available = ["de", "en", "pt-br", "zh-cn", "zh-tw"];
		expect(matchLocale(["zh-TW", "en"], available, "en")).toBe("zh-tw");
		expect(matchLocale(["de-AT"], available, "en")).toBe("de");
		expect(matchLocale(["pt"], available, "en")).toBe("pt-br");
		expect(matchLocale(["xx", "pt-PT"], available, "en")).toBe("pt-br");
		expect(matchLocale(["xx"], available, "en")).toBe("en");
	});
});
