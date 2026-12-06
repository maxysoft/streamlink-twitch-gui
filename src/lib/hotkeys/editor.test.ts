import { describe, expect, it } from "vitest";
import config from "../../config/hotkeys.json";
import en from "../i18n/locales/en.json";
import { defaults, sanitize } from "../settings/schema";
import { editableHotkeys, findConflicts, recordHotkey, setHotkeyOverride } from "./editor";
import { buildHotkeysMap, type HotkeysUserData } from "./hotkeys";

const keys = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };

describe("hotkey recording", () => {
	it("records the key with its modifiers", () => {
		expect(recordHotkey({ code: "KeyK", ctrlKey: true, shiftKey: true, altKey: false, metaKey: false })).toEqual({
			...keys,
			code: "KeyK",
			ctrlKey: true,
			shiftKey: true,
		});
	});

	it("ignores modifier, lock and focus keys", () => {
		for (const code of ["ShiftLeft", "ControlRight", "AltLeft", "MetaLeft", "CapsLock", "NumLock", "Tab", ""]) {
			expect(recordHotkey({ code, ctrlKey: true })).toBeNull();
		}
		expect(recordHotkey({})).toBeNull();
	});
});

describe("hotkey overrides", () => {
	it("lists the actions with own hotkeys and a translation", () => {
		const list = editableHotkeys(config);
		expect(list.map(({ namespace }) => namespace)).not.toContain("modalquit");
		expect(list.find(({ namespace }) => namespace === "modalstreaming")?.actions.map(({ name }) => name)).toEqual([
			"shutdown",
			"log",
		]);
		expect(list[0].actions[0]).toEqual({
			name: "refresh",
			defaults: [
				{ code: "F5", force: true },
				{ code: "KeyR", ctrlKey: true, force: true },
			],
		});
		expect(list.find(({ namespace }) => namespace === "routeAbout")).toBeUndefined();
		const texts: Record<string, { title?: string; description?: string; actions?: Record<string, string> }> =
			en.settings.hotkeys;
		for (const { namespace, actions } of list) {
			expect(typeof texts[namespace]?.title, namespace).toBe("string");
			for (const { name } of actions) expect(typeof texts[namespace]?.actions?.[name], name).toBe("string");
		}
	});

	it("stores an override the live hotkey map follows", () => {
		const settings = defaults();
		setHotkeyOverride(settings.hotkeys, "navigation", "refresh", "primary", { ...keys, code: "KeyK", ctrlKey: true });
		expect(settings.hotkeys).toEqual({
			navigation: { refresh: { primary: { ...keys, code: "KeyK", ctrlKey: true }, secondary: {} } },
		});
		expect(sanitize(settings).hotkeys).toEqual(settings.hotkeys);
		const [primary, secondary] = buildHotkeysMap(config, settings.hotkeys).get("navigation.refresh")!.hotkeys;
		expect(primary).toMatchObject({ code: "KeyK", ctrlKey: true, disabled: false });
		expect(secondary).toMatchObject({ code: "KeyR", ctrlKey: true });
	});

	it("keeps a disabled default and drops an override without effect", () => {
		const data: HotkeysUserData & Parameters<typeof setHotkeyOverride>[0] = {};
		setHotkeyOverride(data, "navigation", "refresh", "secondary", { disabled: true });
		expect(data).toEqual({ navigation: { refresh: { primary: {}, secondary: { disabled: true } } } });
		expect(buildHotkeysMap(config, data).get("navigation.refresh")!.hotkeys[1].disabled).toBe(true);
		setHotkeyOverride(data, "navigation", "refresh", "primary", { ...keys, code: "KeyK" });
		setHotkeyOverride(data, "navigation", "refresh", "secondary", { disabled: false });
		expect(Object.keys(data)).toEqual(["navigation"]);
		setHotkeyOverride(data, "navigation", "refresh", "primary", { ...keys, code: null });
		expect(data).toEqual({});
	});
});

describe("hotkey conflicts", () => {
	it("finds none in the defaults", () => {
		for (const { namespace, actions } of editableHotkeys(config)) {
			for (const { name } of actions) {
				expect(findConflicts(config, {}, `${namespace}.${name}`, "primary")).toEqual([]);
				expect(findConflicts(config, {}, `${namespace}.${name}`, "secondary")).toEqual([]);
			}
		}
	});

	it("names the other action using the same keys, once", () => {
		const data = { navigation: { refresh: { primary: { ...keys, code: "Escape" }, secondary: {} } } };
		expect(findConflicts(config, data, "navigation.refresh", "primary")).toEqual(["modaldialog.close"]);
		expect(findConflicts(config, data, "navigation.refresh", "secondary")).toEqual([]);
		expect(findConflicts(config, data, "modaldialog.close", "primary")).toEqual(["navigation.refresh"]);
	});

	it("ignores disabled hotkeys and different modifiers", () => {
		const data = {
			navigation: {
				refresh: { primary: { ...keys, code: "Escape", disabled: true }, secondary: { ...keys, code: "Escape", ctrlKey: true } },
			},
		};
		expect(findConflicts(config, data, "navigation.refresh", "primary")).toEqual([]);
		expect(findConflicts(config, data, "navigation.refresh", "secondary")).toEqual([]);
		expect(findConflicts(config, data, "modaldialog.close", "primary")).toEqual([]);
	});
});
