import chatConfig from "../../config/chat.json";
import playersConfig from "../../config/players.json";
import streamingConfig from "../../config/streaming.json";
import {
	errorText,
	type ChatProvider,
	type LaunchSettings,
	type Quality,
	type RiskyField,
	type RiskyOutcome,
	type StreamingProvider,
} from "../commands";

export type Platform = "win32" | "darwin" | "linux";
type PerPlatform<T> = Partial<Record<Platform, T>>;
type Exec = string | string[] | false | null;
type PlayerConfig = {
	exec: PerPlatform<Exec>;
	disabled?: boolean;
	params: { name: string; args: string | PerPlatform<string | null> }[];
};
type ProviderConfig = {
	name: string;
	label: string;
	python?: string;
	exec: PerPlatform<Exec>;
	pythonscript?: PerPlatform<Exec>;
};
type ChatConfig = {
	exec?: PerPlatform<Exec>;
	jar?: PerPlatform<Exec>;
	attributes: ChatAttribute[];
};
export type ChatAttribute = {
	name: "exec" | "args" | "jar" | "url" | "instance" | "auth";
	type: "string" | "boolean";
	isFile?: boolean;
	isArgs?: boolean;
	isUrl?: boolean;
};
export type Substitution = { variable: string; description: string };
export type NumberRange = { min: number; max: number; default: number };
export type RiskyResult =
	| { status: "saved"; settings: LaunchSettings }
	| { status: "unchanged" | "cancelled" }
	| { status: "error"; message: string };

const players = playersConfig as unknown as Record<string, PlayerConfig>;
const providers = streamingConfig.providers as unknown as Record<StreamingProvider, ProviderConfig>;
const chat = chatConfig as unknown as Record<ChatProvider, ChatConfig>;

export const QUALITY_PRESETS: readonly { id: Quality; quality: string; exclude: string | null }[] = [
	{ id: "source", quality: "best", exclude: null },
	{ id: "high", quality: "high,best,best-unfiltered", exclude: ">720p30" },
	{ id: "medium", quality: "medium,best,best-unfiltered", exclude: ">540p30" },
	{ id: "low", quality: "low,best,best-unfiltered", exclude: ">360p30" },
	{ id: "audio", quality: "audio,audio_only", exclude: null },
];
export const PLAYER_INPUTS = [
	{ id: "stdin", documentation: null },
	{ id: "fifo", documentation: "--player-fifo" },
	{ id: "http", documentation: "--player-continuous-http" },
	{ id: "passthrough", documentation: "--player-passthrough" },
] as const;
export const CHAT_URLS = ["default", "popout", "embed"] as const;
export const NUMBER_RANGES = {
	hls_live_edge: { min: 1, max: 10, default: 3 },
	stream_segment_threads: { min: 1, max: 10, default: 1 },
	retry_open: { min: 1, max: Number.MAX_SAFE_INTEGER, default: 1 },
	retry_streams: { min: 0, max: Number.MAX_SAFE_INTEGER, default: 1 },
} as const satisfies Record<string, NumberRange>;

const substitutions = (prefix: string, names: string[][]): Substitution[] =>
	names.map(([variable, key = variable]) => ({ variable: `{${variable}}`, description: `${prefix}.${key}` }));
export const PLAYER_SUBSTITUTIONS = substitutions("settings.player.args.substitutions", [
	["name", "channel"],
	["status"],
	["game"],
	["delay"],
	["online", "created"],
	["viewers"],
]);
export const CHAT_SUBSTITUTIONS = substitutions("settings.chat.provider.providers.basic.substitutions", [
	["url"],
	["channel"],
	["user"],
	["token"],
]);

export const detectPlatform = (userAgent: string): Platform =>
	/Windows/i.test(userAgent) ? "win32" : /Macintosh|Mac OS X/i.test(userAgent) ? "darwin" : "linux";

const execText = (exec: Exec | undefined, separator: string): string | null =>
	Array.isArray(exec) ? exec.join(separator) : exec || null;

export const streamingProviders = (platform: Platform) =>
	Object.entries(providers)
		.filter(([, provider]) => provider.exec[platform])
		.map(([id, { name, label, python, exec, pythonscript }]) => ({
			id: id as StreamingProvider,
			name,
			label,
			python: python ?? null,
			exec: execText(exec[platform], ", ") ?? "",
			pythonscript: execText(pythonscript?.[platform], ", "),
		}));

export const playerPresets = (platform: Platform): string[] => [
	"default",
	...Object.entries(players)
		.filter(([, player]) => !player.disabled && player.exec[platform])
		.map(([id]) => id),
];

export const playerParams = (id: string, platform: Platform): { name: string; args: string }[] =>
	(Object.hasOwn(players, id) ? players[id].params : [])
		.map(({ name, args }) => ({ name, args: (typeof args === "string" ? args : args[platform]) ?? "" }))
		.filter((param) => param.args);

export const playerExecPlaceholder = (id: string, platform: Platform): string | null =>
	Object.hasOwn(players, id) ? execText(players[id].exec[platform], platform === "win32" ? "; " : ": ") : null;

export const chatProviders = (platform: Platform): ChatProvider[] =>
	(Object.keys(chat) as ChatProvider[]).filter((id) => !chat[id].exec || chat[id].exec[platform]);

export const chatAttributes = (id: ChatProvider): ChatAttribute[] => chat[id]?.attributes ?? [];

export const chatFilePlaceholder = (id: ChatProvider, attribute: "exec" | "jar", platform: Platform): string | null =>
	execText(chat[id]?.[attribute]?.[platform], ", ");

export const chatRiskyField = (provider: ChatProvider, attribute: "exec" | "args" | "jar"): RiskyField => ({
	field: `chat_${attribute}`,
	provider,
});

export const docsUrl = (item: string): string =>
	streamingConfig["docs-url"].streamlink.replace("{item}", encodeURIComponent(item).replace(/^-/, ""));

export function clampInt(raw: string | number, { min, max, default: fallback }: NumberRange): number {
	const value = typeof raw === "number" ? raw : raw.trim() === "" ? NaN : Number(raw);
	return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

export const isValidQuality = (value: string): boolean =>
	value.length <= 200 && !value.startsWith("-") && /^[A-Za-z0-9_,+<>=. -]*$/.test(value);

export function normalizeLaunch(settings: LaunchSettings): LaunchSettings {
	const { streaming, chat: chatSettings } = settings;
	for (const id of Object.keys(providers) as StreamingProvider[]) {
		streaming.providers[id] ??= { exec: null, params: null, pythonscript: null };
	}
	for (const { id } of QUALITY_PRESETS) streaming.qualities[id] ??= { quality: null, exclude: null };
	for (const id of ["default", ...Object.keys(players)]) streaming.players[id] ??= { exec: null, args: null };
	for (const id of Object.keys(chat) as ChatProvider[]) {
		chatSettings.providers[id] ??= { exec: null, args: null, jar: null, url: "default", instance: true, auth: true };
	}
	return settings;
}

export function riskyValue({ streaming, chat: chatSettings }: LaunchSettings, field: RiskyField): string | null {
	switch (field.field) {
		case "streamlink_exec":
			return streaming.providers[field.provider]?.exec ?? null;
		case "streamlink_pythonscript":
			return streaming.providers[field.provider]?.pythonscript ?? null;
		case "streamlink_params":
			return streaming.providers[field.provider]?.params ?? null;
		case "player_exec":
			return streaming.players[field.player]?.exec ?? null;
		case "player_args":
			return streaming.players[field.player]?.args ?? null;
		case "webbrowser_executable":
			return streaming.webbrowser_executable;
		case "chat_exec":
			return chatSettings.providers[field.provider]?.exec ?? null;
		case "chat_args":
			return chatSettings.providers[field.provider]?.args ?? null;
		case "chat_jar":
			return chatSettings.providers[field.provider]?.jar ?? null;
	}
}

export async function submitRisky(
	settings: LaunchSettings,
	field: RiskyField,
	input: string,
	call: (field: RiskyField, value: string | null) => Promise<RiskyOutcome>,
): Promise<RiskyResult> {
	const value = input === "" ? null : input;
	if (value === riskyValue(settings, field)) return { status: "unchanged" };
	try {
		const outcome = await call(field, value);
		return outcome.status === "saved"
			? { status: "saved", settings: normalizeLaunch(outcome.settings) }
			: { status: "cancelled" };
	} catch (e) {
		return { status: "error", message: errorText(e) };
	}
}

/** Sends values one at a time; only the answer to the newest value is applied. */
export function createSaver<T>(send: (value: T) => Promise<T>, apply: (value: T) => void, fail: (error: unknown) => void) {
	let queue: Promise<void> = Promise.resolve();
	let newest = 0;
	return {
		save(value: T): Promise<void> {
			const id = ++newest;
			queue = queue.then(async () => {
				try {
					const saved = await send(value);
					if (id === newest) apply(saved);
				} catch (e) {
					if (id === newest) fail(e);
				}
			});
			return queue;
		},
		supersede: () => void newest++,
		idle: () => queue,
	};
}
