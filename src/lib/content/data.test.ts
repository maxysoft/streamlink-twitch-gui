import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({
	getChannels: vi.fn(),
	getFollowedChannels: vi.fn(),
	getFollowedStreams: vi.fn(),
	getStreams: vi.fn(),
	getStreamsByUserId: vi.fn(),
	getTopGames: vi.fn(),
	getUsersById: vi.fn(),
	searchCategories: vi.fn(),
	searchChannels: vi.fn(),
}));
const session = vi.hoisted(() => ({
	auth: { status: "loggedOut", user: null as { id: string; login: string; displayName: string } | null },
}));
vi.mock("../twitch/client", () => client);
vi.mock("../auth/index.svelte", () => session);

import {
	channelItems,
	followedChannels,
	listing,
	memberIds,
	searchChannelItems,
	streamItems,
	teamLive,
	teamMembers,
	topStreams,
	whenLoggedIn,
} from "./data";

const stream = (user_id: string) => ({ user_id, user_login: `login${user_id}` });
const user = (id: string) => ({ id, login: `login${id}` });
const channel = (broadcaster_id: string) => ({ broadcaster_id, broadcaster_language: "en" });

beforeEach(() => {
	for (const mock of Object.values(client)) mock.mockReset();
	client.getChannels.mockImplementation(async (ids: string[]) => ids.map(channel));
	client.getUsersById.mockImplementation(async (ids: string[]) => ids.map(user));
	client.getStreamsByUserId.mockResolvedValue([]);
	session.auth.status = "loggedOut";
	session.auth.user = null;
});

describe("login gate", () => {
	it("makes no request while logged out or while the login is pending", async () => {
		const load = vi.fn(async (id: string) => id);
		expect(await whenLoggedIn(load)).toBeNull();
		session.auth.status = "pending";
		session.auth.user = { id: "7", login: "me", displayName: "Me" };
		expect(await whenLoggedIn(load)).toBeNull();
		expect(load).not.toHaveBeenCalled();
		session.auth.status = "loggedIn";
		expect(await whenLoggedIn(load)).toBe("7");
	});
});

describe("list loaders", () => {
	it("adds the channel to each stream and survives a failing channel lookup", async () => {
		expect(await streamItems([stream("1"), stream("2")] as never)).toEqual([
			{ stream: stream("1"), channel: channel("1") },
			{ stream: stream("2"), channel: channel("2") },
		]);
		client.getChannels.mockRejectedValue(new Error("down"));
		expect(await streamItems([stream("1")] as never)).toEqual([{ stream: stream("1"), channel: undefined }]);
		client.getChannels.mockClear();
		expect(await streamItems([])).toEqual([]);
		expect(client.getChannels).not.toHaveBeenCalled();
	});

	it("passes the language filter, the game and the cursor to the streams query", async () => {
		client.getStreams.mockResolvedValue({ data: [stream("1")], pagination: { cursor: "next" } });
		const first = await topStreams(["en", "de"], "33", 10)();
		expect(client.getStreams).toHaveBeenCalledWith({ game_id: "33", language: ["en", "de"], first: 10, after: undefined });
		expect(first.cursor).toBe("next");
		expect(first.items[0].stream).toEqual(stream("1"));

		client.getStreams.mockResolvedValue({ data: [], pagination: {} });
		const last = await topStreams([])("next");
		expect(client.getStreams).toHaveBeenLastCalledWith(expect.objectContaining({ language: undefined, after: "next" }));
		expect(last.cursor).toBeNull();
	});

	it("builds channel items in the given order, drops unknown users and keeps the live stream", async () => {
		client.getUsersById.mockResolvedValue([user("3"), user("1")]);
		client.getStreamsByUserId.mockResolvedValue([stream("3")]);
		const items = await channelItems(["1", "2", "3"], new Map([["3", "2020-01-01T00:00:00Z"]]));
		expect(items.map((item) => item.user.id)).toEqual(["1", "3"]);
		expect(items[0]).toMatchObject({ stream: undefined, followed_at: undefined, channel: channel("1") });
		expect(items[1]).toMatchObject({ stream: stream("3"), followed_at: "2020-01-01T00:00:00Z" });
	});

	it("loads followed channels with their follow date and the total", async () => {
		client.getFollowedChannels.mockResolvedValue({
			data: [{ broadcaster_id: "5", followed_at: "2021-05-05T00:00:00Z" }],
			total: 12,
			pagination: { cursor: "c" },
		});
		const { first, more } = await listing(followedChannels("42", 24));
		expect(client.getFollowedChannels).toHaveBeenCalledWith("42", { first: 24, after: undefined });
		expect(first).toMatchObject({ total: 12, cursor: "c" });
		expect(first.items[0]).toMatchObject({ user: user("5"), followed_at: "2021-05-05T00:00:00Z" });
		await more("c");
		expect(client.getFollowedChannels).toHaveBeenLastCalledWith("42", { first: 24, after: "c" });
	});

	it("turns channel search hits into channel items", async () => {
		client.searchChannels.mockResolvedValue({ data: [{ id: "8" }, { id: "9" }], pagination: {} });
		const page = await searchChannelItems("foo")();
		expect(client.getUsersById).toHaveBeenCalledWith(["8", "9"]);
		expect(page.items.map((item) => item.user.id)).toEqual(["8", "9"]);
		expect(page.cursor).toBeNull();
	});
});

describe("team loaders", () => {
	const ids = Array.from({ length: 250 }, (_, i) => String(i));

	it("reads the member ids defensively", () => {
		expect(memberIds({ users: [{ user_id: "1" }, null, { user_id: 2 }, {}] } as never)).toEqual(["1"]);
		expect(memberIds({} as never)).toEqual([]);
	});

	it("skips offline members until a page of live streams is filled", async () => {
		client.getStreamsByUserId.mockImplementation(async (chunk: string[]) => (chunk[0] === "100" ? [stream("150")] : []));
		const first = await teamLive(ids, 1)();
		expect(client.getStreamsByUserId).toHaveBeenCalledTimes(2);
		expect(first.items.map((item) => item.stream.user_id)).toEqual(["150"]);
		expect(first.cursor).toBe("200");

		const last = await teamLive(ids, 1)(first.cursor!);
		expect(client.getStreamsByUserId).toHaveBeenLastCalledWith(ids.slice(200));
		expect(last).toEqual({ items: [], cursor: null });
	});

	it("pages the members by offset", async () => {
		const first = await teamMembers(ids, 100)();
		expect(first.items).toHaveLength(100);
		expect(first.cursor).toBe("100");
		const last = await teamMembers(ids, 100)("200");
		expect(last.items.map((item) => item.user.id)).toEqual(ids.slice(200));
		expect(last.cursor).toBeNull();
	});
});
