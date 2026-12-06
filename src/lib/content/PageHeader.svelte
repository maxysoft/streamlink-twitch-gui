<script lang="ts">
	import { faHouse } from "@fortawesome/free-solid-svg-icons";
	import type { Snippet } from "svelte";
	import { page } from "$app/state";
	import { errorText } from "../commands";
	import { t } from "../i18n/index.svelte";
	import { saveSettings, settings } from "../settings/index.svelte";
	import Icon from "../ui/Icon.svelte";

	let { title, total, children }: { title: string; total?: number; children?: Snippet } = $props();

	const here = $derived(page.url.pathname + page.url.search);

	function setHomepage() {
		settings.gui.homepage = here;
		saveSettings().catch((e) => console.warn(`Cannot save the homepage: ${errorText(e)}`));
	}
</script>

<header>
	<h1>
		{title}
		{#if total !== undefined && total >= 0}<span class="muted">({total})</span>{/if}
	</h1>
	{@render children?.()}
	<button
		type="button"
		aria-pressed={settings.gui.homepage === here}
		aria-label={t("components.quick-bar-homepage.title")}
		title={t("components.quick-bar-homepage.title")}
		onclick={setHomepage}
	>
		<Icon icon={faHouse} />
	</button>
</header>

<style>
	header {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-bottom: 16px;
	}
	h1 {
		flex: 1;
		min-width: 0;
		margin: 0;
		overflow-wrap: anywhere;
	}
	button {
		display: grid;
		padding: 8px;
		color: var(--text-muted);
	}
	button[aria-pressed="true"] {
		border-color: var(--accent);
		color: var(--accent);
	}
</style>
