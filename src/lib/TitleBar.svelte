<script lang="ts">
	import { onMount } from "svelte";
	import { getCurrentWindow } from "@tauri-apps/api/window";
	import { version } from "../../package.json";
	import { errorText } from "./spike/log.svelte";

	const win = getCurrentWindow();
	let maximized = $state(false);
	let error = $state("");

	const run = (fn: () => Promise<unknown>) =>
		fn().catch((e) => {
			error = errorText(e);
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

<header data-tauri-drag-region>
	<span class="title" data-tauri-drag-region>Streamlink Twitch GUI {version}</span>
	<span class="error" data-tauri-drag-region>{error}</span>
	<button aria-label="Minimize" onclick={() => run(() => win.minimize())}>&#x2013;</button>
	<button aria-label={maximized ? "Restore" : "Maximize"} onclick={() => run(() => win.toggleMaximize())}>
		{maximized ? "❐" : "□"}
	</button>
	<button aria-label="Close" class="close" onclick={() => run(() => win.close())}>&#x2715;</button>
</header>

<style>
	header {
		position: sticky;
		top: 0;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: 4px;
		height: 32px;
		padding-left: 10px;
		background: #6441a5;
		color: #fff;
		user-select: none;
	}
	.title {
		font-weight: 600;
	}
	.error {
		flex: 1;
		color: #fcc;
		font-size: 12px;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	button {
		width: 44px;
		height: 32px;
		border: 0;
		background: transparent;
		color: inherit;
		font-size: 14px;
	}
	button:hover {
		background: #fff3;
	}
	.close:hover {
		background: #e81123;
	}
</style>
