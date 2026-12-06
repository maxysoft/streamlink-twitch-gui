<script lang="ts">
	import ChannelItem from "../../../lib/content/ChannelItem.svelte";
	import ContentList from "../../../lib/content/ContentList.svelte";
	import { channelKey } from "../../../lib/content/data";
	import LoginRequired from "../../../lib/content/LoginRequired.svelte";
	import PageHeader from "../../../lib/content/PageHeader.svelte";
	import { t } from "../../../lib/i18n/index.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();
</script>

<PageHeader title={t("routes.user.followedChannels.header")} total={data.list?.first.total} />
{#if data.list}
	<ContentList first={data.list.first} more={data.list.more} key={channelKey} layout="channels">
		{#snippet item(entry)}
			<ChannelItem item={entry} />
		{/snippet}
		{#snippet empty()}
			<p>{t("routes.user.followedChannels.empty")}</p>
		{/snippet}
	</ContentList>
{:else}
	<LoginRequired />
{/if}
