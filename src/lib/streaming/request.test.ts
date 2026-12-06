import { describe, expect, it } from "vitest";
import { defaults, type ChannelSettings } from "../settings/schema";
import type { TwitchStream } from "../twitch/client";
import { buildRequest, errorStrings, opensChat } from "./request";

const stream = {
	user_id: "1",
	user_login: "foo",
	user_name: "フー",
	game_name: "Game",
	title: "Title",
	viewer_count: 1234,
	started_at: "2026-01-01T00:00:00Z",
} as TwitchStream;
const channel = (overrides: Partial<ChannelSettings> = {}): ChannelSettings => ({
	streaming_quality: null,
	streaming_low_latency: null,
	streams_chat_open: null,
	notification_enabled: null,
	...overrides,
});

describe("launch request", () => {
	it("launches the login name and leaves the quality to the global setting by default", () => {
		expect(buildRequest(stream, undefined, 3)).toEqual({
			channel: "foo",
			quality: undefined,
			lowLatency: undefined,
			name: "フー (foo)",
			title: "Title",
			game: "Game",
			delay: undefined,
			startedAt: "2026-01-01T00:00:00Z",
			viewers: "1234",
		});
	});

	it("prefers the picked quality, then the channel setting", () => {
		const own = channel({ streaming_quality: "low", streaming_low_latency: false });
		expect(buildRequest(stream, own, 1)).toMatchObject({ quality: "low", lowLatency: false, name: "フー" });
		expect(buildRequest(stream, own, 1, "audio", 15)).toMatchObject({ quality: "audio", delay: "15" });
		expect(buildRequest(stream, channel(), 1).quality).toBeUndefined();
	});

	it("opens the chat by the channel setting, then the global one, unless the context menu rule applies", () => {
		const streams = { ...defaults().streams, chat_open: true, chat_open_context: true };
		expect(opensChat(streams, undefined, false)).toBe(true);
		expect(opensChat(streams, undefined, true)).toBe(false);
		expect(opensChat({ ...streams, chat_open_context: false }, undefined, true)).toBe(true);
		expect(opensChat(streams, channel({ streams_chat_open: false }), false)).toBe(false);
		expect(opensChat({ ...streams, chat_open: false }, channel({ streams_chat_open: true }), false)).toBe(true);
	});
});

describe("stream errors", () => {
	it("maps each error kind to the 2.x strings", () => {
		const header = (name: string) => `modal.streaming.header.error.${name}`;
		const body = (name: string) => `modal.streaming.body.error.${name}`;
		expect(errorStrings({ kind: "player", message: "x" })).toEqual({ header: header("player"), body: body("player"), message: null });
		expect(errorStrings({ kind: "unableToOpen", message: "x" }).body).toBe(body("unable-to-open"));
		expect(errorStrings({ kind: "noStreamsFound", message: "x" }).header).toBe(header("no-streams-found"));
		expect(errorStrings({ kind: "timeout", message: "x" }).body).toBe(body("timeout"));
		expect(errorStrings({ kind: "output", message: "bad line" })).toEqual({ header: header("log"), body: null, message: "bad line" });
		expect(errorStrings({ kind: "launch", message: "no streamlink" })).toEqual({
			header: header("provider"),
			body: body("provider"),
			message: "no streamlink",
		});
		expect(errorStrings({ kind: "exitCode", message: "" })).toEqual({ header: header("internal"), body: body("internal"), message: null });
		expect(errorStrings({ kind: "exitSignal", message: "killed" })).toEqual({
			header: header("internal"),
			body: null,
			message: "killed",
		});
		expect(errorStrings({ kind: "new" as never, message: "m" }).header).toBe(header("internal"));
	});
});
