import type { TrayItem } from "../commands";
import type { ChannelSettings, NotificationSettings } from "../settings/schema";
import type { TwitchStream } from "../twitch/client";

export const CLICK_NOOP = 0;
export const CLICK_FOLLOWED = 1;
export const CLICK_STREAM = 2;
export const CLICK_STREAMANDCHAT = 3;

const DEFAULT_VODCAST_REGEXP = "\\b(not live|re-?(run|streaming)|(vod-?|re-?broad)cast(ing)?)\\b";
const MAX_TRAY_LABEL = 128;

type Translate = (key: string, values?: Record<string, string>) => string;
type Channels = Record<string, ChannelSettings | undefined>;

export type NotificationData = { title: string; body: string; streams: TwitchStream[]; action: number; grouped: boolean };

export function vodcastRegexp(setting: string): RegExp | null {
	if (setting.length && !setting.trim().length) return null;
	try {
		return new RegExp(setting || DEFAULT_VODCAST_REGEXP, "i");
	} catch {
		return null;
	}
}

export function filterStreams(
	streams: readonly TwitchStream[],
	notification: Pick<NotificationSettings, "filter" | "filter_vodcasts">,
	vodcast: string,
	channels: Channels,
): TwitchStream[] {
	const regexp = notification.filter_vodcasts ? vodcastRegexp(vodcast) : null;
	return streams.filter((stream) => {
		if (regexp && stream.title && regexp.test(stream.title)) return false;
		const enabled = channels[stream.user_id]?.notification_enabled ?? null;
		return notification.filter ? enabled !== false : enabled === true;
	});
}

export function buildNotifications(
	streams: readonly TwitchStream[],
	notification: Pick<NotificationSettings, "grouping" | "click" | "click_group">,
	t: Translate,
): NotificationData[] {
	const name = (stream: TwitchStream) => stream.user_name || stream.user_login;
	if (streams.length > 1 && notification.grouping) {
		return [
			{
				title: t("services.notification.dispatch.group"),
				body: streams.map(name).join(", "),
				streams: [...streams],
				action: notification.click_group,
				grouped: true,
			},
		];
	}
	return streams.map((stream) => ({
		title: t("services.notification.dispatch.single", { name: name(stream) }),
		body: stream.title || "",
		streams: [stream],
		action: notification.click,
		grouped: false,
	}));
}

export type ClickContext = {
	restore: boolean;
	chatOpen: boolean;
	channels: Channels;
	showWindow: () => unknown;
	gotoFollowed: () => unknown;
	startStream: (stream: TwitchStream) => Promise<unknown>;
	openChat: (stream: TwitchStream) => Promise<unknown>;
};

export function notificationClick(streams: readonly TwitchStream[], action: number, context: ClickContext): void {
	if (![CLICK_FOLLOWED, CLICK_STREAM, CLICK_STREAMANDCHAT].includes(action)) return;
	if (context.restore) context.showWindow();
	if (action === CLICK_FOLLOWED) {
		context.gotoFollowed();
		return;
	}
	for (const stream of streams) {
		context.startStream(stream).catch(() => {});
		if (action !== CLICK_STREAMANDCHAT) continue;
		const openChannel = context.channels[stream.user_id]?.streams_chat_open ?? null;
		const openedByStart = openChannel === null ? context.chatOpen : openChannel;
		if (!openedByStart) context.openChat(stream).catch(() => {});
	}
}

export function trayItems(enabled: boolean, paused: boolean, t: Translate): TrayItem[] {
	const label = (key: string) => t(key).slice(0, MAX_TRAY_LABEL);
	return [
		...(enabled ? [{ id: "pause", label: label("services.notification.tray.pause.label"), checked: paused }] : []),
		{ id: "toggle", label: label("contextmenu.tray.toggle") },
		{ id: "quit", label: label("contextmenu.tray.close") },
	];
}

export const statusKey = (enabled: boolean, paused: boolean, error: boolean): string =>
	`services.notification.status.${!enabled ? "disabled" : paused ? "paused" : error ? "error" : "enabled"}`;
