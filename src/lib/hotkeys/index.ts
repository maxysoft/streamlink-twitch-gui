import config from "../../config/hotkeys.json";
import { t } from "../i18n/index.svelte";
import { createHotkeys, formatHotkey, type HotkeyLike } from "./hotkeys";

type LayoutMap = { get(code: string): string | undefined };

export const hotkeys = createHotkeys(config);

let layoutMap: LayoutMap | null = null;

export async function loadLayoutMap(): Promise<void> {
	const keyboard = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<LayoutMap> } }).keyboard;
	layoutMap = (await keyboard?.getLayoutMap?.().catch(() => null)) ?? null;
}

export function hotkeyTitle(namespace: string, action: string, title: string): string {
	const hotkey = hotkeys.get(namespace, action);
	return hotkey ? `[${formatHotkey(hotkey, t, layoutMap)}] ${title}` : title;
}

export const hotkeyText = (hotkey: HotkeyLike): string => formatHotkey(hotkey, t, layoutMap);
