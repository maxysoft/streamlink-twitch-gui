import { describe, expect, it } from "vitest";
import type { TwitchStream } from "../twitch/client";
import { createCache } from "./cache";

const stream = (id: string, started_at = "2026-01-01T00:00:00Z") => ({ id, started_at }) as TwitchStream;
const ids = (streams: TwitchStream[]) => streams.map((item) => item.id);

describe("notification cache", () => {
	it("stays silent on the first run and reports only new streams afterwards", () => {
		const cache = createCache();
		expect(cache.fill([stream("1"), stream("2")], true)).toEqual([]);
		expect(cache.fill([stream("1"), stream("2")], false)).toEqual([]);
		expect(ids(cache.fill([stream("3"), stream("1"), stream("2")], false))).toEqual(["3"]);
		expect(cache.fill([stream("1"), stream("2"), stream("3")], false)).toEqual([]);
	});

	it("reports a stream again when it restarted under the same id", () => {
		const cache = createCache();
		cache.fill([stream("1", "2026-01-01T00:00:00Z")], true);
		expect(cache.fill([stream("1", "2025-12-31T00:00:00Z")], false)).toEqual([]);
		expect(ids(cache.fill([stream("1", "2026-01-01T01:00:00Z")], false))).toEqual(["1"]);
		expect(cache.fill([stream("1", "2026-01-01T01:00:00Z")], false)).toEqual([]);
	});

	it("keeps a stream that is missing from one poll, and forgets it after two", () => {
		const cache = createCache();
		cache.fill([stream("1")], true);
		expect(cache.fill([], false)).toEqual([]);
		expect(cache.fill([stream("1")], false)).toEqual([]);
		cache.fill([], false);
		cache.fill([], false);
		expect(ids(cache.fill([stream("1")], false))).toEqual(["1"]);
	});

	it("forgets everything on clear", () => {
		const cache = createCache();
		cache.fill([stream("1")], true);
		cache.clear();
		expect(ids(cache.fill([stream("1")], false))).toEqual(["1"]);
	});
});
