import { describe, expect, it } from "vitest";
import { defaults, parseFile, sanitize } from "./schema";

describe("sanitize", () => {
	it("returns the defaults for anything that is not an object", () => {
		for (const value of [null, undefined, 1, "text", [], [{ advanced: true }]]) {
			expect(sanitize(value)).toEqual(defaults());
		}
	});

	it("keeps valid values and falls back per field", () => {
		const settings = sanitize({
			advanced: true,
			unknown: 1,
			gui: {
				theme: "pink",
				language: "de",
				integration: 7,
				minimize: 2,
				focusrefresh: "60000",
				homepage: "javascript:alert(1)",
				smoothscroll: false,
				extra: true,
			},
			streams: {
				name: Number.NaN,
				click_middle: 0,
				languages: { de: true, en: false, fr: "yes", ["x".repeat(65)]: true },
				vodcast_regexp: 5,
			},
			notification: "broken",
			hotkeys: {
				navigation: {
					type: "settings-hotkeys-namespace-navigation",
					refresh: { primary: { code: "F5", ctrlKey: true, altKey: "no", bogus: 1 }, secondary: null },
					broken: 1,
				},
				broken: [],
			},
		});
		expect(settings).toEqual({
			...defaults(),
			advanced: true,
			gui: { ...defaults().gui, language: "de", minimize: 2, smoothscroll: false },
			streams: { ...defaults().streams, click_middle: 0, languages: { de: true, en: false } },
			hotkeys: { navigation: { refresh: { primary: { code: "F5", ctrlKey: true }, secondary: {} } } },
		});
	});

	it("does not let a loaded file change object prototypes", () => {
		const settings = sanitize(JSON.parse('{"hotkeys":{"__proto__":{"polluted":{"primary":{},"secondary":{}}}}}'));
		expect(({} as Record<string, unknown>).polluted).toBeUndefined();
		expect(Object.getPrototypeOf(settings.hotkeys)).toBe(Object.prototype);
	});
});

describe("parseFile", () => {
	it("drops invalid tokens, channels and search entries", () => {
		const file = parseFile({
			version: 99,
			importedFrom: "nwjs-2.7.3",
			auth: { storage: "vault", token: "not a token!" },
			channels: { "123": { streaming_quality: "ultra", streams_chat_open: true }, "": {}, somechannel: {}, "12a": {} },
			search: [
				{ query: "foo", filter: "games", date: "2024-01-02T03:04:05.000Z", extra: 1 },
				{ query: "foo", filter: "streams", date: "2024-01-02T03:04:05.000Z" },
				{ query: "", filter: "all", date: "2024-01-02T03:04:05.000Z" },
				{ query: "bar", filter: "all", date: "yesterday" },
				null,
			],
		});
		expect(file).toEqual({
			version: 1,
			importedFrom: "nwjs-2.7.3",
			settings: defaults(),
			auth: { storage: "file", token: null },
			channels: {
				"123": {
					streaming_quality: null,
					streaming_low_latency: null,
					streams_chat_open: true,
					notification_enabled: null,
				},
			},
			search: [{ query: "foo", filter: "games", date: "2024-01-02T03:04:05.000Z" }],
		});
		expect(parseFile({ auth: { storage: "keyring", token: "abc123" } }).auth).toEqual({
			storage: "keyring",
			token: "abc123",
		});
	});
});
