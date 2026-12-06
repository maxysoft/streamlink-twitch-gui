import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type StreamOutput = { id: number; stream: "stdout" | "stderr"; line: string; started: boolean };
export type StreamErrorKind =
	| "player"
	| "unableToOpen"
	| "noStreamsFound"
	| "timeout"
	| "output"
	| "exitCode"
	| "exitSignal";
export type StreamExit = {
	id: number;
	code: number | null;
	signal: number | null;
	error: { kind: StreamErrorKind; message: string } | null;
};
export type Quality = "source" | "high" | "medium" | "low" | "audio";
export type StreamRequest = {
	channel: string;
	quality?: Quality;
	lowLatency?: boolean;
	name?: string;
	title?: string;
	game?: string;
	delay?: string;
	startedAt?: string;
	viewers?: string;
};
export type ChatRequest = { channel: string; user?: string; token?: string };
export type LaunchSettings = { streaming: Record<string, unknown>; chat: Record<string, unknown> };
export type StreamingProvider = "streamlink" | "streamlink-python";
export type ChatProvider = "browser" | "chromium" | "chrome" | "chatterino" | "chatty" | "chatty-standalone" | "custom";
export type RiskyField =
	| { field: "streamlink_exec" | "streamlink_pythonscript" | "streamlink_params"; provider: StreamingProvider }
	| { field: "player_exec" | "player_args"; player: string }
	| { field: "webbrowser_executable" }
	| { field: "chat_exec" | "chat_args" | "chat_jar"; provider: ChatProvider };
export type RiskyOutcome = { status: "saved"; settings: LaunchSettings } | { status: "cancelled" };
export type SetupCheck = {
	streamlink: string | null;
	streamlinkParams: string[];
	streamlinkVersion: string | null;
	streamlinkError: string | null;
	player: string | null;
	playerError: string | null;
};
export type LoginRedirect = { url: string };
export type LegacyEntry = { origin: string; key: string; value: string };
export type LegacyData = { profile: string; entries: LegacyEntry[] };

export const CLIENT_ID = "phiay4sq36lfv9zu7cbqwz2ndnesfd8";

export const launchStream = (id: number, request: StreamRequest) => invoke<void>("launch_stream", { id, request });
export const killStream = (id: number) => invoke<void>("kill_stream", { id });
export const launchChat = (request: ChatRequest) => invoke<void>("launch_chat", { request });
export const getLaunchSettings = () => invoke<LaunchSettings>("launch_settings_get");
export const setLaunchSettings = (settings: LaunchSettings) =>
	invoke<LaunchSettings>("launch_settings_set", { settings });
export const setRiskyLaunchSetting = (field: RiskyField, value: string | null) =>
	invoke<RiskyOutcome>("launch_settings_set_risky", { field, value });
export const launchSetupCheck = () => invoke<SetupCheck>("launch_setup_check");
export const startLogin = (state: string) => invoke<void>("start_login", { state });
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
