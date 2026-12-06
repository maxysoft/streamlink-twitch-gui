<script lang="ts">
	import TitleBar from "../lib/TitleBar.svelte";
	import Environment from "../lib/spike/Environment.svelte";
	import Launch from "../lib/spike/Launch.svelte";
	import LegacyImport from "../lib/spike/LegacyImport.svelte";
	import Login from "../lib/spike/Login.svelte";
	import Notification from "../lib/spike/Notification.svelte";
	import WindowTray from "../lib/spike/WindowTray.svelte";
</script>

<TitleBar />
<main>
	<p class="hint">1. Title bar: drag, double-click to maximize, buttons, and native edge resizing.</p>
	<WindowTray />
	<Notification />
	<Login />
	<Launch />
	<Environment />
	<LegacyImport />
</main>

<style>
	:global(body) {
		margin: 0;
		font: 14px system-ui, sans-serif;
		color-scheme: light dark;
	}
	main {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(420px, 1fr));
		gap: 8px;
		padding: 8px;
	}
	.hint {
		grid-column: 1 / -1;
		margin: 0;
	}
</style>
