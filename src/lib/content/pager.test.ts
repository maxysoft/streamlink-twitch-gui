import { describe, expect, it, vi } from "vitest";
import { createList, fetchMore, MAX_AUTO_FETCHES, type Fetched } from "./pager";

type Item = { id: string };
const key = (item: Item) => item.id;
const page = (ids: string[], cursor?: string | null): Fetched<Item> => ({ items: ids.map((id) => ({ id })), cursor });
const ids = (items: Item[]) => items.map(key);

describe("content list paging", () => {
	it("starts from the first page without duplicates", () => {
		const list = createList(page(["a", "b", "a"], "c1"), key);
		expect(ids(list.items)).toEqual(["a", "b"]);
		expect(list).toMatchObject({ cursor: "c1", fetching: false, error: false, pages: 1 });
		expect(createList(page(["a"]), key).cursor).toBeNull();
		expect(createList(page([], "c1"), key).cursor).toBeNull();
	});

	it("appends the next page by cursor and drops items it already has", async () => {
		const list = createList(page(["a", "b"], "c1"), key);
		const more = vi.fn(async () => page(["b", "c", "c", "d"], "c2"));
		await fetchMore(list, more, key, false);
		expect(more).toHaveBeenCalledWith("c1");
		expect(ids(list.items)).toEqual(["a", "b", "c", "d"]);
		expect(list).toMatchObject({ cursor: "c2", pages: 2, fetching: false });
	});

	it("stops at the last page and on an empty page", async () => {
		const list = createList(page(["a"], "c1"), key);
		await fetchMore(list, async () => page(["b"], null), key, false);
		expect(list.cursor).toBeNull();
		const more = vi.fn(async () => page(["x"], "c9"));
		await fetchMore(list, more, key, true);
		expect(more).not.toHaveBeenCalled();

		const empty = createList(page(["a"], "c1"), key);
		await fetchMore(empty, async () => page([], "c2"), key, false);
		expect(empty.cursor).toBeNull();
	});

	it("does not fetch twice at once", async () => {
		const list = createList(page(["a"], "c1"), key);
		let resolve!: (value: Fetched<Item>) => void;
		const more = vi.fn(() => new Promise<Fetched<Item>>((r) => (resolve = r)));
		const first = fetchMore(list, more, key, false);
		expect(list.fetching).toBe(true);
		await fetchMore(list, more, key, true);
		expect(more).toHaveBeenCalledTimes(1);
		resolve(page(["b"], "c2"));
		await first;
		expect(ids(list.items)).toEqual(["a", "b"]);
	});

	it("keeps the cursor after an error; only the button retries", async () => {
		const list = createList(page(["a"], "c1"), key);
		const more = vi.fn(async (): Promise<Fetched<Item>> => {
			throw new Error("offline");
		});
		await fetchMore(list, more, key, false);
		expect(list).toMatchObject({ error: true, fetching: false, cursor: "c1", pages: 1 });
		await fetchMore(list, more, key, false);
		expect(more).toHaveBeenCalledTimes(1);
		more.mockImplementation(async () => page(["b"], "c2"));
		await fetchMore(list, more, key, true);
		expect(list).toMatchObject({ error: false, cursor: "c2" });
	});

	it("needs the button after the automatic fetches are used up", async () => {
		const list = createList(page(["0"], "c"), key);
		let next = 1;
		const more = vi.fn(async () => page([String(next++)], "c"));
		for (let i = 0; i < MAX_AUTO_FETCHES + 3; i++) await fetchMore(list, more, key, false);
		expect(more).toHaveBeenCalledTimes(MAX_AUTO_FETCHES);
		await fetchMore(list, more, key, true);
		expect(more).toHaveBeenCalledTimes(MAX_AUTO_FETCHES + 1);
	});

	it("lands a late page in the list it was fetched for, not in the one after a refresh", async () => {
		const old = createList(page(["a"], "c1"), key);
		let resolve!: (value: Fetched<Item>) => void;
		const pending = fetchMore(old, () => new Promise<Fetched<Item>>((r) => (resolve = r)), key, false);
		const fresh = createList(page(["x"], "c1"), key);
		resolve(page(["b"], "c2"));
		await pending;
		expect(ids(fresh.items)).toEqual(["x"]);
		expect(fresh.cursor).toBe("c1");
	});
});
