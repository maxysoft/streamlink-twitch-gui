<script lang="ts">
	import ContentList from "../../lib/content/ContentList.svelte";
	import { streamKey } from "../../lib/content/data";
	import LoginRequired from "../../lib/content/LoginRequired.svelte";
	import PageHeader from "../../lib/content/PageHeader.svelte";
	import StreamItem from "../../lib/content/StreamItem.svelte";
	import { t } from "../../lib/i18n/index.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();
</script>

<PageHeader title={t("routes.streams.header")} />
{#if data.list}
	<ContentList first={data.list.first} more={data.list.more} key={streamKey}>
		{#snippet item(entry)}
			<StreamItem item={entry} />
		{/snippet}
		{#snippet empty()}
			<p>{t("routes.streams.empty")}</p>
		{/snippet}
	</ContentList>
{:else}
	<LoginRequired />
{/if}
