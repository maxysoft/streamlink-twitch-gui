<script lang="ts">
	import type { Snippet } from "svelte";
	import { t } from "../i18n/index.svelte";
	import { docsUrl, type Substitution } from "../settings/launch";
	import ExternalLink from "../ui/ExternalLink.svelte";

	let {
		title,
		description = "",
		notes = "",
		requires = "",
		defaultValue = "",
		documentation = null,
		documentationLink = true,
		substitutions = [],
		enabled,
		ontoggle,
		children,
	}: {
		title: string;
		description?: string;
		notes?: string;
		requires?: string;
		defaultValue?: string;
		documentation?: string | null;
		documentationLink?: boolean;
		substitutions?: readonly Substitution[];
		enabled?: boolean;
		ontoggle?: (enabled: boolean) => void;
		children: Snippet;
	} = $props();
</script>

<section>
	<div class="info">
		{#if ontoggle}
			<label class="title">
				<input type="checkbox" checked={enabled} onchange={(event) => ontoggle(event.currentTarget.checked)} />
				{title}
			</label>
		{:else}
			<h3 class="title">{title}</h3>
		{/if}
		{#if description}<p class="lines">{description}</p>{/if}
		{#if notes}
			<h4>{t("components.settings-row.notes")}</h4>
			<p class="lines">{notes}</p>
		{/if}
		{#if defaultValue}
			<h4>{t("components.settings-row.default")}</h4>
			<p>{defaultValue}</p>
		{/if}
		{#if substitutions.length}
			<h4>{t("components.settings-row.variables.title")}</h4>
			<ul>
				{#each substitutions as { variable, description: text } (variable)}
					<li><code>{variable}</code> {t(text)}</li>
				{/each}
			</ul>
			<details>
				<summary>{t("components.settings-row.notes")}</summary>
				<p class="lines">{t("components.settings-row.variables.help")}</p>
			</details>
		{/if}
		{#if requires}
			<h4>{t("components.settings-row.requires")}</h4>
			<p>{requires}</p>
		{/if}
		{#if documentation}
			<p class="docs" title={documentationLink ? t("components.documentation-link.title") : undefined}>
				{#if documentationLink}
					<ExternalLink href={docsUrl(documentation)}><code>{documentation}</code></ExternalLink>
				{:else}
					<code>{documentation}</code>
				{/if}
			</p>
		{/if}
	</div>
	<div class="controls">{@render children()}</div>
</section>

<style>
	section {
		display: grid;
		grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
		gap: 24px;
		padding: 16px 0;
		border-top: 1px solid var(--border);
	}
	section:first-child {
		border-top: 0;
	}
	.title {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 0 4px;
		font-size: 15px;
		font-weight: 500;
	}
	h4 {
		margin: 10px 0 2px;
		font-size: 12px;
		font-weight: 500;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--text-muted);
	}
	p,
	ul,
	details {
		margin: 0;
		color: var(--text-muted);
		overflow-wrap: anywhere;
	}
	ul {
		padding: 0;
		list-style: none;
	}
	.lines {
		white-space: pre-line;
	}
	.docs {
		margin-top: 10px;
	}
	code {
		font-size: 12px;
	}
	.controls {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 10px;
		min-width: 0;
	}
</style>
