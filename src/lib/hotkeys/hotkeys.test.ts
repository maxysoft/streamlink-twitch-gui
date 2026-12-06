import { describe, expect, it, vi } from "vitest";
import defaults from "../../config/hotkeys.json";
import { buildHotkeysMap, createHotkeys, formatHotkey, type HotkeyEvent, type HotkeysConfig } from "./hotkeys";

const config: HotkeysConfig = {
	base: { actions: { close: [{ code: "Escape" }, { code: "Backspace" }], refresh: [{ code: "KeyR", ctrlKey: true, force: true }] } },
	child: { actions: { close: "base.close", confirm: [{ code: "Enter" }] } },
	loop: { actions: { a: "loop.b", b: "loop.a" } },
};

function key(code: string, extra: Partial<HotkeyEvent> & { tagName?: string } = {}) {
	const { tagName, ...rest } = extra;
	return {
		code,
		altKey: false,
		ctrlKey: false,
		metaKey: false,
		shiftKey: false,
		target: tagName ? ({ tagName } as unknown as EventTarget) : null,
		preventDefault: vi.fn(),
		stopImmediatePropagation: vi.fn(),
		...rest,
	};
}

describe("hotkeys", () => {
	it("builds every default hotkey of the shipped config, aliases included", () => {
		const map = buildHotkeysMap(defaults);
		expect(map.get("navigation.routeGames")?.hotkeys.map((h) => h.code)).toEqual(["Digit1", "Numpad1"]);
		expect(map.get("navigation.historyBack")?.hotkeys[1].code).toBeNull();
		expect(map.get("modalstreaming.close")?.hotkeys[0].code).toBe("Escape");
		expect(map.get("modalquit.shutdown")?.alias).toBe("modalstreaming.shutdown");
	});

	it("matches code and exact modifiers, and stops the event", () => {
		const hotkeys = createHotkeys(config);
		const refresh = vi.fn();
		hotkeys.register(["base"], { refresh });
		hotkeys.trigger(key("KeyR"));
		hotkeys.trigger(key("KeyR", { ctrlKey: true, shiftKey: true }));
		expect(refresh).not.toHaveBeenCalled();
		const event = key("KeyR", { ctrlKey: true });
		hotkeys.trigger(event);
		expect(refresh).toHaveBeenCalledTimes(1);
		expect(event.preventDefault).toHaveBeenCalled();
		expect(event.stopImmediatePropagation).toHaveBeenCalled();
	});

	it("ignores unforced hotkeys while a text input has focus", () => {
		const hotkeys = createHotkeys(config);
		const close = vi.fn();
		const refresh = vi.fn();
		hotkeys.register(["base"], { close, refresh });
		const event = key("Backspace", { tagName: "INPUT" });
		hotkeys.trigger(event);
		expect(close).not.toHaveBeenCalled();
		expect(event.preventDefault).not.toHaveBeenCalled();
		hotkeys.trigger(key("KeyR", { ctrlKey: true, tagName: "INPUT" }));
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it("runs the newest registration first and bubbles only on true", () => {
		const hotkeys = createHotkeys(config);
		const calls: string[] = [];
		hotkeys.register(["base"], { close: () => void calls.push("old") });
		const unregister = hotkeys.register(["base", "child"], { close: () => void calls.push("new") });
		hotkeys.trigger(key("Escape"));
		expect(calls).toEqual(["new"]);
		unregister();
		hotkeys.trigger(key("Escape"));
		expect(calls).toEqual(["new", "old"]);
		hotkeys.register(["base"], {
			close: () => {
				calls.push("bubble");
				return true;
			},
		});
		const event = key("Escape");
		hotkeys.trigger(event);
		expect(calls).toEqual(["new", "old", "bubble", "old"]);
		expect(event.preventDefault).toHaveBeenCalledTimes(1);
	});

	it("applies user overrides, follows them through aliases and ignores unknown or cyclic entries", () => {
		const hotkeys = createHotkeys(config);
		const close = vi.fn();
		hotkeys.register(["child"], { close });
		hotkeys.update({
			base: { close: { primary: { code: "KeyQ", ctrlKey: true }, secondary: { disabled: true } } },
			bogus: { close: { primary: { code: "KeyZ" }, secondary: {} } },
		});
		hotkeys.trigger(key("Escape"));
		hotkeys.trigger(key("Backspace"));
		expect(close).not.toHaveBeenCalled();
		hotkeys.trigger(key("KeyQ", { ctrlKey: true }));
		expect(close).toHaveBeenCalledTimes(1);
		expect(hotkeys.get("child", "close")?.code).toBe("KeyQ");
		expect(hotkeys.get("loop", "a")).toBeUndefined();
		hotkeys.update(undefined);
		expect(hotkeys.get("base", "close")?.code).toBe("Escape");
	});

	it("formats a hotkey with translated modifiers, layout map and code fallback", () => {
		const translate = (k: string) => ({ "hotkeys.modifiers.ctrlKey": "Strg", "hotkeys.codes.ArrowLeft": "Links" })[k] ?? k;
		const map = buildHotkeysMap(config);
		const refresh = map.get("base.refresh")!.hotkeys[0];
		expect(formatHotkey(refresh, translate)).toBe("Strg+R");
		expect(formatHotkey(refresh, translate, new Map([["KeyR", "p"]]))).toBe("Strg+P");
		expect(formatHotkey({ ...refresh, ctrlKey: false, code: "ArrowLeft" }, translate)).toBe("Links");
		expect(formatHotkey({ ...refresh, code: "F5" }, translate)).toBe("Strg+F5");
	});
});
