import { describe, expect, it } from "vitest";
import type { LegacyData } from "../commands";
import { migrateLegacy } from "./legacy";
import { defaults } from "./schema";

const ORIGIN = "chrome-extension://kjlcknihpadniagphehnhgnnpnhdgmno";
const DATE = "2020-05-06T07:08:09.000Z";

const settings = () => ({
	settings: {
		records: {
			"1": {
				id: 1,
				advanced: true,
				gui: {
					externalcommands: true,
					focusrefresh: 60000,
					hidebuttons: false,
					homepage: "/featured",
					integration: 2,
					language: "de",
					minimize: "tray",
					minimizetotray: 1,
					closetotray: true,
					restore: 0,
					smoothscroll: false,
					theme: "default",
				},
				gui_theme: "dark",
				streaming: { provider: "streamlinkw", quality: "high", player: "default" },
				streams: {
					name: 1,
					filter_languages: true,
					language: "de",
					show_flag: true,
					click_middle: 9,
					vodcast_regexp: "rerun",
				},
				gui_flagsvisible: false,
				chat: { provider: "msie" },
				notification: { enabled: false, provider: "growl", click: 2 },
				notify_enabled: true,
				hotkeys: {
					navigation: {
						type: "settings-hotkeys-namespace-navigation",
						refresh: { primary: { code: "F5", ctrlKey: true }, secondary: {} },
					},
				},
			},
		},
	},
});
const channels = {
	"channel-settings": {
		records: {
			"123": { id: "123", quality: 1, gui_openchat: true, notify_enabled: null },
			"456": { id: "456", streaming_quality: null, streaming_low_latency: true },
			"789": { id: "789", quality: 42 },
		},
	},
};
const search = {
	search: {
		records: {
			a: { id: "a", query: "foo", filter: "channels", date: DATE },
			b: { id: "b", query: "foo", filter: "streams", date: DATE },
			c: { id: "c", query: "bar", filter: "streams", date: DATE },
			d: { id: "d", query: "bar", filter: "channels", date: DATE },
			e: { id: "e", query: "baz", filter: "games", date: DATE },
		},
	},
};
const auth = { auth: { records: { "1": { id: 1, access_token: "abcdef0123456789", scope: "chat:read", date: DATE } } } };
const versioncheck = { versioncheck: { records: { "1": { id: 1, version: "2.4.1", checkagain: 0 } } } };

const data = (...entries: [origin: string, key: string, value: unknown][]): LegacyData => ({
	profile: "/profile",
	entries: entries.map(([origin, key, value]) => ({
		origin,
		key,
		value: typeof value === "string" ? value : JSON.stringify(value),
	})),
});

const expectedSettings = {
	...defaults(),
	advanced: true,
	gui: {
		...defaults().gui,
		externalcommands: true,
		focusrefresh: 60000,
		homepage: "/streams",
		integration: 2,
		language: "de",
		minimize: 0,
		minimizetotray: true,
		closetotray: true,
		smoothscroll: false,
		theme: "dark",
	},
	streams: {
		...defaults().streams,
		name: 1,
		languages_filter: 1,
		languages: { de: true },
		show_flag: false,
		vodcast_regexp: "rerun",
	},
	notification: { ...defaults().notification, enabled: true, click: 2 },
	hotkeys: { navigation: { refresh: { primary: { code: "F5", ctrlKey: true }, secondary: {} } } },
};

describe("migrateLegacy", () => {
	it("migrates a 2.x profile", () => {
		const result = migrateLegacy(
			data(
				[ORIGIN, "auth", auth],
				[ORIGIN, "channelsettings", channels],
				[ORIGIN, "search", search],
				[ORIGIN, "settings", settings()],
				[ORIGIN, "versioncheck", versioncheck],
				[ORIGIN, "window", { window: { records: { "1": { id: 1, width: 960 } } } }],
			),
		);
		expect(result).toEqual({
			settings: expectedSettings,
			channels: {
				"123": {
					streaming_quality: "high",
					streaming_low_latency: null,
					streams_chat_open: true,
					notification_enabled: null,
				},
				"456": {
					streaming_quality: null,
					streaming_low_latency: true,
					streams_chat_open: null,
					notification_enabled: null,
				},
				"789": {
					streaming_quality: "source",
					streaming_low_latency: null,
					streams_chat_open: null,
					notification_enabled: null,
				},
			},
			search: [
				{ query: "foo", filter: "channels", date: DATE },
				{ query: "bar", filter: "channels", date: DATE },
				{ query: "bar", filter: "channels", date: DATE },
				{ query: "baz", filter: "games", date: DATE },
			],
			token: "abcdef0123456789",
			version: "2.4.1",
		});
		expect(result?.settings).not.toHaveProperty("streaming");
		expect(result?.settings).not.toHaveProperty("chat");
		expect(result?.settings.notification).not.toHaveProperty("provider");
	});

	it("maps the old home pages", () => {
		const homepage = (old: string) => {
			const legacy = settings();
			legacy.settings.records["1"].gui.homepage = old;
			return migrateLegacy(data([ORIGIN, "settings", legacy]))?.settings.gui.homepage;
		};
		expect(homepage("/user/subscriptions")).toBe("/user/followedStreams");
		expect(homepage("/user/followedGames/all")).toBe("/user/followedStreams");
		expect(homepage("/communities/foo")).toBe("/");
		expect(homepage("/games")).toBe("/games");
	});

	it("unwraps the single app key, which wins over separate keys", () => {
		const old = settings();
		old.settings.records["1"].advanced = false;
		const result = migrateLegacy(
			data([ORIGIN, "app", { Settings: settings(), Auth: auth, ChannelSettings: channels }], [ORIGIN, "settings", old]),
		);
		expect(result?.settings).toEqual(expectedSettings);
		expect(result?.token).toBe("abcdef0123456789");
		expect(Object.keys(result?.channels ?? {})).toEqual(["123", "456", "789"]);
		expect(result?.version).toBeNull();
	});

	it("takes one origin, the first with a settings record, and never merges", () => {
		const other = settings();
		other.settings.records["1"].gui.language = "fr";
		const result = migrateLegacy(
			data(
				["chrome-extension://empty", "settings", { settings: { records: {} } }],
				["chrome-extension://empty", "auth", auth],
				[ORIGIN, "settings", settings()],
				["chrome-extension://zzz", "settings", other],
				["chrome-extension://zzz", "search", search],
			),
		);
		expect(result?.settings.gui.language).toBe("de");
		expect(result?.token).toBeNull();
		expect(result?.search).toEqual([]);
	});

	it("imports nothing without a settings record", () => {
		expect(migrateLegacy(data())).toBeNull();
		expect(migrateLegacy(data([ORIGIN, "settings", "{broken"], [ORIGIN, "auth", auth]))).toBeNull();
		expect(migrateLegacy(data([ORIGIN, "settings", { settings: { records: { "1": null } } }]))).toBeNull();
	});

	it("survives garbage in the other keys and rejects a malformed token", () => {
		const result = migrateLegacy(
			data(
				[ORIGIN, "settings", { settings: { records: { "1": { gui: "broken", streams: 5 } } } }],
				[ORIGIN, "channelsettings", "[]"],
				[ORIGIN, "search", { search: { records: { a: null, b: { query: 1 } } } }],
				[ORIGIN, "auth", { auth: { records: { "1": { access_token: "abc def\n" } } } }],
				[ORIGIN, "versioncheck", { versioncheck: { records: { "1": { version: "<script>" } } } }],
			),
		);
		expect(result).toEqual({ settings: defaults(), channels: {}, search: [], token: null, version: null });
	});
});
