<script lang="ts">
	import { getTauriVersion } from "@tauri-apps/api/app";
	import { author, dependencies, version } from "../../../package.json";
	import localesConfig from "../../config/locales.json";
	import config from "../../config/main.json";
	import { t, tLines } from "../../lib/i18n/index.svelte";
	import { isAllowedUrl } from "../../lib/links";
	import ExternalLink from "../../lib/ui/ExternalLink.svelte";

	const { urls, donation } = config;
	const contributors: Record<string, { name: string; github?: string }[]> = localesConfig.contributors;
	const help: [title: string, label: string, url: string][] = [
		["help", "wiki", urls.wiki],
		["bugs", "issue-tracker", urls.bugs],
		["support", "gitter", urls.chat],
		["changelog", "changelog", urls.changelog],
		["contributors", "contributors", urls.contributors],
	];
</script>

{#snippet link(url: string, label: string)}
	{#if isAllowedUrl(url)}
		<ExternalLink href={url}>{label}</ExternalLink>
	{:else}
		{label}: {url}
	{/if}
{/snippet}

<h1>{t("routes.about.about.header")}</h1>
<section class="card">
	<h2>{config["display-name"]}</h2>
	<dl>
		<dt>{t("routes.about.about.homepage")}</dt>
		<dd><ExternalLink href={urls.homepage} /></dd>
		<dt>{t("routes.about.about.author")}</dt>
		<dd>{author}</dd>
		<dt>{t("routes.about.about.version")}</dt>
		<dd>{@render link(urls.release.replace("{version}", version), version)}</dd>
		<dt>{t("tauri.services.about.tauri")}</dt>
		<dd>{#await getTauriVersion() then tauri}{tauri}{/await}</dd>
		{#each help as [title, label, url] (title)}
			<dt>{t(`routes.about.about.${title}`)}</dt>
			<dd>{@render link(url, t(`routes.about.about.${label}`))}</dd>
		{/each}
	</dl>
</section>
{#if donation.length}
	<section class="card">
		<h2>{t("routes.about.donation.header")}</h2>
		<p class="lines">{tLines("routes.about.donation.text")}</p>
		<ul>
			{#each donation as item (item.url)}
				<li>{@render link(item.url, item.text)}</li>
			{/each}
		</ul>
	</section>
{/if}
<section class="card">
	<h2>{t("routes.about.translations.header")}</h2>
	<dl>
		{#each Object.keys(localesConfig.locales) as code (code)}
			<dt>{t(`languages.${code}`)}</dt>
			<dd>
				{#each contributors[code] ?? [] as contributor (contributor.name)}
					<div>{contributor.name}{contributor.github ? ` (GitHub: ${contributor.github})` : ""}</div>
				{/each}
			</dd>
		{/each}
	</dl>
</section>
<section class="card">
	<h2>{t("routes.about.dependencies.header")}</h2>
	<dl>
		{#each Object.entries(dependencies) as [name, dependencyVersion] (name)}
			<dt>{name}</dt>
			<dd>{dependencyVersion}</dd>
		{/each}
	</dl>
</section>

<style>
	section {
		margin-bottom: 16px;
	}
	h2 {
		margin: 0 0 12px;
		font-size: 16px;
		font-weight: 500;
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 10px 24px;
		margin: 0;
	}
	dt {
		color: var(--text-muted);
	}
	dd {
		margin: 0;
	}
	dd,
	li {
		overflow-wrap: anywhere;
		user-select: text;
	}
	ul {
		margin: 0;
		padding-left: 20px;
	}
	.lines {
		margin: 0 0 12px;
		white-space: pre-line;
	}
</style>
