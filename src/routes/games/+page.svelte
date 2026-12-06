<script lang="ts">
	import ContentList from "../../lib/content/ContentList.svelte";
	import { gameKey } from "../../lib/content/data";
	import GameItem from "../../lib/content/GameItem.svelte";
	import LoginRequired from "../../lib/content/LoginRequired.svelte";
	import PageHeader from "../../lib/content/PageHeader.svelte";
	import { t } from "../../lib/i18n/index.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();
</script>

<PageHeader title={t("routes.games.header")} />
{#if data.list}
	<ContentList first={data.list.first} more={data.list.more} key={gameKey} layout="games">
		{#snippet item(game)}
			<GameItem {game} />
		{/snippet}
		{#snippet empty()}
			<p>{t("routes.games.empty")}</p>
		{/snippet}
	</ContentList>
{:else}
	<LoginRequired />
{/if}
