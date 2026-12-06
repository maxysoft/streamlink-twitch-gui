import {
	errorText,
	getLaunchSettings,
	launchSetupCheck,
	setLaunchSettings,
	setRiskyLaunchSetting,
	type LaunchSettings,
	type RiskyField,
	type SetupCheck,
} from "../commands";
import { runtime, settings, update } from "./index.svelte";
import { createSaver, detectPlatform, normalizeLaunch, submitRisky, type Platform, type RiskyResult } from "./launch";

export const platform: Platform = detectPlatform(typeof navigator === "undefined" ? "" : navigator.userAgent);

export const launch: {
	settings: LaunchSettings | null;
	error: string | null;
	busy: boolean;
	setup: SetupCheck | null;
} = $state({ settings: null, error: null, busy: false, setup: null });

const saver = createSaver<LaunchSettings>(
	setLaunchSettings,
	(saved) => {
		launch.settings = normalizeLaunch(saved);
		launch.error = null;
	},
	(e) => void loadLaunch().then(() => (launch.error = errorText(e))),
);

export function saveLaunch(): Promise<void> {
	return launch.settings ? saver.save($state.snapshot(launch.settings) as LaunchSettings) : Promise.resolve();
}

export function updateLaunch<T extends object, K extends keyof T>(target: T, key: K, value: T[K]): Promise<void> {
	target[key] = value;
	return saveLaunch();
}

export async function loadLaunch(): Promise<void> {
	try {
		await saver.idle();
		launch.settings = normalizeLaunch(await getLaunchSettings());
		launch.error = null;
	} catch (e) {
		launch.error = errorText(e);
	}
}

export async function setAdvanced(advanced: boolean): Promise<void> {
	update(settings, "advanced", advanced);
	if (runtime.settingsError) return;
	if (!launch.settings) await loadLaunch();
	if (launch.settings) await updateLaunch(launch.settings.streaming, "advanced", advanced);
}

export async function checkSetup(): Promise<void> {
	launch.setup = await launchSetupCheck().catch(() => null);
}

export async function saveRisky(field: RiskyField, input: string): Promise<RiskyResult> {
	if (!launch.settings || launch.busy) return { status: "unchanged" };
	launch.busy = true;
	try {
		const result = await submitRisky(launch.settings, field, input, setRiskyLaunchSetting);
		if (result.status === "saved") {
			saver.supersede();
			launch.settings = result.settings;
			void checkSetup();
		}
		return result;
	} finally {
		launch.busy = false;
	}
}
