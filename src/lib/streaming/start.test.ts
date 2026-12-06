import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TwitchStream } from "../twitch/client";
import type { StreamSession } from "./index.svelte";

const mocks = vi.hoisted(() => ({
	streams: [] as StreamSession[],
	launch: vi.fn<(request: unknown) => Promise<unknown>>(),
	changeQuality: vi.fn<(id: number, quality: string) => Promise<unknown>>(),
}));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: vi.fn() }));
vi.mock("../commands", () => ({ errorText: (e: unknown) => String(e), showWindow: vi.fn() }));
vi.mock("../content/channel", () => ({ openChat: vi.fn() }));
vi.mock("../modal/index.svelte", () => ({ openModal: () => 1, closeModal: vi.fn() }));
vi.mock("../settings/index.svelte", () => ({ channelSettings: {}, settings: { streams: {}, gui: {} } }));
vi.mock("../twitch/client", () => ({ getChannels: async () => [] }));
vi.mock("./StreamingModal.svelte", () => ({ default: {} }));
vi.mock("./request", () => ({
	buildRequest: (stream: TwitchStream, _own: unknown, _name: unknown, quality: unknown) => ({ channel: stream.user_login, quality }),
	opensChat: () => false,
}));
vi.mock("./index.svelte", () => ({
	streams: mocks.streams,
	hooks: {},
	launch: mocks.launch,
	changeQuality: mocks.changeQuality,
	dismiss: vi.fn(),
	kill: vi.fn(),
}));

const stream = { user_id: "1", user_login: "one" } as TwitchStream;
const session = (status: StreamSession["status"]): StreamSession => ({
	id: 1,
	request: { channel: "one", quality: "source" },
	status,
	playerStarted: false,
	output: [],
	exit: null,
	error: null,
});

let start: typeof import("./start");

beforeEach(async () => {
	vi.resetModules();
	mocks.streams.length = 0;
	mocks.launch.mockReset().mockResolvedValue(null);
	mocks.changeQuality.mockReset().mockResolvedValue(null);
	start = await import("./start");
});

describe("stream start", () => {
	it("hides the window on launch only when the tray is shown", () => {
		expect(start.launchAction({ minimize: 0, integration: 3 })).toBeNull();
		expect(start.launchAction({ minimize: 1, integration: 2 })).toBe("minimize");
		expect(start.launchAction({ minimize: 2, integration: 2 })).toBe("hide");
		expect(start.launchAction({ minimize: 2, integration: 3 })).toBe("hide");
		expect(start.launchAction({ minimize: 2, integration: 1 })).toBe("minimize");
	});

	it("relaunches an ended stream with the chosen quality", async () => {
		mocks.streams.push(session("ended"));
		await start.startStream(stream, "low");
		expect(mocks.launch).toHaveBeenCalledWith({ channel: "one", quality: "low" });
		expect(mocks.changeQuality).not.toHaveBeenCalled();
	});

	it("ignores a quality change while another one runs", async () => {
		mocks.streams.push(session("running"));
		let finish!: (value: null) => void;
		mocks.changeQuality.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
		const first = start.setQuality("one", "low");
		await start.setQuality("one", "high");
		expect(mocks.changeQuality).toHaveBeenCalledTimes(1);
		expect(start.isStarting("one")).toBe(true);
		finish(null);
		await first;
		expect(start.isStarting("one")).toBe(false);
	});
});
