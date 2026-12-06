<script lang="ts">
	import "@fontsource/roboto/400.css";
	import "@fontsource/roboto/500.css";
	import "../app.css";
	import { onMount, tick } from "svelte";
	import { MediaQuery } from "svelte/reactivity";
	import { goto, invalidateAll } from "$app/navigation";
	import { showWindow } from "../lib/commands";
	import { hotkeys, loadLayoutMap } from "../lib/hotkeys/index";
	import { setLanguage, t } from "../lib/i18n/index.svelte";
	import ModalHost from "../lib/modal/ModalHost.svelte";
	import { runtime, settings } from "../lib/settings/index.svelte";
	import { startup } from "../lib/startup";
	import { effectiveTheme } from "../lib/theme/theme";
	import TitleBar from "../lib/TitleBar.svelte";
	import MainMenu from "../lib/ui/MainMenu.svelte";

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
		})();

		return hotkeys.register(["navigation"], {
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
