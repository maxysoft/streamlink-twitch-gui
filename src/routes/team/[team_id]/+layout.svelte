<script lang="ts">
	import { faCalendar } from "@fortawesome/free-regular-svg-icons";
	import { faPencil, faUsers } from "@fortawesome/free-solid-svg-icons";
	import { page } from "$app/state";
	import { memberIds } from "../../../lib/content/data";
	import { teamPath, toDate } from "../../../lib/content/format";
	import LoginRequired from "../../../lib/content/LoginRequired.svelte";
	import PreviewImage from "../../../lib/content/PreviewImage.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import Icon from "../../../lib/ui/Icon.svelte";
	import type { LayoutProps } from "./$types";

	let { data, children }: LayoutProps = $props();

	const team = $derived(data.team);
	const tabs = $derived(
		team
			? [
					{ href: teamPath(team.id), label: t("routes.team.menu.live") },
					{ href: `${teamPath(team.id)}/members`, label: t("routes.team.menu.all") },
					...(team.info ? [{ href: `${teamPath(team.id)}/info`, label: t("routes.team.menu.info") }] : []),
				]
			: [],
	);
</script>

{#if team}
	<header>
		<div class="logo"><PreviewImage src={team.thumbnail_url} title={team.team_display_name || team.team_name} /></div>
		<div>
			<h1>{team.team_display_name || team.team_name}</h1>
			<div class="stats"><Icon icon={faUsers} /> {t("routes.team.header.members", { num: memberIds(team).length })}</div>
			<div class="stats">
				<Icon icon={faCalendar} />
				{t("routes.team.header.created-at", { created_at: toDate(team.created_at) })}
			</div>
			<div class="stats">
				<Icon icon={faPencil} />
				{t("routes.team.header.updated-at", { updated_at: toDate(team.updated_at) })}
			</div>
		</div>
	</header>
	<nav>
		{#each tabs as tab (tab.href)}
			<a href={tab.href} aria-current={decodeURI(page.url.pathname) === decodeURI(tab.href) ? "page" : undefined}>{tab.label}</a>
		{/each}
	</nav>
	{@render children()}
{:else}
	<LoginRequired />
{/if}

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
	h1 {
		margin-bottom: 6px;
		overflow-wrap: anywhere;
	}
	.stats {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--text-muted);
		font-size: 13px;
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
