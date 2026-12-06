import { beforeEach, describe, expect, it, vi } from "vitest";

const commands = vi.hoisted(() => ({
	getLaunchSettings: vi.fn(),
	setLaunchSettings: vi.fn(),
	setRiskyLaunchSetting: vi.fn(),
	launchSetupCheck: vi.fn(),
	settingsLoad: vi.fn(),
	settingsSave: vi.fn(),
	importLegacyData: vi.fn(),
	setGuiIntegration: vi.fn(),
	errorText: (e: unknown) => String(e),
}));
vi.mock("../commands", () => commands);

const stored = (advanced: boolean) => ({
	streaming: { advanced, quality: "source", providers: {}, qualities: {}, players: {} },
	chat: { providers: {} },
});

let state: typeof import("./index.svelte");
let launchState: typeof import("./launch.svelte");

beforeEach(async () => {
	vi.resetModules();
	commands.getLaunchSettings.mockReset().mockImplementation(async () => stored(false));
	commands.setLaunchSettings.mockReset().mockImplementation(async (settings) => settings);
	state = await import("./index.svelte");
	launchState = await import("./launch.svelte");
});

describe("launch settings state", () => {
	it("saves nothing when the loaded advanced flag differs", async () => {
		state.settings.advanced = true;
		await launchState.loadLaunch();
		expect(launchState.launch.settings?.streaming.advanced).toBe(false);
		expect(commands.setLaunchSettings).not.toHaveBeenCalled();
	});

	it("reloads without saving again after a failed save", async () => {
		state.settings.advanced = true;
		await launchState.loadLaunch();
		commands.setLaunchSettings.mockRejectedValue("cannot write launch.json");
		const streaming = launchState.launch.settings!.streaming;
		await launchState.updateLaunch(streaming, "quality", "high");
		await vi.waitFor(() => expect(launchState.launch.error).toBe("cannot write launch.json"));
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(commands.setLaunchSettings).toHaveBeenCalledTimes(1);
		expect(commands.getLaunchSettings).toHaveBeenCalledTimes(2);
	});

	it("pushes the advanced flag from the toggle", async () => {
		await launchState.setAdvanced(true);
		expect(state.settings.advanced).toBe(true);
		expect(commands.setLaunchSettings).toHaveBeenCalledTimes(1);
		expect(commands.setLaunchSettings.mock.calls[0][0].streaming.advanced).toBe(true);
	});

	it("keeps the advanced flag out of launch.json while the settings failed to load", async () => {
		state.runtime.settingsError = "cannot read settings.json";
		await launchState.setAdvanced(false);
		expect(commands.getLaunchSettings).not.toHaveBeenCalled();
		expect(commands.setLaunchSettings).not.toHaveBeenCalled();
	});
});
