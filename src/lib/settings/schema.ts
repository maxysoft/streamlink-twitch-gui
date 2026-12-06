import type { Quality } from "../commands";
import { isChannelId } from "./channel";

export type Hotkey = {
	disabled: boolean;
	code: string | null;
	altKey: boolean;
	ctrlKey: boolean;
	metaKey: boolean;
	shiftKey: boolean;
};
export type HotkeySettings = Record<string, Record<string, { primary: Partial<Hotkey>; secondary: Partial<Hotkey> }>>;
export type GuiSettings = {
	externalcommands: boolean;
	focusrefresh: number;
	hidebuttons: boolean;
	homepage: string;
	integration: number;
	language: string;
	minimize: number;
	minimizetotray: boolean;
	closetotray: boolean;
	restore: number;
	smoothscroll: boolean;
	theme: string;
};
export type StreamsSettings = {
	name: number;
	modal_close_end: boolean;
	modal_close_launch: boolean;
	chat_open: boolean;
	chat_open_context: boolean;
	twitchemotes: boolean;
	filter_vodcast: boolean;
	vodcast_regexp: string;
	languages_filter: number;
	languages: Record<string, boolean>;
	show_flag: boolean;
	show_info: boolean;
	info: number;
	uptime_hours_only: boolean;
	click_middle: number;
	click_modify: number;
};
export type NotificationSettings = {
	enabled: boolean;
	filter: boolean;
	filter_vodcasts: boolean;
	grouping: boolean;
	click: number;
	click_group: number;
	click_restore: boolean;
	badgelabel: boolean;
};
export type Settings = {
	advanced: boolean;
	gui: GuiSettings;
	streams: StreamsSettings;
	notification: NotificationSettings;
	hotkeys: HotkeySettings;
};
export type ChannelSettings = {
	streaming_quality: Quality | null;
	streaming_low_latency: boolean | null;
	streams_chat_open: boolean | null;
	notification_enabled: boolean | null;
};
export type SearchFilter = "all" | "games" | "channels";
export type SearchEntry = { query: string; filter: SearchFilter; date: string };
export type TokenStorage = "file" | "keyring";
export type SettingsFile = {
	version: 1;
	importedFrom: string | null;
	settings: Settings;
	auth: { storage: TokenStorage; token: string | null };
	channels: Record<string, ChannelSettings>;
	search: SearchEntry[];
};

export const QUALITIES: readonly Quality[] = ["source", "high", "medium", "low", "audio"];
const SEARCH_FILTERS: readonly unknown[] = ["all", "games", "channels"];
const MAX_KEY = 64;

export const defaults = (): Settings => ({
	advanced: false,
	gui: {
		externalcommands: false,
		focusrefresh: 0,
		hidebuttons: false,
		homepage: "/streams",
		integration: 3,
		language: "auto",
		minimize: 0,
		minimizetotray: false,
		closetotray: false,
		restore: 0,
		smoothscroll: true,
		theme: "system",
	},
	streams: {
		name: 3,
		modal_close_end: false,
		modal_close_launch: false,
		chat_open: false,
		chat_open_context: false,
		twitchemotes: false,
		filter_vodcast: true,
		vodcast_regexp: "",
		languages_filter: 0,
		languages: {},
		show_flag: false,
		show_info: false,
		info: 1,
		uptime_hours_only: false,
		click_middle: 2,
		click_modify: 4,
	},
	notification: {
		enabled: true,
		filter: true,
		filter_vodcasts: true,
		grouping: true,
		click: 1,
		click_group: 1,
		click_restore: true,
		badgelabel: true,
	},
	hotkeys: {},
});

const ALLOWED: Record<string, readonly unknown[]> = {
	"gui.focusrefresh": [0, 60000, 120000, 300000],
	"gui.integration": [1, 2, 3],
	"gui.minimize": [0, 1, 2],
	"gui.restore": [0, 1, 2],
	"gui.theme": ["system", "light", "dark"],
	"streams.name": [1, 2, 3],
	"streams.languages_filter": [0, 1],
	"streams.info": [0, 1],
	"streams.click_middle": [0, 1, 2, 3, 4],
	"streams.click_modify": [0, 1, 2, 3, 4],
	"notification.click": [0, 1, 2, 3],
	"notification.click_group": [0, 1, 2, 3],
};
const PATTERNS: Record<string, RegExp> = {
	"gui.homepage": /^\/[\w\-/?=&%.]{0,200}$/,
	"gui.language": /^(auto|[a-z]{2,3}(-[a-z]{2})?)$/,
	"streams.vodcast_regexp": /^.{0,500}$/s,
};

export const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const entries = (value: unknown) =>
	isObject(value) ? Object.entries(value).filter(([key]) => key.length > 0 && key.length <= MAX_KEY) : [];

function merge<T>(def: T, value: unknown, path: string): T {
	if (isObject(def)) {
		const source = isObject(value) ? value : {};
		return Object.fromEntries(
			Object.entries(def).map(([key, d]) => [key, merge(d, source[key], path ? `${path}.${key}` : key)]),
		) as T;
	}
	if (typeof value !== typeof def || (typeof value === "number" && !Number.isFinite(value))) return def;
	if (ALLOWED[path] && !ALLOWED[path].includes(value)) return def;
	if (PATTERNS[path] && !PATTERNS[path].test(value as string)) return def;
	return value as T;
}

function hotkey(value: unknown): Partial<Hotkey> {
	const out: Partial<Hotkey> = {};
	if (!isObject(value)) return out;
	for (const key of ["disabled", "altKey", "ctrlKey", "metaKey", "shiftKey"] as const) {
		if (typeof value[key] === "boolean") out[key] = value[key];
	}
	if (value.code === null || (typeof value.code === "string" && value.code.length <= MAX_KEY)) out.code = value.code;
	return out;
}

const hotkeys = (value: unknown): HotkeySettings =>
	Object.fromEntries(
		entries(value)
			.filter(([, actions]) => isObject(actions))
			.map(([namespace, actions]) => [
				namespace,
				Object.fromEntries(
					entries(actions)
						.filter(([, action]) => isObject(action))
						.map(([name, action]) => {
							const { primary, secondary } = action as Record<string, unknown>;
							return [name, { primary: hotkey(primary), secondary: hotkey(secondary) }];
						}),
				),
			]),
	);

export function sanitize(value: unknown): Settings {
	const source = isObject(value) ? value : {};
	const settings = merge(defaults(), source, "");
	const streams = isObject(source.streams) ? source.streams : {};
	settings.streams.languages = Object.fromEntries(
		entries(streams.languages).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"),
	);
	settings.hotkeys = hotkeys(source.hotkeys);
	return settings;
}

const nullable = <T>(value: unknown, valid: (value: unknown) => boolean): T | null =>
	valid(value) ? (value as T) : null;
const isBoolean = (value: unknown) => typeof value === "boolean";

export const sanitizeChannel = (value: unknown): ChannelSettings => {
	const source = isObject(value) ? value : {};
	return {
		streaming_quality: nullable(source.streaming_quality, (v) => QUALITIES.includes(v as Quality)),
		streaming_low_latency: nullable(source.streaming_low_latency, isBoolean),
		streams_chat_open: nullable(source.streams_chat_open, isBoolean),
		notification_enabled: nullable(source.notification_enabled, isBoolean),
	};
};

const isSearchEntry = (value: unknown): value is SearchEntry =>
	isObject(value) &&
	typeof value.query === "string" &&
	value.query.length > 0 &&
	value.query.length <= 200 &&
	SEARCH_FILTERS.includes(value.filter) &&
	typeof value.date === "string" &&
	!Number.isNaN(Date.parse(value.date));

export const isToken = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9]{1,256}$/i.test(value);

export function parseFile(value: unknown): SettingsFile {
	const source = isObject(value) ? value : {};
	const auth = isObject(source.auth) ? source.auth : {};
	return {
		version: 1,
		importedFrom: typeof source.importedFrom === "string" ? source.importedFrom.slice(0, MAX_KEY) : null,
		settings: sanitize(source.settings),
		auth: {
			storage: auth.storage === "keyring" ? "keyring" : "file",
			token: isToken(auth.token) ? auth.token : null,
		},
		channels: Object.fromEntries(
			entries(source.channels)
				.filter(([id]) => isChannelId(id))
				.map(([id, channel]) => [id, sanitizeChannel(channel)]),
		),
		search: Array.isArray(source.search)
			? source.search.filter(isSearchEntry).map(({ query, filter, date }) => ({ query, filter, date }))
			: [],
	};
}
