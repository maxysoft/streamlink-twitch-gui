<script lang="ts">
	import "@fontsource/roboto/400.css";
	import "@fontsource/roboto/500.css";
	import "../app.css";
	import { onMount, tick } from "svelte";
	import { MediaQuery } from "svelte/reactivity";
	import { goto, invalidateAll } from "$app/navigation";
	import { getCurrentWindow } from "@tauri-apps/api/window";
	import { version } from "../../package.json";
	import { auth } from "../lib/auth/index.svelte";
	import { errorText, isDebugBuild, onMenuAction, showWindow, updateCheck } from "../lib/commands";
	import { hotkeys, loadLayoutMap } from "../lib/hotkeys/index";
	import { setLanguage, t } from "../lib/i18n/index.svelte";
	import ChangelogModal from "../lib/modal/ChangelogModal.svelte";
	import DebugModal from "../lib/modal/DebugModal.svelte";
	import FirstrunModal from "../lib/modal/FirstrunModal.svelte";
	import { modals, openModal } from "../lib/modal/index.svelte";
	import ModalHost from "../lib/modal/ModalHost.svelte";
	import NewReleaseModal from "../lib/modal/NewReleaseModal.svelte";
	import QuitModal from "../lib/modal/QuitModal.svelte";
	import { checkRelease, checkVersion, parseRecord, snooze, type VersionRecord } from "../lib/modal/versioncheck";
	import { useNotifications } from "../lib/notifications/index.svelte";
	import { runtime, settings } from "../lib/settings/index.svelte";
	import { loadResult, startup } from "../lib/startup";
	import { streams } from "../lib/streaming/index.svelte";
	import { effectiveTheme } from "../lib/theme/theme";
	import TitleBar from "../lib/TitleBar.svelte";
	import MainMenu from "../lib/ui/MainMenu.svelte";

	const VERSION_KEY = "versioncheck";

	let { children } = $props();

	let started = $state(false);
	const prefersDark = new MediaQuery("prefers-color-scheme: dark");

	$effect(() => {
		document.documentElement.dataset.theme = effectiveTheme(runtime.themeOverride, settings.gui.theme, prefersDark.current);
	});
	$effect(() => {
		void setLanguage(settings.gui.language);
	});
	$effect(() => {
		hotkeys.update($state.snapshot(settings.hotkeys));
	});

	useNotifications(() => started);

	let lastAuth = auth.status;
	$effect(() => {
		const status = auth.status;
		if (status === "pending" || status === lastAuth) return;
		lastAuth = status;
		if (started) void invalidateAll();
	});

	let blurredAt: number | null = null;
	let refreshDeferred = $state(false);
	$effect(() => {
		if (!refreshDeferred || modals.length) return;
		refreshDeferred = false;
		void invalidateAll();
	});

	function focusChanged(focused: boolean) {
		if (!focused) {
			blurredAt = Date.now();
			return;
		}
		const time = settings.gui.focusrefresh;
		if (!time || blurredAt === null || Date.now() < blurredAt + time) return;
		if (modals.length) refreshDeferred = true;
		else void invalidateAll();
	}

	function storeRecord(record: VersionRecord) {
		try {
			localStorage.setItem(VERSION_KEY, JSON.stringify(record));
		} catch {}
	}

	async function newRelease(stored: VersionRecord) {
		try {
			const { update, record } = await checkRelease(stored, Date.now(), updateCheck);
			storeRecord(record);
			if (update) openModal(NewReleaseModal, { update, version, snooze: () => storeRecord(snooze(record, Date.now())) });
		} catch (e) {
			console.warn(`Update check failed: ${errorText(e)}`);
		}
	}

	async function startupModals() {
		const debugBuild = await isDebugBuild().catch(() => false);
		const debug = !import.meta.env.DEV && debugBuild;
		let stored: string | null = null;
		try {
			stored = localStorage.getItem(VERSION_KEY);
		} catch {}
		const { modals: wanted, record } = checkVersion(parseRecord(stored), {
			firstStart: loadResult === "fresh" || loadResult === "importFailed",
			version,
			debug,
			now: Date.now(),
		});
		storeRecord(record);
		const next = debugBuild ? undefined : () => void newRelease(record);
		if (wanted.includes("firstrun")) openModal(FirstrunModal, {}, 0, next);
		else if (wanted.includes("changelog")) openModal(ChangelogModal, { version }, 0, next);
		else next?.();
		if (wanted.includes("debug")) openModal(DebugModal, { version }, 1);
	}

	const route = (path: string) => () => void goto(path);

	onMount(() => {
		void loadLayoutMap().catch(() => {});
		void (async () => {
			try {
				try {
					await startup();
					await setLanguage(settings.gui.language);
				} catch (error) {
					console.error(error);
				}
				started = true;
				await tick();
			} finally {
				// The window starts hidden: this call must run on every path, or the app stays invisible.
				await showWindow().catch(console.error);
			}
			await startupModals();
		})();

		const win = getCurrentWindow();
		let quitModal: number | null = null;
		const unlisten = [
			win.onFocusChanged(({ payload }) => focusChanged(payload)),
			// A listener here makes Tauri leave the close to this page: without preventDefault() it destroys the window.
			win.onCloseRequested(async (event) => {
				const hiddenToTray = !(await win.isVisible().catch(() => true));
				if (!hiddenToTray && !streams.some((stream) => stream.status !== "ended")) return;
				event.preventDefault();
				if (!hiddenToTray) quitModal ??= openModal(QuitModal, {}, 0, () => (quitModal = null));
			}),
			onMenuAction(({ id }) => void (id === "preferences" ? goto("/settings") : invalidateAll())),
		];
		const unregister = hotkeys.register(["navigation"], {
			refresh: () => void invalidateAll(),
			historyBack: () => history.back(),
			historyForward: () => history.forward(),
			homepage: route("/"),
			routeAbout: route("/about"),
			routeWatching: route("/watching"),
			routeUserAuth: route("/user/auth"),
			routeSettings: route("/settings"),
			routeGames: route("/games"),
			routeStreams: route("/streams"),
			routeUserFollowedStreams: route("/user/followedStreams"),
			routeUserFollowedChannels: route("/user/followedChannels"),
		});
		return () => {
			unregister();
			for (const listener of unlisten) listener.then((off) => off(), () => {});
		};
	});
</script>

<svelte:window onkeydown={(event) => hotkeys.trigger(event)} />

<TitleBar />
{#if runtime.settingsError}
	<p class="error banner" role="alert">{t("tauri.settings.readError")}</p>
{/if}
<div class="shell">
	<MainMenu />
	<main>
		{#if started}
			{@render children()}
		{/if}
	</main>
</div>
<ModalHost />

<style>
	.banner {
		margin: 0;
		padding: 8px 28px;
	}
	.shell {
		display: flex;
		flex: 1;
		min-height: 0;
	}
	main {
		flex: 1;
		min-width: 0;
		padding: 24px 28px;
		overflow-y: auto;
	}
</style>
