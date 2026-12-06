import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type StreamOutput = { id: number; stream: "stdout" | "stderr"; line: string };
export type StreamExit = { id: number; code: number | null; signal: number | null };
export type LoginRedirect = { url: string | null };
export type LegacyEntry = { origin: string; key: string; value: string };
export type LegacyData = { profile: string; entries: LegacyEntry[] };
export type Cli = {
	tray: boolean;
	min: boolean;
	max: boolean;
	resetWindow: boolean;
	loglevel: string | null;
	theme: string | null;
	launch: string | null;
	goto: string | null;
};
export type Integration = "taskbar" | "tray" | "both";
export type TrayItem = { id: string; label: string; checked?: boolean };
export type TrayAction = { id: string; checked: boolean | null };
export type MenuAction = { id: "preferences" | "refresh" };

export const CLIENT_ID = "phiay4sq36lfv9zu7cbqwz2ndnesfd8";

export const launchStream = (id: number, exec: string, args: string[]) =>
	invoke<void>("launch_stream", { id, exec, args });
export const killStream = (id: number) => invoke<void>("kill_stream", { id });
export const startLogin = (state: string) => invoke<void>("start_login", { state });
export const cancelLogin = () => invoke<void>("cancel_login");
export const importLegacyData = () => invoke<LegacyData | null>("import_legacy_data");
export const getCliArgs = () => invoke<Cli>("get_cli_args");
export const showWindow = () => invoke<void>("show_window");
export const setGuiIntegration = (integration: Integration, closeToTray: boolean, minimizeToTray: boolean) =>
	invoke<void>("set_gui_integration", { integration, closeToTray, minimizeToTray });
export const setTrayItems = (items: TrayItem[]) => invoke<void>("set_tray_items", { items });
export const downloadIcon = (url: string) => invoke<string>("download_icon", { url });
export const clearIcons = () => invoke<void>("clear_icons");
export const tokenKeyringGet = () => invoke<string | null>("token_keyring_get");
export const tokenKeyringSet = (token: string) => invoke<void>("token_keyring_set", { token });
export const tokenKeyringDelete = () => invoke<void>("token_keyring_delete");

const on =
	<T>(event: string) =>
	(cb: (payload: T) => void) =>
		listen<T>(event, (e) => cb(e.payload));
export const onStreamOutput = on<StreamOutput>("stream:output");
export const onStreamExit = on<StreamExit>("stream:exit");
export const onLoginRedirect = on<LoginRedirect>("login:redirect");
export const onCliArgs = on<Cli>("cli:args");
export const onTrayAction = on<TrayAction>("tray:action");
export const onMenuAction = on<MenuAction>("menu:action");

export const mask = (token: string) => `${token.slice(0, 4)}…`;
