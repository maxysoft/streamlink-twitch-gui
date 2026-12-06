<script lang="ts">
	import ContentList from "../../../lib/content/ContentList.svelte";
	import { streamKey } from "../../../lib/content/data";
	import StreamItem from "../../../lib/content/StreamItem.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();
</script>

{#if data.list}
	<ContentList first={data.list.first} more={data.list.more} key={streamKey}>
		{#snippet item(entry)}
			<StreamItem item={entry} />
		{/snippet}
		{#snippet empty()}
			<p>{t("routes.team.live.empty")}</p>
		{/snippet}
	</ContentList>
{/if}
