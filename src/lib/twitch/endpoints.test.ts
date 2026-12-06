import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	fetchAll,
	getChannels,
	getChannelTeams,
	getFollowedChannels,
	getStreams,
	getTeam,
	paginate,
	searchCategories,
	setToken,
	setUnauthorizedHandler,
} from "./client";

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const url = (index: number) => new URL(fetchMock.mock.calls[index][0] as string);

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
	setToken("usertoken");
	setUnauthorizedHandler(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe("Helix endpoints", () => {
	it("sends the stream filters as repeated parameters and leaves unset ones out", async () => {
		fetchMock.mockImplementation(async () => json({ data: [], pagination: {} }));
		await getStreams({ game_id: "33", language: ["en", "de"], first: 36, after: "abc" });
		expect(url(0).pathname).toBe("/helix/streams");
		expect(url(0).searchParams.getAll("language")).toEqual(["en", "de"]);
		expect(Object.fromEntries(url(0).searchParams)).toMatchObject({ game_id: "33", first: "36", after: "abc" });

		await getStreams({ first: 36 });
		expect([...url(1).searchParams.keys()]).toEqual(["first"]);
	});

	it("asks for channels in batches of 100 broadcaster ids", async () => {
		fetchMock.mockImplementation(async () => json({ data: [] }));
		await getChannels(Array.from({ length: 150 }, (_, i) => String(i)));
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(url(0).pathname).toBe("/helix/channels");
		expect(url(0).searchParams.getAll("broadcaster_id")).toHaveLength(100);
		expect(url(1).searchParams.getAll("broadcaster_id")).toHaveLength(50);
	});

	it("returns the total of the followed channels and the first team", async () => {
		fetchMock.mockResolvedValueOnce(json({ data: [{ broadcaster_id: "1" }], total: 7, pagination: { cursor: "c" } }));
		const page = await getFollowedChannels("42", { first: 24 });
		expect(page.total).toBe(7);
		expect(Object.fromEntries(url(0).searchParams)).toEqual({ user_id: "42", first: "24" });

		fetchMock.mockResolvedValueOnce(json({ data: [{ id: "9" }] }));
		expect(await getTeam("9")).toEqual({ id: "9" });
		fetchMock.mockResolvedValueOnce(json({ data: [] }));
		expect(await getTeam("10")).toBeUndefined();

		fetchMock.mockResolvedValueOnce(json({ data: [] }));
		await searchCategories("a b", { first: 12 });
		expect(url(3).pathname).toBe("/helix/search/categories");
		expect(url(3).searchParams.get("query")).toBe("a b");
	});

	it("treats a null team list as no teams, and keeps real failures", async () => {
		fetchMock.mockResolvedValueOnce(json({ data: null }));
		expect(await getChannelTeams("1")).toEqual([]);
		fetchMock.mockResolvedValueOnce(json({ message: "boom" }, 500));
		await expect(getChannelTeams("1")).rejects.toMatchObject({ status: 500 });
	});

	it("stops paginating at the page cap and drops repeated items", async () => {
		let page = 0;
		fetchMock.mockImplementation(async () => {
			page++;
			return json({ data: [{ id: String(page) }, { id: "same" }], pagination: { cursor: `c${page}` } });
		});
		const pages = [];
		for await (const data of paginate("streams", {}, 3)) pages.push(data);
		expect(pages).toHaveLength(3);
		expect(fetchMock).toHaveBeenCalledTimes(3);

		page = 0;
		const all = await fetchAll<{ id: string }>("streams", {}, (item) => item.id, 4);
		expect(all.map((item) => item.id)).toEqual(["1", "same", "2", "3", "4"]);
	});
});
