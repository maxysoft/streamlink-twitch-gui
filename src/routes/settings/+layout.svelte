<script lang="ts">
	import { page } from "$app/state";
	import { t } from "../../lib/i18n/index.svelte";

	let { children } = $props();

	const pages = ["main", "streams", "streaming", "player", "chat", "gui", "lists", "languages", "hotkeys", "notifications", "channels"];
</script>

<nav aria-label={t("tauri.settings.label")}>
	{#each pages as id (id)}
		<a href="/settings/{id}" aria-current={page.url.pathname === `/settings/${id}` ? "page" : undefined}>
			{t(id === "lists" ? "tauri.settings.lists" : `settings.menu.${id}`)}
		</a>
	{/each}
</nav>

{@render children()}

<style>
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin-bottom: 24px;
	}
	a {
		padding: 6px 12px;
		border-radius: 999px;
		color: var(--text-muted);
		text-decoration: none;
	}
	a:hover {
		background: var(--surface-2);
		color: var(--text);
	}
	a[aria-current="page"] {
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 500;
	}
</style>
