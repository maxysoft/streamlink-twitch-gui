import type { LegacyData } from "../commands";
import {
	isObject,
	isToken,
	parseFile,
	QUALITIES,
	sanitize,
	sanitizeChannel,
	type ChannelSettings,
	type SearchEntry,
	type Settings,
} from "./schema";

type Json = Record<string, unknown>;
export type LegacyImport = {
	settings: Settings;
	channels: Record<string, ChannelSettings>;
	search: SearchEntry[];
	token: string | null;
	version: string | null;
};

const has = (obj: Json, key: string) => Object.hasOwn(obj, key);

function parse(text: string | undefined): Json | null {
	if (text === undefined) return null;
	try {
		const value: unknown = JSON.parse(text);
		return isObject(value) ? value : null;
	} catch {
		return null;
	}
}

const records = (store: Json | null, type: string): Json | null => {
	const model = store?.[type];
	return isObject(model) && isObject(model.records) ? model.records : null;
};

function namespaces(storage: Map<string, string>) {
	const app = parse(storage.get("app"));
	if (!app) return;
	for (const [namespace, value] of Object.entries(app)) storage.set(namespace.toLowerCase(), JSON.stringify(value));
}

function pick(data: LegacyData): Map<string, string> | null {
	const origins = new Map<string, Map<string, string>>();
	for (const { origin, key, value } of data.entries) {
		if (!origins.has(origin)) origins.set(origin, new Map());
		origins.get(origin)!.set(key, value);
	}
	for (const storage of origins.values()) {
		namespaces(storage);
		if (isObject(records(parse(storage.get("settings")), "settings")?.["1"])) return storage;
	}
	return null;
}

function fragment(settings: Json, name: string, attributes: Record<string, string>): Json {
	if (!isObject(settings[name])) settings[name] = {};
	const target = settings[name] as Json;
	for (const [from, to] of Object.entries(attributes)) {
		if (!has(settings, from)) continue;
		target[to] = settings[from];
		delete settings[from];
	}
	return target;
}

function migrateSettings(settings: Json) {
	const streams = fragment(settings, "streams", {
		gui_flagsvisible: "show_flag",
		gui_gamevisible: "show_info",
		gui_streamclick_mid: "click_middle",
		gui_streamclick_mod: "click_modify",
	});
	const gui = fragment(settings, "gui", {
		gui_externalcommands: "externalcommands",
		gui_focusrefresh: "focusrefresh",
		gui_homepage: "homepage",
		gui_integration: "integration",
		gui_minimize: "minimize",
		gui_minimizetotray: "minimizetotray",
		gui_smoothscroll: "smoothscroll",
		gui_theme: "theme",
	});
	fragment(settings, "streams", {
		channel_name: "name",
		gui_closestreampopup: "modal_close_end",
		gui_hidestreampopup: "modal_close_launch",
		gui_openchat: "chat_open",
		gui_openchat_context: "chat_open_context",
		gui_twitchemotes: "twitchemotes",
		gui_vodcastfilter: "filter_vodcast",
		gui_filterstreams: "filter_languages",
		gui_langfilter: "languages",
		stream_show_flag: "show_flag",
		stream_show_info: "show_info",
		stream_info: "info",
		stream_click_middle: "click_middle",
		stream_click_modify: "click_modify",
	});
	fragment(settings, "notification", {
		notify_enabled: "enabled",
		notify_all: "filter",
		notify_grouping: "grouping",
		notify_click: "click",
		notify_click_group: "click_group",
		notify_click_restore: "click_restore",
		notify_badgelabel: "badgelabel",
	});

	if (has(gui, "minimize") && typeof gui.minimize !== "number") gui.minimize = 0;
	if (has(gui, "minimizetotray")) gui.minimizetotray = !!gui.minimizetotray;
	if (typeof gui.homepage === "string") {
		const { homepage } = gui;
		if (homepage === "/featured") {
			gui.homepage = "/streams";
		} else if (
			["/user/following", "/user/subscriptions", "/user/hostedStreams"].includes(homepage) ||
			/^\/user\/followedGames($|\/.*)/.test(homepage)
		) {
			gui.homepage = "/user/followedStreams";
		} else if (/^\/communities($|\/.*)/.test(homepage)) {
			gui.homepage = "/";
		}
	}
	if (gui.theme === "default") gui.theme = "system";

	if (has(streams, "filter_languages")) {
		streams.languages_filter = streams.filter_languages === 2 || streams.filter_languages === true ? 1 : 0;
	} else if (has(streams, "languages_fade")) {
		streams.languages_filter = streams.languages_filter ? 1 : 0;
	}
	if (has(streams, "language")) {
		streams.languages = typeof streams.language === "string" ? { [streams.language]: true } : {};
	}
}

function migrateChannel(channel: Json) {
	for (const [from, to] of [
		["quality", "streaming_quality"],
		["gui_openchat", "streams_chat_open"],
		["notify_enabled", "notification_enabled"],
	]) {
		if (!has(channel, from)) continue;
		channel[to] = channel[from];
		delete channel[from];
	}
	const quality = channel.streaming_quality;
	if (quality === null || quality === undefined || QUALITIES.includes(quality as never)) return;
	channel.streaming_quality = QUALITIES[/^\d+$/.test(String(quality)) ? Number(quality) : 0] ?? QUALITIES[0];
}

function migrateSearch(search: Json) {
	const channels = new Set<unknown>();
	for (const [id, record] of Object.entries(search)) {
		if (!isObject(record)) continue;
		if (record.filter === "channels") {
			channels.add(record.query);
		} else if (record.filter === "streams") {
			if (channels.has(record.query)) delete search[id];
			else record.filter = "channels";
		}
	}
}

export function migrateLegacy(data: LegacyData): LegacyImport | null {
	const storage = pick(data);
	if (!storage) return null;
	const record = (key: string, type: string) => records(parse(storage.get(key)), type) ?? {};

	const settings = record("settings", "settings")["1"] as Json;
	migrateSettings(settings);

	const channels = Object.entries(record("channelsettings", "channel-settings")).filter(
		(entry): entry is [string, Json] => isObject(entry[1]),
	);
	channels.forEach(([, channel]) => migrateChannel(channel));

	const search = record("search", "search");
	migrateSearch(search);

	const auth = record("auth", "auth")["1"];
	const token = isObject(auth) ? auth.access_token : null;
	const check = record("versioncheck", "versioncheck")["1"];
	const version = isObject(check) ? check.version : null;

	const file = parseFile({
		channels: Object.fromEntries(channels.map(([id, channel]) => [id, sanitizeChannel(channel)])),
		search: Object.values(search),
	});
	return {
		settings: sanitize(settings),
		channels: file.channels,
		search: file.search,
		token: isToken(token) ? token : null,
		version: typeof version === "string" && /^\d+\.\d+\.\d+[\w.-]{0,20}$/.test(version) ? version : null,
	};
}
