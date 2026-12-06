import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type StreamOutput = { id: number; stream: "stdout" | "stderr"; line: string };
export type StreamExit = { id: number; code: number | null; signal: number | null };
export type LoginRedirect = { url: string };
export type LegacyEntry = { origin: string; key: string; value: string };
export type LegacyData = { profile: string; entries: LegacyEntry[] };

export const CLIENT_ID = "phiay4sq36lfv9zu7cbqwz2ndnesfd8";

export const launchStream = (id: number, exec: string, args: string[]) =>
	invoke<void>("launch_stream", { id, exec, args });
export const killStream = (id: number) => invoke<void>("kill_stream", { id });
export const startLogin = () => invoke<void>("start_login");
export const cancelLogin = () => invoke<void>("cancel_login");
export const importLegacyData = () => invoke<LegacyData | null>("import_legacy_data");
export const setCloseToTray = (enabled: boolean) => invoke<void>("set_close_to_tray", { enabled });

const on =
	<T>(event: string) =>
	(cb: (payload: T) => void) =>
		listen<T>(event, (e) => cb(e.payload));
export const onStreamOutput = on<StreamOutput>("stream:output");
export const onStreamExit = on<StreamExit>("stream:exit");
export const onLoginRedirect = on<LoginRedirect>("login:redirect");

export const mask = (token: string) => `${token.slice(0, 4)}…`;

// Idempotent on already masked values, so it is safe to run over any text, including escaped JSON.
export const maskTokens = (text: string) =>
	text.replace(/(access_token\\*"?\s*[:=]\s*\\*"?)([^"\\&\s,}]+)/g, (_, key: string, token: string) => key + mask(token));
