import {
	errorText,
	importLegacyData,
	setGuiIntegration,
	settingsLoad,
	settingsSave,
	type Integration,
} from "../commands";
import { migrateLegacy } from "./legacy";
import { defaults, parseFile, type ChannelSettings, type SearchEntry, type Settings, type TokenStorage } from "./schema";

export type * from "./schema";

const INTEGRATIONS: Record<number, Integration> = { 1: "taskbar", 2: "tray", 3: "both" };

export const settings: Settings = $state(defaults());
export const channelSettings: Record<string, ChannelSettings> = $state({});
export const searchHistory: SearchEntry[] = $state([]);
export const runtime: {
	themeOverride: string | null;
	ready: boolean;
	settingsError: string | null;
	saveFailed: boolean;
} = $state({
	themeOverride: null,
	ready: false,
	settingsError: null,
	saveFailed: false,
});
export const stored: { importedFrom: string | null; auth: { storage: TokenStorage; token: string | null } } = $state({
	importedFrom: null,
	auth: { storage: "file", token: null },
});

let loaded = false;
let queue: Promise<void> = Promise.resolve();
let appliedGui = "";
let commits = 0;

function replace<T>(target: Record<string, T>, source: Record<string, T>) {
	for (const key of Object.keys(target)) delete target[key];
	Object.assign(target, source);
}

export async function applyGuiIntegration(): Promise<void> {
	const { integration, closetotray, minimizetotray } = settings.gui;
	const key = `${integration}|${closetotray}|${minimizetotray}`;
	if (key === appliedGui) return;
	appliedGui = key;
	try {
		await setGuiIntegration(INTEGRATIONS[integration] ?? "both", closetotray, minimizetotray);
	} catch (e) {
		console.warn(`Cannot apply the GUI integration: ${errorText(e)}`);
		await setGuiIntegration("taskbar", false, false).catch(() => {});
	}
}

export type LoadResult = "loaded" | "imported" | "fresh" | "importFailed" | "failed";

export async function loadSettings(): Promise<LoadResult> {
	let result: LoadResult = "loaded";
	let file = parseFile(null);
	try {
		const value = await settingsLoad();
		if (value !== null) {
			file = parseFile(value);
		} else {
			result = "fresh";
			try {
				const legacy = await importLegacyData();
				const imported = legacy && migrateLegacy(legacy);
				if (imported) {
					const { version, token, ...rest } = imported;
					file = { ...file, ...rest, importedFrom: version ? `nwjs-${version}` : "nwjs" };
					file.auth.token = token;
					result = "imported";
				}
			} catch (e) {
				console.warn(`Legacy data import failed: ${errorText(e)}`);
				result = "importFailed";
			}
		}
	} catch (e) {
		console.warn(`Cannot load the settings, using defaults without saving: ${errorText(e)}`);
		runtime.settingsError = errorText(e);
		return "failed";
	}
	Object.assign(settings, file.settings);
	replace(channelSettings, file.channels);
	searchHistory.splice(0, searchHistory.length, ...file.search);
	Object.assign(stored, { importedFrom: file.importedFrom, auth: file.auth });
	loaded = true;
	return result;
}

export function saveSettings(): Promise<void> {
	if (!loaded) return Promise.resolve();
	queue = queue
		.catch(() => {})
		.then(() =>
			settingsSave(
				$state.snapshot({
					version: 1,
					...(stored.importedFrom === null ? {} : { importedFrom: stored.importedFrom }),
					settings,
					auth: stored.auth,
					channels: channelSettings,
					search: searchHistory,
				}),
			),
		);
	void applyGuiIntegration();
	return queue;
}

export function commit(): void {
	const id = ++commits;
	saveSettings().then(
		() => {
			if (id === commits) runtime.saveFailed = false;
		},
		(error) => {
			console.error(error);
			runtime.saveFailed = true;
		},
	);
}

export function update<T extends object, K extends keyof T>(target: T, key: K, value: T[K]): void {
	target[key] = value;
	commit();
}
