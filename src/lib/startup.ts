import { goto } from "$app/navigation";
import { initAuth, restoreSession } from "./auth/index.svelte";
import { errorText, getCliArgs, onCliArgs, type Cli } from "./commands";
import { resolveRoute } from "./routes";
import { applyGuiIntegration, loadSettings, runtime, saveSettings, settings, type LoadResult } from "./settings/index.svelte";
import { launch } from "./streaming/index.svelte";
import { getStreamsByLogin } from "./twitch/client";

const LOGIN = /^[a-z0-9_]{1,25}$/;

let session: Promise<void> = Promise.resolve();

export let loadResult: LoadResult | null = null;

async function launchChannel(name: string) {
	const login = name.toLowerCase();
	if (!LOGIN.test(login)) return console.warn("Ignoring --launch: invalid channel name");
	const [stream] = await getStreamsByLogin([login]);
	if (!stream) return console.warn(`--launch: ${login} is offline or unknown`);
	await launch({
		channel: stream.user_login,
		name: stream.user_name,
		title: stream.title,
		game: stream.game_name,
		startedAt: stream.started_at,
		viewers: String(stream.viewer_count),
	});
}

export async function handleCli(cli: Cli, external: boolean): Promise<void> {
	if (external && !(settings.advanced && settings.gui.externalcommands)) return;
	if (cli.theme) runtime.themeOverride = cli.theme;
	if (cli.goto) {
		const path = resolveRoute(cli.goto);
		if (path === null) console.warn("Ignoring --goto: unknown route");
		else await goto(path).catch((e) => console.warn(`--goto failed: ${errorText(e)}`));
	}
	const channel = cli.launch;
	if (channel) {
		void session
			.then(() => launchChannel(channel))
			.catch((e) => console.warn(`--launch failed: ${errorText(e)}`));
	}
}

async function run() {
	const early: Cli[] = [];
	let live = false;
	const external = (cli: Cli) => (live ? void handleCli(cli, true).catch(() => {}) : void early.push(cli));
	await onCliArgs(external).catch((e) => console.warn(`Cannot listen for a second launch: ${errorText(e)}`));
	const cli = await getCliArgs().catch(() => null);
	if (cli?.theme) runtime.themeOverride = cli.theme;

	const loaded = (loadResult = await loadSettings());
	await applyGuiIntegration();
	await initAuth();
	session = restoreSession(loaded === "imported")
		.then(() => (loaded === "fresh" || loaded === "imported" ? saveSettings() : undefined))
		.catch((e) => console.warn(`Cannot save the settings: ${errorText(e)}`));

	live = true;
	if (cli) await handleCli(cli, false);
	for (const args of early) await handleCli(args, true);
}

let started: Promise<void> | null = null;

export function startup(): Promise<void> {
	return (started ??= run()
		.catch((e) => console.error(`Startup failed: ${errorText(e)}`))
		.finally(() => void (runtime.ready = true)));
}
