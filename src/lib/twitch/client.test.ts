import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	getStreamsByLogin,
	getUsersById,
	helix,
	paginate,
	revokeToken,
	setToken,
	setUnauthorizedHandler,
	TwitchError,
	validateToken,
} from "./client";

const CLIENT_ID = "phiay4sq36lfv9zu7cbqwz2ndnesfd8";
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const call = (index: number) => {
	const [url, init] = fetchMock.mock.calls[index];
	return { url: new URL(url as string), init: init! };
};

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
	setToken("usertoken");
	setUnauthorizedHandler(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("helix", () => {
	it("sends the client id, the bearer token and no-cache", async () => {
		fetchMock.mockResolvedValue(json({ data: [{ id: "1" }] }));
		expect(await getUsersById(["1"])).toEqual([{ id: "1" }]);
		const { url, init } = call(0);
		expect(url.href).toBe("https://api.twitch.tv/helix/users?id=1");
		expect(init.headers).toEqual({ "Client-ID": CLIENT_ID, Authorization: "Bearer usertoken" });
		expect(init.cache).toBe("no-cache");
	});

	it("batches ids in requests of at most 100, without duplicates", async () => {
		fetchMock.mockImplementation(async (url) => {
			const ids = new URL(url as string).searchParams.getAll("id");
			return json({ data: ids.map((id) => ({ id })) });
		});
		const ids = Array.from({ length: 250 }, (_, i) => String(i));
		const users = await getUsersById([...ids, "0", "1"]);
		expect(fetchMock.mock.calls.map((_, i) => call(i).url.searchParams.getAll("id").length)).toEqual([100, 100, 50]);
		expect(users.map((user) => user.id)).toEqual(ids);
	});

	it("makes no request for an empty id list", async () => {
		expect(await getUsersById([])).toEqual([]);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("encodes query values", async () => {
		fetchMock.mockResolvedValue(json({ data: [] }));
		await getStreamsByLogin(["a&b=c"]);
		expect(call(0).url.search).toBe("?first=100&user_login=a%26b%3Dc");
	});

	it("times out after 10 seconds", async () => {
		vi.useFakeTimers();
		fetchMock.mockImplementation(
			(_, init) =>
				new Promise((_, reject) => init!.signal!.addEventListener("abort", () => reject(new Error("aborted")))),
		);
		const result = helix("users").catch((e: unknown) => e);
		await vi.advanceTimersByTimeAsync(9999);
		expect(fetchMock.mock.calls[0][1]!.signal!.aborted).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		const error = await result;
		expect(error).toBeInstanceOf(TwitchError);
		expect(error).toMatchObject({ status: 0, message: "request timed out" });
	});

	it("reports the HTTP status and calls the unauthorized handler on 401 only", async () => {
		const unauthorized = vi.fn();
		setUnauthorizedHandler(unauthorized);
		fetchMock.mockResolvedValueOnce(json({ message: "Too Many Requests" }, 429));
		await expect(helix("users")).rejects.toMatchObject({ status: 429, message: "Too Many Requests" });
		expect(unauthorized).not.toHaveBeenCalled();
		fetchMock.mockResolvedValueOnce(json({ message: "Invalid OAuth token" }, 401));
		await expect(helix("users")).rejects.toMatchObject({ status: 401 });
		expect(unauthorized).toHaveBeenCalledTimes(1);
	});

	it("rejects a successful answer without a JSON body", async () => {
		for (const body of [null, "<html>", "null"]) {
			fetchMock.mockResolvedValueOnce(new Response(body, { status: 200 }));
			const error = await helix("users").catch((e: unknown) => e);
			expect(error).toBeInstanceOf(TwitchError);
			expect(error).toMatchObject({ status: 200, message: "invalid response" });
		}
	});

	it("rejects a successful answer whose data is not a list", async () => {
		for (const body of [{}, { data: null }, { data: "text" }, []]) {
			fetchMock.mockResolvedValueOnce(json(body));
			await expect(helix("users")).rejects.toMatchObject({ status: 200, message: "invalid response" });
		}
	});

	it("fails without a request when logged out", async () => {
		setToken(null);
		await expect(helix("users")).rejects.toMatchObject({ status: 401 });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("reports a network error without the cause", async () => {
		fetchMock.mockRejectedValue(new TypeError("Load failed: https://api.twitch.tv/?secret"));
		await expect(helix("users")).rejects.toMatchObject({ status: 0, message: "network error" });
	});

	it("follows the cursor until there is none", async () => {
		fetchMock
			.mockResolvedValueOnce(json({ data: [1, 2], pagination: { cursor: "c1" } }))
			.mockResolvedValueOnce(json({ data: [3], pagination: { cursor: "c2" } }))
			.mockResolvedValueOnce(json({ data: [4], pagination: {} }));
		const pages: number[][] = [];
		for await (const page of paginate<number>("streams", { first: 2 })) pages.push(page);
		expect(pages).toEqual([[1, 2], [3], [4]]);
		expect(fetchMock.mock.calls.map((_, i) => call(i).url.search)).toEqual([
			"?first=2",
			"?first=2&after=c1",
			"?first=2&after=c2",
		]);
	});

	it("stops at an empty page even when it carries a cursor", async () => {
		fetchMock.mockImplementation(async () => json({ data: [], pagination: { cursor: "again" } }));
		const pages: number[][] = [];
		for await (const page of paginate<number>("streams")) {
			pages.push(page);
			if (pages.length > 3) break;
		}
		expect(pages).toEqual([[]]);
	});
});

describe("oauth", () => {
	it("validates with the token in a header", async () => {
		fetchMock.mockResolvedValue(json({ client_id: CLIENT_ID, login: "user", scopes: [], user_id: "1", expires_in: 5 }));
		expect((await validateToken("secret")).user_id).toBe("1");
		const { url, init } = call(0);
		expect(url.href).toBe("https://id.twitch.tv/oauth2/validate");
		expect(init.headers).toEqual({ Authorization: "OAuth secret" });
	});

	it("revokes with a POST form and accepts the empty answer", async () => {
		fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
		await revokeToken("secret");
		const { url, init } = call(0);
		expect(url.href).toBe("https://id.twitch.tv/oauth2/revoke");
		expect(init.method).toBe("POST");
		expect(String(init.body)).toBe(`client_id=${CLIENT_ID}&token=secret`);
	});
});
