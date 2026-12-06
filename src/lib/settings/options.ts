export const INTEGRATION_TASKBAR = 1;
export const INTEGRATION_TRAY = 2;
export const INTEGRATION_BOTH = 3;
export const MINIMIZE_MINIMIZE = 1;
export const MINIMIZE_TRAY = 2;

type Options = readonly { id: number; label: string }[];

export const GUI_INTEGRATION: Options = [
	{ id: INTEGRATION_BOTH, label: "both" },
	{ id: INTEGRATION_TASKBAR, label: "taskbar" },
	{ id: INTEGRATION_TRAY, label: "tray" },
];
export const GUI_MINIMIZE: Options = [
	{ id: 0, label: "noop" },
	{ id: MINIMIZE_MINIMIZE, label: "minimize" },
	{ id: MINIMIZE_TRAY, label: "tray" },
];
export const GUI_RESTORE: Options = [
	{ id: 0, label: "noop" },
	{ id: 1, label: "any" },
	{ id: 2, label: "all" },
];
export const GUI_FOCUSREFRESH: Options = [
	{ id: 0, label: "none" },
	{ id: 60000, label: "one" },
	{ id: 120000, label: "two" },
	{ id: 300000, label: "five" },
];
export const STREAMS_NAME: Options = [
	{ id: 3, label: "both" },
	{ id: 1, label: "custom" },
	{ id: 2, label: "original" },
];
export const STREAMS_LANGUAGES_FILTER: Options = [
	{ id: 0, label: "fade" },
	{ id: 1, label: "filter" },
];
export const STREAMS_INFO: Options = [
	{ id: 0, label: "game" },
	{ id: 1, label: "title" },
];
export const STREAMS_CLICK: Options = [
	{ id: 0, label: "noop" },
	{ id: 1, label: "launch" },
	{ id: 2, label: "chat" },
	{ id: 3, label: "channel" },
	{ id: 4, label: "settings" },
];
export const NOTIFICATION_CLICK: Options = [
	{ id: 0, label: "noop" },
	{ id: 1, label: "followed" },
	{ id: 2, label: "stream" },
	{ id: 3, label: "stream-and-chat" },
];
export const NOTIFICATION_FILTER = [
	{ id: true, label: "blacklist" },
	{ id: false, label: "whitelist" },
] as const;

export const DEFAULT_VODCAST_REGEXP = "\\b(not live|re-?(run|streaming)|(vod-?|re-?broad)cast(ing)?)\\b";

/** Languages a broadcaster can select on Twitch, so the ones streams can be filtered by. */
export const LANGUAGES: readonly string[] = [
	"ar", "bg", "ca", "cs", "da", "de", "el", "en", "es", "fi", "fr", "hi", "hu", "it", "ja", "ko",
	"ms", "nl", "no", "pl", "pt", "ro", "ru", "sk", "sv", "th", "tl", "tr", "uk", "vi", "zh", "zh-hk",
];

export const minimizeDisabled = (integration: number, minimize: number): boolean =>
	(minimize === MINIMIZE_MINIMIZE && (integration & INTEGRATION_TASKBAR) === 0) ||
	(minimize === MINIMIZE_TRAY && (integration & INTEGRATION_TRAY) === 0);

export const fixMinimize = (integration: number, minimize: number): number =>
	!minimizeDisabled(integration, minimize)
		? minimize
		: minimize === MINIMIZE_MINIMIZE
			? MINIMIZE_TRAY
			: MINIMIZE_MINIMIZE;

export const hasAnyLanguage = (languages: Record<string, boolean>): boolean =>
	LANGUAGES.some((code) => languages[code] === true);

export function isValidRegexp(value: string): boolean {
	if (value.length > 500) return false;
	try {
		new RegExp(value, "i");
		return true;
	} catch {
		return false;
	}
}
