<script lang="ts">
	import { faCalendar } from "@fortawesome/free-regular-svg-icons";
	import { faBed, faGamepad } from "@fortawesome/free-solid-svg-icons";
	import { t } from "../i18n/index.svelte";
	import { settings } from "../settings/index.svelte";
	import Icon from "../ui/Icon.svelte";
	import type { ChannelItem } from "./data";
	import { channelPath, detailedName, gamePath, toDate } from "./format";
	import LanguageBadge from "./LanguageBadge.svelte";
	import PreviewImage from "./PreviewImage.svelte";
	import StatsRow from "./StatsRow.svelte";

	let { item }: { item: ChannelItem } = $props();

	const user = $derived(item.user);
	const stream = $derived(item.stream);
	const name = $derived(detailedName(user.login, user.display_name, settings.streams.name));
</script>

<article>
	<a class="logo" href={channelPath(user.id)} aria-label={name} tabindex="-1"><PreviewImage src={user.profile_image_url} /></a>
	<div class="text">
		<header>
			{#if item.channel?.broadcaster_language}<LanguageBadge lang={item.channel.broadcaster_language} />{/if}
			<a href={channelPath(user.id)}>{name}</a>
		</header>
		{#if stream}
			<div class="stats online"><StatsRow {stream} /></div>
			{#if stream.game_id}
				<div class="stats"><Icon icon={faGamepad} /> <a href={gamePath(stream.game_id)}>{stream.game_name}</a></div>
			{/if}
		{:else}
			<div class="stats"><Icon icon={faBed} /> {t("components.channel-item.offline")}</div>
		{/if}
		{#if item.followed_at}
			<div class="stats" title={t("components.channel-item.followed-since.title")}>
				<Icon icon={faCalendar} />
				{t("components.channel-item.followed-since.format", { followed_since: toDate(item.followed_at) })}
			</div>
		{/if}
		<p>{user.description || t("components.channel-item.no-status")}</p>
	</div>
</article>

<style>
	article {
		display: flex;
		gap: 14px;
		height: 100%;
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
		border-radius: 50%;
	}
	.text {
		min-width: 0;
	}
	header {
		display: flex;
		align-items: center;
		gap: 6px;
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
	header a:hover {
		color: var(--accent);
	}
	.stats {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 4px;
		color: var(--text-muted);
		font-size: 12px;
	}
	.online {
		color: var(--accent);
	}
	p {
		display: -webkit-box;
		margin: 8px 0 0;
		overflow: hidden;
		color: var(--text-muted);
		font-size: 13px;
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
	}
</style>
