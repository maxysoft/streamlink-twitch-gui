import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StreamExit, StreamOutput } from "../commands";

const commands = vi.hoisted(() => ({
	launchStream: vi.fn<(id: number, request: unknown) => Promise<void>>(),
	killStream: vi.fn<(id: number) => Promise<void>>(),
	onStreamOutput: vi.fn(),
	onStreamExit: vi.fn(),
	errorText: (e: unknown) => String(e),
}));
vi.mock("../commands", () => commands);

let emitOutput: (payload: StreamOutput) => void;
let emitExit: (payload: StreamExit) => void;
let streaming: typeof import("./index.svelte");

const exit = (id: number, error: StreamExit["error"] = null): StreamExit => ({ id, code: 0, signal: null, error });
const deferred = () => {
	let resolve!: () => void;
	const promise = new Promise<void>((r) => (resolve = r));
	return { promise, resolve };
};

beforeEach(async () => {
	vi.resetModules();
	for (const mock of [commands.launchStream, commands.killStream]) mock.mockReset().mockResolvedValue();
	commands.onStreamOutput.mockReset().mockImplementation(async (cb) => void (emitOutput = cb));
	commands.onStreamExit.mockReset().mockImplementation(async (cb) => void (emitExit = cb));
	streaming = await import("./index.svelte");
});

describe("streaming sessions", () => {
	it("listens before it launches, once", async () => {
		commands.launchStream.mockImplementation(async () => {
			expect(commands.onStreamExit).toHaveBeenCalledTimes(1);
			expect(commands.onStreamOutput).toHaveBeenCalledTimes(1);
		});
		const first = await streaming.launch({ channel: "one" });
		const second = await streaming.launch({ channel: "two" });
		expect(commands.onStreamExit).toHaveBeenCalledTimes(1);
		expect(first.status).toBe("running");
		expect(second.id).toBe(first.id + 1);
		expect(streaming.streams.map((s) => s.request.channel)).toEqual(["one", "two"]);
	});

	it("keeps a stream ended when its exit arrives before the launch resolves", async () => {
		const launching = deferred();
		commands.launchStream.mockReturnValue(launching.promise);
		const pending = streaming.launch({ channel: "one" });
		await vi.waitFor(() => expect(commands.launchStream).toHaveBeenCalled());
		const [id] = commands.launchStream.mock.calls[0];
		expect(streaming.streams[0].status).toBe("launching");

		emitExit(exit(id, { kind: "noStreamsFound", message: "offline" }));
		launching.resolve();
		const session = await pending;

		expect(session.status).toBe("ended");
		expect(session.error).toEqual({ kind: "noStreamsFound", message: "offline" });
		expect(session.exit?.id).toBe(id);
	});

	it("ends a stream whose launch is rejected", async () => {
		commands.launchStream.mockRejectedValue("no player");
		const session = await streaming.launch({ channel: "one" });
		expect(session).toMatchObject({ status: "ended", exit: null, error: { kind: "launch", message: "no player" } });
	});

	it("caps the output lines and records the player start", async () => {
		const session = await streaming.launch({ channel: "one" });
		for (let i = 0; i < streaming.MAX_LINES + 20; i++) {
			emitOutput({ id: session.id, stream: "stdout", line: `line ${i}`, started: i === 3 });
		}
		emitOutput({ id: session.id + 99, stream: "stderr", line: "other", started: false });
		expect(session.output).toHaveLength(streaming.MAX_LINES);
		expect(session.output[0].line).toBe("line 20");
		expect(session.playerStarted).toBe(true);
	});

	it("changes the quality only after that stream has exited", async () => {
		const other = await streaming.launch({ channel: "other" });
		const session = await streaming.launch({ channel: "one", quality: "source", title: "t" });
		commands.launchStream.mockClear();

		const changing = streaming.changeQuality(session.id, "low");
		await vi.waitFor(() => expect(commands.killStream).toHaveBeenCalledWith(session.id));
		emitExit(exit(other.id));
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(commands.launchStream).not.toHaveBeenCalled();

		emitExit(exit(session.id));
		const next = await changing;
		expect(commands.launchStream).toHaveBeenCalledTimes(1);
		expect(commands.launchStream.mock.calls[0][1]).toEqual({ channel: "one", quality: "low", title: "t" });
		expect(next?.id).not.toBe(session.id);
		expect(next?.status).toBe("running");
		expect(streaming.streams.map((s) => s.id)).toEqual([other.id, next?.id]);
	});

	it("ignores a second quality change while the first is in progress", async () => {
		const session = await streaming.launch({ channel: "one" });
		commands.launchStream.mockClear();

		const first = streaming.changeQuality(session.id, "low");
		await vi.waitFor(() => expect(commands.killStream).toHaveBeenCalledTimes(1));
		const second = streaming.changeQuality(session.id, "audio");
		emitExit(exit(session.id));

		expect(await second).toBeNull();
		expect((await first)?.request.quality).toBe("low");
		expect(commands.killStream).toHaveBeenCalledTimes(1);
		expect(commands.launchStream).toHaveBeenCalledTimes(1);
		expect(streaming.streams).toHaveLength(1);
	});

	it("relaunches an ended stream without a kill and reports a failed kill", async () => {
		const ended = await streaming.launch({ channel: "one" });
		emitExit(exit(ended.id));
		const next = await streaming.changeQuality(ended.id, "audio");
		expect(commands.killStream).not.toHaveBeenCalled();
		expect(next?.request.quality).toBe("audio");

		commands.killStream.mockRejectedValue("kill failed");
		await expect(streaming.changeQuality(next!.id, "low")).rejects.toBe("kill failed");
		expect(await streaming.changeQuality(12345, "low")).toBeNull();
	});
});

describe("one process per channel, kills and hooks", () => {
	it("returns the running session of a channel instead of a second process, and replaces an ended one", async () => {
		const first = await streaming.launch({ channel: "one" });
		const again = await streaming.launch({ channel: "one", quality: "low" });
		expect(again.id).toBe(first.id);
		expect(commands.launchStream).toHaveBeenCalledTimes(1);

		emitExit(exit(first.id));
		const next = await streaming.launch({ channel: "one" });
		expect(next.id).not.toBe(first.id);
		expect(streaming.streams.map((s) => s.id)).toEqual([next.id]);
	});

	it("gives up a quality change when the exit never arrives", async () => {
		vi.useFakeTimers();
		try {
			const session = await streaming.launch({ channel: "one" });
			const change = streaming.changeQuality(session.id, "low");
			await vi.advanceTimersByTimeAsync(streaming.EXIT_TIMEOUT);
			expect(await change).toBeNull();
			expect(commands.launchStream).toHaveBeenCalledTimes(1);
			expect(streaming.streams.map((s) => s.id)).toEqual([session.id]);
		} finally {
			vi.useRealTimers();
		}
	});

	it("does not relaunch a stream the user killed during the change", async () => {
		const ended = vi.fn();
		streaming.hooks.ended = ended;
		const session = await streaming.launch({ channel: "one" });
		const change = streaming.changeQuality(session.id, "low");
		await vi.waitFor(() => expect(commands.killStream).toHaveBeenCalledTimes(1));
		await streaming.kill(session.id);
		emitExit(exit(session.id, { kind: "exitSignal", message: "killed" }));
		expect(await change).toBeNull();
		expect(commands.launchStream).toHaveBeenCalledTimes(1);
		expect(session.error).toBeNull();
		expect(ended).toHaveBeenCalledTimes(1);
	});

	it("ends a stream killed during its launch without an error", async () => {
		const launching = deferred();
		commands.launchStream.mockReturnValueOnce(launching.promise);
		const pending = streaming.launch({ channel: "one" });
		await vi.waitFor(() => expect(commands.launchStream).toHaveBeenCalled());
		const [id] = commands.launchStream.mock.calls[0];
		await streaming.kill(id);
		emitExit(exit(id, { kind: "exitSignal", message: "killed" }));
		launching.resolve();
		const session = await pending;
		expect(session).toMatchObject({ status: "ended", error: null });

		const other = await streaming.launch({ channel: "two" });
		emitExit(exit(other.id, { kind: "exitCode", message: "crashed" }));
		expect(other.error).toEqual({ kind: "exitCode", message: "crashed" });
	});

	it("keeps a failed kill from hiding a later error", async () => {
		const session = await streaming.launch({ channel: "one" });
		commands.killStream.mockRejectedValueOnce("kill failed");
		await expect(streaming.kill(session.id)).rejects.toBe("kill failed");
		emitExit(exit(session.id, { kind: "timeout", message: "t" }));
		expect(session.error).toEqual({ kind: "timeout", message: "t" });
	});

	it("reports the player start once and skips the end of a quality change", async () => {
		const started = vi.fn();
		const ended = vi.fn();
		Object.assign(streaming.hooks, { started, ended });
		const session = await streaming.launch({ channel: "one" });
		emitOutput({ id: session.id, stream: "stdout", line: "a", started: true });
		emitOutput({ id: session.id, stream: "stdout", line: "b", started: true });
		expect(started).toHaveBeenCalledTimes(1);

		const change = streaming.changeQuality(session.id, "low");
		await vi.waitFor(() => expect(commands.killStream).toHaveBeenCalledTimes(1));
		emitExit(exit(session.id, { kind: "exitSignal", message: "killed" }));
		const next = await change;
		expect(ended).not.toHaveBeenCalled();
		expect(next?.request).toEqual({ channel: "one", quality: "low" });

		emitExit(exit(next!.id));
		expect(ended).toHaveBeenCalledTimes(1);
		expect(ended.mock.calls[0][0].id).toBe(next!.id);
	});

	it("keeps the channel with its error when the relaunch of a quality change fails", async () => {
		const session = await streaming.launch({ channel: "one" });
		commands.launchStream.mockRejectedValueOnce("no player");
		const change = streaming.changeQuality(session.id, "low");
		await vi.waitFor(() => expect(commands.killStream).toHaveBeenCalledTimes(1));
		emitExit(exit(session.id));
		const next = await change;
		expect(next).toMatchObject({ status: "ended", error: { kind: "launch", message: "no player" } });
		expect(streaming.streams.map((s) => s.request)).toEqual([{ channel: "one", quality: "low" }]);
	});
});
