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
export type StreamingProvider = "streamlink" | "streamlink-python";
export type ChatProvider = "browser" | "chromium" | "chrome" | "chatterino" | "chatty" | "chatty-standalone" | "custom";
export type ProviderData = { exec: string | null; params: string | null; pythonscript: string | null };
export type QualityData = { quality: string | null; exclude: string | null };
export type PlayerData = { exec: string | null; args: string | null; [param: string]: boolean | string | null };
export type StreamingSettings = {
	provider: StreamingProvider;
	providers: Partial<Record<StreamingProvider, ProviderData>>;
	quality: Quality;
	qualities: Partial<Record<Quality, QualityData>>;
	player: string;
	players: Record<string, PlayerData>;
	webbrowser: boolean;
	webbrowser_executable: string | null;
	webbrowser_headless: boolean;
	low_latency: boolean;
	player_input: "stdin" | "fifo" | "http" | "passthrough";
	player_no_close: boolean;
	hls_live_edge: number;
	stream_segment_threads: number;
	retry_open: number;
	retry_streams: number;
	advanced: boolean;
};
export type ChatProviderData = {
	exec: string | null;
	args: string | null;
	jar: string | null;
	url: "default" | "popout" | "embed";
	instance: boolean;
	auth: boolean;
};
export type ChatSettings = { provider: ChatProvider; providers: Partial<Record<ChatProvider, ChatProviderData>> };
export type LaunchSettings = { streaming: StreamingSettings; chat: ChatSettings };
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
export type UpdateInfo = { version: string; notes: string | null; date: string | null; installable: boolean; url: string };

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
export const getCliArgs = () => invoke<Cli>("get_cli_args");
export const isDebugBuild = () => invoke<boolean>("is_debug_build");
export const showWindow = () => invoke<void>("show_window");
export const setGuiIntegration = (integration: Integration, closeToTray: boolean, minimizeToTray: boolean) =>
	invoke<void>("set_gui_integration", { integration, closeToTray, minimizeToTray });
export const setTrayItems = (items: TrayItem[]) => invoke<void>("set_tray_items", { items });
export const downloadIcon = (url: string) => invoke<string>("download_icon", { url });
export const clearIcons = () => invoke<void>("clear_icons");
export const tokenKeyringGet = () => invoke<string | null>("token_keyring_get");
export const tokenKeyringSet = (token: string) => invoke<void>("token_keyring_set", { token });
export const tokenKeyringDelete = () => invoke<void>("token_keyring_delete");
export const settingsLoad = () => invoke<Record<string, unknown> | null>("settings_load");
export const settingsSave = (value: Record<string, unknown>) => invoke<void>("settings_save", { value });
export const updateCheck = () => invoke<UpdateInfo | null>("update_check");
export const updateInstall = () => invoke<void>("update_install");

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

export const errorText = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));
