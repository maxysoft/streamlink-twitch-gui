import { describe, expect, it } from "vitest";
import type { ChatSettings } from "../commands";
import { defaults } from "../settings/schema";
import {
	channelPath,
	channelUrl,
	chatRequest,
	CLICK,
	clickAction,
	detailedName,
	formatViewers,
	hasLanguage,
	imageUrl,
	isFaded,
	isVodcast,
	languageFilter,
	showBroadcasterLanguage,
	startedAtKey,
	toDate,
	uptime,
} from "./format";

const streams = (overrides: Partial<ReturnType<typeof defaults>["streams"]> = {}) => ({ ...defaults().streams, ...overrides });
const NOW = Date.parse("2026-01-10T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;

describe("stream formatting", () => {
	it("shortens viewer counts as 2.x did", () => {
		expect([0, 999, 9999, 10_000, 12_345, 123_456, 1_234_567, Number.NaN].map(formatViewers)).toEqual([
			"0",
			"999",
			"9999",
			"10.0k",
			"12.3k",
			"123k",
			"1.23m",
			"0",
		]);
	});

	it("picks the uptime message and its parts", () => {
		expect(uptime(ago(10_000), NOW, false)).toEqual(["helpers.hours-from-now.now", {}]);
		expect(uptime(ago(45_000), NOW, false)).toEqual(["helpers.hours-from-now.minutes", { minutes: "01" }]);
		expect(uptime(ago(12 * MIN), NOW, false)).toEqual(["helpers.hours-from-now.minutes", { minutes: "12" }]);
		expect(uptime(ago(2 * HOUR), NOW, false)).toEqual(["helpers.hours-from-now.hours.simple", { hours: "2" }]);
		expect(uptime(ago(2 * HOUR + 5 * MIN), NOW, false)).toEqual([
			"helpers.hours-from-now.hours.extended",
			{ hours: "2", minutes: "5" },
		]);
		expect(uptime(ago(49 * HOUR), NOW, false)).toEqual(["helpers.hours-from-now.days.simple", { days: "2" }]);
		expect(uptime(ago(51 * HOUR), NOW, false)).toEqual(["helpers.hours-from-now.days.extended", { days: "2", hours: "3" }]);
		expect(uptime(ago(51 * HOUR), NOW, true)).toEqual(["helpers.hours-from-now.hours.simple", { hours: "51" }]);
		expect(uptime("not a date", NOW, false)[0]).toBe("helpers.hours-from-now.now");
	});

	it("handles the started-at title and invalid dates", () => {
		expect(startedAtKey(ago(HOUR), NOW)).toBe("models.twitch.stream.started-at.less-than-24h");
		expect(startedAtKey(ago(30 * HOUR), NOW)).toBe("models.twitch.stream.started-at.more-than-24h");
		expect(toDate("garbage").getTime()).toBe(0);
		expect(toDate("2026-01-10T12:00:00Z").getTime()).toBe(NOW);
	});

	it("fills image sizes, also in the fixed-size search box art", () => {
		expect(imageUrl("https://static-cdn.jtvnw.net/a-{width}x{height}.jpg", 640, 360)).toBe(
			"https://static-cdn.jtvnw.net/a-640x360.jpg",
		);
		expect(imageUrl("https://static-cdn.jtvnw.net/ttv-boxart/1-52x72.jpg", 285, 380)).toBe(
			"https://static-cdn.jtvnw.net/ttv-boxart/1-285x380.jpg",
		);
	});

	it("names channels by the setting", () => {
		expect(detailedName("foo", "Foo", 1)).toBe("Foo");
		expect(detailedName("foo", "Fóo", 2)).toBe("foo");
		expect(detailedName("foo", "Foo", 3)).toBe("Foo");
		expect(detailedName("foo", "フー", 3)).toBe("フー (foo)");
	});

	it("builds encoded links", () => {
		expect(channelUrl("foo")).toBe("https://www.twitch.tv/foo");
		expect(channelPath("1/../2?x")).toBe("/channel/1%2F..%2F2%3Fx");
	});
});

describe("streams settings", () => {
	it("detects vodcasts with the default or the custom expression", () => {
		expect(isVodcast("Best of (rerun)", "")).toBe(true);
		expect(isVodcast("Live now", "")).toBe(false);
		expect(isVodcast("my replay", "replay")).toBe(true);
		expect(isVodcast("rerun", "   ")).toBe(false);
		expect(isVodcast("rerun", "(")).toBe(false);
	});

	it("shows the broadcaster language only when it differs", () => {
		expect(hasLanguage("other")).toBe(false);
		expect(hasLanguage("en")).toBe(true);
		expect(showBroadcasterLanguage("en", "de")).toBe(true);
		expect(showBroadcasterLanguage("en", "en-gb")).toBe(false);
		expect(showBroadcasterLanguage(undefined, "de")).toBe(true);
		expect(showBroadcasterLanguage("en", undefined)).toBe(false);
	});

	it("filters by language only in filter mode and fades only in fade mode", () => {
		const languages = { en: true, de: false, ID: true };
		expect(languageFilter(streams({ languages_filter: 1, languages }))).toEqual(["en", "id"]);
		expect(languageFilter(streams({ languages_filter: 0, languages }))).toEqual([]);

		const fade = streams({ languages_filter: 0, languages });
		expect(isFaded(fade, "de", undefined)).toBe(true);
		expect(isFaded(fade, "en", undefined)).toBe(false);
		expect(isFaded(fade, "en", "de")).toBe(true);
		expect(isFaded(fade, "de", "en")).toBe(false);
		expect(isFaded(fade, "id", undefined)).toBe(false);
		expect(isFaded(fade, "", "de")).toBe(false);
		expect(isFaded(streams({ languages_filter: 1, languages }), "de", undefined)).toBe(false);
		expect(isFaded(streams({ languages_filter: 0, languages: { de: false } }), "de", undefined)).toBe(false);
	});

	it("maps mouse buttons to the click settings", () => {
		const settings = streams({ click_middle: CLICK.chat, click_modify: CLICK.settings });
		const event = { button: 0, ctrlKey: false, metaKey: false };
		expect(clickAction(event, settings)).toBe(CLICK.launch);
		expect(clickAction({ ...event, ctrlKey: true }, settings)).toBe(CLICK.settings);
		expect(clickAction({ ...event, metaKey: true }, settings)).toBe(CLICK.settings);
		expect(clickAction({ ...event, button: 1 }, settings)).toBe(CLICK.chat);
		expect(clickAction({ ...event, button: 2 }, settings)).toBe(CLICK.noop);
	});
});

describe("chat request", () => {
	const chat = (auth: boolean): ChatSettings => ({
		provider: "chatty",
		providers: { chatty: { exec: null, args: null, jar: null, url: "default", instance: false, auth } },
	});

	it("sends the token only when the chat provider asks for the login", () => {
		expect(chatRequest("foo", chat(true), "me", "secret")).toEqual({ channel: "foo", user: "me", token: "secret" });
		expect(chatRequest("foo", chat(false), "me", "secret")).toEqual({ channel: "foo" });
		expect(chatRequest("foo", chat(true), undefined, "secret")).toEqual({ channel: "foo" });
		expect(chatRequest("foo", chat(true), "me", null)).toEqual({ channel: "foo" });
		expect(chatRequest("foo", { provider: "browser", providers: {} }, "me", "secret")).toEqual({ channel: "foo" });
	});
});
