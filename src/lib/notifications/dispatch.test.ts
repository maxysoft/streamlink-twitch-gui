import { describe, expect, it, vi } from "vitest";
import type { ChannelSettings } from "../settings/schema";
import type { TwitchStream } from "../twitch/client";
import {
	buildNotifications,
	CLICK_FOLLOWED,
	CLICK_NOOP,
	CLICK_STREAM,
	CLICK_STREAMANDCHAT,
	filterStreams,
	notificationClick,
	statusKey,
	trayItems,
	vodcastRegexp,
	type ClickContext,
} from "./dispatch";

const stream = (user_id: string, title = "Playing") =>
	({ id: `s${user_id}`, user_id, user_login: `login_${user_id}`, user_name: `Name${user_id}`, title }) as TwitchStream;
const channel = (settings: Partial<ChannelSettings>) => settings as ChannelSettings;
const users = (streams: TwitchStream[]) => streams.map((item) => item.user_id);
const t = (key: string, values?: Record<string, string>) => (values ? `${key}|${Object.values(values).join()}` : key);

describe("filterStreams", () => {
	const streams = [stream("1"), stream("2"), stream("3")];
	const channels = { "1": channel({ notification_enabled: true }), "2": channel({ notification_enabled: false }) };

	it("leaves out disabled channels when all channels notify", () => {
		expect(users(filterStreams(streams, { filter: true, filter_vodcasts: false }, "", channels))).toEqual(["1", "3"]);
	});

	it("keeps only enabled channels when no channel notifies by default", () => {
		expect(users(filterStreams(streams, { filter: false, filter_vodcasts: false }, "", channels))).toEqual(["1"]);
	});

	it("leaves out vodcasts only when asked to", () => {
		const list = [stream("1", "Rerun: finals"), stream("2", "Live now")];
		expect(users(filterStreams(list, { filter: true, filter_vodcasts: true }, "", {}))).toEqual(["2"]);
		expect(users(filterStreams(list, { filter: true, filter_vodcasts: false }, "", {}))).toEqual(["1", "2"]);
		expect(users(filterStreams(list, { filter: true, filter_vodcasts: true }, "live now", {}))).toEqual(["1"]);
	});

	it("has no vodcast filter for a blank or broken expression", () => {
		expect(vodcastRegexp(" ")).toBeNull();
		expect(vodcastRegexp("(")).toBeNull();
		expect(vodcastRegexp("")?.test("VODCAST")).toBe(true);
	});
});

describe("buildNotifications", () => {
	const settings = { grouping: true, click: CLICK_STREAM, click_group: CLICK_FOLLOWED };

	it("merges several streams into one notification with the group click action", () => {
		const streams = [stream("1"), stream("2")];
		expect(buildNotifications(streams, settings, t)).toEqual([
			{ title: "services.notification.dispatch.group", body: "Name1, Name2", streams, action: CLICK_FOLLOWED, grouped: true },
		]);
	});

	it("shows one notification per stream without grouping, and for a single stream", () => {
		const streams = [stream("1", "First"), { ...stream("2", ""), user_name: "" }];
		expect(buildNotifications(streams, { ...settings, grouping: false }, t)).toEqual([
			{ title: "services.notification.dispatch.single|Name1", body: "First", streams: [streams[0]], action: CLICK_STREAM, grouped: false },
			{ title: "services.notification.dispatch.single|login_2", body: "", streams: [streams[1]], action: CLICK_STREAM, grouped: false },
		]);
		expect(buildNotifications([streams[0]], settings, t)).toMatchObject([{ grouped: false, action: CLICK_STREAM }]);
		expect(buildNotifications([], settings, t)).toEqual([]);
	});
});

describe("notificationClick", () => {
	const context = (overrides: Partial<Pick<ClickContext, "restore" | "chatOpen" | "channels">> = {}) => ({
		restore: true,
		chatOpen: false,
		channels: {},
		showWindow: vi.fn(),
		gotoFollowed: vi.fn(),
		startStream: vi.fn(async () => {}),
		openChat: vi.fn(async () => {}),
		...overrides,
	});
	const streams = [stream("1"), stream("2")];

	it("does nothing for the no-op action and for unknown actions", () => {
		for (const action of [CLICK_NOOP, 7]) {
			const ctx = context();
			notificationClick(streams, action, ctx);
			for (const fn of [ctx.showWindow, ctx.gotoFollowed, ctx.startStream, ctx.openChat]) expect(fn).not.toHaveBeenCalled();
		}
	});

	it("opens the followed streams and restores the window only when the setting is on", () => {
		const ctx = context();
		notificationClick(streams, CLICK_FOLLOWED, ctx);
		expect(ctx.showWindow).toHaveBeenCalledTimes(1);
		expect(ctx.gotoFollowed).toHaveBeenCalledTimes(1);
		expect(ctx.startStream).not.toHaveBeenCalled();

		const hidden = context({ restore: false });
		notificationClick(streams, CLICK_FOLLOWED, hidden);
		expect(hidden.showWindow).not.toHaveBeenCalled();
		expect(hidden.gotoFollowed).toHaveBeenCalledTimes(1);
	});

	it("starts every stream, without chat, and ignores a failing start", () => {
		const ctx = context();
		ctx.startStream.mockRejectedValue(new Error("no player"));
		notificationClick(streams, CLICK_STREAM, ctx);
		expect(ctx.startStream.mock.calls).toEqual([[streams[0]], [streams[1]]]);
		expect(ctx.openChat).not.toHaveBeenCalled();
		expect(ctx.gotoFollowed).not.toHaveBeenCalled();
	});

	it("opens the chat only where starting the stream does not open it already", () => {
		const list = [stream("1"), stream("2"), stream("3")];
		const channels = { "1": channel({ streams_chat_open: true }), "2": channel({ streams_chat_open: false }) };
		const off = context({ channels });
		notificationClick(list, CLICK_STREAMANDCHAT, off);
		expect(off.startStream).toHaveBeenCalledTimes(3);
		expect(off.openChat.mock.calls).toEqual([[list[1]], [list[2]]]);

		const on = context({ channels, chatOpen: true });
		notificationClick(list, CLICK_STREAMANDCHAT, on);
		expect(on.openChat.mock.calls).toEqual([[list[1]]]);
	});
});

describe("trayItems", () => {
	it("puts the pause checkbox first while notifications are enabled", () => {
		expect(trayItems(true, true, t)).toEqual([
			{ id: "pause", label: "services.notification.tray.pause.label", checked: true },
			{ id: "toggle", label: "contextmenu.tray.toggle" },
			{ id: "quit", label: "contextmenu.tray.close" },
		]);
		expect(trayItems(true, false, t)[0].checked).toBe(false);
		expect(trayItems(false, false, t).map((item) => item.id)).toEqual(["toggle", "quit"]);
	});

	it("cuts labels to the length the tray command accepts", () => {
		expect(trayItems(false, false, () => "x".repeat(200)).every((item) => item.label.length === 128)).toBe(true);
	});
});

describe("statusKey", () => {
	it("ranks disabled over paused over error", () => {
		expect(statusKey(false, true, true)).toBe("services.notification.status.disabled");
		expect(statusKey(true, true, true)).toBe("services.notification.status.paused");
		expect(statusKey(true, false, true)).toBe("services.notification.status.error");
		expect(statusKey(true, false, false)).toBe("services.notification.status.enabled");
	});
});
