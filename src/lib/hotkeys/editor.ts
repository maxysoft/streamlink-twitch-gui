import { buildHotkeysMap, type HotkeyLike, type HotkeysConfig, type HotkeysUserData } from "./hotkeys";

export type Keys = { code: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean };
export type Slot = "primary" | "secondary";
export const SLOTS: readonly Slot[] = ["primary", "secondary"];

// Tab stays out of reach on purpose: recording it would trap keyboard focus in the field.
const IGNORED_EVENT_CODES = new Set([
	"",
	"Tab",
	"AltLeft",
	"AltRight",
	"CapsLock",
	"ContextMenu",
	"ControlLeft",
	"ControlRight",
	"MetaLeft",
	"MetaRight",
	"OSLeft",
	"OSRight",
	"ShiftLeft",
	"ShiftRight",
	"Convert",
	"KanaMode",
	"Lang1",
	"Lang2",
	"Lang3",
	"Lang4",
	"Lang5",
	"NonConvert",
	"NumLock",
	"Fn",
	"FnLock",
	"PrintScreen",
	"ScrollLock",
	"Pause",
]);

export function recordHotkey(event: Partial<Keys>): Keys | null {
	const code = event.code ?? "";
	if (IGNORED_EVENT_CODES.has(code)) return null;
	return { code, altKey: !!event.altKey, ctrlKey: !!event.ctrlKey, metaKey: !!event.metaKey, shiftKey: !!event.shiftKey };
}

/** The actions with own hotkeys: aliases follow their target, and namespaces of aliases only are left out. */
export function editableHotkeys(config: HotkeysConfig) {
	return Object.entries(config)
		.map(([namespace, { actions }]) => ({
			namespace,
			actions: Object.entries(actions).flatMap(([name, hotkeys]) =>
				typeof hotkeys === "string" ? [] : [{ name, defaults: [hotkeys[0] ?? null, hotkeys[1] ?? null] as const }],
			),
		}))
		.filter(({ actions }) => actions.length > 0);
}

/** Merges the patch into the user override and drops overrides that no longer change anything. */
export function setHotkeyOverride(
	data: Record<string, Record<string, Record<Slot, HotkeyLike>>>,
	namespace: string,
	action: string,
	slot: Slot,
	patch: HotkeyLike,
): void {
	const actions = Object.hasOwn(data, namespace) ? data[namespace] : (data[namespace] = {});
	const override = Object.hasOwn(actions, action) ? actions[action] : (actions[action] = { primary: {}, secondary: {} });
	override[slot] = { ...override[slot], ...patch };
	if (SLOTS.every((s) => !override[s].code && !override[s].disabled)) delete actions[action];
	if (Object.keys(actions).length === 0) delete data[namespace];
}

/** Ids of the other actions that the hotkey in this slot would also trigger. */
export function findConflicts(config: HotkeysConfig, userData: HotkeysUserData, id: string, slot: Slot): string[] {
	const map = buildHotkeysMap(config, userData);
	const own = map.get(id)?.hotkeys[SLOTS.indexOf(slot)];
	if (!own || own.disabled || !own.code) return [];
	const keys = ["code", "altKey", "ctrlKey", "metaKey", "shiftKey"] as const;
	return [...map]
		.filter(
			([other, item]) =>
				other !== id &&
				item.alias === undefined &&
				item.hotkeys.some((hotkey) => !hotkey.disabled && keys.every((key) => hotkey[key] === own[key])),
		)
		.map(([other]) => other);
}
