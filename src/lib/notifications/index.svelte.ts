import { untrack } from "svelte";
import { goto } from "$app/navigation";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { onAction, sendNotification } from "@tauri-apps/plugin-notification";
import { auth } from "../auth/index.svelte";
import { clearIcons, downloadIcon, errorText, onTrayAction, setTrayItems, showWindow } from "../commands";
import { t } from "../i18n/index.svelte";
import { channelSettings, settings } from "../settings/index.svelte";
import { openChat } from "../content/channel";
import { startStream } from "../streaming/start";
import { getUsersById, paginate, type TwitchStream } from "../twitch/client";
import { createCache } from "./cache";
import { buildNotifications, filterStreams, notificationClick, statusKey, trayItems, type NotificationData } from "./dispatch";
import { collectPages, createPoller } from "./polling";

const PAGE_SIZE = 100;
const MAX_PAGES = 5;
const MAX_CLICKS = 100;
const ICON_TIMEOUT = 5_000;

export const notifications = $state({ enabled: false, paused: false, error: false });

export const notificationStatus = (): string => t(statusKey(notifications.enabled, notifications.paused, notifications.error));

const cache = createCache();
const icons = new Map<string, string>();
const clicks = new Map<number, () => void>();
let nextId = 0;
let listening: Promise<unknown> | null = null;

const setBadge = (count: number | undefined) =>
	getCurrentWindow()
		.setBadgeCount(count)
		.catch(() => {});

function listen() {
	return (listening ??= Promise.all([
		onAction((event) => {
			const { actionId, notification } = event as unknown as { actionId?: string; notification?: { id?: number } };
			if (actionId === "tap" && typeof notification?.id === "number") clicks.get(notification.id)?.();
		}),
		onTrayAction(({ id, checked }) => {
			if (id === "pause") notifications.paused = checked ?? !notifications.paused;
		}),
		clearIcons(),
	]).catch((e) => console.warn(`Notification setup failed: ${errorText(e)}`)));
}

async function followedStreams(): Promise<TwitchStream[]> {
	if (!auth.user) throw new Error("not logged in");
	return collectPages(paginate<TwitchStream>("streams/followed", { user_id: auth.user.id, first: PAGE_SIZE }), MAX_PAGES);
}

async function loadIcons(streams: TwitchStream[]): Promise<void> {
	const missing = streams.map((stream) => stream.user_id).filter((id) => !icons.has(id));
	if (!missing.length) return;
	const users = await getUsersById(missing);
	await Promise.allSettled(
		users.map(async (user) => {
			if (user.profile_image_url) icons.set(user.id, await downloadIcon(user.profile_image_url));
		}),
	);
}

function show(data: NotificationData) {
	const id = (nextId = (nextId % 0x7fffffff) + 1);
	const { click_restore: restore } = settings.notification;
	clicks.set(id, () =>
		notificationClick(data.streams, data.action, {
			restore,
			chatOpen: settings.streams.chat_open,
			channels: channelSettings,
			showWindow: () => showWindow().catch(() => {}),
			gotoFollowed: () => goto("/user/followedStreams").catch(() => {}),
			startStream,
			openChat: (stream) => openChat(stream.user_login),
		}),
	);
	if (clicks.size > MAX_CLICKS) clicks.delete(clicks.keys().next().value!);
	const icon = data.grouped ? undefined : icons.get(data.streams[0].user_id);
	sendNotification({ id, title: data.title, body: data.body, ...(icon ? { icon } : {}) });
}

async function onResult(all: TwitchStream[], firstRun: boolean) {
	if (settings.notification.badgelabel) void setBadge(all.length);
	const fresh = filterStreams(cache.fill(all, firstRun), settings.notification, settings.streams.vodcast_regexp, channelSettings);
	const list = buildNotifications(fresh, settings.notification, t);
	if (!list.length) return;
	const generation = poller.generation();
	const single = list.filter((data) => !data.grouped).map((data) => data.streams[0]);
	// An icon must never hold back or drop a notification.
	await Promise.race([loadIcons(single).catch(() => {}), new Promise((resolve) => setTimeout(resolve, ICON_TIMEOUT))]);
	await listen();
	if (generation !== poller.generation() || auth.status !== "loggedIn" || !settings.notification.enabled || notifications.paused) return;
	list.forEach(show);
}

const poller = createPoller({
	query: followedStreams,
	onResult,
	onError: (error) => void (notifications.error = error),
});

/** Call once while a component initialises: it owns the effects. */
export function useNotifications(ready: () => boolean): void {
	const enabled = $derived(ready() && auth.status === "loggedIn" && settings.notification.enabled);
	const running = $derived(enabled && !notifications.paused);

	$effect(() => {
		notifications.enabled = enabled;
		if (!enabled) notifications.paused = false;
	});
	$effect(() => {
		if (!running) return;
		untrack(() => {
			cache.clear();
			poller.start();
		});
		return () => {
			poller.stop();
			cache.clear();
		};
	});
	$effect(() => {
		if (!(running && settings.notification.badgelabel)) void setBadge(undefined);
	});
	$effect(() => {
		if (!ready()) return;
		const items = trayItems(enabled, notifications.paused, t);
		void listen().then(() => setTrayItems(items).catch((e) => console.warn(`Cannot update the tray menu: ${errorText(e)}`)));
	});
}
