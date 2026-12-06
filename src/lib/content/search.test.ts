import { describe, expect, it } from "vitest";
import type { SearchEntry } from "../settings/schema";
import { addSearch, HISTORY_SIZE, MAX_QUERY, parseSearch, searchParams, searchPath, streamFromUrl } from "./search";

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();

describe("search query", () => {
	it("reads a channel name from a Twitch URL", () => {
		expect(streamFromUrl("https://www.twitch.tv/foo")).toBe("foo");
		expect(streamFromUrl("twitch.tv/foo_bar/profile?x=1")).toBe("foo_bar");
		expect(streamFromUrl("https://www.twitch.tv/directory")).toBeNull();
		expect(streamFromUrl("https://example.com/foo")).toBeNull();
		expect(streamFromUrl("https://www.twitch.tv/foo/videos")).toBeNull();
	});

	it("turns the input into a query, or nothing", () => {
		expect(parseSearch("  some game ", "games")).toEqual({ query: "some game", filter: "games" });
		expect(parseSearch("https://twitch.tv/foo", "games")).toEqual({ query: "foo", filter: "channels" });
		expect(parseSearch("   ", "all")).toBeNull();
		expect(parseSearch("x".repeat(MAX_QUERY + 1), "all")).toBeNull();
	});

	it("round-trips the route parameters and rejects unknown filters", () => {
		const path = searchPath("a&b c", "channels");
		expect(path).toBe("/search?filter=channels&query=a%26b%20c");
		expect(searchParams(new URL(path, "http://localhost"))).toEqual({ query: "a&b c", filter: "channels" });
		expect(searchParams(new URL("/search?filter=streams", "http://localhost"))).toEqual({ query: "", filter: "all" });
	});
});

describe("search history", () => {
	it("adds new queries first and moves a repeated one to the top without a copy", () => {
		const history: SearchEntry[] = [];
		addSearch(history, "one", "all", at(1));
		addSearch(history, "two", "all", at(2));
		addSearch(history, "one", "games", at(3));
		addSearch(history, "one", "all", at(4));
		expect(history).toEqual([
			{ query: "one", filter: "all", date: at(4) },
			{ query: "one", filter: "games", date: at(3) },
			{ query: "two", filter: "all", date: at(2) },
		]);
	});

	it("keeps only the newest entries", () => {
		const history: SearchEntry[] = [];
		for (let i = 0; i < HISTORY_SIZE + 5; i++) addSearch(history, `q${i}`, "all", at(i));
		expect(history).toHaveLength(HISTORY_SIZE);
		expect(history[0].query).toBe(`q${HISTORY_SIZE + 4}`);
		expect(history.at(-1)?.query).toBe("q5");
	});
});
