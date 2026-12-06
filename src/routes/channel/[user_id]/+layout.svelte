<script lang="ts">
	import { faBed, faGamepad } from "@fortawesome/free-solid-svg-icons";
	import { page } from "$app/state";
	import EmbeddedLinks from "../../../lib/channel/EmbeddedLinks.svelte";
	import { channelPath, channelSettingsPath, gamePath, hasLanguage } from "../../../lib/content/format";
	import LanguageBadge from "../../../lib/content/LanguageBadge.svelte";
	import LoginRequired from "../../../lib/content/LoginRequired.svelte";
	import PreviewImage from "../../../lib/content/PreviewImage.svelte";
	import StatsRow from "../../../lib/content/StatsRow.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import { isChannelId } from "../../../lib/settings/channel";
	import Icon from "../../../lib/ui/Icon.svelte";
	import type { LayoutProps } from "./$types";

	let { data, children }: LayoutProps = $props();

	const user = $derived(data.channel?.user);
	const stream = $derived(data.channel?.stream);
	const id = $derived(user?.id ?? page.params.user_id ?? "");
	const tabs = $derived([
		{ href: channelPath(id), label: t("routes.channel.menu.details") },
		{ href: `${channelPath(id)}/teams`, label: t("routes.channel.menu.teams") },
		...(isChannelId(id) ? [{ href: channelSettingsPath(id), label: t("routes.channel.menu.settings") }] : []),
	]);
</script>

{#if user}
	<header>
		<div class="logo"><PreviewImage src={user.profile_image_url} title={user.display_name} /></div>
		<div class="info">
			<h1>
				{#if stream && hasLanguage(stream.language)}<LanguageBadge lang={stream.language} />{/if}
				<span>{user.display_name}</span>
			</h1>
			{#if stream}
				<div class="stats">
					<StatsRow {stream} />
					{#if stream.game_id}
						<span class="game"><Icon icon={faGamepad} /> <a href={gamePath(stream.game_id)}>{stream.game_name}</a></span>
					{/if}
				</div>
				<p><EmbeddedLinks text={stream.title} /></p>
			{:else}
				<div class="stats"><Icon icon={faBed} /> {t("routes.channel.offline")}</div>
				{#if user.description}
					<p><EmbeddedLinks text={user.description} /></p>
				{:else}
					<p class="missing">{t("routes.channel.no-status")}</p>
				{/if}
			{/if}
		</div>
	</header>
{:else}
	<LoginRequired />
{/if}
<nav>
	{#each tabs as tab (tab.href)}
		<a href={tab.href} aria-current={decodeURI(page.url.pathname) === decodeURI(tab.href) ? "page" : undefined}>{tab.label}</a>
	{/each}
</nav>
{@render children()}

<style>
	header {
		display: flex;
		gap: 16px;
		margin-bottom: 16px;
	}
	.logo {
		flex: none;
		width: 96px;
		height: 96px;
		overflow: hidden;
		border-radius: var(--radius);
	}
	.info {
		flex: 1;
		min-width: 0;
	}
	h1 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 6px;
		overflow-wrap: anywhere;
	}
	.stats {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
		color: var(--text-muted);
	}
	.game {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}
	p {
		margin: 6px 0 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
		user-select: text;
	}
	.missing {
		color: var(--text-muted);
		font-style: italic;
	}
	nav {
		display: flex;
		gap: 4px;
		margin-bottom: 16px;
		border-bottom: 1px solid var(--border);
	}
	nav a {
		padding: 8px 14px;
		border-bottom: 2px solid transparent;
		color: var(--text-muted);
		text-decoration: none;
	}
	nav a[aria-current="page"] {
		border-color: var(--accent);
		color: var(--accent);
		font-weight: 500;
	}
</style>
