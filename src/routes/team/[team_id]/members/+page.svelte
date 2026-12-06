<script lang="ts">
	import ChannelItem from "../../../../lib/content/ChannelItem.svelte";
	import ContentList from "../../../../lib/content/ContentList.svelte";
	import { channelKey } from "../../../../lib/content/data";
	import { t } from "../../../../lib/i18n/index.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();
</script>

{#if data.list}
	<ContentList first={data.list.first} more={data.list.more} key={channelKey} layout="channels">
		{#snippet item(entry)}
			<ChannelItem item={entry} />
		{/snippet}
		{#snippet empty()}
			<p>{t("routes.team.all.empty")}</p>
		{/snippet}
	</ContentList>
{/if}
