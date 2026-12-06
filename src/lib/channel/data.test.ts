import { describe, expect, it } from "vitest";
import type { StreamSession } from "../streaming/index.svelte";
import type { TwitchStream } from "../twitch/client";
import { canonicalPath, channelParam, requestStream, watchingList, watchingPath } from "./data";

const session = (id: number, channel: string, extra: Partial<StreamSession["request"]> = {}): StreamSession => ({
	id,
	request: { channel, ...extra },
	status: "running",
	playerStarted: true,
	output: [],
	exit: null,
	error: null,
});
const live = (user_login: string, user_id: string) => ({ ...requestStream({ channel: user_login }), user_id, id: `s${user_id}` });

describe("channelParam", () => {
	it("tells user ids from login names and rejects the rest", () => {
		expect(channelParam("12345")).toEqual({ id: "12345" });
		expect(channelParam("some_channel1")).toEqual({ login: "some_channel1" });
		expect(channelParam("1".repeat(21))).toEqual({ login: "1".repeat(21) });
		for (const param of ["", "a b", "a/b", "name?x=1", "ü", "a".repeat(26), "../settings"]) {
			expect(channelParam(param), param).toBeNull();
		}
	});
});

describe("canonicalPath", () => {
	it("swaps the login for the id and keeps the sub page", () => {
		expect(canonicalPath("/channel/some_channel", "42")).toBe("/channel/42");
		expect(canonicalPath("/channel/some_channel/", "42")).toBe("/channel/42");
		expect(canonicalPath("/channel/some_channel/teams", "42")).toBe("/channel/42/teams");
		expect(canonicalPath("/channel/some_channel/settings", "42")).toBe("/channel/42/settings");
	});
});

describe("requestStream", () => {
	it("maps the launch request and survives missing or invalid values", () => {
		const request = { channel: "foo", name: "Foo", title: "Title", game: "Game", viewers: "1234", startedAt: "2026-01-01T00:00:00Z" };
		expect(requestStream(request)).toMatchObject({
			user_id: "",
			user_login: "foo",
			user_name: "Foo",
			title: "Title",
			game_id: "",
			game_name: "Game",
			viewer_count: 1234,
			started_at: "2026-01-01T00:00:00Z",
		});
		expect(requestStream({ channel: "foo", viewers: "many" })).toMatchObject({
			user_name: "foo",
			title: "",
			viewer_count: 0,
			started_at: "",
		});
	});
});

describe("watchingPath", () => {
	it("links by user id when known and never by an all-digit login", () => {
		expect(watchingPath(requestStream({ channel: "foo" }))).toBe("/channel/foo");
		expect(watchingPath(requestStream({ channel: "12345" }))).toBeNull();
		expect(watchingPath({ ...requestStream({ channel: "12345" }), user_id: "678" })).toBe("/channel/678");
	});
});

describe("watchingList", () => {
	it("orders by launch, newest first, without touching the session list", () => {
		const sessions = [session(11, "b"), session(10, "a"), session(12, "c")];
		expect(watchingList(sessions, []).map((entry) => entry.session.id)).toEqual([12, 11, 10]);
		expect(sessions.map((entry) => entry.id)).toEqual([11, 10, 12]);
	});

	it("uses the Helix stream of a channel that is live and the request data otherwise", () => {
		const streams: TwitchStream[] = [live("Foo", "1")];
		const [second, first] = watchingList([session(1, "foo"), session(2, "bar", { title: "Bar title" })], streams);
		expect(first).toMatchObject({ live: true, stream: { user_id: "1", user_login: "Foo" } });
		expect(second).toMatchObject({ live: false, stream: { user_id: "", user_login: "bar", title: "Bar title" } });
	});
});
