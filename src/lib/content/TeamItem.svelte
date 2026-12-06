<script lang="ts">
	import { faCalendar } from "@fortawesome/free-regular-svg-icons";
	import { faPencil, faUsers } from "@fortawesome/free-solid-svg-icons";
	import { t } from "../i18n/index.svelte";
	import type { TwitchTeam } from "../twitch/client";
	import Icon from "../ui/Icon.svelte";
	import { teamPath, toDate } from "./format";
	import PreviewImage from "./PreviewImage.svelte";

	let { team }: { team: TwitchTeam } = $props();

	const title = $derived(team.team_display_name || team.team_name);
</script>

<article>
	<a class="logo" href={teamPath(team.id)} aria-label={title} tabindex="-1"><PreviewImage src={team.thumbnail_url} /></a>
	<div class="info">
		<header><Icon icon={faUsers} /> <a href={teamPath(team.id)}>{title}</a></header>
		<div title={t("components.team-item.created-at.title")}>
			<Icon icon={faCalendar} />
			{t("components.team-item.created-at.format", { created_at: toDate(team.created_at) })}
		</div>
		<div title={t("components.team-item.updated-at.title")}>
			<Icon icon={faPencil} />
			{t("components.team-item.updated-at.format", { updated_at: toDate(team.updated_at) })}
		</div>
	</div>
</article>

<style>
	article {
		display: flex;
		gap: 14px;
		padding: 14px;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--surface);
	}
	.logo {
		flex: none;
		width: 72px;
		height: 72px;
		overflow: hidden;
		border-radius: var(--radius);
	}
	.info {
		min-width: 0;
	}
	header,
	.info div {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.info div {
		margin-top: 4px;
		color: var(--text-muted);
		font-size: 12px;
	}
	header a {
		overflow: hidden;
		color: var(--text);
		font-size: 16px;
		font-weight: 500;
		text-decoration: none;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
</style>
