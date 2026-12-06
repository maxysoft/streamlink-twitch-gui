<script lang="ts">
	import { page } from "$app/state";
	import { t } from "../../lib/i18n/index.svelte";
	import { runtime } from "../../lib/settings/index.svelte";
	import { launch } from "../../lib/settings/launch.svelte";

	let { children } = $props();

	const pages = ["main", "gui", "streaming", "player", "streams", "lists", "chat", "languages", "hotkeys", "notifications", "channels"];
</script>

<h1>{t("settings.menu.header")}</h1>
<nav aria-label={t("tauri.settings.label")}>
	{#each pages as id (id)}
		<a href="/settings/{id}" aria-current={page.url.pathname === `/settings/${id}` ? "page" : undefined}>
			{t(id === "lists" ? "tauri.settings.lists" : `settings.menu.${id}`)}
		</a>
	{/each}
</nav>
{#if runtime.saveFailed}
	<p class="error" role="alert">{t("tauri.settings.save-failed")}</p>
{/if}
{#if launch.error}
	<p class="error" role="alert">{t("tauri.settings.launch-error", { error: launch.error })}</p>
{/if}

<div class="settings">
	{@render children()}
</div>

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
	.settings {
		max-width: 960px;
	}
	.settings :global(fieldset) {
		min-width: 0;
		margin: 0 0 16px;
		padding: 4px 20px;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--surface);
	}
	.settings :global(input:is([type="text"], [type="search"], [type="number"])) {
		max-width: 100%;
		padding: 8px 10px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		font: inherit;
	}
	.settings :global(input:disabled) {
		opacity: 0.5;
	}
	.settings :global(.wide) {
		width: 100%;
	}
</style>
