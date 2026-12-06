import type { ChatRequest, ChatSettings } from "../commands";
import type { StreamsSettings } from "../settings/schema";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const UPTIME = "helpers.hours-from-now";
const LANGUAGE = /^([a-z]{2})(:?-([a-z]{2}))?$/;

export const DEFAULT_VODCAST_REGEXP = "\\b(not live|re-?(run|streaming)|(vod-?|re-?broad)cast(ing)?)\\b";
export const CLICK = { noop: 0, launch: 1, chat: 2, channel: 3, settings: 4 } as const;

export function formatViewers(value: number): string {
	const viewers = Number(value);
	if (Number.isNaN(viewers)) return "0";
	if (viewers >= 1_000_000) return `${(Math.floor(viewers / 10_000) / 100).toFixed(2)}m`;
	if (viewers >= 100_000) return `${Math.floor(viewers / 1000).toFixed(0)}k`;
	if (viewers >= 10_000) return `${(Math.floor(viewers / 100) / 10).toFixed(1)}k`;
	return viewers.toFixed(0);
}

export function uptime(startedAt: string, now: number, hoursOnly: boolean): [key: string, values: Record<string, string>] {
	const diff = now - Date.parse(startedAt);
	const part = (value: number) => Math.floor(value).toFixed();
	if (!Number.isFinite(diff) || diff < MINUTE / 2) return [`${UPTIME}.now`, {}];
	if (diff < HOUR) return [`${UPTIME}.minutes`, { minutes: part(Math.max(1, diff / MINUTE)).padStart(2, "0") }];
	if (diff < DAY || hoursOnly) {
		const rest = diff % HOUR;
		return rest > MINUTE
			? [`${UPTIME}.hours.extended`, { hours: part(diff / HOUR), minutes: part(rest / MINUTE) }]
			: [`${UPTIME}.hours.simple`, { hours: part(diff / HOUR) }];
	}
	const rest = diff % DAY;
	return rest > HOUR
		? [`${UPTIME}.days.extended`, { days: part(diff / DAY), hours: part(rest / HOUR) }]
		: [`${UPTIME}.days.simple`, { days: part(diff / DAY) }];
}

/** Twitch data is untrusted: an invalid date becomes the epoch instead of a formatter error. */
export const toDate = (value: string): Date => new Date(Date.parse(value) || 0);

export const startedAtKey =(startedAt: string, now: number): string =>
	`models.twitch.stream.started-at.${now - Date.parse(startedAt) < DAY ? "less" : "more"}-than-24h`;

/** Fills the Helix size placeholder; search results carry a fixed size instead (twitchdev/issues#329). */
export const imageUrl = (template: string, width: number, height: number): string =>
	template.replace(/(?:\{width\}x\{height\}|\d{1,10}x\d{1,10})(\.\w+)$/, `${width}x${height}$1`);

export function detailedName(login: string, displayName: string, mode: number): string {
	if (mode === 2) return login;
	if (mode === 3 && login.toLowerCase() !== displayName.toLowerCase()) return `${displayName} (${login})`;
	return displayName;
}

export function vodcastRegExp(setting: string): RegExp | null {
	if (setting.length && !setting.trim().length) return null;
	try {
		return new RegExp(setting || DEFAULT_VODCAST_REGEXP, "i");
	} catch {
		return null;
	}
}

export const isVodcast = (title: string, setting: string): boolean => !!title && (vodcastRegExp(setting)?.test(title) ?? false);

export const hasLanguage = (language: string | undefined): boolean => !!language && language !== "other";

export function showBroadcasterLanguage(language: string | undefined, broadcaster: string | undefined): boolean {
	const stream = (language ?? "").match(LANGUAGE);
	const channel = (broadcaster ?? "").match(LANGUAGE);
	return !!channel && (!stream || stream[1] !== channel[1]);
}

const selectedLanguages = (streams: StreamsSettings): string[] =>
	Object.entries(streams.languages)
		.filter(([, selected]) => selected)
		.map(([code]) => code.toLowerCase());

export const languageFilter = (streams: StreamsSettings): string[] =>
	streams.languages_filter === 1 ? selectedLanguages(streams) : [];

export function isFaded(streams: StreamsSettings, language: string | undefined, broadcaster: string | undefined): boolean {
	const selected = selectedLanguages(streams);
	if (streams.languages_filter !== 0 || selected.length === 0 || !language) return false;
	return !selected.includes((broadcaster || language).toLowerCase());
}

export function clickAction(event: { button: number; ctrlKey: boolean; metaKey: boolean }, streams: StreamsSettings): number {
	if (event.button === 0) return event.ctrlKey || event.metaKey ? streams.click_modify : CLICK.launch;
	return event.button === 1 ? streams.click_middle : CLICK.noop;
}

export const channelUrl = (login: string): string => `https://www.twitch.tv/${encodeURIComponent(login)}`;
export const channelPath = (id: string): string => `/channel/${encodeURIComponent(id)}`;
export const channelSettingsPath = (id: string): string => `${channelPath(id)}/settings`;
export const gamePath = (id: string): string => `/games/${encodeURIComponent(id)}`;
export const teamPath = (id: string): string => `/team/${encodeURIComponent(id)}`;

export function chatRequest(login: string, chat: ChatSettings, user: string | undefined, token: string | null): ChatRequest {
	const authed = chat.providers[chat.provider]?.auth === true && user !== undefined && token !== null;
	return authed ? { channel: login, user, token } : { channel: login };
}
