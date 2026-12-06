import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaults } from "./schema";

const commands = vi.hoisted(() => ({
	settingsLoad: vi.fn(),
	settingsSave: vi.fn(),
	importLegacyData: vi.fn(),
	setGuiIntegration: vi.fn(),
	errorText: (e: unknown) => String(e),
}));
vi.mock("../commands", () => commands);

const ORIGIN = "chrome-extension://abc";
const legacy = (records: unknown) => ({
	profile: "/profile",
	entries: [
		{ origin: ORIGIN, key: "settings", value: JSON.stringify({ settings: { records } }) },
		{ origin: ORIGIN, key: "auth", value: JSON.stringify({ auth: { records: { "1": { access_token: "oldtoken" } } } }) },
		{ origin: ORIGIN, key: "versioncheck", value: JSON.stringify({ versioncheck: { records: { "1": { version: "2.7.3" } } } }) },
	],
});

let state: typeof import("./index.svelte");

beforeEach(async () => {
	vi.resetModules();
	vi.spyOn(console, "warn").mockImplementation(() => {});
	commands.settingsLoad.mockReset().mockResolvedValue(null);
	commands.settingsSave.mockReset().mockResolvedValue(undefined);
	commands.importLegacyData.mockReset().mockResolvedValue(null);
	commands.setGuiIntegration.mockReset().mockResolvedValue(undefined);
	state = await import("./index.svelte");
});

describe("settings", () => {
	it("does not save before the settings are loaded", async () => {
		state.settings.gui.theme = "dark";
		await state.saveSettings();
		expect(commands.settingsSave).not.toHaveBeenCalled();
	});

	it("loads an existing file without touching the legacy data", async () => {
		commands.settingsLoad.mockResolvedValue({
			version: 1,
			importedFrom: "nwjs-2.7.3",
			settings: { advanced: true, gui: { theme: "dark", integration: 99 } },
			auth: { storage: "keyring", token: null },
			channels: { "1": { streams_chat_open: true } },
			search: [{ query: "foo", filter: "all", date: "2024-01-01T00:00:00.000Z" }],
		});
		expect(await state.loadSettings()).toBe("loaded");
		expect(commands.importLegacyData).not.toHaveBeenCalled();
		expect(state.settings).toEqual({ ...defaults(), advanced: true, gui: { ...defaults().gui, theme: "dark" } });
		expect(state.channelSettings["1"].streams_chat_open).toBe(true);
		expect(state.searchHistory).toHaveLength(1);
		expect(state.stored).toEqual({ importedFrom: "nwjs-2.7.3", auth: { storage: "keyring", token: null } });
	});

	it("imports the 2.x data on the first start only and saves the new layout", async () => {
		commands.importLegacyData.mockResolvedValue(legacy({ "1": { advanced: true, gui: { theme: "default" } } }));
		expect(await state.loadSettings()).toBe("imported");
		expect(state.settings.advanced).toBe(true);
		expect(state.stored).toEqual({ importedFrom: "nwjs-2.7.3", auth: { storage: "file", token: "oldtoken" } });

		state.settings.gui.language = "de";
		await state.saveSettings();
		expect(commands.settingsSave).toHaveBeenCalledWith({
			version: 1,
			importedFrom: "nwjs-2.7.3",
			settings: { ...defaults(), advanced: true, gui: { ...defaults().gui, language: "de" } },
			auth: { storage: "file", token: "oldtoken" },
			channels: {},
			search: [],
		});
	});

	it("starts fresh, not flagged as imported, when there is nothing to import or the import fails", async () => {
		for (const [mock, result] of [
			[() => commands.importLegacyData.mockResolvedValue(null), "fresh"],
			[() => commands.importLegacyData.mockResolvedValue(legacy({})), "fresh"],
			[() => commands.importLegacyData.mockRejectedValue("cannot read the profile"), "importFailed"],
		] as const) {
			mock();
			expect(await state.loadSettings()).toBe(result);
			expect(state.settings).toEqual(defaults());
			expect(state.stored).toEqual({ importedFrom: null, auth: { storage: "file", token: null } });
			await state.saveSettings();
			expect(commands.settingsSave).toHaveBeenLastCalledWith({
				version: 1,
				settings: defaults(),
				auth: { storage: "file", token: null },
				channels: {},
				search: [],
			});
		}
	});

	it("uses defaults and never saves when the file cannot be loaded", async () => {
		commands.settingsLoad.mockRejectedValue("cannot read settings.json");
		expect(state.runtime.settingsError).toBeNull();
		expect(await state.loadSettings()).toBe("failed");
		expect(state.runtime.settingsError).toBe("cannot read settings.json");
		expect(commands.importLegacyData).not.toHaveBeenCalled();
		expect(state.settings).toEqual(defaults());
		await state.saveSettings();
		expect(commands.settingsSave).not.toHaveBeenCalled();
	});

	it("uses defaults, skips the import and saves when a corrupt file was replaced by an empty one", async () => {
		commands.settingsLoad.mockResolvedValue({});
		expect(await state.loadSettings()).toBe("loaded");
		expect(commands.importLegacyData).not.toHaveBeenCalled();
		expect(state.settings).toEqual(defaults());
		await state.saveSettings();
		expect(commands.settingsSave).toHaveBeenCalledTimes(1);
	});

	it("applies the GUI integration when it changes and falls back to the taskbar", async () => {
		await state.loadSettings();
		await state.applyGuiIntegration();
		await state.applyGuiIntegration();
		expect(commands.setGuiIntegration.mock.calls).toEqual([["both", false, false]]);

		state.settings.gui.minimizetotray = true;
		await state.saveSettings();
		expect(commands.setGuiIntegration).toHaveBeenLastCalledWith("both", false, true);

		commands.setGuiIntegration.mockRejectedValueOnce("the tray icon is not available");
		state.settings.gui.integration = 2;
		await state.saveSettings();
		await vi.waitFor(() => expect(commands.setGuiIntegration).toHaveBeenLastCalledWith("taskbar", false, false));
	});

	it("saves one at a time and keeps saving after a failed save", async () => {
		await state.loadSettings();
		let running = 0;
		commands.settingsSave.mockImplementation(async () => {
			expect(++running).toBe(1);
			await new Promise((resolve) => setTimeout(resolve, 5));
			running--;
		});
		commands.settingsSave.mockRejectedValueOnce("disk full");
		const first = state.saveSettings();
		const second = state.saveSettings();
		const third = state.saveSettings();
		await expect(first).rejects.toBe("disk full");
		await Promise.all([second, third]);
		expect(commands.settingsSave).toHaveBeenCalledTimes(3);
	});

	it("clears the failed flag when the newest save succeeds", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		await state.loadSettings();
		commands.settingsSave.mockRejectedValueOnce("disk full");
		state.commit();
		await vi.waitFor(() => expect(state.runtime.saveFailed).toBe(true));
		commands.settingsSave.mockRejectedValueOnce("disk full");
		state.commit();
		state.commit();
		await vi.waitFor(() => expect(commands.settingsSave).toHaveBeenCalledTimes(3));
		await vi.waitFor(() => expect(state.runtime.saveFailed).toBe(false));
	});
});
