import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectPages, createPoller, INTERVAL_ERROR, INTERVAL_RETRY, INTERVAL_SUCCESS, MAX_RETRIES } from "./polling";

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

function setup() {
	const query = vi.fn(async (): Promise<string> => "streams");
	const onResult = vi.fn((_result: string, _firstRun: boolean): unknown => undefined);
	const onError = vi.fn((_error: boolean) => {});
	return { query, onResult, onError, poller: createPoller({ query, onResult, onError }) };
}
const settle = () => vi.advanceTimersByTimeAsync(0);

describe("poller", () => {
	it("polls at once, then every minute, and only the first result is a first run", async () => {
		const { query, onResult, poller } = setup();
		poller.start();
		await settle();
		expect(onResult.mock.calls).toEqual([["streams", true]]);
		await vi.advanceTimersByTimeAsync(INTERVAL_SUCCESS - 1);
		expect(query).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(onResult.mock.calls).toEqual([
			["streams", true],
			["streams", false],
		]);
	});

	it("retries quickly, reports the error after the retries, slows down, and keeps the first run", async () => {
		const { query, onResult, onError, poller } = setup();
		query.mockRejectedValue(new Error("offline"));
		poller.start();
		await settle();
		onError.mockClear();
		for (let i = 0; i < MAX_RETRIES; i++) {
			expect(query).toHaveBeenCalledTimes(i + 1);
			expect(onError).not.toHaveBeenCalled();
			await vi.advanceTimersByTimeAsync(INTERVAL_RETRY);
		}
		expect(query).toHaveBeenCalledTimes(MAX_RETRIES + 1);
		expect(onError.mock.calls).toEqual([[true]]);

		await vi.advanceTimersByTimeAsync(INTERVAL_ERROR - 1);
		expect(query).toHaveBeenCalledTimes(MAX_RETRIES + 1);
		query.mockResolvedValue("streams");
		await vi.advanceTimersByTimeAsync(1);
		expect(onResult.mock.calls).toEqual([["streams", true]]);
		expect(onError).toHaveBeenLastCalledWith(false);

		query.mockRejectedValue(new Error("offline"));
		await vi.advanceTimersByTimeAsync(INTERVAL_SUCCESS);
		onError.mockClear();
		await vi.advanceTimersByTimeAsync(INTERVAL_RETRY * MAX_RETRIES - 1);
		expect(onError).not.toHaveBeenCalled();
	});

	it("keeps polling when the result handler throws", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		const { query, onResult, poller } = setup();
		onResult.mockRejectedValueOnce(new Error("broken"));
		poller.start();
		await vi.advanceTimersByTimeAsync(INTERVAL_SUCCESS);
		expect(query).toHaveBeenCalledTimes(2);
		expect(onResult).toHaveBeenLastCalledWith("streams", false);
	});

	it("stops, drops the answer of a running query, and starts again with a first run", async () => {
		const { query, onResult, onError, poller } = setup();
		let answer = (_value: string) => {};
		query.mockImplementationOnce(() => new Promise<string>((resolve) => (answer = resolve)));
		poller.start();
		poller.stop();
		expect(onError).toHaveBeenLastCalledWith(false);
		answer("late");
		await vi.advanceTimersByTimeAsync(INTERVAL_ERROR);
		expect(onResult).not.toHaveBeenCalled();
		expect(query).toHaveBeenCalledTimes(1);

		poller.start();
		await settle();
		poller.stop();
		await vi.advanceTimersByTimeAsync(INTERVAL_ERROR);
		expect(onResult.mock.calls).toEqual([["streams", true]]);
		expect(query).toHaveBeenCalledTimes(2);
	});

	it("changes its generation on every start and stop, not between polls", async () => {
		const { poller } = setup();
		poller.start();
		const first = poller.generation();
		await vi.advanceTimersByTimeAsync(INTERVAL_SUCCESS);
		expect(poller.generation()).toBe(first);
		poller.stop();
		const stopped = poller.generation();
		expect(stopped).not.toBe(first);
		poller.start();
		expect(poller.generation()).not.toBe(stopped);
	});
});

describe("collectPages", () => {
	async function* pages(...list: { id: string }[][]) {
		yield* list;
	}

	it("removes duplicates across pages", async () => {
		expect(await collectPages(pages([{ id: "1" }, { id: "2" }], [{ id: "2" }, { id: "3" }]), 5)).toEqual([
			{ id: "1" },
			{ id: "2" },
			{ id: "3" },
		]);
	});

	it("stops after the page limit", async () => {
		expect(await collectPages(pages([{ id: "1" }], [{ id: "2" }], [{ id: "3" }]), 2)).toEqual([{ id: "1" }, { id: "2" }]);
	});
});
