<script lang="ts">
	import { onMount } from "svelte";
	import { faSquare, faWindowRestore } from "@fortawesome/free-regular-svg-icons";
	import { faArrowLeft, faArrowRight, faMinus, faXmark } from "@fortawesome/free-solid-svg-icons";
	import { getCurrentWindow } from "@tauri-apps/api/window";
	import { version } from "../../package.json";
	import SearchBar from "./content/SearchBar.svelte";
	import { hotkeyTitle } from "./hotkeys/index";
	import { t } from "./i18n/index.svelte";
	import Icon from "./ui/Icon.svelte";

	const win = getCurrentWindow();
	let maximized = $state(false);
	let error = $state("");

	const run = (fn: () => Promise<unknown>) =>
		fn().catch((e) => {
			error = e instanceof Error ? e.message : String(e);
		});

	onMount(() => {
		const sync = () =>
			run(async () => {
				maximized = await win.isMaximized();
			});
		sync();
		const unlisten = win.onResized(sync);
		return () => unlisten.then((f) => f(), () => {});
	});
</script>

{#snippet button(label: string, icon: typeof faXmark, onclick: () => void, title = label, close = false)}
	<button type="button" aria-label={label} {title} class:close {onclick}><Icon {icon} /></button>
{/snippet}

<header data-tauri-drag-region>
	{@render button(t("tauri.titlebar.back"), faArrowLeft, () => history.back(), hotkeyTitle("navigation", "historyBack", t("tauri.titlebar.back")))}
	{@render button(
		t("tauri.titlebar.forward"),
		faArrowRight,
		() => history.forward(),
		hotkeyTitle("navigation", "historyForward", t("tauri.titlebar.forward")),
	)}
	<span class="title" data-tauri-drag-region>Streamlink Twitch GUI</span>
	<span class="version" data-tauri-drag-region>{version}</span>
	<SearchBar />
	<span class="error" data-tauri-drag-region>{error}</span>
	{@render button(t("tauri.titlebar.minimize"), faMinus, () => run(() => win.minimize()))}
	{@render button(t(maximized ? "tauri.titlebar.restore" : "tauri.titlebar.maximize"), maximized ? faWindowRestore : faSquare, () =>
		run(() => win.toggleMaximize()),
	)}
	{@render button(t("modal.dialog.action.close"), faXmark, () => run(() => win.close()), undefined, true)}
</header>

<style>
	header {
		display: flex;
		flex: none;
		align-items: center;
		height: var(--titlebar-height);
		border-bottom: 1px solid var(--border);
		background: var(--surface);
		user-select: none;
	}
	.title {
		margin-left: 10px;
		font-weight: 500;
	}
	.version {
		margin-left: 8px;
		color: var(--text-muted);
		font-size: 12px;
	}
	.error {
		flex: 1;
		min-width: 0;
		align-self: stretch;
		padding: 0 12px;
		overflow: hidden;
		color: var(--danger);
		font-size: 12px;
		line-height: var(--titlebar-height);
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	button {
		display: grid;
		place-items: center;
		width: 44px;
		height: 100%;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		color: var(--text-muted);
		font-size: 13px;
	}
	button:hover {
		background: var(--surface-2);
		color: var(--text);
	}
	button:focus-visible {
		outline-offset: -2px;
	}
	.close:hover {
		background: #e81123;
		color: #fff;
	}
</style>
