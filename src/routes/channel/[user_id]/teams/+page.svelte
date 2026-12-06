<script lang="ts">
	import ContentList from "../../../../lib/content/ContentList.svelte";
	import TeamItem from "../../../../lib/content/TeamItem.svelte";
	import { t } from "../../../../lib/i18n/index.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();
</script>

{#if data.list}
	<ContentList first={data.list.first} key={(team) => team.id} layout="channels">
		{#snippet item(team)}
			<TeamItem {team} />
		{/snippet}
		{#snippet empty()}
			<p>{t("routes.channel.teams.empty")}</p>
		{/snippet}
	</ContentList>
{/if}
