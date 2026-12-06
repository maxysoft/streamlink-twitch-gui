<script lang="ts">
	import ChannelItem from "../../lib/content/ChannelItem.svelte";
	import ContentList from "../../lib/content/ContentList.svelte";
	import { channelKey, gameKey } from "../../lib/content/data";
	import GameItem from "../../lib/content/GameItem.svelte";
	import LoginRequired from "../../lib/content/LoginRequired.svelte";
	import { t } from "../../lib/i18n/index.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	const all = $derived(data.filter === "all");
	const games = $derived(data.result?.games);
	const channels = $derived(data.result?.channels);
</script>

<h1>{t(`routes.search.header.${data.filter}`)} <span class="muted">{data.query}</span></h1>
{#if !data.result}
	<LoginRequired />
{:else}
	{#if !games?.first.items.length && !channels?.first.items.length}
		<p class="muted">{t("routes.search.empty")}</p>
	{/if}
	{#if games?.first.items.length}
		{#if all}<h2>{t("routes.search.subheader.games")}</h2>{/if}
		<ContentList first={games.first} more={all ? undefined : games.more} key={gameKey} layout="games">
			{#snippet item(game)}
				<GameItem {game} />
			{/snippet}
		</ContentList>
	{/if}
	{#if channels?.first.items.length}
		{#if all}<h2>{t("routes.search.subheader.channels")}</h2>{/if}
		<ContentList first={channels.first} more={channels.more} key={channelKey} layout="channels">
			{#snippet item(entry)}
				<ChannelItem item={entry} />
			{/snippet}
		</ContentList>
	{/if}
{/if}

<style>
	h1 {
		overflow-wrap: anywhere;
	}
	h2 {
		margin: 24px 0 12px;
		font-size: 16px;
		font-weight: 500;
	}
</style>
