import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Cli } from "./commands";

const mocks = vi.hoisted(() => ({
	goto: vi.fn(async (_path: string) => {}),
	launch: vi.fn(async (_request: unknown) => ({})),
	getStreamsByLogin: vi.fn(),
	initAuth: vi.fn(async () => {}),
	restoreSession: vi.fn(async () => {}),
	commands: {
		getCliArgs: vi.fn(),
		onCliArgs: vi.fn(),
		settingsLoad: vi.fn(),
		settingsSave: vi.fn(async () => {}),
		importLegacyData: vi.fn(async () => null),
		setGuiIntegration: vi.fn(async () => {}),
		errorText: (e: unknown) => String(e),
	},
}));
vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("./commands", () => mocks.commands);
vi.mock("./streaming/index.svelte", () => ({ launch: mocks.launch }));
vi.mock("./twitch/client", () => ({ getStreamsByLogin: mocks.getStreamsByLogin }));
vi.mock("./auth/index.svelte", () => ({ initAuth: mocks.initAuth, restoreSession: mocks.restoreSession }));

const { commands } = mocks;
const cli = (args: Partial<Cli> = {}): Cli => ({
	tray: false,
	min: false,
	max: false,
	resetWindow: false,
	loglevel: null,
	theme: null,
	launch: null,
	goto: null,
	...args,
});
const stream = { user_login: "channel", user_name: "Channel", title: "t", game_name: "g", started_at: "s", viewer_count: 5 };
const file = (advanced: boolean, externalcommands: boolean) => ({ version: 1, settings: { advanced, gui: { externalcommands } } });

let startup: typeof import("./startup");
let state: typeof import("./settings/index.svelte");
let secondLaunch: (cli: Cli) => void;

beforeEach(async () => {
	vi.resetModules();
	vi.clearAllMocks();
	vi.spyOn(console, "warn").mockImplementation(() => {});
	commands.getCliArgs.mockResolvedValue(cli());
	commands.onCliArgs.mockImplementation(async (cb) => void (secondLaunch = cb));
	commands.settingsLoad.mockResolvedValue(file(true, true));
	commands.setGuiIntegration.mockResolvedValue(undefined);
	mocks.restoreSession.mockResolvedValue(undefined);
	mocks.getStreamsByLogin.mockResolvedValue([stream]);
	startup = await import("./startup");
	state = await import("./settings/index.svelte");
});

describe("startup", () => {
	it("listens for second launches before it reads the arguments, and applies the settings", async () => {
		commands.getCliArgs.mockImplementation(async () => {
			expect(commands.onCliArgs).toHaveBeenCalled();
			return cli();
		});
		commands.settingsLoad.mockResolvedValue({ settings: { gui: { integration: 2, closetotray: true } } });
		expect(state.runtime.ready).toBe(false);
		await startup.startup();
		await startup.startup();
		expect(commands.getCliArgs).toHaveBeenCalledTimes(1);
		expect(state.runtime.ready).toBe(true);
		expect(commands.setGuiIntegration).toHaveBeenCalledWith("tray", true, false);
		expect(commands.settingsSave).not.toHaveBeenCalled();
		expect(mocks.restoreSession).toHaveBeenCalledWith(false);
	});

	it("saves a fresh start, but not one whose 2.x import failed, so the next start retries it", async () => {
		commands.settingsLoad.mockResolvedValue(null);
		commands.importLegacyData.mockRejectedValueOnce("cannot read the profile");
		expect(startup.loadResult).toBeNull();
		await startup.startup();
		expect(startup.loadResult).toBe("importFailed");
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(commands.importLegacyData).toHaveBeenCalledTimes(1);
		expect(commands.settingsSave).not.toHaveBeenCalled();

		vi.resetModules();
		startup = await import("./startup");
		await startup.startup();
		expect(startup.loadResult).toBe("fresh");
		await vi.waitFor(() => expect(commands.settingsSave).toHaveBeenCalledTimes(1));
	});

	it("applies the first launch arguments without the external commands setting", async () => {
		commands.settingsLoad.mockResolvedValue(file(false, false));
		commands.getCliArgs.mockResolvedValue(cli({ theme: "dark", goto: "settings.gui", launch: "Channel" }));
		await startup.startup();
		expect(state.runtime.themeOverride).toBe("dark");
		expect(mocks.goto).toHaveBeenCalledWith("/settings/gui");
		await vi.waitFor(() => expect(mocks.launch).toHaveBeenCalledTimes(1));
		expect(mocks.getStreamsByLogin).toHaveBeenCalledWith(["channel"]);
		expect(mocks.launch).toHaveBeenCalledWith({
			channel: "channel",
			name: "Channel",
			title: "t",
			game: "g",
			startedAt: "s",
			viewers: "5",
		});
	});

	it("ignores second launch arguments unless advanced and external commands are both on", async () => {
		const args = cli({ theme: "dark", goto: "/about", launch: "channel" });
		for (const [advanced, external] of [
			[false, false],
			[true, false],
			[false, true],
		]) {
			state.settings.advanced = advanced;
			state.settings.gui.externalcommands = external;
			await startup.handleCli(args, true);
		}
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(state.runtime.themeOverride).toBeNull();
		expect(mocks.goto).not.toHaveBeenCalled();
		expect(mocks.getStreamsByLogin).not.toHaveBeenCalled();

		state.settings.advanced = true;
		await startup.handleCli(args, true);
		expect(state.runtime.themeOverride).toBe("dark");
		expect(mocks.goto).toHaveBeenCalledWith("/about");
		await vi.waitFor(() => expect(mocks.launch).toHaveBeenCalledTimes(1));
	});

	it("queues a second launch that arrives during startup and handles later ones", async () => {
		commands.getCliArgs.mockImplementation(async () => {
			secondLaunch(cli({ goto: "/about" }));
			return cli();
		});
		await startup.startup();
		expect(mocks.goto.mock.calls).toEqual([["/about"]]);
		secondLaunch(cli({ goto: "/streams" }));
		await vi.waitFor(() => expect(mocks.goto).toHaveBeenLastCalledWith("/streams"));
	});

	it("navigates only to known routes and launches only valid, live channels", async () => {
		await startup.startup();
		await startup.handleCli(cli({ goto: "https://evil.example/" }), false);
		await startup.handleCli(cli({ goto: "/channel/../about" }), false);
		expect(mocks.goto).not.toHaveBeenCalled();

		for (const name of ["a/../b", "x".repeat(26), "foo&user_login=bar", "näme"]) {
			await startup.handleCli(cli({ launch: name }), false);
		}
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(mocks.getStreamsByLogin).not.toHaveBeenCalled();

		mocks.getStreamsByLogin.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("offline"));
		await startup.handleCli(cli({ launch: "offline" }), false);
		await startup.handleCli(cli({ launch: "failing" }), false);
		await vi.waitFor(() => expect(mocks.getStreamsByLogin).toHaveBeenCalledTimes(2));
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(mocks.launch).not.toHaveBeenCalled();
	});

	it("never rejects and still becomes ready", async () => {
		commands.onCliArgs.mockRejectedValue("no events");
		commands.getCliArgs.mockRejectedValue("no ipc");
		commands.settingsLoad.mockRejectedValue("corrupt");
		commands.setGuiIntegration.mockRejectedValue("no tray");
		mocks.restoreSession.mockRejectedValue("no keyring");
		await expect(startup.startup()).resolves.toBeUndefined();
		expect(state.runtime.ready).toBe(true);
		expect(commands.importLegacyData).not.toHaveBeenCalled();
	});
});
